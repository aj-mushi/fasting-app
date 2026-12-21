package com.ajmushi.fasting

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * What the native side remembers between launches: the running fast (for the notification and
 * widgets), the widget numbers, taps made while the app was closed, and scheduled reminders.
 * The web app's own data stays in its IndexedDB; this is only a copy of what Android needs.
 */
object Store {
    private fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences("funga", Context.MODE_PRIVATE)

    data class ActiveFast(val id: String, val start: Long, val goalHours: Double) {
        val goalAt: Long get() = start + (goalHours * 3_600_000).toLong()
        fun toJson(): JSONObject = JSONObject().put("id", id).put("start", start).put("goalHours", goalHours)

        companion object {
            fun from(o: JSONObject?): ActiveFast? {
                if (o == null || !o.has("id") || !o.has("start")) return null
                val goal = o.optDouble("goalHours", 16.0)
                return ActiveFast(o.getString("id"), o.getDouble("start").toLong(), if (goal > 0) goal else 16.0)
            }
        }
    }

    fun activeFast(ctx: Context): ActiveFast? =
        prefs(ctx).getString("activeFast", null)?.let { runCatching { ActiveFast.from(JSONObject(it)) }.getOrNull() }

    fun setActiveFast(ctx: Context, fast: ActiveFast?) {
        prefs(ctx).edit().apply {
            if (fast == null) remove("activeFast") else putString("activeFast", fast.toJson().toString())
        }.apply()
    }

    fun lastEnd(ctx: Context): Long? = prefs(ctx).getLong("lastEnd", 0L).takeIf { it > 0 }
    fun setLastEnd(ctx: Context, at: Long?) {
        prefs(ctx).edit().apply { if (at == null) remove("lastEnd") else putLong("lastEnd", at) }.apply()
    }

    /** Today's numbers for the widgets, as made by public/js/lib/widgets.js. */
    fun widgetData(ctx: Context): JSONObject? =
        prefs(ctx).getString("widgetData", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    fun setWidgetData(ctx: Context, data: JSONObject) {
        prefs(ctx).edit().putString("widgetData", data.toString()).apply()
    }

    // Taps on the notification (and later widgets and tiles) that the web app hasn't recorded yet.
    @Synchronized
    fun addPendingAction(ctx: Context, action: JSONObject) {
        val list = pendingActions(ctx).put(action)
        prefs(ctx).edit().putString("pendingActions", list.toString()).apply()
    }

    fun pendingActions(ctx: Context): JSONArray =
        prefs(ctx).getString("pendingActions", null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()

    fun hasPendingActions(ctx: Context): Boolean = pendingActions(ctx).length() > 0

    @Synchronized
    fun takePendingActions(ctx: Context): JSONArray {
        val list = pendingActions(ctx)
        prefs(ctx).edit().remove("pendingActions").apply()
        return list
    }

    /** Reminders as last sent by the web app: [{ at, title, body, tag }]. */
    fun reminderJobs(ctx: Context): JSONArray =
        prefs(ctx).getString("reminderJobs", null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()

    fun setReminderJobs(ctx: Context, jobs: JSONArray) {
        prefs(ctx).edit().putString("reminderJobs", jobs.toString()).apply()
    }

    var Context.scheduledReminderCount: Int
        get() = prefs(this).getInt("reminderCount", 0)
        set(v) = prefs(this).edit().putInt("reminderCount", v).apply()

    /** The colour behind the status and navigation bars, so the next launch starts in the right theme. */
    fun barColor(ctx: Context): String? = prefs(ctx).getString("barColor", null)
    fun setBarColor(ctx: Context, value: String?) {
        prefs(ctx).edit().apply { if (value == null) remove("barColor") else putString("barColor", value) }.apply()
    }

    fun appLock(ctx: Context): Boolean = prefs(ctx).getBoolean("appLock", false)
    fun setAppLock(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean("appLock", on).apply()

    fun askedNotifications(ctx: Context): Boolean = prefs(ctx).getBoolean("askedNotifications", false)
    fun setAskedNotifications(ctx: Context) = prefs(ctx).edit().putBoolean("askedNotifications", true).apply()
}
