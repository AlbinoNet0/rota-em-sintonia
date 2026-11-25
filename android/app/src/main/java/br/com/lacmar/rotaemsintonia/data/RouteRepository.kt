package br.com.lacmar.rotaemsintonia.data

import android.content.Context
import android.os.Build
import androidx.room.withTransaction
import br.com.lacmar.rotaemsintonia.sync.LocationTrackingService
import br.com.lacmar.rotaemsintonia.sync.SyncScheduler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private const val MAX_ROUTE_DURATION_MS = 8 * 60 * 60 * 1000L
private val routeZone = ZoneId.of("America/Sao_Paulo")
private fun scheduledForToday(value: String?): Boolean = value != null &&
    runCatching { Instant.parse(value).atZone(routeZone).toLocalDate() == LocalDate.now(routeZone) }.getOrDefault(false)

class RouteRepository(
    private val context: Context,
    private val database: AppDatabase,
    private val api: SupabaseApi,
    private val sessionStore: EncryptedSessionStore,
) {
    private val sessionMutex = Mutex()

    suspend fun login(matricula: String, password: String): LoginOutcome = withContext(Dispatchers.IO) {
        sessionMutex.withLock {
        val session = api.signIn(matricula, password)
        val factor = api.verifiedTotpFactor(session)
        if (factor == null) {
            requireActiveCollaborator(session)
            sessionStore.save(session)
            SyncScheduler.start(context)
            LoginOutcome.SignedIn(session)
        } else {
            LoginOutcome.RequiresTotp(MfaPrompt(session, factor, api.beginTotpChallenge(session, factor)))
        }
        }
    }

    suspend fun verifyMfa(prompt: MfaPrompt, code: String): AuthSession = withContext(Dispatchers.IO) {
        sessionMutex.withLock {
        val verified = api.verifyTotp(prompt, code)
        requireActiveCollaborator(verified)
        sessionStore.save(verified)
        SyncScheduler.start(context)
        verified
        }
    }

    private fun requireActiveCollaborator(session: AuthSession) {
        // Keep the original diagnostic from mobile_pull; replacing every 4xx with a
        // generic access message hid schema, permission, and missing-link failures.
        api.pull(session)
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        sessionMutex.withLock {
        val userId = sessionStore.read()?.userId
        val activeTracking = userId?.let { database.routeTrackingDao().getActive(it) }
        if (activeTracking != null) {
            throw BackendException("ROUTE_ACTIVE_SIGN_OUT_BLOCKED", 409, "Finalize a rota em andamento antes de sair da conta, para não interromper a coleta do percurso.")
        }
        sessionStore.clear()
        SyncScheduler.stop(context)
        }
    }

    suspend fun cancelTodaySubroute(routeId: String, password: String, reason: String) = withContext(Dispatchers.IO) {
        val session = sessionStore.read()
            ?: throw BackendException("AUTH_SESSION_REQUIRED", 401, "Faça login novamente.")
        val route = database.routeDao().get(session.userId, routeId)
            ?: throw BackendException("ROUTE_NOT_FOUND_LOCAL", 404, "Sincronize as rotas novamente.")
        if ((route.subrouteId == null && route.parentCode == null) ||
            route.status != "atribuida" || !scheduledForToday(route.scheduledAt)
        ) {
            throw BackendException("CANCEL_NOT_TODAY", 409, "Só é possível cancelar uma sub-rota ainda não iniciada, atribuída para hoje.")
        }
        if (reason.trim().length !in 5..300) {
            throw BackendException("CANCEL_REASON_REQUIRED", 400, "Informe um motivo com 5 a 300 caracteres.")
        }
        val proof = try {
            api.verifyCurrentPassword(session, password)
        } catch (error: BackendException) {
            if (error.statusCode == 400 || error.statusCode == 401) {
                throw BackendException("CANCEL_PASSWORD_INVALID", 401, "Senha incorreta. A sub-rota não foi cancelada.")
            }
            throw error
        }
        val status = api.cancelTodaySubroute(session, routeId, reason.trim(), proof)
        if (status != "cancelada") {
            throw BackendException("CANCEL_SERVER_UNCONFIRMED", 502, "O servidor não confirmou o cancelamento; sincronize e confira o estado.")
        }
        database.routeDao().updateStatus(session.userId, routeId, "incompleta")
        SyncScheduler.enqueueNow(context)
    }

    suspend fun recordEvent(routeId: String, type: String, pointId: String? = null, note: String? = null, category: String? = null) =
        withContext(Dispatchers.IO) {
            if (type == "inicio") {
                val userId = sessionStore.read()?.userId
                    ?: throw BackendException("AUTH_SESSION_REQUIRED", 401, "Entre novamente antes de registrar.")
                val activeTracking = database.routeTrackingDao().getActive(userId)
                if (activeTracking != null && activeTracking.routeId != routeId) {
                    throw BackendException("ROUTE_TRACKING_ALREADY_ACTIVE", 409, "Finalize a rota que já está em andamento antes de iniciar outra.")
                }
                val requested = database.routeDao().get(userId, routeId)
                if (requested != null && (requested.subrouteId != null || requested.parentCode != null)) {
                    val routes = database.routeDao().observe(userId).firstOrNull().orEmpty()
                        .filter { (it.subrouteId != null || it.parentCode != null) &&
                            it.status in setOf("atribuida", "em_andamento") &&
                            (scheduledForToday(it.scheduledAt) || it.status == "em_andamento") }
                        .sortedWith(compareBy<RouteEntity>(
                            { if (it.status == "em_andamento") 0 else 1 },
                            { it.scheduledAt.orEmpty() }, { it.id },
                        ))
                    if (!scheduledForToday(requested.scheduledAt) || routes.firstOrNull()?.id != routeId) {
                        throw BackendException("ROUTE_OUT_OF_ORDER", 409, "Conclua ou cancele a sub-rota anterior de hoje antes de iniciar esta.")
                    }
                }
            }
            val location = if (type == "inicio" || type == "finalizacao") {
                DeviceLocationProvider(context).capture()
            } else null
            recordEventInternal(routeId, type, pointId, note, category, location)
            when (type) {
                "inicio" -> LocationTrackingService.start(context, routeId)
                "finalizacao" -> LocationTrackingService.stop(context, routeId)
            }
        }

    suspend fun recordVisitEvent(routeId: String, type: String, pointId: String) =
        withContext(Dispatchers.IO) {
            require(type == "chegada_unidade" || type == "saida_unidade")
            val location = DeviceLocationProvider(context).capture()
            recordEventInternal(routeId, type, pointId, null, null, location)
            val tracking = sessionStore.read()?.let { database.routeTrackingDao().get(it.userId, routeId) }
            when (tracking?.state) {
                "COLETANDO" -> LocationTrackingService.resume(context, routeId)
                "PAUSADA" -> LocationTrackingService.pause(context, routeId)
                else -> LocationTrackingService.stop(context, routeId)
            }
        }

    private suspend fun recordEventInternal(
        routeId: String,
        type: String,
        pointId: String?,
        note: String?,
        category: String?,
        location: CapturedLocation?,
    ) {
        val session = sessionStore.read() ?: throw BackendException("AUTH_SESSION_REQUIRED", 401, "Entre novamente antes de registrar.")
        val route = database.routeDao().get(session.userId, routeId)
            ?: throw BackendException("ROUTE_NOT_FOUND_LOCAL", 404, "Rota não encontrada no aparelho. Sincronize as rotas novamente.")
        val allowed = if (type == "inicio") route.status == "atribuida" else route.status == "em_andamento"
        if (!allowed) throw BackendException("ROUTE_ACTION_STATE_INVALID", 409, "Ação indisponível para o estado atual da rota.")
        if (type in setOf("marcador", "chegada_unidade", "saida_unidade") && pointId.isNullOrBlank()) {
            throw BackendException("EVENT_POINT_REQUIRED", 400, "Selecione uma unidade antes de registrar.")
        }
        val isSubrouteExecution = route.subrouteId != null || route.parentCode != null
        if (type == "inicio" && isSubrouteExecution) {
            val firstPointId = database.pointDao().getForRoute(session.userId, routeId, route.version).firstOrNull()?.id
            if (firstPointId == null || pointId != firstPointId) {
                throw BackendException("ROUTE_ORIGIN_POINT_MISSING", 409, "A saída da sub-rota precisa estar vinculada à primeira unidade.")
            }
        }
        if (type in setOf("chegada_unidade", "saida_unidade") && location == null) {
            throw BackendException("LOCATION_PERMISSION_REQUIRED", 403, "A localização é necessária para marcar a chegada ou a saída.")
        }
        if (type in setOf("chegada_unidade", "saida_unidade") || (type == "inicio" && isSubrouteExecution)) {
            val point = database.pointDao().getForRoute(session.userId, routeId, route.version)
                .firstOrNull { it.id == pointId }
            val error = geofenceRejection(location, point?.lat, point?.lng)
            if (error != null) throw BackendException(error, 422, geofenceMessage(error))
        }
        if (type == "ocorrencia" && note.isNullOrBlank()) throw BackendException("EVENT_NOTE_REQUIRED", 400, "Descreva a ocorrência antes de registrar.")
        if (type == "finalizacao") {
            val routePoints = database.pointDao().getForRoute(session.userId, routeId, route.version)
            val events = database.outboxDao().getForRoute(session.userId, routeId)
                .filter { it.state != "REJEITADO" }
            val allUnitsCompleted = if (isSubrouteExecution && routePoints.size >= 2) {
                val firstPointId = routePoints.first().id
                val lastPointId = routePoints.last().id
                events.any { it.type == "inicio" && it.pointId == firstPointId } &&
                    events.any { it.type == "chegada_unidade" && it.pointId == lastPointId } &&
                    routePoints.drop(1).dropLast(1).all { point -> events.any { it.type == "saida_unidade" && it.pointId == point.id } }
            } else {
                routePoints.isNotEmpty() && routePoints.all { point -> events.any { it.type == "saida_unidade" && it.pointId == point.id } }
            }
            if (!allUnitsCompleted) {
                throw BackendException("ROUTE_UNITS_NOT_COMPLETE", 409, if (isSubrouteExecution) "Registre a saída da origem, as visitas intermediárias e a chegada ao destino antes de finalizar." else "Registre a chegada e a saída de cada unidade antes de finalizar.")
            }
        }
        val collaboratorId = database.collaboratorDao().observe(session.userId).firstOrNull()?.id
            ?: throw BackendException("MOBILE_COLLABORATOR_NOT_LINKED", 403, "Conta sem colaborador vinculado. No painel, confira o status e use Criar/Repor acesso móvel.")
        val event = OutboxEventEntity(
            userId = session.userId,
            id = UUID.randomUUID().toString(),
            routeId = routeId,
            collaboratorId = collaboratorId,
            type = type,
            pointId = pointId,
            note = note?.trim(),
            category = category?.trim(),
            lat = location?.latitude,
            lng = location?.longitude,
            accuracy = location?.accuracyMeters,
            occurredAt = location?.capturedAt ?: Instant.now().toString(),
            deviceId = "android-${Build.MODEL.take(60)}",
        )
        database.withTransaction {
            database.outboxDao().insert(event)
            when (type) {
                "inicio" -> database.routeDao().updateStatus(session.userId, routeId, "em_andamento")
                "finalizacao" -> database.routeDao().updateStatus(session.userId, routeId, "finalizada")
            }
            when (type) {
                "inicio" -> database.routeTrackingDao().save(
                    RouteTrackingEntity(
                        userId = session.userId,
                        routeId = routeId,
                        startedAtEpochMs = runCatching { Instant.parse(event.occurredAt).toEpochMilli() }.getOrDefault(System.currentTimeMillis()),
                        state = "COLETANDO",
                    ),
                )
                "chegada_unidade" -> updateTrackingState(session.userId, routeId, "PAUSADA")
                "saida_unidade" -> updateTrackingState(session.userId, routeId, "COLETANDO")
                "finalizacao" -> updateTrackingState(session.userId, routeId, "CONCLUIDA")
            }
        }
        SyncScheduler.enqueueNow(context)
    }

    private suspend fun updateTrackingState(userId: String, routeId: String, nextState: String) {
        val tracking = database.routeTrackingDao().get(userId, routeId) ?: return
        val elapsedMs = System.currentTimeMillis() - tracking.startedAtEpochMs
        val state = if (elapsedMs > MAX_ROUTE_DURATION_MS) "EXPIRADA" else nextState
        database.routeTrackingDao().setState(userId, routeId, state)
    }

    suspend fun syncNow(): SyncReport = withContext(Dispatchers.IO) {
        sessionMutex.withLock {
            var refreshed = false
            while (true) {
                try {
                    return@withLock syncLocked()
                } catch (error: BackendException) {
                    if (error.statusCode != 401 || refreshed || error.diagnosticCode.startsWith("AUTH_REFRESH")) throw error
                    val session = sessionStore.read() ?: throw error
                    val renewed = api.refresh(session)
                    if (renewed.userId != session.userId) throw BackendException("AUTH_SESSION_USER_MISMATCH", 401, "Entre novamente.")
                    sessionStore.save(renewed)
                    refreshed = true
                }
            }
            @Suppress("UNREACHABLE_CODE")
            error("Unreachable")
        }
    }

    private suspend fun syncLocked(): SyncReport {
        var session = sessionStore.read() ?: throw BackendException("AUTH_SESSION_REQUIRED_FOR_SYNC", 401, "Entre novamente para sincronizar.")
        if (session.expiresAtEpochMs < System.currentTimeMillis() + 60_000L) {
            val renewed = api.refresh(session)
            if (renewed.userId != session.userId) throw BackendException("AUTH_SESSION_USER_MISMATCH", 401, "Entre novamente.")
            session = renewed
            sessionStore.save(session)
        }

        var confirmed = 0
        var rejected = 0
        while (true) {
            val regularEvents = database.outboxDao().nextBatch(session.userId, 200)
            val trackPoints = database.routeTrackPointDao().nextBatch(session.userId, 200)
            val batch = (regularEvents.map { SyncItem.Regular(it) } + trackPoints.map { SyncItem.Track(it) })
                .sortedWith(compareBy<SyncItem> { it.isFinalization }.thenBy { it.occurredAt })
                .take(200)
            if (batch.isEmpty()) break

            batch.forEach { item -> item.setState(database, session.userId, "ENVIADO") }
            val results = api.pushEvents(session, batch.map { it.asOutboxEvent() }).associateBy { it.id }
            val missingResult = batch.any { item -> results[item.id]?.status !in setOf("confirmado", "rejeitado") }
            batch.forEach { item ->
                val result = results[item.id] ?: return@forEach
                when (result.status) {
                    "confirmado" -> {
                        item.setState(database, session.userId, "CONFIRMADO")
                        confirmed++
                    }
                    "rejeitado" -> {
                        item.setState(database, session.userId, "REJEITADO", result.reason ?: "evento_rejeitado")
                        rejected++
                    }
                }
            }
            if (missingResult) throw BackendException("SYNC_BATCH_INCOMPLETE", 502, "O servidor não confirmou todas as posições. O envio será retomado na próxima tentativa.")
        }

        val snapshot = api.pull(session)
        database.withTransaction {
            database.collaboratorDao().clear(session.userId)
            database.routeDao().clearActive(session.userId)
            database.changeDao().clear(session.userId)
            database.collaboratorDao().save(snapshot.collaborator)
            database.routeDao().saveAll(snapshot.routes)
            database.pointDao().saveAll(snapshot.points)
            database.changeDao().saveAll(snapshot.changes)
            snapshot.confirmedEventIds.forEach { id -> database.outboxDao().setState(session.userId, id, "CONFIRMADO") }
        }
        return SyncReport(confirmed, rejected, snapshot.routes.size)
    }

    suspend fun respondToChange(changeId: String, accept: Boolean) = withContext(Dispatchers.IO) {
        val session = sessionStore.read() ?: throw BackendException("AUTH_SESSION_REQUIRED_FOR_CHANGE", 401, "Entre novamente para responder.")
        api.respondToChange(session, changeId, accept)
        syncNow()
    }
}

