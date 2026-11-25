package br.com.lacmar.rotaemsintonia.data

import org.junit.Assert.*
import org.junit.Test

class SyncRulesTest {
    private fun fix(lat: Double, accuracy: Double = 5.0) = CapturedLocation(lat, 0.0, accuracy, "2026-11-25T10:00:00Z")
    @Test fun geofenceRejectsOutsideAndImprecise() {
        assertNull(geofenceRejection(fix(0.0004), 0.0, 0.0))
        assertEquals("fora_da_area", geofenceRejection(fix(0.0005), 0.0, 0.0))
        assertEquals("gps_impreciso", geofenceRejection(fix(0.0, 51.0), 0.0, 0.0))
        assertEquals("ponto_sem_coordenadas", geofenceRejection(fix(0.0), null, 0.0))
        assertEquals("localizacao_obrigatoria", geofenceRejection(null, 0.0, 0.0))
        assertEquals("localizacao_invalida", geofenceRejection(fix(Double.NaN), 0.0, 0.0))
    }
    @Test fun retryOnlyTransientErrors() {
        for (status in listOf(408, 429, 500, 503)) assertTrue(isRetryableSyncFailure(BackendException("HTTP", status, "")))
        for (status in listOf(400, 401, 403, 422)) assertFalse(isRetryableSyncFailure(BackendException("HTTP", status, "")))
        assertTrue(isRetryableSyncFailure(BackendException("SYNC_NETWORK_TIMEOUT", 0, "")))
        assertFalse(isRetryableSyncFailure(BackendException("SYNC_NETWORK_TLS", 0, "")))
    }
}
