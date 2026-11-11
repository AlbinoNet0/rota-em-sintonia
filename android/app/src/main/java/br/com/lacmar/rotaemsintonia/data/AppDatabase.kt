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
    val parentCode: String? = null,
    val parentName: String? = null,
    val subrouteId: String? = null,
    val subrouteName: String? = null,
    val weekday: Int? = null,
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
    val arrivalTime: String? = null,
    val departureTime: String? = null,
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

@Entity(
    tableName = "route_tracking",
    primaryKeys = ["userId", "routeId"],
    indices = [Index(value = ["userId", "state"])],
)
data class RouteTrackingEntity(
    val userId: String,
    val routeId: String,
    val startedAtEpochMs: Long,
    val state: String,
)

@Entity(
    tableName = "route_track_points",
    primaryKeys = ["userId", "id"],
    indices = [
        Index(value = ["userId", "routeId", "occurredAt"]),
        Index(value = ["userId", "state", "occurredAt"]),
    ],
)
data class RouteTrackPointEntity(
    val userId: String,
    val id: String,
    val routeId: String,
    val collaboratorId: String,
    val lat: Double,
    val lng: Double,
    val accuracy: Double,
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
    @Query("DELETE FROM routes WHERE userId = :userId AND status NOT IN ('finalizada', 'incompleta')")
    suspend fun clearActive(userId: String)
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

@Dao
interface RouteTrackingDao {
    @Query("SELECT * FROM route_tracking WHERE userId = :userId AND routeId = :routeId LIMIT 1")
    fun observe(userId: String, routeId: String): Flow<RouteTrackingEntity?>

    @Query("SELECT * FROM route_tracking WHERE userId = :userId AND routeId = :routeId LIMIT 1")
    suspend fun get(userId: String, routeId: String): RouteTrackingEntity?

    @Query("SELECT * FROM route_tracking WHERE userId = :userId AND state IN ('COLETANDO', 'PAUSADA') ORDER BY startedAtEpochMs LIMIT 1")
    suspend fun getActive(userId: String): RouteTrackingEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun save(item: RouteTrackingEntity)

    @Query("UPDATE route_tracking SET state = :state WHERE userId = :userId AND routeId = :routeId")
    suspend fun setState(userId: String, routeId: String, state: String)
}

@Dao
interface RouteTrackPointDao {
    @Query("SELECT * FROM route_track_points WHERE userId = :userId AND routeId = :routeId ORDER BY occurredAt, id")
    fun observeForRoute(userId: String, routeId: String): Flow<List<RouteTrackPointEntity>>

    @Query("SELECT * FROM route_track_points WHERE userId = :userId AND routeId = :routeId ORDER BY occurredAt DESC, id DESC LIMIT 1")
    suspend fun latestForRoute(userId: String, routeId: String): RouteTrackPointEntity?

    @Query("SELECT COUNT(*) FROM route_track_points WHERE userId = :userId AND state IN ('PENDENTE', 'ENVIADO')")
    fun observePendingCount(userId: String): Flow<Int>

    @Query("SELECT * FROM route_track_points AS t WHERE t.userId = :userId AND t.state IN ('PENDENTE', 'ENVIADO') AND EXISTS (SELECT 1 FROM event_outbox AS f WHERE f.userId = t.userId AND f.routeId = t.routeId AND f.type = 'finalizacao' AND f.state != 'REJEITADO') ORDER BY t.occurredAt, t.id LIMIT :limit")
    suspend fun nextBatch(userId: String, limit: Int): List<RouteTrackPointEntity>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(item: RouteTrackPointEntity)

    @Query("UPDATE route_track_points SET state = :state, rejectionReason = :reason WHERE userId = :userId AND id = :id")
    suspend fun setState(userId: String, id: String, state: String, reason: String? = null)
}

@Database(
    entities = [CollaboratorEntity::class, RouteEntity::class, PointEntity::class, ChangeEntity::class, OutboxEventEntity::class, RouteTrackingEntity::class, RouteTrackPointEntity::class],
    version = 4,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun collaboratorDao(): CollaboratorDao
    abstract fun routeDao(): RouteDao
    abstract fun pointDao(): PointDao
    abstract fun changeDao(): ChangeDao
    abstract fun outboxDao(): OutboxDao
    abstract fun routeTrackingDao(): RouteTrackingDao
    abstract fun routeTrackPointDao(): RouteTrackPointDao

    companion object {
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(database: SupportSQLiteDatabase) {
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `scheduledAt` TEXT")
            }
        }

        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(database: SupportSQLiteDatabase) {
                database.execSQL("CREATE TABLE IF NOT EXISTS `route_tracking` (`userId` TEXT NOT NULL, `routeId` TEXT NOT NULL, `startedAtEpochMs` INTEGER NOT NULL, `state` TEXT NOT NULL, PRIMARY KEY(`userId`, `routeId`))")
                database.execSQL("CREATE INDEX IF NOT EXISTS `index_route_tracking_userId_state` ON `route_tracking` (`userId`, `state`)")
                database.execSQL("CREATE TABLE IF NOT EXISTS `route_track_points` (`userId` TEXT NOT NULL, `id` TEXT NOT NULL, `routeId` TEXT NOT NULL, `collaboratorId` TEXT NOT NULL, `lat` REAL NOT NULL, `lng` REAL NOT NULL, `accuracy` REAL NOT NULL, `occurredAt` TEXT NOT NULL, `deviceId` TEXT NOT NULL, `state` TEXT NOT NULL, `rejectionReason` TEXT, PRIMARY KEY(`userId`, `id`))")
                database.execSQL("CREATE INDEX IF NOT EXISTS `index_route_track_points_userId_routeId_occurredAt` ON `route_track_points` (`userId`, `routeId`, `occurredAt`)")
                database.execSQL("CREATE INDEX IF NOT EXISTS `index_route_track_points_userId_state_occurredAt` ON `route_track_points` (`userId`, `state`, `occurredAt`)")
            }
        }

        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(database: SupportSQLiteDatabase) {
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `parentCode` TEXT")
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `parentName` TEXT")
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `subrouteId` TEXT")
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `subrouteName` TEXT")
                database.execSQL("ALTER TABLE `routes` ADD COLUMN `weekday` INTEGER")
                database.execSQL("ALTER TABLE `route_points` ADD COLUMN `arrivalTime` TEXT")
                database.execSQL("ALTER TABLE `route_points` ADD COLUMN `departureTime` TEXT")
            }
        }

        fun create(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "rota-mobile.db")
                .addMigrations(MIGRATION_1_2)
                .addMigrations(MIGRATION_2_3)
                .addMigrations(MIGRATION_3_4)
                .build()
    }
}

