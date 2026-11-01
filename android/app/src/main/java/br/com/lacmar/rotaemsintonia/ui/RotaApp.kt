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
    val online = rememberOnline()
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
                        notice = error.message ?: "Acesso móvel não liberado."
                    } else {
                        notice = error.message ?: "A sincronização será tentada novamente."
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
                    busy = busy,
                    notice = notice,
                    mfaPending = mfaPrompt != null,
                    onLogin = { matricula, password ->
                        busy = true
                        notice = ""
                        scope.launch {
                            try {
                                when (val outcome = graph.repository.login(matricula, password)) {
                                    is LoginOutcome.SignedIn -> {
                                        session = outcome.session
                                        notice = "Conta autenticada. Carregando rotas atribuídas…"
                                    }
                                    is LoginOutcome.RequiresTotp -> {
                                        mfaPrompt = outcome.prompt
                                        notice = "Digite o código atual do autenticador."
                                    }
                                }
                            } catch (error: Exception) {
                                notice = error.message ?: "Não foi possível entrar."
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
                                    notice = "Verificação concluída. Carregando rotas atribuídas…"
                                } catch (error: Exception) {
                                    notice = error.message ?: "Código MFA inválido."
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
                    onSync = {
                        busy = true
                        scope.launch {
                            try {
                                val report = graph.repository.syncNow()
                                notice = "Sincronização concluída: ${report.confirmed} confirmado(s), ${report.rejected} rejeitado(s), ${report.routeCount} rota(s)."
                            } catch (error: Exception) {
                                notice = error.message ?: "Sem confirmação do servidor; os dados locais foram mantidos."
                            } finally { busy = false }
                        }
                    },
                    onOpen = { selectedRouteId = it.id },
                    onSignOut = {
                        scope.launch {
                            graph.repository.signOut()
                            session = null
                            notice = "Sessão encerrada; os registros locais continuam separados por conta."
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
                    onBack = { selectedRouteId = null },
                    onRecord = { type, pointId, note, category ->
                        busy = true
                        scope.launch {
                            try {
                                graph.repository.recordEvent(activeRoute.id, type, pointId, note, category)
                                notice = if (online) "Registro enviado; aguardando confirmação do servidor."
                                    else "Registro guardado neste aparelho; será enviado quando houver internet."
                            } catch (error: Exception) {
                                notice = error.message ?: "Não foi possível registrar esta ação."
                            } finally { busy = false }
                        }
                    },
                    onRespondChange = { change, accept ->
                        busy = true
                        scope.launch {
                            try {
                                graph.repository.respondToChange(change.id, accept)
                                notice = "Resposta confirmada pelo servidor."
                            } catch (error: Exception) {
                                notice = error.message ?: "A resposta não foi confirmada."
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
    busy: Boolean,
    notice: String,
    mfaPending: Boolean,
    onLogin: (String, String) -> Unit,
    onVerifyMfa: (String) -> Unit,
) {
    var matricula by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Rota em Sintonia", style = MaterialTheme.typography.headlineMedium)
        Text("Acesso operacional", style = MaterialTheme.typography.titleMedium)
        Text("Use a matrícula cadastrada. Somente colaboradores ativos podem acessar.", style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(20.dp))
        if (!apiConfigured) {
            Text("Backend não configurado. Defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no build.")
            Spacer(Modifier.height(12.dp))
        }
        if (mfaPending) {
            OutlinedTextField(code, { code = it.filter(Char::isDigit).take(8) }, label = { Text("Código do autenticador") }, modifier = Modifier.fillMaxWidth(), enabled = !busy)
            Spacer(Modifier.height(12.dp))
            Button(onClick = { onVerifyMfa(code) }, enabled = code.length >= 6 && !busy) {
                Text(if (busy) "Verificando…" else "Confirmar código")
            }
        } else {
            OutlinedTextField(matricula, { matricula = it }, label = { Text("Matrícula") }, modifier = Modifier.fillMaxWidth(), enabled = !busy)
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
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
            Button(onClick = { onLogin(matricula.trim(), password) }, enabled = matricula.isNotBlank() && password.isNotBlank() && !busy && apiConfigured) {
                Text(if (busy) "Entrando…" else "Entrar")
            }
        }
        if (notice.isNotBlank()) {
            Spacer(Modifier.height(16.dp))
            Text(notice, color = MaterialTheme.colorScheme.error)
        }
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
            Text(notice)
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
            Text(notice)
        }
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
