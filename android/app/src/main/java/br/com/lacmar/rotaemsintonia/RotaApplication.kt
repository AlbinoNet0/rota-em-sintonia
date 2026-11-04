package br.com.lacmar.rotaemsintonia

import android.app.Application
import android.content.Context
import br.com.lacmar.rotaemsintonia.data.AppDatabase
import br.com.lacmar.rotaemsintonia.data.EncryptedSessionStore
import br.com.lacmar.rotaemsintonia.data.RouteRepository
import br.com.lacmar.rotaemsintonia.data.SupabaseApi

class RotaApplication : Application() {
    lateinit var graph: AppGraph
        private set
    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
    }
}

class AppGraph(context: Context) {
    val database = AppDatabase.create(context)
    val sessionStore = EncryptedSessionStore(context)
    val api = SupabaseApi()
    val repository = RouteRepository(context.applicationContext, database, api, sessionStore)
}
