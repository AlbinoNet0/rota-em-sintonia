package br.com.lacmar.rotaemsintonia.data

import br.com.lacmar.rotaemsintonia.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.IOException
import java.net.ConnectException
import java.net.MalformedURLException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

class BackendException(
    val diagnosticCode: String,
    val statusCode: Int,
    message: String,
    val endpoint: String? = null,
    val serverCode: String? = null,
) : Exception("[$diagnosticCode] $message")

class SupabaseApi {
    val isConfigured: Boolean
        get() = BuildConfig.SUPABASE_URL.startsWith("https://") && BuildConfig.SUPABASE_PUBLISHABLE_KEY.isNotBlank()

    fun signIn(matricula: String, password: String): AuthSession {
        val normalizedMatricula = matricula.trim().uppercase(Locale.ROOT)
        if (!normalizedMatricula.matches(Regex("^OP-[1-9]\\d{3}$"))) {
            throw BackendException("AUTH_MATRICULA_FORMATO_INVALIDO", 400, "Use a matrícula completa no formato OP-WXYZ, com o primeiro dígito entre 1 e 9.")
        }
        if (password.isBlank()) throw BackendException("AUTH_SENHA_VAZIA", 400, "Informe a senha do colaborador.")
        val authEmail = "${normalizedMatricula.lowercase(Locale.ROOT)}@auth.rotaemsintonia.example.com"
        return parseSession(
            requestJson("auth/v1/token?grant_type=password", "POST", JSONObject().put("email", authEmail).put("password", password)),
            null,
        )
    }

    fun verifiedTotpFactor(session: AuthSession): String? {
        val user = requestJson("auth/v1/user", "GET", null, session.accessToken)
        val factors = user.optJSONArray("factors") ?: JSONArray()
        for (i in 0 until factors.length()) {
            val item = factors.optJSONObject(i) ?: continue
            if (item.optString("factor_type") == "totp" && item.optString("status") == "verified") {
                return item.optString("id").takeIf(String::isNotBlank)
            }
        }
        return null
    }

    fun beginTotpChallenge(session: AuthSession, factorId: String): String =
        requestJson("auth/v1/factors/$factorId/challenge", "POST", JSONObject(), session.accessToken)
            .optString("id").takeIf(String::isNotBlank)
            ?: throw BackendException("MFA_CHALLENGE_ID_AUSENTE", 502, "O serviço de autenticação não retornou o identificador do desafio MFA.")

    fun verifyTotp(prompt: MfaPrompt, code: String): AuthSession =
        parseSession(
            requestJson(
                "auth/v1/factors/${prompt.factorId}/verify",
                "POST",
                JSONObject().put("challenge_id", prompt.challengeId).put("code", code.trim()),
                prompt.session.accessToken,
            ),
            prompt.session,
        )

    /**
     * Confirma a senha diretamente no Supabase Auth. Não armazena nem registra
     * a senha e não substitui a sessão atual do colaborador.
     */
    fun verifyCurrentPassword(session: AuthSession, password: String): String {
        if (password.isBlank()) throw BackendException("CANCEL_PASSWORD_REQUIRED", 400, "Informe sua senha.")
        val response = requestJson(
            "auth/v1/token?grant_type=password", "POST",
            JSONObject().put("email", session.email).put("password", password),
        )
        val confirmedUserId = response.optJSONObject("user")?.optString("id")
        if (confirmedUserId != session.userId) {
            throw BackendException("CANCEL_PASSWORD_INVALID", 401, "A senha não corresponde à conta autenticada.")
        }
        val token = response.optString("access_token")
        val claims = runCatching {
            val payload = token.split(".").getOrNull(1) ?: error("missing jwt")
            JSONObject(String(android.util.Base64.decode(payload, android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING), Charsets.UTF_8))
        }.getOrElse {
            throw BackendException("CANCEL_REAUTH_INVALID", 401, "Não foi possível confirmar uma nova sessão. Tente novamente.")
        }
        return claims.optString("session_id").takeIf(String::isNotBlank)
            ?: throw BackendException("CANCEL_REAUTH_INVALID", 401, "A sessão confirmada não possui identificador válido.")
    }

    fun cancelTodaySubroute(session: AuthSession, routeId: String, reason: String, passwordSessionId: String): String {
        val response = requestJson(
            "rest/v1/rpc/mobile_cancel_today_subroute", "POST",
            JSONObject().put("_route_id", routeId).put("_reason", reason).put("_password_session", passwordSessionId),
            session.accessToken,
        )
        return response.optString("status")
    }

