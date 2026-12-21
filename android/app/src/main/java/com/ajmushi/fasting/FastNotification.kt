package com.ajmushi.fasting

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.os.SystemClock
import java.text.DateFormat
import java.util.Date
import kotlin.math.roundToInt

/**
 * The running fast as an ongoing notification: a live timer, a progress bar to the goal, and
 * End fast and +1 hour buttons. On Android 16 it is promoted to a Live Update, which also shows
 * as a chip in the status bar and on the lock screen. This is Android's version of the iPhone
 * app's Live Activity (ios/FastingWidgets/FastLiveActivity.swift).
 */
object FastNotification {
    const val CHANNEL_FAST = "fast"
    const val CHANNEL_REMINDERS = "reminders"
    private const val ID = 1
    private const val TICK_MINUTES = 15L

    fun ensureChannels(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_FAST, ctx.getString(R.string.channel_fast), NotificationManager.IMPORTANCE_LOW).apply {
                description = ctx.getString(R.string.channel_fast_desc)
                setShowBadge(false)
            }
        )
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_REMINDERS, ctx.getString(R.string.channel_reminders), NotificationManager.IMPORTANCE_HIGH).apply {
                description = ctx.getString(R.string.channel_reminders_desc)
            }
        )
    }

    /** Show, refresh or remove the notification so it matches the stored fast. */
    fun update(ctx: Context) {
        ensureChannels(ctx)
        val nm = ctx.getSystemService(NotificationManager::class.java)
        val fast = Store.activeFast(ctx)
        if (fast == null) {
            nm.cancel(ID)
            cancelTick(ctx)
            return
        }
        if (!nm.areNotificationsEnabled()) return

        val now = System.currentTimeMillis()
        val total = (fast.goalAt - fast.start).coerceAtLeast(1)
        val elapsed = (now - fast.start).coerceAtLeast(0)
        val reached = now >= fast.goalAt
        val percent = ((elapsed * 100.0) / total).roundToInt().coerceIn(0, 100)
        val goal = formatHours(fast.goalHours)
        val time = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(fast.goalAt))

        val builder = Notification.Builder(ctx, CHANNEL_FAST)
            .setSmallIcon(R.drawable.ic_stat_fast)
            .setColor(ctx.getColor(R.color.accent))
            .setContentTitle(if (reached) "Goal reached · $goal fast" else "Fasting · $goal goal")
            .setContentText(if (reached) "End your fast whenever you're ready." else "Goal at $time · $percent%")
            .setWhen(fast.start)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(MainActivity.openIntent(ctx, "fasting://fast"))
            .addAction(action(ctx, ActionReceiver.END_FAST, ctx.getString(R.string.end_fast), fast.id))
            .addAction(action(ctx, ActionReceiver.EXTEND_FAST, ctx.getString(R.string.plus_hour), fast.id))

        if (Build.VERSION.SDK_INT >= 36) {
            builder.setStyle(Notification.ProgressStyle().setProgress(percent))
            // Notification.EXTRA_REQUEST_PROMOTED_ONGOING, set by key so it also works before Android 16 QPR2.
            builder.extras.putBoolean("android.requestPromotedOngoing", true)
        } else {
            builder.setProgress(100, percent, false)
        }
        nm.notify(ID, builder.build())
        scheduleTick(ctx, if (reached) null else minOf(fast.goalAt, now + TICK_MINUTES * 60_000))
    }

    private fun action(ctx: Context, what: String, label: String, fastId: String): Notification.Action {
        val intent = Intent(ctx, ActionReceiver::class.java).setAction(what).putExtra("id", fastId)
        val pi = PendingIntent.getBroadcast(ctx, what.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return Notification.Action.Builder(Icon.createWithResource(ctx, R.drawable.ic_stat_fast), label, pi).build()
    }

    // The progress bar moves every 15 minutes and flips to "Goal reached" at the goal.
    // Inexact alarms: they need no special permission and Android groups them to save battery.
    private fun tickIntent(ctx: Context): PendingIntent =
        PendingIntent.getBroadcast(ctx, 7, Intent(ctx, ActionReceiver::class.java).setAction(ActionReceiver.TICK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun scheduleTick(ctx: Context, at: Long?) {
        val am = ctx.getSystemService(AlarmManager::class.java)
        if (at == null) { am.cancel(tickIntent(ctx)); return }
        val delay = (at - System.currentTimeMillis()).coerceAtLeast(60_000)
        am.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + delay, tickIntent(ctx))
    }

    private fun cancelTick(ctx: Context) = ctx.getSystemService(AlarmManager::class.java).cancel(tickIntent(ctx))

    fun formatHours(h: Double): String = if (h == h.toLong().toDouble()) "${h.toLong()}h" else "${"%.1f".format(h)}h"
}
