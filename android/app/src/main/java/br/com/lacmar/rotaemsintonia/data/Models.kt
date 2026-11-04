package br.com.lacmar.rotaemsintonia.data

data class AuthSession(
    val accessToken: String,
    val refreshToken: String,
    val userId: String,
    val email: String,
    val expiresAtEpochMs: Long,
)

data class MfaPrompt(val session: AuthSession, val factorId: String, val challengeId: String)

sealed interface LoginOutcome {
    data class SignedIn(val session: AuthSession) : LoginOutcome
    data class RequiresTotp(val prompt: MfaPrompt) : LoginOutcome
}

data class RouteSnapshot(
    val collaborator: CollaboratorEntity,
    val routes: List<RouteEntity>,
    val points: List<PointEntity>,
    val changes: List<ChangeEntity>,
    val confirmedEventIds: List<String>,
)

data class PushResult(val id: String, val status: String, val reason: String?)
data class SyncReport(val confirmed: Int, val rejected: Int, val routeCount: Int)