    fun refresh(session: AuthSession): AuthSession =
        parseSession(
            requestJson("auth/v1/token?grant_type=refresh_token", "POST", JSONObject().put("refresh_token", session.refreshToken)),
            session,
        )

    fun pull(session: AuthSession): RouteSnapshot {
        val payload = requestJson(
            "rest/v1/rpc/mobile_pull",
            "POST",
            JSONObject().put("_since", JSONObject.NULL),
            session.accessToken,
        )
        val collaboratorJson = payload.optJSONObject("collaborator")
            ?: throw BackendException("MOBILE_COLLABORATOR_NOT_LINKED", 403, "Conta autenticada, mas sem vínculo com colaborador ativo. No painel, use Criar/Repor acesso móvel para esta matrícula.")
        val collaborator = CollaboratorEntity(
            session.userId,
            collaboratorJson.getString("id"),
            collaboratorJson.optString("name"),
            collaboratorJson.optString("matricula"),
            collaboratorJson.optString("status"),
        )
        val routes = mutableListOf<RouteEntity>()
        val points = mutableListOf<PointEntity>()
        val routeArray = payload.optJSONArray("routes") ?: JSONArray()
        for (i in 0 until routeArray.length()) {
            val item = routeArray.optJSONObject(i) ?: continue
            val routeId = item.getString("id")
            val version = item.optInt("version", 1)
            val parentCode = item.textOrNull("parent_route_code")
            val subrouteName = item.textOrNull("subroute_name")
            routes += RouteEntity(
                session.userId, routeId, parentCode ?: item.optString("code"), subrouteName ?: item.optString("name"),
                item.optString("status"), version, item.optString("vehicle_plate").takeIf(String::isNotBlank),
                item.optString("scheduled_at").takeIf { it.isNotBlank() && it != "null" },
                parentCode = parentCode,
                parentName = item.textOrNull("parent_route_name"),
                subrouteId = item.textOrNull("subroute_id"),
                subrouteName = subrouteName,
                weekday = if (item.isNull("weekday")) null else item.optInt("weekday").takeIf { it in 1..7 },
            )
            val pointArray = item.optJSONArray("points") ?: JSONArray()
            for (j in 0 until pointArray.length()) {
                val point = pointArray.optJSONObject(j) ?: continue
                points += PointEntity(
                    session.userId, point.optString("id"), routeId, version, point.optInt("position", j + 1),
                    point.optString("name"), point.optString("address"), point.numberOrNull("lat"), point.numberOrNull("lng"),
                    point.textOrNull("arrival_time"), point.textOrNull("departure_time"),
                )
            }
        }
        val changes = mutableListOf<ChangeEntity>()
        val changeArray = payload.optJSONArray("changes") ?: JSONArray()
        for (i in 0 until changeArray.length()) {
            val change = changeArray.optJSONObject(i) ?: continue
            changes += ChangeEntity(
                session.userId, change.optString("id"), change.optString("route_id"), change.optString("description"),
                change.optJSONArray("new_points")?.toString() ?: "[]", change.optString("status"),
                change.optString("expires_at").takeIf(String::isNotBlank),
            )
        }
        val confirmed = mutableListOf<String>()
        val confirmedArray = payload.optJSONArray("confirmed_event_ids") ?: JSONArray()
        for (i in 0 until confirmedArray.length()) confirmedArray.optString(i).takeIf(String::isNotBlank)?.let(confirmed::add)
        return RouteSnapshot(collaborator, routes, points, changes, confirmed)
    }

    fun pushEvents(session: AuthSession, events: List<OutboxEventEntity>): List<PushResult> {
        val batch = JSONArray()
        events.forEach { event ->
            val item = JSONObject()
                .put("id", event.id)
                .put("route_id", event.routeId)
                .put("type", event.type)
                .put("occurred_at", event.occurredAt)
                .put("device_id", event.deviceId)
            event.pointId?.let { item.put("point_id", it) }
            event.note?.let { item.put("note", it) }
            event.category?.let { item.put("category", it) }
            event.lat?.let { item.put("lat", it) }
            event.lng?.let { item.put("lng", it) }
            event.accuracy?.let { item.put("accuracy", it) }
            batch.put(item)
        }
        val response = JSONArray(
            requestText(
                "rest/v1/rpc/mobile_push_events",
                "POST",
                JSONObject().put("_events", batch),
                session.accessToken,
            ),
        )
        return (0 until response.length()).mapNotNull { i ->
            val item = response.optJSONObject(i) ?: return@mapNotNull null
            PushResult(item.optString("id"), item.optString("status"), item.optString("reason").takeIf(String::isNotBlank))
        }
    }

