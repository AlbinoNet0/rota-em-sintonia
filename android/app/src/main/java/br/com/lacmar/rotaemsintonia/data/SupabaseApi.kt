package br.com.lacmar.rotaemsintonia.data

import br.com.lacmar.rotaemsintonia.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

class BackendException(val statusCode: Int, override val message: String) : Exception(message)

class SupabaseApi {
    val isConfigured: Boolean
        get() = BuildConfig.SUPABASE_URL.startsWith("https://") && BuildConfig.SUPABASE_PUBLISHABLE_KEY.isNotBlank()

    fun signIn(matricula: String, password: String): AuthSession {
        val normalizedMatricula = matricula.trim().uppercase(Locale.ROOT)
        if (!normalizedMatricula.matches(Regex("^OP-[1-9]\\d{3}$"))) {
            throw BackendException(400, "Use a matrícula completa no formato OP-WXYZ, com o primeiro dígito entre 1 e 9.")
        }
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
            ?: throw BackendException(500, "O serviço de autenticação não retornou o desafio MFA.")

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
            ?: throw BackendException(403, "A conta não está vinculada a um colaborador. Peça o vínculo ao administrador.")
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
            routes += RouteEntity(
                session.userId, routeId, item.optString("code"), item.optString("name"),
                item.optString("status"), version, item.optString("vehicle_plate").takeIf(String::isNotBlank),
            )
            val pointArray = item.optJSONArray("points") ?: JSONArray()
            for (j in 0 until pointArray.length()) {
                val point = pointArray.optJSONObject(j) ?: continue
                points += PointEntity(
                    session.userId, point.optString("id"), routeId, version, point.optInt("position", j + 1),
                    point.optString("name"), point.optString("address"), point.numberOrNull("lat"), point.numberOrNull("lng"),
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
        if (id.isBlank()) throw BackendException(401, "O serviço de autenticação não retornou a conta.")
        val expires = if (json.has("expires_at")) json.optLong("expires_at") * 1000L
            else System.currentTimeMillis() + json.optLong("expires_in", 3600) * 1000L
        return AuthSession(
            json.optString("access_token").ifBlank { previous?.accessToken.orEmpty() },
            json.optString("refresh_token").ifBlank { previous?.refreshToken.orEmpty() },
            id,
            user?.optString("email").orEmpty().ifBlank { previous?.email.orEmpty() },
            expires,
        ).also {
            if (it.accessToken.isBlank() || it.refreshToken.isBlank()) throw BackendException(401, "Sessão autenticada incompleta.")
        }
    }

    private fun requestJson(path: String, method: String, body: JSONObject?, accessToken: String? = null): JSONObject {
        val raw = requestText(path, method, body, accessToken)
        return if (raw.isBlank()) JSONObject() else JSONObject(raw)
    }

    private fun requestText(path: String, method: String, body: JSONObject?, accessToken: String? = null): String {
        if (!isConfigured) throw BackendException(0, "Defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY para conectar o app.")
        val connection = URL("${BuildConfig.SUPABASE_URL.trimEnd('/')}/$path").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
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
            val raw = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { reader -> reader.readText() } }.orEmpty()
            if (status !in 200..299) {
                val serverMessage = runCatching { JSONObject(raw).optString("message") }.getOrNull().orEmpty()
                val safePath = path.replace(Regex("(?<=factors/)[^/]+"), "[id]")
                val allowedMethods = connection.getHeaderField("Allow")?.takeIf(String::isNotBlank)
                val message = when {
                    status == 405 -> buildString {
                        append("Método não aceito pelo servidor (HTTP 405) em $method /$safePath.")
                        if (allowedMethods != null) append(" Métodos aceitos: $allowedMethods.")
                    }
                    serverMessage.contains("Not linked", true) -> "Acesso operacional indisponível. Confirme com o administrador o vínculo de colaborador e a verificação MFA."
                    serverMessage.contains("Unauthorized", true) -> "Sessão expirada. Entre novamente para sincronizar."
                    serverMessage.isNotBlank() -> serverMessage
                    else -> "Falha ao falar com o servidor (HTTP $status)."
                }
                throw BackendException(status, message)
            }
            return raw
        } finally {
            connection.disconnect()
        }
    }

    private fun JSONObject.numberOrNull(name: String): Double? =
        if (!has(name) || isNull(name)) null else optDouble(name).takeIf(Double::isFinite)
}
