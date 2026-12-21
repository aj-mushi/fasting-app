package com.ajmushi.fasting

import android.content.Context
import android.content.pm.PackageManager
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Volume
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlin.math.roundToLong
import kotlin.reflect.KClass

/**
 * Health Connect sync, driven by the web app (public/js/health.js) with the same messages as the
 * iPhone app's Apple Health sync (ios/Fasting/Health.swift):
 *
 * - write: weigh-ins, water and meals logged in the app go to Health Connect. Each record carries
 *   the app's id as its client record id, so an edit replaces it and a delete removes it.
 * - read: weigh-ins, water and meals other apps saved (a smart scale, a food diary), from the
 *   changes tokens the web app sends back each time. Funga's own records are left out.
 * - activity: daily steps, distance, active calories, exercise minutes and workouts.
 *
 * Health Connect has no type for fasting, so fasts stay in the app.
 */
class Health(private val activity: MainActivity) {
    private val ctx: Context get() = activity.applicationContext

    private val imported: List<Pair<String, KClass<out Record>>> = listOf(
        "weights" to WeightRecord::class, "water" to HydrationRecord::class, "meals" to NutritionRecord::class,
    )

    val permissions: Set<String> = setOf(
        HealthPermission.getReadPermission(WeightRecord::class), HealthPermission.getWritePermission(WeightRecord::class),
        HealthPermission.getReadPermission(HydrationRecord::class), HealthPermission.getWritePermission(HydrationRecord::class),
        HealthPermission.getReadPermission(NutritionRecord::class), HealthPermission.getWritePermission(NutritionRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY, // more than 30 days back
    )

    private fun available() = HealthConnectClient.getSdkStatus(ctx) == HealthConnectClient.SDK_AVAILABLE
    private val client by lazy { HealthConnectClient.getOrCreate(ctx) }

    suspend fun handle(body: JSONObject): JSONObject {
        if (!available()) return JSONObject().put("available", false)
        return try {
            when (body.optString("action")) {
                "status" -> status()
                "connect" -> {
                    activity.requestHealthPermissions(permissions)
                    ctx.getSharedPreferences("funga", Context.MODE_PRIVATE).edit().putBoolean("healthAsked", true).apply()
                    status()
                }
                "write" -> write(body)
                "read" -> read(body)
                else -> JSONObject().put("error", "Unknown Health action")
            }
        } catch (e: Exception) {
            JSONObject().put("error", e.message ?: "Health Connect failed")
        }
    }

    private suspend fun status(): JSONObject {
        val granted = client.permissionController.getGrantedPermissions()
        val canWrite = JSONObject()
        for ((store, type) in imported) canWrite.put(store, HealthPermission.getWritePermission(type) in granted)
        val asked = ctx.getSharedPreferences("funga", Context.MODE_PRIVATE).getBoolean("healthAsked", false)
        return JSONObject().put("available", true).put("asked", asked || granted.isNotEmpty()).put("canWrite", canWrite)
    }

    // ---------- App -> Health Connect ----------

    private val prefix = "fasting-app:"

    /** body: { records: [{ store, id, at, version, kg | ml | kcal, protein?, carbs?, fat?, name? }], deleted: [id] } */
    private suspend fun write(body: JSONObject): JSONObject {
        val granted = client.permissionController.getGrantedPermissions()
        val records = body.optJSONArray("records") ?: JSONArray()
        val deleted = body.optJSONArray("deleted") ?: JSONArray()
        val zone = ZoneId.systemDefault()

        // Deletes, and edits (removed first, then saved again with the same client id).
        val gone = (0 until deleted.length()).map { prefix + deleted.optString(it) }
        for ((_, type) in imported) {
            if (HealthPermission.getWritePermission(type) !in granted) continue
            val ids = gone + (0 until records.length()).mapNotNull { records.optJSONObject(it)?.optString("id")?.let { id -> prefix + id } }
            if (ids.isNotEmpty()) runCatching { client.deleteRecords(type, emptyList(), ids) }
        }

        val out = mutableListOf<Record>()
        for (i in 0 until records.length()) {
            val r = records.optJSONObject(i) ?: continue
            val id = r.optString("id").ifEmpty { continue }
            val at = Instant.ofEpochMilli(r.optDouble("at", 0.0).roundToLong())
            val offset = zone.rules.getOffset(at)
            val meta = Metadata.manualEntry(clientRecordId = prefix + id, clientRecordVersion = r.optDouble("version", 0.0).roundToLong())
            when (r.optString("store")) {
                "weights" -> if (HealthPermission.getWritePermission(WeightRecord::class) in granted && r.optDouble("kg") > 0) {
                    out += WeightRecord(time = at, zoneOffset = offset, weight = Mass.kilograms(r.getDouble("kg")), metadata = meta)
                }
                "water" -> if (HealthPermission.getWritePermission(HydrationRecord::class) in granted && r.optDouble("ml") > 0) {
                    out += HydrationRecord(startTime = at, startZoneOffset = offset, endTime = at.plusSeconds(60), endZoneOffset = offset,
                        volume = Volume.milliliters(r.getDouble("ml")), metadata = meta)
                }
                "meals" -> if (HealthPermission.getWritePermission(NutritionRecord::class) in granted && r.optDouble("kcal") > 0) {
                    fun grams(key: String) = r.optDouble(key, 0.0).takeIf { it > 0 }?.let { Mass.grams(it) }
                    out += NutritionRecord(startTime = at, startZoneOffset = offset, endTime = at.plusSeconds(60), endZoneOffset = offset,
                        energy = Energy.kilocalories(r.getDouble("kcal")), protein = grams("protein"),
                        totalCarbohydrate = grams("carbs"), totalFat = grams("fat"),
                        name = r.optString("name").takeIf { it.isNotBlank() }, metadata = meta)
                }
            }
        }
        if (out.isNotEmpty()) client.insertRecords(out)
        return JSONObject().put("saved", out.size)
    }

    // ---------- Health Connect -> app ----------

    /**
     * body: { anchors: { weights?, water?, meals? }, since: ms, activityDays: n }. Anchors are Health
     * Connect changes tokens. Returns { added, deleted, anchors, activity, workouts } like iPhone.
     */
    private suspend fun read(body: JSONObject): JSONObject {
        val granted = client.permissionController.getGrantedPermissions()
        val anchors = body.optJSONObject("anchors") ?: JSONObject()
        val since = Instant.ofEpochMilli(body.optDouble("since", 0.0).roundToLong())
        val added = JSONArray()
        val deleted = JSONArray()
        val newAnchors = JSONObject()

        for ((store, type) in imported) {
            if (HealthPermission.getReadPermission(type) !in granted) continue
            var token = anchors.optString(store).takeIf { it.isNotEmpty() }
            if (token != null) {
                var expired = false
                while (true) {
                    val res = client.getChanges(token!!)
                    if (res.changesTokenExpired) { expired = true; break }
                    for (c in res.changes) when (c) {
                        is UpsertionChange -> row(store, c.record)?.let { added.put(it) }
                        is DeletionChange -> deleted.put(c.recordId)
                    }
                    token = res.nextChangesToken
                    if (!res.hasMore) break
                }
                if (expired) token = null
            }
            if (token == null) {
                // First read (or a token older than 30 days): everything since `since`, then a fresh token.
                token = client.getChangesToken(ChangesTokenRequest(setOf(type)))
                var page: String? = null
                do {
                    val res = client.readRecords(ReadRecordsRequest(type, TimeRangeFilter.after(since), pageToken = page))
                    for (rec in res.records) row(store, rec)?.let { added.put(it) }
                    page = res.pageToken
                } while (!page.isNullOrEmpty())
            }
            newAnchors.put(store, token)
        }

        val days = body.optInt("activityDays", 14).coerceIn(1, 800)
        val (activityDays, workouts) = activity(days, granted)
        return JSONObject().put("added", added).put("deleted", deleted).put("anchors", newAnchors)
            .put("activity", activityDays).put("workouts", workouts)
    }

    private fun sourceName(pkg: String): String = runCatching {
        val pm = ctx.packageManager
        val info = if (android.os.Build.VERSION.SDK_INT >= 33) pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
        else @Suppress("DEPRECATION") pm.getApplicationInfo(pkg, 0)
        pm.getApplicationLabel(info).toString()
    }.getOrDefault("Health Connect")

    /** One record from another app as { store, uuid, at, value, name?, source }, or null for Funga's own. */
    private fun row(store: String, rec: Record): JSONObject? {
        val origin = rec.metadata.dataOrigin.packageName
        if (origin == ctx.packageName) return null
        val (at, value, name) = when (rec) {
            is WeightRecord -> Triple(rec.time, rec.weight.inKilograms, null)
            is HydrationRecord -> Triple(rec.startTime, rec.volume.inMilliliters, null)
            is NutritionRecord -> Triple(rec.startTime, rec.energy?.inKilocalories ?: return null, rec.name)
            else -> return null
        }
        return JSONObject().put("store", store).put("uuid", rec.metadata.id).put("at", at.toEpochMilli())
            .put("value", value).put("source", sourceName(origin)).apply { if (name != null) put("name", name) }
    }

    /** Daily steps, distance (m), active calories, exercise minutes and workouts for the last `days` days. */
    private suspend fun activity(days: Int, granted: Set<String>): Pair<JSONArray, JSONArray> {
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val start = today.minusDays((days - 1).toLong()).atStartOfDay()
        val end = LocalDateTime.now(zone)
        val byDay = sortedMapOf<String, JSONObject>()
        fun day(key: String) = byDay.getOrPut(key) { JSONObject().put("day", key) }

        val metrics = buildSet {
            if (HealthPermission.getReadPermission(StepsRecord::class) in granted) add(StepsRecord.COUNT_TOTAL)
            if (HealthPermission.getReadPermission(DistanceRecord::class) in granted) add(DistanceRecord.DISTANCE_TOTAL)
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) in granted) add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
            if (HealthPermission.getReadPermission(ExerciseSessionRecord::class) in granted) add(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)
        }
        if (metrics.isNotEmpty()) {
            val groups = client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(metrics, TimeRangeFilter.between(start, end), Period.ofDays(1)))
            for (g in groups) {
                val d = day(g.startTime.toLocalDate().toString())
                g.result[StepsRecord.COUNT_TOTAL]?.let { d.put("steps", it) }
                g.result[DistanceRecord.DISTANCE_TOTAL]?.let { d.put("distanceM", it.inMeters.roundToLong()) }
                g.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { d.put("activeKcal", it.inKilocalories.roundToLong()) }
                g.result[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.let { d.put("exerciseMin", it.toMinutes()) }
            }
        }