    fun respondToChange(session: AuthSession, changeId: String, accept: Boolean): String =
        requestText(
            "rest/v1/rpc/mobile_respond_change",
            "POST",
            JSONObject().put("_change_id", changeId).put("_accept", accept),
            session.accessToken,
        ).trim().trim('"')

    private fun parseSession(json: JSONObject, previous: AuthSession?): AuthSession {
        val user = json.optJSONObject("user")
        val id = user?.optString("id").orEmpty().ifBlank { previous?.userId.orEmpty() }
        if (id.isBlank()) throw BackendException("AUTH_SESSION_USER_MISSING", 502, "O Auth respondeu sem identificar a conta.")
        val expires = if (json.has("expires_at")) json.optLong("expires_at") * 1000L
            else System.currentTimeMillis() + json.optLong("expires_in", 3600) * 1000L
        return AuthSession(
            json.optString("access_token").ifBlank { previous?.accessToken.orEmpty() },
            json.optString("refresh_token").ifBlank { previous?.refreshToken.orEmpty() },
            id,
            user?.optString("email").orEmpty().ifBlank { previous?.email.orEmpty() },
            expires,
        ).also {
            if (it.accessToken.isBlank() || it.refreshToken.isBlank()) throw BackendException("AUTH_SESSION_TOKENS_MISSING", 502, "O Auth respondeu sem os tokens completos da sessão.")
        }
    }

    private fun requestJson(path: String, method: String, body: JSONObject?, accessToken: String? = null): JSONObject {
        val raw = requestText(path, method, body, accessToken)
        if (raw.isBlank()) return JSONObject()
        return try {
            JSONObject(raw)
        } catch (_: org.json.JSONException) {
            val endpoint = endpointFor(method, path)
            throw BackendException(
                "BACKEND_RESPONSE_INVALID_JSON",
                502,
                "O servidor respondeu em um formato JSON inválido. Endpoint: $endpoint.",
                endpoint,
            )
        }
    }

