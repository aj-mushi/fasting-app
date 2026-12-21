package com.ajmushi.fasting

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.ajmushi.fasting.Store.scheduledReminderCount
import org.json.JSONArray

/**
 * Reminders the web app plans (public/js/lib/reminders.js and nudges.js) as local notifications.
 * Each call replaces the whole list, as on iPhone. Alarms are "allow while idle" but not exact,
 * so Android may deliver one a few minutes late to save battery; that needs no extra permission.
 */
object Reminders {
    private const val MAX = 60

    fun schedule(ctx: Context, jobs: JSONArray): Int {
        Store.setReminderJobs(ctx, jobs)
        return arm(ctx)
    }

    /** Set alarms for the stored jobs that are still in the future (also after a restart). */
    fun arm(ctx: Context): Int {
        val am = ctx.getSystemService(AlarmManager::class.java)
        for (i in 0 until ctx.scheduledReminderCount) am.cancel(intent(ctx, i, null, null, null))
        val jobs = Store.reminderJobs(ctx)
        val now = System.currentTimeMillis()
        var count = 0
        for (i in 0 until jobs.length()) {
            if (count >= MAX) break
            val job = jobs.optJSONObject(i) ?: continue
            val at = job.optDouble("at", 0.0).toLong()
            if (at <= now) continue
            val pi = intent(ctx, count, job.optString("title", "Funga"), job.optString("body", ""), job.optString("tag", "fast"))
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            count++
        }
        ctx.scheduledReminderCount = count
        return count
    }

    private fun intent(ctx: Context, slot: Int, title: String?, body: String?, tag: String?): PendingIntent {
        val i = Intent(ctx, ReminderReceiver::class.java).setAction("com.ajmushi.fasting.REMINDER.$slot")
        if (title != null) i.putExtra("title", title).putExtra("body", body).putExtra("tag", tag)
        return PendingIntent.getBroadcast(ctx, 100 + slot, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        FastNotification.ensureChannels(ctx)
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (!nm.areNotificationsEnabled()) return
        val tag = intent.getStringExtra("tag") ?: "fast"
        val n = Notification.Builder(ctx, FastNotification.CHANNEL_REMINDERS)
            .setSmallIcon(R.drawable.ic_stat_fast)
            .setColor(ctx.getColor(R.color.accent))
            .setContentTitle(intent.getStringExtra("title") ?: "Funga")
            .setContentText(intent.getStringExtra("body") ?: "")
            .setStyle(Notification.BigTextStyle().bigText(intent.getStringExtra("body") ?: ""))
            .setAutoCancel(true)
            .setContentIntent(MainActivity.openIntent(ctx, "fasting://fast"))
            .build()
        // One notification per kind (fast, water, meal...), so a new one replaces the last.
        nm.notify(tag, 2, n)
    }
}

/** After a restart or an app update, put the alarms and the fast notification back. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        Reminders.arm(ctx)
        FastNotification.update(ctx)
        Widgets.refreshAll(ctx)
    }
}