private sealed interface SyncItem {
    val id: String
    val routeId: String
    val collaboratorId: String
    val occurredAt: String
    val deviceId: String
    val lat: Double?
    val lng: Double?
    val accuracy: Double?
    val isFinalization: Boolean

    fun asOutboxEvent(): OutboxEventEntity
    suspend fun setState(database: AppDatabase, userId: String, state: String, reason: String? = null)

    data class Regular(val event: OutboxEventEntity) : SyncItem {
        override val id get() = event.id
        override val routeId get() = event.routeId
        override val collaboratorId get() = event.collaboratorId
        override val occurredAt get() = event.occurredAt
        override val deviceId get() = event.deviceId
        override val lat get() = event.lat
        override val lng get() = event.lng
        override val accuracy get() = event.accuracy
        override val isFinalization get() = event.type == "finalizacao"
        override fun asOutboxEvent() = event
        override suspend fun setState(database: AppDatabase, userId: String, state: String, reason: String?) {
            database.outboxDao().setState(userId, id, state, reason)
        }
    }

    data class Track(val point: RouteTrackPointEntity) : SyncItem {
        override val id get() = point.id
        override val routeId get() = point.routeId
        override val collaboratorId get() = point.collaboratorId
        override val occurredAt get() = point.occurredAt
        override val deviceId get() = point.deviceId
        override val lat get() = point.lat
        override val lng get() = point.lng
        override val accuracy get() = point.accuracy
        override val isFinalization get() = false
        override fun asOutboxEvent() = OutboxEventEntity(
            userId = point.userId,
            id = point.id,
            routeId = point.routeId,
            collaboratorId = point.collaboratorId,
            type = "localizacao",
            pointId = null,
            note = null,
            category = null,
            lat = point.lat,
            lng = point.lng,
            accuracy = point.accuracy,
            occurredAt = point.occurredAt,
            deviceId = point.deviceId,
            state = point.state,
            rejectionReason = point.rejectionReason,
        )
        override suspend fun setState(database: AppDatabase, userId: String, state: String, reason: String?) {
            database.routeTrackPointDao().setState(userId, id, state, reason)
        }
    }
}

