package br.com.lacmar.rotaemsintonia.ui

import android.Manifest
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color
import br.com.lacmar.rotaemsintonia.RotaApplication
import br.com.lacmar.rotaemsintonia.data.BackendException
import br.com.lacmar.rotaemsintonia.data.ChangeEntity
import br.com.lacmar.rotaemsintonia.data.LoginOutcome
import br.com.lacmar.rotaemsintonia.data.MfaPrompt
import br.com.lacmar.rotaemsintonia.data.RouteEntity
import br.com.lacmar.rotaemsintonia.data.RouteTrackingEntity
import br.com.lacmar.rotaemsintonia.data.RouteTrackPointEntity
import br.com.lacmar.rotaemsintonia.sync.LocationTrackingService
import br.com.lacmar.rotaemsintonia.sync.SyncScheduler
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private data class PendingVisitAction(val routeId: String, val type: String, val pointId: String)

private val routeDateFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZoneId.of("America/Sao_Paulo"))
private val routeTimeFormatter = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("America/Sao_Paulo"))
private val routeZone = ZoneId.of("America/Sao_Paulo")
private fun formatRouteDate(value: String): String = runCatching { routeDateFormatter.format(Instant.parse(value)) }.getOrDefault(value)
private fun scheduledLocalDate(value: String?): LocalDate? = value?.let { runCatching { Instant.parse(it).atZone(routeZone).toLocalDate() }.getOrNull() }
private fun formatRouteTime(value: String): String = runCatching { routeTimeFormatter.format(Instant.parse(value)) }.getOrDefault(value)

