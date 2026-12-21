package com.ajmushi.fasting

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Quick Settings tiles, Android's version of the iPhone app's Control Center controls. */
object Tiles {
    fun refresh(ctx: Context) {
        TileService.requestListeningState(ctx, ComponentName(ctx, FastTile::class.java))
    }

    fun send(ctx: Context, action: String) =
        ctx.sendBroadcast(Intent(ctx, ActionReceiver::class.java).setAction(action))
}

/** Start a fast, or end the running one. Shows as on while fasting. */
class FastTile : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        val fast = Store.activeFast(this)
        tile.state = if (fast != null) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = getString(R.string.tile_fast)
        tile.icon = Icon.createWithResource(this, R.drawable.ic_stat_fast)
        if (Build.VERSION.SDK_INT >= 29) {
            tile.subtitle = if (fast != null) {
                "${Widgets.duration(System.currentTimeMillis() - fast.start)} of ${FastNotification.formatHours(fast.goalHours)}"
            } else "Tap to start"
        }
        tile.updateTile()
    }

    override fun onClick() {
        Tiles.send(this, if (Store.activeFast(this) != null) ActionReceiver.END_FAST else ActionReceiver.START_FAST)
        qsTile?.let { it.state = if (it.state == Tile.STATE_ACTIVE) Tile.STATE_INACTIVE else Tile.STATE_ACTIVE; it.updateTile() }
    }
}

/** One glass of water. */
class WaterTile : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_INACTIVE
        tile.label = getString(R.string.tile_water)
        tile.icon = Icon.createWithResource(this, R.drawable.ic_tile_water)
        if (Build.VERSION.SDK_INT >= 29) {
            val s = WidgetState.load(this)
            tile.subtitle = "${Widgets.water(s.waterMl, s.waterOz)} · tap +${Widgets.water(s.glassMl, s.waterOz)}"
        }
        tile.updateTile()
    }

    override fun onClick() {
        Tiles.send(this, ActionReceiver.ADD_WATER)
        onStartListening()
    }
}

/** Opens Log > Weight. */
class WeightTile : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_INACTIVE
        tile.label = getString(R.string.tile_weight)
        tile.icon = Icon.createWithResource(this, R.drawable.ic_tile_weight)
        tile.updateTile()
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    override fun onClick() {
        val pi: PendingIntent = MainActivity.openIntent(this, "fasting://log/weight")
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(pi)
        else @Suppress("DEPRECATION") startActivityAndCollapse(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("fasting://log/weight"), this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
