package br.com.lacmar.rotaemsintonia.sync

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.room.withTransaction
import br.com.lacmar.rotaemsintonia.RotaApplication
import br.com.lacmar.rotaemsintonia.data.RouteTrackPointEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.firstOrNull
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

class LocationTrackingService : Service() {
    companion object {
        private const val ACTION_START = "br.com.lacmar.rotaemsintonia.action.TRACK_START"
        private const val ACTION_PAUSE = "br.com.lacmar.rotaemsintonia.action.TRACK_PAUSE"
        private const val ACTION_RESUME = "br.com.lacmar.rotaemsintonia.action.TRACK_RESUME"
        private const val ACTION_STOP = "br.com.lacmar.rotaemsintonia.action.TRACK_STOP"
        private const val EXTRA_ROUTE_ID = "route_id"
        private const val NOTIFICATION_ID = 8104
        private const val CHANNEL_ID = "rota-location-tracking"
        private const val SAMPLE_INTERVAL_MS = 10_000L
        private const val MAX_ROUTE_DURATION_MS = 8 * 60 * 60 * 1000L

        fun start(context: Context, routeId: String) = send(context, ACTION_START, routeId)
        fun pause(context: Context, routeId: String) = send(context, ACTION_PAUSE, routeId)
        fun resume(context: Context, routeId: String) = send(context, ACTION_RESUME, routeId)
        fun stop(context: Context, routeId: String) = send(context, ACTION_STOP, routeId)

        private fun send(context: Context, action: String, routeId: String) {
            val intent = Intent(context, LocationTrackingService::class.java)
                .setAction(action)
                .putExtra(EXTRA_ROUTE_ID, routeId)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
            else context.startService(intent)
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lastStoredFixAt = AtomicLong(0L)
    private var locationManager: LocationManager? = null
    private var activeListener: LocationListener? = null
    private var expiryCheck: Runnable? = null
    private var providerRetry: Runnable? = null
    private var routeId: String? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        locationManager = getSystemService(LocationManager::class.java)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val requestedRouteId = intent?.getStringExtra(EXTRA_ROUTE_ID)
        if (!requestedRouteId.isNullOrBlank()) routeId = requestedRouteId
        startTrackingNotification(routeId)

        when (intent?.action) {
            ACTION_PAUSE -> {
                stopLocationUpdates()
                updateNotification("Coleta pausada na unidade")
            }
            ACTION_STOP -> {
                stopLocationUpdates()
                stopForegroundCompat()
                stopSelf(startId)
            }
            ACTION_START, ACTION_RESUME -> serviceScope.launch {
                val id = routeId ?: return@launch stopServiceAfterRestoreFailure()
                resumeFromSavedState(id)
            }
            else -> serviceScope.launch { restoreActiveSession() }
        }
        return START_STICKY
    }

    private suspend fun restoreActiveSession() {
        val app = applicationContext as? RotaApplication ?: return stopServiceAfterRestoreFailure()
        val session = app.graph.sessionStore.read() ?: return stopServiceAfterRestoreFailure()
        val tracking = app.graph.database.routeTrackingDao().getActive(session.userId)
            ?: return stopServiceAfterRestoreFailure()
        routeId = tracking.routeId
        if (tracking.state == "COLETANDO") resumeFromSavedState(tracking.routeId)
        else scheduleExpiry(tracking.routeId, tracking.startedAtEpochMs)
    }

    private suspend fun resumeFromSavedState(id: String) {
        val app = applicationContext as? RotaApplication ?: return stopServiceAfterRestoreFailure()
        val session = app.graph.sessionStore.read() ?: return stopServiceAfterRestoreFailure()
        val tracking = app.graph.database.routeTrackingDao().get(session.userId, id)
            ?: return stopServiceAfterRestoreFailure()
        val now = System.currentTimeMillis()
        if (now - tracking.startedAtEpochMs > MAX_ROUTE_DURATION_MS) {
            expireTracking(session.userId, id)
            return
        }
        scheduleExpiry(id, tracking.startedAtEpochMs)
        if (tracking.state != "COLETANDO") {
            stopLocationUpdates()
            updateNotification("Coleta pausada na unidade")
            return
        }
        val last = app.graph.database.routeTrackPointDao().latestForRoute(session.userId, id)
        lastStoredFixAt.set(last?.let { runCatching { Instant.parse(it.occurredAt).toEpochMilli() }.getOrNull() } ?: tracking.startedAtEpochMs)
        startLocationUpdates(session.userId, id)
    }

    private fun startLocationUpdates(userId: String, id: String) {
        stopLocationUpdates()
        val manager = locationManager ?: return updateNotification("Serviço de localização indisponível")
        val fineGranted = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fineGranted) {
            updateNotification("Permita a localização precisa para continuar a coleta")
            scheduleLocationRetry(userId, id)
            return
        }
        if (!runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)) {
            updateNotification("Ative o GPS para continuar a coleta")
            scheduleLocationRetry(userId, id)
            return
        }

        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                persistLocation(userId, id, location)
            }

            @Deprecated("Deprecated by Android")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) {
                updateNotification("Ative o GPS para continuar a coleta")
                scheduleLocationRetry(userId, id)
            }
        }
        try {
            manager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER,
                SAMPLE_INTERVAL_MS,
                0f,
                listener,
                Looper.getMainLooper(),
            )
            activeListener = listener
            updateNotification("Coletando localização a cada 10 segundos")
        } catch (_: SecurityException) {
            updateNotification("Permissão de localização desativada")
            scheduleLocationRetry(userId, id)
        } catch (_: IllegalArgumentException) {
            updateNotification("GPS indisponível neste aparelho")
            scheduleLocationRetry(userId, id)
        }
    }

    private fun scheduleLocationRetry(userId: String, id: String) {
        providerRetry?.let(handler::removeCallbacks)
        val retry = Runnable {
            serviceScope.launch {
                val app = applicationContext as? RotaApplication ?: return@launch
                val tracking = app.graph.database.routeTrackingDao().get(userId, id) ?: return@launch
                if (tracking.state == "COLETANDO") startLocationUpdates(userId, id)
            }
        }
        providerRetry = retry
        handler.postDelayed(retry, 30_000L)
    }

    private fun persistLocation(userId: String, id: String, location: Location) {
        val now = System.currentTimeMillis()
        if (!location.hasAccuracy() || !location.latitude.isFinite() || !location.longitude.isFinite()) return
        if (location.accuracy < 0f || now - location.time > 120_000L || location.time > now + 60_000L) return
        val previousAt = lastStoredFixAt.get()
        if (location.time - previousAt < SAMPLE_INTERVAL_MS) return
        if (!lastStoredFixAt.compareAndSet(previousAt, location.time)) return

        serviceScope.launch {
            val app = applicationContext as? RotaApplication ?: return@launch
            var expired = false
            app.graph.database.withTransaction {
                val tracking = app.graph.database.routeTrackingDao().get(userId, id) ?: return@withTransaction
                if (tracking.state != "COLETANDO") return@withTransaction
                if (System.currentTimeMillis() - tracking.startedAtEpochMs > MAX_ROUTE_DURATION_MS) {
                    app.graph.database.routeTrackingDao().setState(userId, id, "EXPIRADA")
                    expired = true
                    return@withTransaction
                }
                val collaboratorId = app.graph.database.collaboratorDao().observe(userId).firstOrNull()?.id
                    ?: return@withTransaction
                val acceptedAt = Instant.ofEpochMilli(location.time).toString()
                app.graph.database.routeTrackPointDao().insert(
                    RouteTrackPointEntity(
                        userId = userId,
                        id = UUID.randomUUID().toString(),
                        routeId = id,
                        collaboratorId = collaboratorId,
                        lat = location.latitude,
                        lng = location.longitude,
                        accuracy = location.accuracy.toDouble(),
                        occurredAt = acceptedAt,
                        deviceId = "android-${Build.MODEL.take(60)}",
                    ),
                )
            }
            if (expired) {
                expireTracking(userId, id)
            }
        }
    }

    private fun scheduleExpiry(id: String, startedAtEpochMs: Long) {
        expiryCheck?.let(handler::removeCallbacks)
        val delay = (startedAtEpochMs + MAX_ROUTE_DURATION_MS - System.currentTimeMillis() + 1L).coerceAtLeast(1L)
        val check = Runnable {
            serviceScope.launch {
                val app = applicationContext as? RotaApplication ?: return@launch
                val session = app.graph.sessionStore.read() ?: return@launch stopServiceAfterRestoreFailure()
                val tracking = app.graph.database.routeTrackingDao().get(session.userId, id) ?: return@launch stopServiceAfterRestoreFailure()
                if (System.currentTimeMillis() - tracking.startedAtEpochMs > MAX_ROUTE_DURATION_MS) {
                    expireTracking(session.userId, id)
                } else {
                    scheduleExpiry(id, tracking.startedAtEpochMs)
                }
            }
        }
        expiryCheck = check
        handler.postDelayed(check, delay)
    }

    private suspend fun expireTracking(userId: String, id: String) {
        val app = applicationContext as? RotaApplication ?: return stopServiceAfterRestoreFailure()
        app.graph.database.routeTrackingDao().setState(userId, id, "EXPIRADA")
        stopLocationUpdates()
        stopForegroundCompat()
        stopSelf()
    }

    private fun stopLocationUpdates() {
        providerRetry?.let(handler::removeCallbacks)
        providerRetry = null
        val listener = activeListener ?: return
        runCatching { locationManager?.removeUpdates(listener) }
        activeListener = null
    }

    private fun startTrackingNotification(id: String?) {
        val notification = buildNotification(id?.let { "Rota $it em andamento" } ?: "Rota em andamento")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun updateNotification(message: String) {
        getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, buildNotification(message))
    }

    private fun buildNotification(message: String): Notification =
        NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("Rota em Sintonia")
            .setContentText(message)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(CHANNEL_ID, "Coleta de rota", NotificationManager.IMPORTANCE_LOW)
            .apply { description = "Indica quando a localização está sendo coletada durante uma rota." }
        getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
        else stopForeground(true)
    }

    private fun stopServiceAfterRestoreFailure() {
        stopLocationUpdates()
        stopForegroundCompat()
        stopSelf()
    }

    override fun onDestroy() {
        expiryCheck?.let(handler::removeCallbacks)
        stopLocationUpdates()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