    private fun requestText(path: String, method: String, body: JSONObject?, accessToken: String? = null): String {
        val operation = operationFor(path)
        val endpoint = endpointFor(method, path)
        if (!isConfigured) {
            throw BackendException(
                "CONFIG_BACKEND_NAO_CONFIGURADO",
                0,
                "Defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY na compilação do APK.",
                endpoint,
            )
        }

        val connection = try {
            URL(BuildConfig.SUPABASE_URL.trimEnd('/') + "/" + path).openConnection() as HttpURLConnection
        } catch (_: MalformedURLException) {
            throw BackendException("CONFIG_SUPABASE_URL_INVALIDA", 0, "SUPABASE_URL não é válida.", endpoint)
        }

        try {
            connection.requestMethod = method
            // Nunca siga redirecionamentos com tokens de sessão nos headers.
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.useCaches = false
            connection.setRequestProperty("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Content-Type", "application/json")
            accessToken?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                connection.doOutput = true
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }

            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.let {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { reader -> reader.readText() }
            }.orEmpty()

            if (status !in 200..299) {
                val payload = runCatching { JSONObject(raw) }.getOrNull()
                val serverCode = payload?.firstText("error_code", "code", "error")
                val serverMessage = payload?.firstText("message", "msg", "error_description", "error")
                val serverDetails = payload?.firstText("details", "detail", "hint")
                val combinedServerError = listOfNotNull(serverCode, serverMessage)
                    .joinToString(" ")
                    .lowercase(Locale.ROOT)
                val invalidCredentials = operation == "AUTH_LOGIN" && status == 400 && (
                    combinedServerError.contains("invalid_credentials") ||
                        combinedServerError.contains("invalid login credentials") ||
                        combinedServerError.contains("invalid_grant")
                    )
                val diagnosticCode = when {
                    invalidCredentials -> "AUTH_LOGIN_INVALID_CREDENTIALS"
                    status == 405 -> operation + "_METHOD_NOT_ALLOWED"
                    else -> operation + "_HTTP_" + status
                }
                val allowedMethods = connection.getHeaderField("Allow")?.takeIf(String::isNotBlank)
                val explanation = when {
                    invalidCredentials ->
                        "Matrícula/senha não autenticadas. Confira o formato OP-WXYZ e confirme no painel se o colaborador está ativo e se o acesso móvel foi criado."
                    status == 405 ->
                        "O servidor não aceita $method nesta operação."
                    status == 400 && operation == "AUTH_LOGIN" ->
                        "O servidor recusou os dados de login (HTTP 400). Confira a matrícula, a senha e a configuração de acesso móvel."
                    status == 400 ->
                        "O servidor rejeitou os dados desta operação (HTTP 400)."
                    status == 401 ->
                        "O servidor não autorizou esta operação; confira a sessão ou as credenciais."
                    status == 403 ->
                        "O servidor bloqueou esta operação por falta de autorização ou vínculo."
                    status >= 500 ->
                        "O servidor encontrou um erro interno ao processar esta operação."
                    else ->
                        "A chamada ao servidor foi recusada (HTTP $status)."
                }
                val details = listOfNotNull(
                    "Endpoint: $endpoint.",
                    allowedMethods?.let { "Métodos aceitos: $it." },
                    serverCode?.let { "Código do servidor: $it." },
                    serverMessage?.let { "Mensagem do servidor: $it." },
                    serverDetails?.let { "Detalhe do servidor: $it." },
                ).joinToString(" ")
                throw BackendException(diagnosticCode, status, if (BuildConfig.DEBUG) "$explanation $details" else explanation, endpoint, serverCode)
            }
            return raw
        } catch (_: SocketTimeoutException) {
            throw BackendException(
                operation + "_NETWORK_TIMEOUT",
                0,
                "Tempo esgotado aguardando o servidor. Confira a conexão e tente novamente. Endpoint: $endpoint.",
                endpoint,
            )
        } catch (_: UnknownHostException) {
            throw BackendException(
                operation + "_NETWORK_DNS",
                0,
                "O endereço do servidor não foi localizado. Confira SUPABASE_URL e a conexão do aparelho. Endpoint: $endpoint.",
                endpoint,
            )
        } catch (_: SSLException) {
            throw BackendException(
                operation + "_NETWORK_TLS",
                0,
                "Não foi possível estabelecer uma conexão HTTPS segura. Endpoint: $endpoint.",
                endpoint,
            )
        } catch (_: ConnectException) {
            throw BackendException(
                operation + "_NETWORK_CONNECT",
                0,
                "Não foi possível conectar ao servidor. Confira se há internet e tente novamente. Endpoint: $endpoint.",
                endpoint,
            )
        } catch (error: BackendException) {
            throw error
        } catch (_: IOException) {
            throw BackendException(
                operation + "_NETWORK_IO",
                0,
                "Falha de comunicação de rede durante esta operação. Endpoint: $endpoint.",
                endpoint,
            )
        } finally {
            connection.disconnect()
        }
    }

    private fun operationFor(path: String): String = when {
        path.startsWith("auth/v1/token?grant_type=password") -> "AUTH_LOGIN"
        path.startsWith("auth/v1/token?grant_type=refresh_token") -> "AUTH_REFRESH"
        path == "auth/v1/user" -> "AUTH_MFA_STATUS"
        path.contains("/challenge") -> "AUTH_MFA_CHALLENGE"
        path.endsWith("/verify") -> "AUTH_MFA_VERIFY"
        path.endsWith("/rpc/mobile_pull") -> "SYNC_PULL"
        path.endsWith("/rpc/mobile_push_events") -> "SYNC_PUSH"
        path.endsWith("/rpc/mobile_respond_change") -> "SYNC_RESPOND_CHANGE"
        else -> "BACKEND_REQUEST"
    }

    private fun endpointFor(method: String, path: String): String {
        val safePath = path.substringBefore("?")
            .replace(Regex("(?<=factors/)[^/]+"), "[id]")
        return "$method /$safePath"
    }

    private fun JSONObject.firstText(vararg keys: String): String? {
        for (key in keys) {
            val value = opt(key)
            val text = when (value) {
                is String -> value
                is Number -> value.toString()
                is JSONObject -> value.optString("message")
                    .ifBlank { value.optString("msg") }
                    .ifBlank { value.optString("error_code") }
                else -> ""
            }.replace('\n', ' ').replace('\r', ' ').replace('\t', ' ').trim().take(220)
            if (text.isNotBlank()) return text
        }
        return null
    }

    private fun JSONObject.textOrNull(name: String): String? =
        optString(name).takeIf { it.isNotBlank() && it != "null" }

    private fun JSONObject.numberOrNull(name: String): Double? =
        if (!has(name) || isNull(name)) null else optDouble(name).takeIf(Double::isFinite)
}

