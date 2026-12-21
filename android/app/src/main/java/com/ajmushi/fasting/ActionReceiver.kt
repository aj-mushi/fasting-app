package com.ajmushi.fasting

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject

/**
 * Buttons on the fast notification. The tap is recorded straight away (so it counts even if the
 * app is closed) and handed to the web app the next time it runs, like the iPhone app's widget taps.
 */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val now = System.currentTimeMillis()
        when (intent.action) {
            TICK -> FastNotification.update(ctx)
            END_FAST -> {
                val fast = Store.activeFast(ctx) ?: return FastNotification.update(ctx)
                Store.addPendingAction(ctx, JSONObject().put("type", "endFast").put("id", fast.id).put("at", now))
                Store.setActiveFast(ctx, null)
                Store.setLastEnd(ctx, now)
                FastNotification.update(ctx)
                MainActivity.onPendingAction()
            }
            EXTEND_FAST -> {
                val fast = Store.activeFast(ctx) ?: return FastNotification.update(ctx)
                Store.addPendingAction(ctx, JSONObject().put("type", "extendFast").put("id", fast.id).put("at", now).put("hours", 1))
                Store.setActiveFast(ctx, fast.copy(goalHours = fast.goalHours + 1))
                FastNotification.update(ctx)
                MainActivity.onPendingAction()
            }
        }
    }

    companion object {
        const val END_FAST = "com.ajmushi.fasting.END_FAST"
        const val EXTEND_FAST = "com.ajmushi.fasting.EXTEND_FAST"
        const val TICK = "com.ajmushi.fasting.TICK"
    }
}