        val list = JSONArray()
        if (HealthPermission.getReadPermission(ExerciseSessionRecord::class) in granted) {
            val startInstant = start.atZone(zone).toInstant()
            var page: String? = null
            val sessions = mutableListOf<ExerciseSessionRecord>()
            do {
                val res = client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, TimeRangeFilter.after(startInstant), pageToken = page))
                sessions += res.records
                page = res.pageToken
            } while (!page.isNullOrEmpty())
            for (w in sessions) {
                val minutes = java.time.Duration.between(w.startTime, w.endTime).toMinutes()
                val key = w.startTime.atZone(zone).toLocalDate().toString()
                val d = day(key)
                d.put("workouts", d.optInt("workouts", 0) + 1)
                d.put("workoutMin", d.optLong("workoutMin", 0) + minutes)
                val item = JSONObject().put("id", w.metadata.id).put("type", workoutName(w.exerciseType))
                    .put("start", w.startTime.toEpochMilli()).put("end", w.endTime.toEpochMilli()).put("min", minutes)
                    .put("source", sourceName(w.metadata.dataOrigin.packageName))
                // Calories and distance during the workout, for recent ones (each is a separate query).
                if (sessions.size <= 60) {
                    val m = metrics.filter { it == ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL || it == DistanceRecord.DISTANCE_TOTAL }.toSet()
                    if (m.isNotEmpty()) runCatching {
                        val r = client.aggregate(AggregateRequest(m, TimeRangeFilter.between(w.startTime, w.endTime)))
                        r[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { item.put("kcal", it.inKilocalories.roundToLong()) }
                        r[DistanceRecord.DISTANCE_TOTAL]?.let { if (it.inMeters > 0) item.put("distanceM", it.inMeters.roundToLong()) }
                    }
                }
                list.put(item)
            }
        }
        return JSONArray(byDay.values) to list
    }

    /** Short type names the web app turns into labels and icons (public/js/lib/activity.js). */
    private fun workoutName(t: Int): String = when (t) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walk"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "run"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING, ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "cycle"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hike"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL, ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swim"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "strength"
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "hiit"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "elliptical"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING, ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "row"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING, ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE -> "stairs"
        ExerciseSessionRecord.EXERCISE_TYPE_DANCING -> "dance"
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER, ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL, ExerciseSessionRecord.EXERCISE_TYPE_TENNIS -> "sport"
        else -> "other"
    }
}
