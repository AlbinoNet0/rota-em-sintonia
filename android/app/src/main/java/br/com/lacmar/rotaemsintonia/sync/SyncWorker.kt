package br.com.lacmar.rotaemsintonia.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import br.com.lacmar.rotaemsintonia.RotaApplication
import br.com.lacmar.rotaemsintonia.data.BackendException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import br.com.lacmar.rotaemsintonia.data.isRetryableSyncFailure

class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? RotaApplication ?: return Result.failure()
        return try {
            app.graph.repository.syncNow()
            Result.success()
        } catch (error: CancellationException) {
            throw error
        } catch (error: BackendException) {
            if (isRetryableSyncFailure(error)) Result.retry() else Result.failure()
        } catch (error: Exception) {
            Result.retry()
        }
    }
}

object SyncScheduler {
    private val networkRequired = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun start(context: Context) {
        enqueueNow(context)
        val periodic = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(networkRequired)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "rota-periodic-sync",
            ExistingPeriodicWorkPolicy.KEEP,
            periodic,
        )
    }

    fun enqueueNow(context: Context) {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(networkRequired)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("rota-sync-now", ExistingWorkPolicy.KEEP, request)
    }

    fun stop(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork("rota-periodic-sync")
        WorkManager.getInstance(context).cancelUniqueWork("rota-sync-now")
    }
}
