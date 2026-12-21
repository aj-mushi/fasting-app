package com.ajmushi.fasting

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID

/**
 * Buttons on the fast notification, widgets and Quick Settings tiles. The tap is recorded straight away (so it counts even if the
 * app is closed) and handed to the web app the next time it runs, like the iPhone app's widget taps.
 */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val now = System.currentTimeMillis()
        when (intent.action) {
            TICK -> { FastNotification.update(ctx); Widgets.refreshAll(ctx) }
            START_FAST -> {
                if (Store.activeFast(ctx) != null) return
                val hours = (Store.widgetData(ctx)?.optDouble("fastGoalHours", 16.0) ?: 16.0).takeIf { it > 0 } ?: 16.0
                val id = UUID.randomUUID().toString()
                Store.addPendingAction(ctx, JSONObject().put("type", "startFast").put("id", id).put("at", now).put("hours", hours))
                Store.setActiveFast(ctx, Store.ActiveFast(id, now, hours))
                changed(ctx)
            }
            ADD_WATER -> {
                val data = Store.widgetData(ctx) ?: JSONObject()
                val water = data.optJSONObject("water") ?: JSONObject()
                val ml = water.optDouble("glassMl", 250.0).takeIf { it > 0 } ?: 250.0
                Store.addPendingAction(ctx, JSONObject().put("type", "addWater").put("id", UUID.randomUUID().toString()).put("at", now).put("ml", ml))
                // Count it on the widget straight away; the app sends the real numbers when it next runs.
                val today = LocalDate.now().toString()
                val before = if (data.optString("day") == today) water.optDouble("ml", 0.0) else 0.0
                data.put("day", today).put("water", water.put("ml", before + ml))
                Store.setWidgetData(ctx, data)
                changed(ctx)
            }
            END_FAST -> {
                val fast = Store.activeFast(ctx) ?: return FastNotification.update(ctx)
                Store.addPendingAction(ctx, JSONObject().put("type", "endFast").put("id", fast.id).put("at", now))
                Store.setActiveFast(ctx, null)
                Store.setLastEnd(ctx, now)
                changed(ctx)
            }
            EXTEND_FAST -> {
                val fast = Store.activeFast(ctx) ?: return FastNotification.update(ctx)
                Store.addPendingAction(ctx, JSONObject().put("type", "extendFast").put("id", fast.id).put("at", now).put("hours", 1))
                Store.setActiveFast(ctx, fast.copy(goalHours = fast.goalHours + 1))
                changed(ctx)
            }
        }
    }

    private fun changed(ctx: Context) {
        FastNotification.update(ctx)
        Widgets.refreshAll(ctx)
        Tiles.refresh(ctx)
        MainActivity.onPendingAction()
    }

    companion object {
        const val START_FAST = "com.ajmushi.fasting.START_FAST"
        const val ADD_WATER = "com.ajmushi.fasting.ADD_WATER"
        const val END_FAST = "com.ajmushi.fasting.END_FAST"
        const val EXTEND_FAST = "com.ajmushi.fasting.EXTEND_FAST"
        const val TICK = "com.ajmushi.fasting.TICK"
    }
}
