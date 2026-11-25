package br.com.lacmar.rotaemsintonia.data

import kotlin.math.*

internal fun isRetryableSyncFailure(error: BackendException): Boolean =
    error.statusCode == 408 || error.statusCode == 429 || error.statusCode in 500..599 ||
        (error.statusCode == 0 && error.diagnosticCode.contains("_NETWORK_") &&
            !error.diagnosticCode.endsWith("_TLS"))

internal fun geofenceRejection(location: CapturedLocation?, pointLat: Double?, pointLng: Double?): String? {
    if (location == null) return "localizacao_obrigatoria"
    if (pointLat == null || pointLng == null || pointLat !in -90.0..90.0 || pointLng !in -180.0..180.0)
        return "ponto_sem_coordenadas"
    if (location.latitude !in -90.0..90.0 || location.longitude !in -180.0..180.0 ||
        !location.accuracyMeters.isFinite() || location.accuracyMeters < 0.1) return "localizacao_invalida"
    if (location.accuracyMeters > 50.0) return "gps_impreciso"
    val lat1 = Math.toRadians(pointLat)
    val lat2 = Math.toRadians(location.latitude)
    val deltaLat = lat2 - lat1
    val deltaLng = Math.toRadians(location.longitude - pointLng)
    val a = (sin(deltaLat / 2).pow(2) + cos(lat1) * cos(lat2) * sin(deltaLng / 2).pow(2)).coerceIn(0.0, 1.0)
    val distance = 6371000.0 * 2 * asin(sqrt(a))
    return if (distance > 50.0) "fora_da_area" else null
}

internal fun geofenceMessage(reason: String): String = when (reason) {
    "fora_da_area" -> "Aproxime-se da unidade (até 50 metros) e tente novamente."
    "gps_impreciso" -> "A precisão do GPS precisa ser de até 50 metros. Aguarde uma posição melhor."
    "ponto_sem_coordenadas" -> "A unidade não possui coordenadas válidas. Avise o administrador."
    "localizacao_obrigatoria" -> "A localização é necessária para registrar a visita."
    else -> "A localização recebida é inválida. Tente novamente."
}
