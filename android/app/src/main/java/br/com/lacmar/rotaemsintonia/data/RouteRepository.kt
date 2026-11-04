package br.com.lacmar.rotaemsintonia.data

import android.content.Context
import android.os.Build
import androidx.room.withTransaction
import br.com.lacmar.rotaemsintonia.sync.SyncScheduler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.withContext
import java.time.Instant
import java.util.UUID

class RouteRepository(
    private val context: Context,
    private val database: AppDatabase,
    private val api: SupabaseApi,
    private val sessionStore: EncryptedSessionStore,
) {
    suspend fun login(matricula: String, password: String): LoginOutcome = withContext(Dispatchers.IO) {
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

    suspend fun verifyMfa(prompt: MfaPrompt, code: String): AuthSession = withContext(Dispatchers.IO) {
        val verified = api.verifyTotp(prompt, code)
        requireActiveCollaborator(verified)
        sessionStore.save(verified)
        SyncScheduler.start(context)
        verified
    }

    private fun requireActiveCollaborator(session: AuthSession) {
        // Keep the original diagnostic from mobile_pull; replacing every 4xx with a
        // generic access message hid schema, permission, and missing-link failures.
        api.pull(session)
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        sessionStore.clear()
        SyncScheduler.stop(context)
    }

    suspend fun recordEvent(routeId: String, type: String, pointId: String? = null, note: String? = null, category: String? = null) =
        withContext(Dispatchers.IO) {
            recordEventInternal(routeId, type, pointId, note, category, null)
        }

    suspend fun recordVisitEvent(routeId: String, type: String, pointId: String) =
        withContext(Dispatchers.IO) {
            require(type == "chegada_unidade" || type == "saida_unidade")
            val location = DeviceLocationProvider(context).capture()
            recordEventInternal(routeId, type, pointId, null, null, location)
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
        if (type in setOf("chegada_unidade", "saida_unidade") && location == null) {
            throw BackendException("LOCATION_PERMISSION_REQUIRED", 403, "A localização é necessária para marcar a chegada ou a saída.")
        }
        if (type == "ocorrencia" && note.isNullOrBlank()) throw BackendException("EVENT_NOTE_REQUIRED", 400, "Descreva a ocorrência antes de registrar.")
        if (type == "finalizacao") {
            val routePoints = database.pointDao().getForRoute(session.userId, routeId, route.version)
            val events = database.outboxDao().getForRoute(session.userId, routeId)
                .filter { it.state != "REJEITADO" }
            val allUnitsCompleted = routePoints.isNotEmpty() && routePoints.all { point ->
                events.any { it.type == "saida_unidade" && it.pointId == point.id }
            }
            if (!allUnitsCompleted) {
                throw BackendException("ROUTE_UNITS_NOT_COMPLETE", 409, "Registre a chegada e a saída de cada unidade antes de finalizar.")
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
        }
        SyncScheduler.enqueueNow(context)
    }

    suspend fun syncNow(): SyncReport = withContext(Dispatchers.IO) {
        var session = sessionStore.read() ?: throw BackendException("AUTH_SESSION_REQUIRED_FOR_SYNC", 401, "Entre novamente para sincronizar.")
        if (session.expiresAtEpochMs < System.currentTimeMillis() + 60_000L) {
            session = api.refresh(session)
            sessionStore.save(session)
        }

        val batch = database.outboxDao().nextBatch(session.userId, 200)
        var confirmed = 0
        var rejected = 0
        if (batch.isNotEmpty()) {
            batch.forEach { database.outboxDao().setState(session.userId, it.id, "ENVIADO") }
            val results = api.pushEvents(session, batch).associateBy { it.id }
            batch.forEach { event ->
                val result = results[event.id] ?: return@forEach
                when (result.status) {
                    "confirmado" -> {
                        database.outboxDao().setState(session.userId, event.id, "CONFIRMADO")
                        confirmed++
                    }
                    "rejeitado" -> {
                        database.outboxDao().setState(session.userId, event.id, "REJEITADO", result.reason ?: "evento_rejeitado")
                        rejected++
                    }
                }
            }
        }

        val snapshot = api.pull(session)
        database.withTransaction {
            database.collaboratorDao().clear(session.userId)
            database.routeDao().clear(session.userId)
            database.pointDao().clear(session.userId)
            database.changeDao().clear(session.userId)
            database.collaboratorDao().save(snapshot.collaborator)
            database.routeDao().saveAll(snapshot.routes)
            database.pointDao().saveAll(snapshot.points)
            database.changeDao().saveAll(snapshot.changes)
            snapshot.confirmedEventIds.forEach { id -> database.outboxDao().setState(session.userId, id, "CONFIRMADO") }
        }
        SyncReport(confirmed, rejected, snapshot.routes.size)
    }

    suspend fun respondToChange(changeId: String, accept: Boolean) = withContext(Dispatchers.IO) {
        val session = sessionStore.read() ?: throw BackendException("AUTH_SESSION_REQUIRED_FOR_CHANGE", 401, "Entre novamente para responder.")
        api.respondToChange(session, changeId, accept)
        syncNow()
    }
}
