package br.com.lacmar.rotaemsintonia.data

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import androidx.annotation.RequiresApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.time.Instant
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class CapturedLocation(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Double,
    val capturedAt: String,
)

class DeviceLocationProvider(context: Context) {
    private val appContext = context.applicationContext

    @SuppressLint("MissingPermission")
    suspend fun capture(): CapturedLocation = withContext(Dispatchers.Main.immediate) {
        val fineGranted = appContext.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = appContext.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fineGranted && !coarseGranted) {
            throw BackendException("LOCATION_PERMISSION_REQUIRED", 403, "Permita o acesso à localização para registrar a visita.")
        }

        val manager = appContext.getSystemService(LocationManager::class.java)
            ?: throw BackendException("LOCATION_PROVIDER_UNAVAILABLE", 503, "O serviço de localização não está disponível neste aparelho.")
        val providerCandidates = if (fineGranted) {
            listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        } else {
            listOf(LocationManager.NETWORK_PROVIDER)
        }
        val provider = providerCandidates.firstOrNull { runCatching { manager.isProviderEnabled(it) }.getOrDefault(false) }
            ?: throw BackendException("LOCATION_PROVIDER_DISABLED", 400, "Ative a localização do celular e tente novamente.")

        val location = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                currentLocation(manager, provider)
            } else {
                singleUpdate(manager, provider)
            }
        } catch (error: SecurityException) {
            throw BackendException("LOCATION_PERMISSION_REQUIRED", 403, "Permita o acesso à localização para registrar a visita.")
        }

        val now = System.currentTimeMillis()
        if (now - location.time > 120_000L || location.time > now + 60_000L) {
            throw BackendException("LOCATION_FIX_STALE", 408, "A localização recebida está desatualizada. Tente novamente em alguns segundos.")
        }
        if (!location.hasAccuracy() || !location.latitude.isFinite() || !location.longitude.isFinite()) {
            throw BackendException("LOCATION_FIX_INVALID", 422, "Não foi possível confirmar a precisão da localização. Tente novamente.")
        }
        CapturedLocation(
            latitude = location.latitude,
            longitude = location.longitude,
            accuracyMeters = location.accuracy.toDouble().coerceAtLeast(1.0),
            capturedAt = Instant.ofEpochMilli(location.time).toString(),
        )
    }

    // Only called by the API 30+ branch in capture(); API 26–29 use singleUpdate.
    @RequiresApi(Build.VERSION_CODES.R)
    @SuppressLint("MissingPermission")
    private suspend fun currentLocation(manager: LocationManager, provider: String): Location =
        suspendCancellableCoroutine { continuation ->
            val cancellation = CancellationSignal()
            continuation.invokeOnCancellation { cancellation.cancel() }
            manager.getCurrentLocation(provider, cancellation, appContext.mainExecutor) { location ->
                if (!continuation.isActive) return@getCurrentLocation
                if (location == null) {
                    continuation.resumeWithException(
                        BackendException("LOCATION_FIX_UNAVAILABLE", 408, "O aparelho não conseguiu obter a posição. Confira o GPS e tente novamente."),
                    )
                } else {
                    continuation.resume(location)
                }
            }
        }

    @SuppressLint("MissingPermission", "Deprecation")
    private suspend fun singleUpdate(manager: LocationManager, provider: String): Location =
        suspendCancellableCoroutine { continuation ->
            val handler = Handler(Looper.getMainLooper())
            val completed = AtomicBoolean(false)
            lateinit var timeout: Runnable
            val listener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    if (completed.compareAndSet(false, true)) {
                        handler.removeCallbacks(timeout)
                        manager.removeUpdates(this)
                        if (continuation.isActive) continuation.resume(location)
                    }
                }

                @Deprecated("Deprecated by Android")
                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
                override fun onProviderEnabled(provider: String) = Unit
                override fun onProviderDisabled(provider: String) = Unit
            }
            timeout = Runnable {
                if (completed.compareAndSet(false, true)) {
                    manager.removeUpdates(listener)
                    if (continuation.isActive) continuation.resumeWithException(
                        BackendException("LOCATION_FIX_TIMEOUT", 408, "A localização demorou demais para responder. Vá para um local aberto e tente novamente."),
                    )
                }
            }
            continuation.invokeOnCancellation {
                handler.removeCallbacks(timeout)
                manager.removeUpdates(listener)
            }
            try {
                manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                handler.postDelayed(timeout, 30_000L)
            } catch (error: SecurityException) {
                manager.removeUpdates(listener)
                if (continuation.isActive) continuation.resumeWithException(
                    BackendException("LOCATION_PERMISSION_REQUIRED", 403, "Permita o acesso à localização para registrar a visita."),
                )
            } catch (error: IllegalArgumentException) {
                manager.removeUpdates(listener)
                if (continuation.isActive) continuation.resumeWithException(
                    BackendException("LOCATION_PROVIDER_UNAVAILABLE", 503, "O serviço de localização não está disponível neste aparelho."),
                )
            }
        }
}
