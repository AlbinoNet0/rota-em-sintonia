package br.com.lacmar.rotaemsintonia.ui

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import br.com.lacmar.rotaemsintonia.RotaApplication
import br.com.lacmar.rotaemsintonia.data.BackendException
import br.com.lacmar.rotaemsintonia.data.ChangeEntity
import br.com.lacmar.rotaemsintonia.data.LoginOutcome
import br.com.lacmar.rotaemsintonia.data.MfaPrompt
import br.com.lacmar.rotaemsintonia.data.RouteEntity
import br.com.lacmar.rotaemsintonia.sync.SyncScheduler
import kotlinx.coroutines.launch

@Composable
fun RotaApp() {
    val context = LocalContext.current
    val graph = (context.applicationContext as RotaApplication).graph
    val scope = rememberCoroutineScope()
    var session by remember { mutableStateOf(graph.sessionStore.read()) }
    var mfaPrompt by remember { mutableStateOf<MfaPrompt?>(null) }
    var selectedRouteId by remember { mutableStateOf<String?>(null) }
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
                        postError(error, "Seu acesso móvel não está liberado. Peça ao administrador para conferir o vínculo.")
                    } else {
                        postError(error, "Não foi possível sincronizar agora. Seus dados locais foram mantidos.")
                    }
                }
            }
        }
    }

    MaterialTheme {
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
                    outbox = outbox,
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
                    onSignOut = {
                        scope.launch {
                            graph.repository.signOut()
                            session = null
                            postNotice("Sessão encerrada; os registros locais continuam separados por conta.")
                        }
                    },
                )
                else -> RouteDetailScreen(
                    route = activeRoute,
                    points = points,
                    changes = changes.filter { it.routeId == activeRoute.id },
                    events = outbox.filter { it.routeId == activeRoute.id },
                    online = online,
                    busy = busy,
                    notice = notice,
                    noticeIsError = noticeIsError,
                    supportCode = supportCode,
                    onBack = { selectedRouteId = null },
                    onRecord = { type, pointId, note, category ->
                        busy = true
                        scope.launch {
                            try {
                                graph.repository.recordEvent(activeRoute.id, type, pointId, note, category)
                                postNotice(if (online) "Registro enviado; aguardando confirmação do servidor."
                                    else "Registro guardado neste aparelho; será enviado quando houver internet.")
                            } catch (error: Exception) {
                                postError(error, "Não foi possível registrar esta ação. Os dados locais foram preservados.")
                            } finally { busy = false }
                        }
                    },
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
    outbox: List<br.com.lacmar.rotaemsintonia.data.OutboxEventEntity>,
    changes: List<ChangeEntity>,
    online: Boolean,
    busy: Boolean,
    notice: String,
    noticeIsError: Boolean,
    supportCode: String?,
    onSync: () -> Unit,
    onOpen: (RouteEntity) -> Unit,
    onSignOut: () -> Unit,
) {
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("Olá${collaboratorName?.let { ", $it" }.orEmpty()}", style = MaterialTheme.typography.headlineSmall)
        Text(if (online) "Conectado · dados sincronizam pela internet" else "Offline · última cópia local")
        Text("Na fila: ${outbox.count { it.state == "PENDENTE" || it.state == "ENVIADO" }} · Rejeitados: ${outbox.count { it.state == "REJEITADO" }} · Alterações: ${changes.size}")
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
        if (routes.isEmpty()) {
            Text(if (online) "Nenhuma rota atribuída à conta." else "Sem rotas locais. Conecte-se para buscar as atribuições.")
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(routes, key = { it.id }) { route ->
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(route.code, style = MaterialTheme.typography.titleMedium)
                            Text(route.name)
                            Text("Status: ${route.status} · versão ${route.version}")
                            route.vehiclePlate?.let { Text("Veículo: $it") }
                            Spacer(Modifier.height(8.dp))
                            Button(onClick = { onOpen(route) }) { Text("Abrir rota") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RouteDetailScreen(
    route: RouteEntity,
    points: List<br.com.lacmar.rotaemsintonia.data.PointEntity>,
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
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        OutlinedButton(onClick = onBack) { Text("Voltar às rotas") }
        Spacer(Modifier.height(8.dp))
        Text(route.code, style = MaterialTheme.typography.headlineSmall)
        Text(route.name)
        Text("Status local: ${route.status} · versão ${route.version}")
        Text(if (online) "Online" else "Offline · registros ficam neste aparelho")
        Spacer(Modifier.height(12.dp))
        if (route.status == "atribuida") {
            Button(onClick = { onRecord("inicio", null, null, null) }, enabled = !busy) { Text("Iniciar rota") }
        }
        if (route.status == "em_andamento") {
            Text("Pontos da rota", style = MaterialTheme.typography.titleMedium)
            points.forEach { point ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("${point.position}. ${point.name}", style = MaterialTheme.typography.titleSmall)
                        if (point.address.isNotBlank()) Text(point.address)
                        Button(onClick = { onRecord("marcador", point.id, null, null) }, enabled = !busy) {
                            Text("Registrar passagem")
                        }
                    }
                }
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
            OutlinedButton(onClick = { onRecord("finalizacao", null, null, null) }, enabled = !busy) { Text("Finalizar rota") }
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
                Text("${event.type} · ${event.state}${event.rejectionReason?.let { " · $it" }.orEmpty()}")
            }
        }
        if (notice.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            FeedbackMessage(notice, noticeIsError, supportCode)
        }
    }
}

private fun Throwable.toFriendlyMessage(fallback: String): String {
    val backendError = this as? BackendException ?: return fallback
    val code = backendError.diagnosticCode

    return when {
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
        backendError.statusCode == 403 ->
            "Este acesso ainda não está liberado. Peça ao administrador para conferir a matrícula e o vínculo no painel."
        backendError.statusCode >= 500 ->
            "O serviço está indisponível no momento. Tente novamente em alguns minutos."
        code.startsWith("CONFIG_") ->
            "Este aplicativo não conseguiu conectar ao serviço. Peça ao administrador uma versão atualizada."
        code == "EVENT_NOTE_REQUIRED" ->
            "Descreva a ocorrência antes de registrar."
        code == "EVENT_POINT_REQUIRED" ->
            "Selecione um ponto da rota antes de registrar a passagem."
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