@Composable
fun RotaApp() {
    val context = LocalContext.current
    val graph = (context.applicationContext as RotaApplication).graph
    val scope = rememberCoroutineScope()
    var session by remember { mutableStateOf(graph.sessionStore.read()) }
    var mfaPrompt by remember { mutableStateOf<MfaPrompt?>(null) }
    var selectedRouteId by remember { mutableStateOf<String?>(null) }
    var showHistory by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var noticeIsError by remember { mutableStateOf(false) }
    var supportCode by remember { mutableStateOf<String?>(null) }
    val online = rememberOnline()

    fun postNotice(message: String) {
        notice = message
        noticeIsError = false
        supportCode = null
    }

    fun postError(error: Throwable, fallback: String) {
        notice = error.toFriendlyMessage(fallback)
        noticeIsError = true
        supportCode = (error as? BackendException)?.diagnosticCode
    }

    fun clearNotice() {
        notice = ""
        noticeIsError = false
        supportCode = null
    }
    val userId = session?.userId.orEmpty()
    val routes by graph.database.routeDao().observe(userId).collectAsState(initial = emptyList())
    val collaborator by graph.database.collaboratorDao().observe(userId).collectAsState(initial = null)
    val outbox by graph.database.outboxDao().observeAll(userId).collectAsState(initial = emptyList())
    val changes by graph.database.changeDao().observePending(userId).collectAsState(initial = emptyList())
    val activeRoute = routes.firstOrNull { it.id == selectedRouteId }
    val points by graph.database.pointDao()
        .observe(userId, selectedRouteId.orEmpty(), activeRoute?.version ?: 0)
        .collectAsState(initial = emptyList())
    val tracking by graph.database.routeTrackingDao()
        .observe(userId, selectedRouteId.orEmpty())
        .collectAsState(initial = null)
    val trackPoints by graph.database.routeTrackPointDao()
        .observeForRoute(userId, selectedRouteId.orEmpty())
        .collectAsState(initial = emptyList())
    val pendingTrackPointCount by graph.database.routeTrackPointDao()
        .observePendingCount(userId)
        .collectAsState(initial = 0)
    var pendingVisit by remember { mutableStateOf<PendingVisitAction?>(null) }
    var cancellationTarget by remember { mutableStateOf<RouteEntity?>(null) }
    var cancellationPassword by remember { mutableStateOf("") }
    var cancellationReason by remember { mutableStateOf("") }

    fun recordAction(routeId: String, type: String, pointId: String?, note: String?, category: String?) {
        busy = true
        scope.launch {
            try {
                if (type == "chegada_unidade" || type == "saida_unidade") {
                    graph.repository.recordVisitEvent(routeId, type, requireNotNull(pointId))
                } else {
                    graph.repository.recordEvent(routeId, type, pointId, note, category)
                }
                val message = when (type) {
                    "inicio" -> "Rota iniciada. O percurso é salvo no aparelho a cada 10 segundos; a coleta pausa na chegada e retoma na saída."
                    "chegada_unidade" -> "Chegada registrada. A coleta do percurso ficará pausada até marcar a saída."
                    "saida_unidade" -> "Saída registrada. A coleta do percurso foi retomada."
                    "finalizacao" -> if (online) "Rota finalizada e movida para o Histórico. As posições do percurso serão enviadas em blocos." else "Rota finalizada e movida para o Histórico. As posições ficaram salvas e serão enviadas em blocos quando houver internet."
                    else -> if (online) "Registro salvo no aparelho e enviado para sincronização com o painel." else "Registro salvo neste aparelho; será enviado quando houver internet."
                }
                postNotice(message)
                if (type == "finalizacao") {
                    selectedRouteId = null
                    showHistory = true
                }
            } catch (error: Exception) {
                postError(error, "Não foi possível registrar esta ação. Os dados locais foram preservados.")
            } finally { busy = false }
        }
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { permissions ->
        val action = pendingVisit
        pendingVisit = null
        val preciseLocationGranted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val anyLocationGranted = preciseLocationGranted || permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true ||
            context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (anyLocationGranted && (action?.type != "inicio" || preciseLocationGranted)) {
            action?.let { recordAction(it.routeId, it.type, it.pointId, null, null) }
        } else {
            postError(
                BackendException("LOCATION_PERMISSION_REQUIRED", 403, "Permita a localização para registrar a visita."),
                if (action?.type == "inicio") "Para iniciar a rota e gravar o trajeto, permita o acesso à localização precisa do celular."
                else "Para registrar essa marcação, permita o acesso à localização do celular.",
            )
        }
    }

    fun handleRecord(type: String, pointId: String?, note: String?, category: String?) {
        val routeId = activeRoute?.id ?: return
        val actionPointId = if (type == "inicio" && (activeRoute.subrouteId != null || activeRoute.parentCode != null)) points.firstOrNull()?.id else pointId
        if (type == "inicio" && (activeRoute.subrouteId != null || activeRoute.parentCode != null) && actionPointId.isNullOrBlank()) {
            postError(BackendException("ROUTE_ORIGIN_POINT_MISSING", 409, "A sub-rota não tem ponto de saída."), "Sincronize as rotas antes de iniciar esta sub-rota.")
            return
        }
        val needsLocation = type in setOf("inicio", "finalizacao", "chegada_unidade", "saida_unidade")
        if (!needsLocation) {
            recordAction(routeId, type, actionPointId, note, category)
            return
        }

        if (type in setOf("chegada_unidade", "saida_unidade") && pointId.isNullOrBlank()) {
            postError(BackendException("EVENT_POINT_REQUIRED", 400, "Selecione uma unidade."), "Selecione uma unidade antes de registrar.")
            return
        }

        val hasFine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasAnyLocation = hasFine || hasCoarse
        val needsPrecise = type == "inicio"
        if (!hasAnyLocation || (needsPrecise && !hasFine)) {
            pendingVisit = PendingVisitAction(routeId, type, actionPointId.orEmpty())
            val requested = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            if (needsPrecise && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) requested += Manifest.permission.POST_NOTIFICATIONS
            locationPermissionLauncher.launch(requested.toTypedArray())
            return
        }

        if (needsPrecise && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            pendingVisit = PendingVisitAction(routeId, type, actionPointId.orEmpty())
            locationPermissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            return
        }

        recordAction(routeId, type, actionPointId, note, category)
    }

    LaunchedEffect(session?.userId, online) {
        if (session != null) {
            SyncScheduler.start(context)
            if (online) {
                try {
                    graph.repository.syncNow()
                } catch (error: Exception) {
                    if (error is BackendException &&
                        (error.statusCode == 401 || error.diagnosticCode == "MOBILE_COLLABORATOR_NOT_LINKED")
                    ) {
                        graph.repository.signOut()
                        session = null
                        selectedRouteId = null
                        showHistory = false
                        postError(error, "Seu acesso móvel não está liberado. Peça ao administrador para conferir o vínculo.")
                    } else {
                        postError(error, "Não foi possível sincronizar agora. Seus dados locais foram mantidos.")
                    }
                }
            }
        }
    }

    LaunchedEffect(session?.userId) {
        val currentUserId = session?.userId ?: return@LaunchedEffect
        val activeTracking = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            graph.database.routeTrackingDao().getActive(currentUserId)
        }
        if (activeTracking?.state == "COLETANDO") {
            LocationTrackingService.resume(context, activeTracking.routeId)
        }
    }

    MaterialTheme {
        cancellationTarget?.let { target ->
            AlertDialog(
                onDismissRequest = { if (!busy) { cancellationTarget = null; cancellationPassword = ""; cancellationReason = "" } },
                title = { Text("Cancelar execução de hoje?") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Somente a execução de hoje de ${target.subrouteName ?: target.name} será encerrada. As próximas datas permanecem programadas. Uma ocorrência será enviada ao painel administrativo.")
                        if (!online) Text("Conecte-se à internet para validar sua senha e confirmar o cancelamento.", color = MaterialTheme.colorScheme.error)
                        OutlinedTextField(
                            value = cancellationReason,
                            onValueChange = { cancellationReason = it.take(300) },
                            label = { Text("Motivo do cancelamento") },
                            placeholder = { Text("Ex.: atraso operacional, imprevisto") },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 2,
                            enabled = !busy,
                        )
                        OutlinedTextField(
                            value = cancellationPassword,
                            onValueChange = { cancellationPassword = it },
                            label = { Text("Confirme sua senha de acesso") },
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !busy,
                        )
                    }
                },
                confirmButton = {
                    Button(
                        enabled = online && !busy && cancellationPassword.isNotBlank() && cancellationReason.trim().length >= 5,
                        onClick = {
                            busy = true
                            scope.launch {
                                try {
                                    graph.repository.cancelTodaySubroute(target.id, cancellationPassword, cancellationReason.trim())
                                    cancellationTarget = null
                                    cancellationPassword = ""
                                    cancellationReason = ""
                                    postNotice("Execução de hoje cancelada. Ocorrência registrada no painel administrativo. As próximas execuções permanecem ativas.")
                                } catch (error: Exception) {
                                    postError(error, "Não foi possível cancelar. A sub-rota continua atribuída.")
                                } finally {
                                    cancellationPassword = ""
                                    busy = false
                                }
                            }
                        },
                    ) { Text(if (busy) "Confirmando…" else "Confirmar cancelamento") }
                },
                dismissButton = {
                    TextButton(enabled = !busy, onClick = {
                        cancellationTarget = null
                        cancellationPassword = ""
                        cancellationReason = ""
                    }) { Text("Voltar") }
                },
            )
        }
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            when {
                session == null -> LoginScreen(
                    apiConfigured = graph.api.isConfigured,
                    online = online,
                    busy = busy,
                    notice = notice,
                    noticeIsError = noticeIsError,
                    supportCode = supportCode,
                    mfaPending = mfaPrompt != null,
                    onClearNotice = { clearNotice() },
                    onLogin = { matricula, password ->
                        busy = true
                        clearNotice()
                        scope.launch {
                            try {
                                when (val outcome = graph.repository.login(matricula, password)) {
                                    is LoginOutcome.SignedIn -> {
                                        session = outcome.session
                                        postNotice("Conta autenticada. Carregando rotas atribuídas…")
                                    }
                                    is LoginOutcome.RequiresTotp -> {
                                        mfaPrompt = outcome.prompt
                                        postNotice("Digite o código atual do autenticador.")
                                    }
                                }
                            } catch (error: Exception) {
                                postError(error, "Não foi possível entrar. Confira sua conexão e tente novamente.")
                            } finally { busy = false }
                        }
                    },
                    onVerifyMfa = { code ->
                        val prompt = mfaPrompt
                        if (prompt != null) {
                            busy = true
                            scope.launch {
                                try {
                                    session = graph.repository.verifyMfa(prompt, code)
                                    mfaPrompt = null
                                    postNotice("Verificação concluída. Carregando rotas atribuídas…")
                                } catch (error: Exception) {
                                    postError(error, "Não foi possível confirmar o código. Confira o autenticador e tente novamente.")
                                } finally { busy = false }
                            }
                        }
                    },
                )
                activeRoute == null -> RouteListScreen(
                    collaboratorName = collaborator?.name,
                    routes = routes,
                    showHistory = showHistory,
                    outbox = outbox,
                    pendingTrackPointCount = pendingTrackPointCount,
                    changes = changes,
                    online = online,
                    busy = busy,
                    notice = notice,
                    noticeIsError = noticeIsError,
                    supportCode = supportCode,
                    onSync = {
                        busy = true
                        scope.launch {
                            try {
                                val report = graph.repository.syncNow()
                                postNotice("Sincronização concluída: ${report.confirmed} confirmado(s), ${report.rejected} rejeitado(s), ${report.routeCount} rota(s).")
                            } catch (error: Exception) {
                                postError(error, "Não foi possível confirmar a sincronização. Os dados locais foram mantidos.")
                            } finally { busy = false }
                        }
                    },
                    onOpen = { selectedRouteId = it.id },
                    onCancel = { route ->
                        cancellationTarget = route
                        cancellationPassword = ""
                        cancellationReason = ""
                    },
                    onToggleHistory = { showHistory = it },
                    onSignOut = {
                        scope.launch {
                            try {
                                graph.repository.signOut()
                                session = null
                                showHistory = false
                                postNotice("Sessão encerrada; os registros locais continuam separados por conta.")
                            } catch (error: Exception) {
                                postError(error, "Não foi possível encerrar a sessão agora.")
                            }
                        }
                    },
                )
                else -> RouteDetailScreen(
                    route = activeRoute,
                    points = points,
                    tracking = tracking,
                    trackPoints = trackPoints,
                    changes = changes.filter { it.routeId == activeRoute.id },
                    events = outbox.filter { it.routeId == activeRoute.id },
                    online = online,
                    busy = busy,
                    notice = notice,
                    noticeIsError = noticeIsError,
                    supportCode = supportCode,
                    onBack = { selectedRouteId = null },
                    onRecord = ::handleRecord,
                    onRespondChange = { change, accept ->
                        busy = true
                        scope.launch {
                            try {
                                graph.repository.respondToChange(change.id, accept)
                                postNotice("Resposta confirmada pelo servidor.")
                            } catch (error: Exception) {
                                postError(error, "A resposta não foi confirmada. Tente novamente quando houver conexão.")
                            } finally { busy = false }
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun LoginScreen(
    apiConfigured: Boolean,
    online: Boolean,
    busy: Boolean,
    notice: String,
    noticeIsError: Boolean,
    supportCode: String?,
    mfaPending: Boolean,
    onLogin: (String, String) -> Unit,
    onVerifyMfa: (String) -> Unit,
    onClearNotice: () -> Unit,
) {
    var matricula by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var showPasswordHelp by remember { mutableStateOf(false) }

    if (showPasswordHelp) {
        AlertDialog(
            onDismissRequest = { showPasswordHelp = false },
            title = { Text("Como redefinir a senha") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("O acesso por matrícula não usa redefinição por e-mail neste aplicativo.")
                    Text("Peça ao administrador para abrir Acessos → Colaboradores do transporte e gerar ou repor o acesso da sua matrícula.")
                    Text("O administrador deve compartilhar a senha provisória por um canal seguro. Depois, volte aqui e entre com ela.")
                }
            },
            confirmButton = {
                TextButton(onClick = { showPasswordHelp = false }) { Text("Entendi") }
            },
        )
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Rota em Sintonia", style = MaterialTheme.typography.headlineMedium)
        Text("Acesso operacional", style = MaterialTheme.typography.titleMedium)
        Text(
            "Use a matrícula cadastrada. Somente colaboradores ativos podem acessar.",
            style = MaterialTheme.typography.bodyMedium,
        )
        Spacer(Modifier.height(20.dp))

        if (!apiConfigured) {
            FeedbackMessage(
                text = "Este aplicativo não está conectado ao serviço. Peça ao administrador uma versão atualizada.",
                isError = true,
                supportCode = null,
            )
            Spacer(Modifier.height(12.dp))
        } else {
            Text(
                if (online) "Conexão de internet disponível."
                else "Sem internet. Conecte o aparelho para entrar pela primeira vez.",
                color = if (online) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            Spacer(Modifier.height(12.dp))
        }

        if (mfaPending) {
            OutlinedTextField(
                value = code,
                onValueChange = {
                    code = it.filter(Char::isDigit).take(8)
                    if (noticeIsError) onClearNotice()
                },
                label = { Text("Código do autenticador") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
            Spacer(Modifier.height(12.dp))
            Button(onClick = { onVerifyMfa(code) }, enabled = code.length >= 6 && !busy && online) {
                Text(if (busy) "Verificando…" else if (!online) "Conecte-se para continuar" else "Confirmar código")
            }
        } else {
            OutlinedTextField(
                value = matricula,
                onValueChange = {
                    matricula = it
                    if (noticeIsError) onClearNotice()
                },
                label = { Text("Matrícula") },
                placeholder = { Text("OP-1000") },
                supportingText = { Text("Exemplo: OP-1000") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = password,
                onValueChange = {
                    password = it
                    if (noticeIsError) onClearNotice()
                },
                label = { Text("Senha") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
                visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                trailingIcon = {
                    TextButton(
                        onClick = { passwordVisible = !passwordVisible },
                        enabled = !busy,
                    ) {
                        Text(if (passwordVisible) "Ocultar" else "Mostrar")
                    }
                },
            )
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { onLogin(matricula.trim(), password) },
                enabled = matricula.isNotBlank() && password.isNotBlank() && !busy && apiConfigured && online,
            ) {
                Text(
                    when {
                        busy -> "Entrando…"
                        !online -> "Conecte-se para entrar"
                        else -> "Entrar"
                    },
                )
            }
            TextButton(
                onClick = { showPasswordHelp = true },
                enabled = !busy,
            ) {
                Text("Esqueci minha senha")
            }
        }

        if (notice.isNotBlank()) {
            Spacer(Modifier.height(16.dp))
            FeedbackMessage(notice, noticeIsError, supportCode)
        }
    }
}

@Composable
private fun FeedbackMessage(
    text: String,
    isError: Boolean,
    supportCode: String?,
) {
    if (text.isBlank()) return
    var showSupportDetails by remember(text, supportCode) { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth()) {
        Text(
            text = text,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        if (isError && !supportCode.isNullOrBlank()) {
            TextButton(onClick = { showSupportDetails = true }) {
                Text("Detalhes para suporte")
            }
        }
    }

    if (showSupportDetails && !supportCode.isNullOrBlank()) {
        AlertDialog(
            onDismissRequest = { showSupportDetails = false },
            title = { Text("Informação para suporte") },
            text = {
                Text("Código: $supportCode\nInforme esse código ao administrador. Não compartilhe sua senha.")
            },
            confirmButton = {
                TextButton(onClick = { showSupportDetails = false }) { Text("Fechar") }
            },
        )
    }
}

@Composable
private fun RouteListScreen(
    collaboratorName: String?,
    routes: List<RouteEntity>,
    showHistory: Boolean,
    outbox: List<br.com.lacmar.rotaemsintonia.data.OutboxEventEntity>,
    pendingTrackPointCount: Int,
    changes: List<ChangeEntity>,
    online: Boolean,
    busy: Boolean,
    notice: String,
    noticeIsError: Boolean,
    supportCode: String?,
    onSync: () -> Unit,
    onOpen: (RouteEntity) -> Unit,
    onCancel: (RouteEntity) -> Unit,
    onToggleHistory: (Boolean) -> Unit,
    onSignOut: () -> Unit,
) {
    val today = LocalDate.now(routeZone)
    val activeRoutes = routes.filter { route ->
        route.status in setOf("atribuida", "em_andamento") &&
            (scheduledLocalDate(route.scheduledAt) == today || route.status == "em_andamento")
    }
    val subroutesToday = activeRoutes.filter { it.subrouteId != null || it.parentCode != null }
        .sortedWith(compareBy<RouteEntity>({ if (it.status == "em_andamento") 0 else 1 }, { it.scheduledAt.orEmpty() }, { it.id }))
    val firstAvailableSubroute = subroutesToday.firstOrNull()
    val otherRoutesToday = activeRoutes.filter { it.subrouteId == null && it.parentCode == null }
    val finishedRoutes = routes.filter { it.status == "finalizada" || it.status == "incompleta" }
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("Olá${collaboratorName?.let { ", $it" }.orEmpty()}", style = MaterialTheme.typography.headlineSmall)
        Text(if (online) "Conectado · dados sincronizam pela internet" else "Offline · última cópia local")
        Text("Na fila: ${outbox.count { it.state == "PENDENTE" || it.state == "ENVIADO" } + pendingTrackPointCount} · Rejeitados: ${outbox.count { it.state == "REJEITADO" }} · Alterações: ${changes.size}")
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = onSync, enabled = online && !busy) { Text(if (busy) "Sincronizando…" else "Sincronizar agora") }
            OutlinedButton(onClick = onSignOut, enabled = !busy) { Text("Sair") }
        }
        if (notice.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            FeedbackMessage(notice, noticeIsError, supportCode)
        }
        Spacer(Modifier.height(12.dp))
        Text(if (showHistory) "Histórico de rotas" else "Rotas atribuídas", style = MaterialTheme.typography.titleMedium)
        if (showHistory && finishedRoutes.isEmpty()) {
            Column(Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp)) {
                Text("Rotas finalizadas: 0")
                Text("Nenhuma rota finalizada neste aparelho.")
            }
        } else if (!showHistory && activeRoutes.isEmpty()) {
            Text(
                if (online) "Nenhuma rota atribuída à conta." else "Sem rotas locais. Conecte-se para buscar as atribuições.",
                modifier = Modifier.weight(1f).padding(top = 12.dp),
            )
        } else {
            if (showHistory) {
                Column(Modifier.weight(1f).fillMaxWidth()) {
                    Text("Execuções concluídas e canceladas: ${finishedRoutes.size}", style = MaterialTheme.typography.bodyMedium)
                    LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(finishedRoutes, key = { it.id }) { route ->
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    Text(route.code, style = MaterialTheme.typography.titleMedium)
                                    Text(route.name)
                                    Text(if (route.status == "incompleta") "Cancelada / não realizada" else "Finalizada", color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            } else {
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (subroutesToday.isNotEmpty()) {
                        item {
                            Text("Sub-rotas de hoje · ${today.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))}", style = MaterialTheme.typography.titleSmall)
                            Text("Em ordem de saída. Conclua ou cancele a anterior para liberar a próxima.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        }
                        items(subroutesToday, key = { it.id }) { route ->
                            val isAvailable = route.id == firstAvailableSubroute?.id
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text("${route.parentCode ?: route.code} · ${route.subrouteName ?: route.name}", style = MaterialTheme.typography.titleSmall)
                                            route.scheduledAt?.let { Text("Saída prevista ${formatRouteTime(it)}", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                                            route.parentName?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                                            Text(if (isAvailable) "Liberada" else "Aguardando conclusão da anterior", color = if (isAvailable) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        if (route.status == "atribuida" && scheduledLocalDate(route.scheduledAt) == today) {
                                            IconButton(
                                                onClick = { onCancel(route) },
                                                enabled = !busy && online,
                                            ) {
                                                Icon(Icons.Filled.Close, contentDescription = "Cancelar sub-rota de hoje", tint = Color(0xFFCE2525))
                                            }
                                        }
                                    }
                                    Button(onClick = { onOpen(route) }, enabled = isAvailable && !busy) {
                                        Text(if (route.status == "em_andamento") "Continuar sub-rota" else "Abrir sub-rota")
                                    }
                                }
                            }
                        }
                    }
                    if (otherRoutesToday.isNotEmpty()) {
                        item { Text("Outras rotas atribuídas para hoje", style = MaterialTheme.typography.titleSmall) }
                        items(otherRoutesToday, key = { it.id }) { route ->
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    Text(route.code, style = MaterialTheme.typography.titleMedium)
                                    Text(route.name)
                                    route.scheduledAt?.let { Text("Programada para ${formatRouteDate(it)}") }
                                    Button(onClick = { onOpen(route) }, enabled = !busy) { Text("Abrir rota") }
                                }
                            }
                        }
                    }
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedButton(
                onClick = { onToggleHistory(!showHistory) },
                modifier = Modifier.size(54.dp),
                shape = RoundedCornerShape(10.dp),
                contentPadding = PaddingValues(0.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Description,
                    contentDescription = if (showHistory) "Voltar às rotas" else "Histórico de rotas",
                )
            }
            Spacer(Modifier.width(8.dp))
            Text(if (showHistory) "Histórico · toque para voltar às rotas" else "Histórico")
        }
    }
}

@Composable
private fun RouteDetailScreen(
    route: RouteEntity,
    points: List<br.com.lacmar.rotaemsintonia.data.PointEntity>,
    tracking: RouteTrackingEntity?,
    trackPoints: List<RouteTrackPointEntity>,
    changes: List<ChangeEntity>,
    events: List<br.com.lacmar.rotaemsintonia.data.OutboxEventEntity>,
    online: Boolean,
    busy: Boolean,
    notice: String,
    noticeIsError: Boolean,
    supportCode: String?,
    onBack: () -> Unit,
    onRecord: (String, String?, String?, String?) -> Unit,
    onRespondChange: (ChangeEntity, Boolean) -> Unit,
) {
    var occurrence by remember(route.id) { mutableStateOf("") }
    val recordedEvents = events.filter { it.state != "REJEITADO" }
    val isSubrouteExecution = route.subrouteId != null || route.parentCode != null
    val originPointId = points.firstOrNull()?.id
    val destinationPointId = points.lastOrNull()?.id
    val routeStarted = recordedEvents.any { it.type == "inicio" }
    val startedAtOrigin = isSubrouteExecution && routeStarted
    val arrivedPointIds = recordedEvents.filter { it.type == "chegada_unidade" }.mapNotNull { it.pointId }.toSet()
    val departedPointIds = recordedEvents.filter { it.type == "saida_unidade" }.mapNotNull { it.pointId }.toSet() +
        (if (startedAtOrigin) setOfNotNull(originPointId) else emptySet())
    val currentPoint = points.firstOrNull { point ->
        if (!isSubrouteExecution) point.id !in departedPointIds
        else when (point.id) {
            originPointId -> !startedAtOrigin
            destinationPointId -> point.id !in arrivedPointIds
            else -> point.id !in departedPointIds
        }
    }
    val allUnitsCompleted = if (isSubrouteExecution && points.size >= 2) {
        startedAtOrigin && destinationPointId != null && destinationPointId in arrivedPointIds &&
            points.drop(1).dropLast(1).all { it.id in departedPointIds }
    } else {
        points.isNotEmpty() && points.all { it.id in departedPointIds }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        OutlinedButton(onClick = onBack) { Text("Voltar às rotas") }
        Spacer(Modifier.height(8.dp))
        Text(route.code, style = MaterialTheme.typography.headlineSmall)
        Text(route.name)
        route.parentName?.let { Text("Rota principal: $it", style = MaterialTheme.typography.bodyMedium) }
        route.scheduledAt?.let { Text("Programada para ${formatRouteDate(it)}") }
        Text("Status local: ${route.status} · versão ${route.version}")
        Text(if (online) "Online" else "Offline · registros ficam neste aparelho")
        if (route.status == "em_andamento") {
            when (tracking?.state) {
                "COLETANDO" -> Text("Percurso sendo coletado a cada 10 segundos · ${trackPoints.size} posições guardadas neste aparelho.")
                "PAUSADA" -> Text("Coleta pausada na unidade. Ela será retomada ao marcar a saída.")
                "EXPIRADA" -> Text("Coleta encerrada: a rota ultrapassou o limite de 8 horas.")
                else -> Text("A coleta do percurso não está ativa. Confira a permissão de localização precisa.")
            }
        }
        if (route.status == "finalizada") {
            when (tracking?.state) {
                "CONCLUIDA" -> Text("Rota finalizada. O RT e o nome foram guardados na aba Histórico; a análise do percurso fica no sistema administrativo após sincronização.")
                "EXPIRADA" -> Text("O percurso não foi gerado porque a rota ultrapassou 8 horas. Os registros já coletados permanecem salvos para sincronização.")
                else -> Text("Não há um percurso GPS concluído para esta rota.")
            }
            if (trackPoints.any { it.state == "PENDENTE" || it.state == "ENVIADO" }) {
                Text("${trackPoints.count { it.state == "PENDENTE" || it.state == "ENVIADO" }} posições aguardam sincronização em blocos.")
            }
        }
        Spacer(Modifier.height(12.dp))
        if (route.status == "atribuida") {
            Button(onClick = { onRecord("inicio", null, null, null) }, enabled = !busy) { Text("Iniciar rota") }
        }
        if (route.status == "em_andamento") {
            Text("Visitas às unidades", style = MaterialTheme.typography.titleMedium)
            Text(if (isSubrouteExecution) "A saída da primeira unidade foi registrada ao iniciar. Nas paradas intermediárias, marque chegada e saída; no destino final, marque somente a chegada." else "Em cada unidade, use o botão para marcar a chegada e depois a saída. Cada marcação registra horário e localização.")
            points.forEach { point ->
                val hasArrival = recordedEvents.any { it.type == "chegada_unidade" && it.pointId == point.id }
                val isOrigin = isSubrouteExecution && point.id == originPointId
                val isDestination = isSubrouteExecution && point.id == destinationPointId
                val hasDeparture = point.id in departedPointIds
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("${point.position}. ${point.name}", style = MaterialTheme.typography.titleSmall)
                        if (point.address.isNotBlank()) Text(point.address)
                        val expectedTimes = buildList {
                            point.arrivalTime?.let { add("chegada ${it.take(5)}") }
                            point.departureTime?.let { add("saída ${it.take(5)}") }
                        }
                        if (expectedTimes.isNotEmpty()) Text("Horário previsto: ${expectedTimes.joinToString(" · ")}", style = MaterialTheme.typography.bodySmall)
                        Text(
                            when {
                                isOrigin && startedAtOrigin -> "Saída registrada ao iniciar a rota"
                                isDestination && hasArrival -> "Chegada ao destino registrada"
                                isDestination -> "Aguardando chegada ao destino"
                                isSubrouteExecution && hasDeparture -> "Chegada e saída registradas"
                                hasDeparture -> "Chegada e saída registradas"
                                hasArrival -> "Chegada registrada · falta marcar a saída"
                                else -> "Aguardando chegada"
                            },
                            color = if (hasDeparture) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (currentPoint?.id == point.id && !hasDeparture && !isOrigin) {
                            Button(
                                onClick = { onRecord(if (!isDestination && hasArrival) "saida_unidade" else "chegada_unidade", point.id, null, null) },
                                enabled = !busy,
                            ) {
                                Text(if (!isDestination && hasArrival) "Marcar saída" else "Marcar chegada")
                            }
                        }
                    }
                }
            }
            if (!allUnitsCompleted) {
                Text(
                    if (isSubrouteExecution) "Para finalizar, confirme as paradas intermediárias e marque a chegada ao destino." else "Para finalizar a rota, registre chegada e saída em todas as unidades.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = occurrence,
                onValueChange = { occurrence = it.take(1000) },
                label = { Text("Descrever ocorrência") },
                modifier = Modifier.fillMaxWidth(),
                minLines = 2,
                enabled = !busy,
            )
            Button(
                onClick = { onRecord("ocorrencia", null, occurrence.trim(), "Ocorrência"); occurrence = "" },
                enabled = occurrence.isNotBlank() && !busy,
            ) { Text("Registrar ocorrência") }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { onRecord("finalizacao", null, null, null) }, enabled = !busy && allUnitsCompleted) { Text("Finalizar rota") }
        }
        if (changes.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            Text("Alterações aguardando resposta", style = MaterialTheme.typography.titleMedium)
            changes.forEach { change ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(change.description)
                        Text(if (change.expiresAt.isNullOrBlank()) "Sem prazo informado" else "Prazo: ${change.expiresAt}")
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onRespondChange(change, true) }, enabled = online && !busy) { Text("Aceitar") }
                            OutlinedButton(onClick = { onRespondChange(change, false) }, enabled = online && !busy) { Text("Recusar") }
                        }
                    }
                }
            }
        }
        if (events.isNotEmpty()) {
            Spacer(Modifier.height(16.dp))
            Text("Registros deste aparelho", style = MaterialTheme.typography.titleMedium)
            events.sortedByDescending { it.occurredAt }.take(20).forEach { event ->
                Text("${eventTypeLabel(event.type)} · ${eventStateLabel(event.state)}${event.rejectionReason?.let { " · ${eventRejectionLabel(it)}" }.orEmpty()}")
            }
        }
        if (notice.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            FeedbackMessage(notice, noticeIsError, supportCode)
        }
    }
}

private fun eventTypeLabel(type: String): String = when (type) {
    "inicio" -> "Início da rota"
    "chegada_unidade" -> "Chegada à unidade"
    "saida_unidade" -> "Saída da unidade"
    "marcador" -> "Marcador"
    "ocorrencia" -> "Ocorrência"
    "finalizacao" -> "Finalização"
    else -> "Registro"
}

private fun eventStateLabel(state: String): String = when (state) {
    "PENDENTE" -> "Aguardando envio"
    "ENVIADO" -> "Enviado"
    "CONFIRMADO" -> "Confirmado"
    "REJEITADO" -> "Rejeitado"
    else -> state
}

private fun eventRejectionLabel(reason: String): String = when (reason) {
    "saida_unidade_pendente" -> "marque a saída antes de registrar outra chegada"
    "chegada_fora_de_sequencia" -> "a chegada precisa seguir a ordem das unidades"
    "saida_sem_chegada" -> "não há chegada registrada para esta unidade"
    "saida_unidade_divergente" -> "a saída deve ser marcada na unidade da chegada"
    "data_antes_da_chegada" -> "o horário da saída veio antes da chegada"
    "localizacao_obrigatoria" -> "a localização da marcação não foi recebida"
    "localizacao_invalida" -> "a localização recebida está fora do padrão"
    "fora_da_area", "gps_impreciso", "ponto_sem_coordenadas" -> br.com.lacmar.rotaemsintonia.data.geofenceMessage(reason)
    "data_antes_do_inicio" -> "o registro veio antes do início da rota"
    "data_antes_do_ultimo_evento" -> "a finalização veio antes de outro registro"
    "limite_rastreamento" -> "a posição ultrapassa as oito horas de rastreamento"
    "data_apos_finalizacao" -> "a posição foi coletada após o fim da rota"
    "unidades_pendentes" -> "registre a chegada e a saída de todas as unidades"
    "rota_nao_atribuida" -> "a rota não está mais atribuída a esta conta"
    "rota_encerrada" -> "a rota já foi encerrada"
    "rota_nao_iniciada" -> "inicie a rota antes de registrar a visita"
    "ponto_inexistente" -> "a unidade já foi alterada; sincronize a rota"
    "data_futura" -> "o horário do aparelho está adiantado"
    else -> "o servidor recusou o registro; sincronize e peça ajuda ao administrador"
}

private fun Throwable.toFriendlyMessage(fallback: String): String {
    val backendError = this as? BackendException ?: return fallback
    val code = backendError.diagnosticCode

    return when {
        code in setOf("fora_da_area", "gps_impreciso", "ponto_sem_coordenadas", "localizacao_invalida", "localizacao_obrigatoria") -> br.com.lacmar.rotaemsintonia.data.geofenceMessage(code)
        code == "AUTH_MATRICULA_FORMATO_INVALIDO" ->
            "Confira a matrícula. Use OP seguido de hífen e quatro números, por exemplo OP-1000."
        code == "AUTH_SENHA_VAZIA" ->
            "Digite sua senha para continuar."
        code == "AUTH_LOGIN_INVALID_CREDENTIALS" || code == "AUTH_LOGIN_HTTP_400" ->
            "Matrícula ou senha não conferem. Confira os dados; se continuarem corretos, peça ao administrador para gerar ou repor seu acesso em Acessos."
        code == "MOBILE_COLLABORATOR_NOT_LINKED" ->
            "Seu acesso ainda não está vinculado a um colaborador ativo. Peça ao administrador para conferir seu cadastro em Acessos."
        code == "AUTH_MFA_VERIFY_HTTP_400" ->
            "O código não foi aceito ou expirou. Confira o autenticador e tente com o código mais recente."
        code.contains("_NETWORK_") ->
            "Não foi possível conectar ao servidor. Confira a internet e tente novamente."
        backendError.statusCode == 429 || code.endsWith("_HTTP_429") ->
            "Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente."
        backendError.statusCode == 401 || code.startsWith("AUTH_SESSION") ->
            "Sua sessão expirou. Entre novamente para continuar."
        code == "LOCATION_PERMISSION_REQUIRED" ->
            "Permita o acesso à localização do celular para marcar chegada e saída."
        code == "LOCATION_PROVIDER_DISABLED" ->
            "Ative a localização do celular e tente novamente."
        code == "LOCATION_PROVIDER_UNAVAILABLE" || code == "LOCATION_FIX_UNAVAILABLE" || code == "LOCATION_FIX_TIMEOUT" ->
            "Não foi possível obter a posição. Confira o GPS ou vá para um local aberto e tente novamente."
        code == "LOCATION_FIX_STALE" || code == "LOCATION_FIX_INVALID" ->
            "A posição recebida não está atualizada ou precisa. Tente novamente."
        backendError.statusCode == 403 ->
            "Este acesso ainda não está liberado. Peça ao administrador para conferir a matrícula e o vínculo no painel."
        backendError.statusCode >= 500 ->
            "O serviço está indisponível no momento. Tente novamente em alguns minutos."
        code.startsWith("CONFIG_") ->
            "Este aplicativo não conseguiu conectar ao serviço. Peça ao administrador uma versão atualizada."
        code == "EVENT_NOTE_REQUIRED" ->
            "Descreva a ocorrência antes de registrar."
        code == "EVENT_POINT_REQUIRED" ->
            "Selecione uma unidade antes de registrar."
        code == "ROUTE_UNITS_NOT_COMPLETE" ->
            "Registre chegada e saída em todas as unidades antes de finalizar a rota."
        code == "ROUTE_NOT_FOUND_LOCAL" ->
            "Esta rota não está disponível no aparelho. Sincronize as rotas e tente novamente."
        code == "ROUTE_ACTION_STATE_INVALID" ->
            "Esta ação não está disponível no estado atual da rota. Sincronize e tente novamente."
        code.startsWith("SYNC_") ->
            "Não foi possível concluir a sincronização. Os registros locais foram mantidos; tente novamente."
        else -> fallback
    }
}

@Composable
private fun rememberOnline(): Boolean {
    val context = LocalContext.current
    val manager = remember { context.getSystemService(ConnectivityManager::class.java) }
    val initial = remember {
        val network = manager.activeNetwork
        val capabilities = network?.let(manager::getNetworkCapabilities)
        capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    }
    val online by produceState(initialValue = initial, manager) {
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { value = true }
            override fun onLost(network: Network) {
                val active = manager.activeNetwork
                value = active?.let(manager::getNetworkCapabilities)
                    ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
            }
        }
        manager.registerDefaultNetworkCallback(callback)
        awaitDispose { runCatching { manager.unregisterNetworkCallback(callback) } }
    }
    return online
}

