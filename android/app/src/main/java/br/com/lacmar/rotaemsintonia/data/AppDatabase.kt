package br.com.lacmar.rotaemsintonia.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "collaborators", primaryKeys = ["userId", "id"])
data class CollaboratorEntity(val userId: String, val id: String, val name: String, val matricula: String, val status: String)

@Entity(tableName = "routes", primaryKeys = ["userId", "id"])
data class RouteEntity(
    val userId: String,
    val id: String,
    val code: String,
    val name: String,
    val status: String,
    val version: Int,
    val vehiclePlate: String?,
    val scheduledAt: String? = null,
)

@Entity(
    tableName = "route_points",
    primaryKeys = ["userId", "routeId", "routeVersion", "id"],
    indices = [Index(value = ["userId", "routeId"])],
)
data class PointEntity(
    val userId: String,
    val id: String,
    val routeId: String,
    val routeVersion: Int,
    val position: Int,
    val name: String,
    val address: String,
    val lat: Double?,
    val lng: Double?,
)

@Entity(tableName = "route_changes", primaryKeys = ["userId", "id"], indices = [Index(value = ["userId", "routeId"])])
data class ChangeEntity(
    val userId: String,
    val id: String,
    val routeId: String,
    val description: String,
    val newPointsJson: String,
    val status: String,
    val expiresAt: String?,
)

@Entity(
    tableName = "event_outbox",
    primaryKeys = ["userId", "id"],
    indices = [Index(value = ["userId", "state", "occurredAt"])],
)
data class OutboxEventEntity(
    val userId: String,
    val id: String,
    val routeId: String,
    val collaboratorId: String,
    val type: String,
    val pointId: String?,
    val note: String?,
    val category: String?,
    val lat: Double?,
    val lng: Double?,
    val accuracy: Double?,
    val occurredAt: String,
    val deviceId: String,
    val state: String = "PENDENTE",
    val rejectionReason: String? = null,
)

@Dao
interface CollaboratorDao {
    @Query("SELECT * FROM collaborators WHERE userId = :userId LIMIT 1")
    fun observe(userId: String): Flow<CollaboratorEntity?>
    @Query("DELETE FROM collaborators WHERE userId = :userId")
    suspend fun clear(userId: String)
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun save(item: CollaboratorEntity)
}

@Dao
interface RouteDao {
    @Query("SELECT * FROM routes WHERE userId = :userId ORDER BY scheduledAt IS NULL, scheduledAt, code")
    fun observe(userId: String): Flow<List<RouteEntity>>
    @Query("SELECT * FROM routes WHERE userId = :userId AND id = :routeId LIMIT 1")
    suspend fun get(userId: String, routeId: String): RouteEntity?
    @Query("DELETE FROM routes WHERE userId = :userId")
    suspend fun clear(userId: String)
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveAll(items: List<RouteEntity>)
    @Query("UPDATE routes SET status = :status WHERE userId = :userId AND id = :routeId")
    suspend fun updateStatus(userId: String, routeId: String, status: String)
}

@Dao
interface PointDao {
    @Query("SELECT * FROM route_points WHERE userId = :userId AND routeId = :routeId AND routeVersion = :version ORDER BY position")
    suspend fun getForRoute(userId: String, routeId: String, version: Int): List<PointEntity>
    @Query("SELECT * FROM route_points WHERE userId = :userId AND routeId = :routeId AND routeVersion = :version ORDER BY position")
    fun observe(userId: String, routeId: String, version: Int): Flow<List<PointEntity>>
    @Query("DELETE FROM route_points WHERE userId = :userId")
    suspend fun clear(userId: String)
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveAll(items: List<PointEntity>)
}

@Dao
interface ChangeDao {
    @Query("SELECT * FROM route_changes WHERE userId = :userId AND status IN ('pendente', 'recebida') ORDER BY expiresAt")
    fun observePending(userId: String): Flow<List<ChangeEntity>>
    @Query("DELETE FROM route_changes WHERE userId = :userId")
    suspend fun clear(userId: String)
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveAll(items: List<ChangeEntity>)
}

@Dao
interface OutboxDao {
    @Query("SELECT * FROM event_outbox WHERE userId = :userId ORDER BY occurredAt")
    fun observeAll(userId: String): Flow<List<OutboxEventEntity>>
    @Query("SELECT * FROM event_outbox WHERE userId = :userId AND routeId = :routeId ORDER BY occurredAt")
    suspend fun getForRoute(userId: String, routeId: String): List<OutboxEventEntity>
    @Query("SELECT * FROM event_outbox WHERE userId = :userId AND state IN ('PENDENTE', 'ENVIADO') ORDER BY occurredAt LIMIT :limit")
    suspend fun nextBatch(userId: String, limit: Int): List<OutboxEventEntity>
    @Query("UPDATE event_outbox SET state = :state, rejectionReason = :reason WHERE userId = :userId AND id = :id")
    suspend fun setState(userId: String, id: String, state: String, reason: String? = null)
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(item: OutboxEventEntity)
}

@Database(
    entities = [CollaboratorEntity::class, RouteEntity::class, PointEntity::class, ChangeEntity::class, OutboxEventEntity::class],
    version = 2,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun collaboratorDao(): CollaboratorDao
    abstract fun routeDao(): RouteDao
    abstract fun pointDao(): PointDao
    abstract fun changeDao(): ChangeDao
    abstract fun outboxDao(): OutboxDao

    companion object {
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(database: SupportSQLiteDatabase) {
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `scheduledAt` TEXT")
            }
        }

        fun create(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "rota-mobile.db")
                .addMigrations(MIGRATION_1_2)
                .build()
    }
}
