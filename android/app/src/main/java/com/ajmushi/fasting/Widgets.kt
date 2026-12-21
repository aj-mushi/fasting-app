package com.ajmushi.fasting

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.graphics.ColorUtils
import org.json.JSONObject
import java.text.DateFormat
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Date
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Home screen widgets, Android's versions of the iPhone widgets in ios/FastingWidgets. They draw
 * from the copy of the fast and today's numbers that the web app sends (Store), and their
 * buttons go through ActionReceiver, so they work while the app is closed.
 */
abstract class FungaWidget(private val layout: Int) : AppWidgetProvider() {
    abstract fun fill(ctx: Context, v: RemoteViews, s: WidgetState)

    override fun onUpdate(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
        val state = WidgetState.load(ctx)
        for (id in ids) manager.updateAppWidget(id, RemoteViews(ctx.packageName, layout).also { fill(ctx, it, state) })
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        onUpdate(ctx, manager, intArrayOf(id))
}

/** What every widget reads, with today's numbers zeroed once the day they were made has passed. */
class WidgetState(val fast: Store.ActiveFast?, val lastEnd: Long?, val data: JSONObject, val now: Long) {
    val fresh: Boolean = data.optString("day") == LocalDate.now().toString()
    val goalHours: Double get() = fast?.goalHours ?: data.optDouble("fastGoalHours", 16.0).takeIf { it > 0 } ?: 16.0
    val elapsedHours: Double get() = fast?.let { max(0L, now - it.start) / 3_600_000.0 } ?: 0.0
    val water: JSONObject = data.optJSONObject("water") ?: JSONObject()
    val waterMl: Double get() = if (fresh) water.optDouble("ml", 0.0) else 0.0
    val waterGoal: Double get() = water.optDouble("goalMl", 2500.0).takeIf { it > 0 } ?: 2500.0
    val glassMl: Double get() = water.optDouble("glassMl", 250.0).takeIf { it > 0 } ?: 250.0
    val waterOz: Boolean get() = water.optString("unit") == "oz"

    companion object {
        fun load(ctx: Context) = WidgetState(Store.activeFast(ctx), Store.lastEnd(ctx), Store.widgetData(ctx) ?: JSONObject(), System.currentTimeMillis())
    }
}

object Widgets {
    private val all = listOf(
        FastRingWidget::class.java, ZonesWidget::class.java, WaterWidget::class.java, TodayWidget::class.java,
        StreakWidget::class.java, JourneyWidget::class.java, IdeaWidget::class.java,
    )

    /** Redraw every widget the person has placed. Cheap when there are none. */
    fun refreshAll(ctx: Context) {
        val manager = AppWidgetManager.getInstance(ctx)
        for (cls in all) {
            val ids = manager.getAppWidgetIds(ComponentName(ctx, cls))
            if (ids.isEmpty()) continue
            ctx.sendBroadcast(Intent(ctx, cls).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
        }
    }

    // ---------- Shared pieces ----------

    fun open(ctx: Context, link: String): PendingIntent = MainActivity.openIntent(ctx, link)

    fun action(ctx: Context, what: String): PendingIntent =
        PendingIntent.getBroadcast(ctx, what.hashCode(), Intent(ctx, ActionReceiver::class.java).setAction(what),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    /** A Chronometer that counts up from the start of the fast. */
    fun timer(v: RemoteViews, id: Int, fast: Store.ActiveFast?, now: Long) {
        if (fast == null) { v.setViewVisibility(id, View.GONE); return }
        v.setViewVisibility(id, View.VISIBLE)
        v.setChronometer(id, SystemClock.elapsedRealtime() - (now - fast.start), null, true)
    }

    fun duration(ms: Long): String {
        val m = max(0L, ms / 60_000)
        return if (m >= 60) "${m / 60}h ${m % 60}m" else "${m}m"
    }

    fun clock(at: Long): String = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(at))

    fun water(ml: Double, oz: Boolean): String =
        if (oz) "${NumberFormat.getIntegerInstance().format((ml / 29.5735).roundToInt())} oz"
        else "${NumberFormat.getIntegerInstance().format(ml.roundToInt())} ml"

    // ---------- Drawings (RemoteViews can't draw arcs, so they are bitmaps) ----------

    private fun paint(color: Int, stroke: Float? = null) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color
        if (stroke != null) { style = Paint.Style.STROKE; strokeWidth = stroke; strokeCap = Paint.Cap.ROUND }
    }

    /** A ring filled to `fraction`; past 1, extra laps in the lap colour (as in the app). */
    fun ring(ctx: Context, fraction: Double, color: Int, size: Int = 300, width: Float = 24f): Bitmap {
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val inset = width / 2 + 2
        val box = RectF(inset, inset, size - inset, size - inset)
        c.drawArc(box, 0f, 360f, false, paint(ctx.getColor(R.color.w_track), width))
        val f = max(0.0, fraction)
        val first = min(1.0, f)
        if (first > 0) c.drawArc(box, -90f, (first * 360).toFloat().coerceAtLeast(1f), false, paint(color, width))
        if (f > 1) {
            val lap = f - f.toInt().toDouble()
            val sweep = if (lap == 0.0) 360f else (lap * 360).toFloat()
            c.drawArc(box, -90f, sweep, false, paint(ctx.getColor(R.color.w_lap), width))
        }
        return bmp
    }

    /** The zone bar: Fed, Settling, Fat burning, Ketosis, Autophagy, filled up to now, goal marked. */
    fun zoneBar(ctx: Context, hours: Double, goal: Double, w: Int = 640, h: Int = 64): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val scale = FastZone.scale(hours, goal)
        val fast = ctx.getColor(R.color.w_fast)
        val barTop = h * 0.25f
        val barBottom = h * 0.75f
        val gap = 4f
        for (z in FastZone.shown(scale)) {
            val x0 = (z.from / scale * w).toFloat()
            val x1 = (min(z.to, scale) / scale * w).toFloat()
            val passed = hours >= z.from
            val color = ColorUtils.setAlphaComponent(fast, if (passed) 255 else 60)
            c.drawRoundRect(RectF(x0 + gap / 2, barTop, x1 - gap / 2, barBottom), 10f, 10f, paint(color))
            if (hours in z.from..z.to) {
                // The part of the current zone still ahead is lighter.
                val xNow = (hours / scale * w).toFloat()
                c.drawRect(xNow, barTop, x1 - gap / 2, barBottom, paint(ColorUtils.setAlphaComponent(fast, 60)))
            }
        }
        val ink = ctx.getColor(R.color.w_ink)
        val xGoal = (min(goal, scale) / scale * w).toFloat().coerceIn(3f, w - 3f)
        c.drawRect(xGoal - 3, 0f, xGoal + 3, h.toFloat(), paint(ink))
        if (hours > 0) {
            val xNow = (min(hours, scale) / scale * w).toFloat().coerceIn(10f, w - 10f)
            c.drawCircle(xNow, h / 2f, h * 0.22f, paint(ctx.getColor(R.color.w_bg)))
            c.drawCircle(xNow, h / 2f, h * 0.16f, paint(fast))
        }
        return bmp
    }

    /** Seven dots, Monday first: filled by how much of the goal each day reached. */
    fun weekDots(ctx: Context, week: List<Double?>, w: Int = 420, h: Int = 70): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val step = w / 7f
        val r = min(step, h.toFloat()) * 0.36f
        val fast = ctx.getColor(R.color.w_fast)
        val track = ctx.getColor(R.color.w_track)
        week.forEachIndexed { i, v ->
            val cx = step * i + step / 2
            val cy = h / 2f
            c.drawCircle(cx, cy, r, paint(track))
            if (v == null) return@forEachIndexed
            if (v >= 1) c.drawCircle(cx, cy, r, paint(fast))
            else if (v > 0) c.drawArc(RectF(cx - r, cy - r, cx + r, cy + r), -90f, (v * 360).toFloat(), true, paint(ColorUtils.setAlphaComponent(fast, 170)))
        }
        return bmp
    }

    /** Weight points as a line, with the goal as a dashed line when there is one. */
    fun weightChart(ctx: Context, points: List<Double>, goal: Double?, w: Int = 640, h: Int = 220): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        if (points.size < 2) return bmp
        val c = Canvas(bmp)
        val values = points + listOfNotNull(goal)
        val lo = values.min() - 0.5
        val hi = values.max() + 0.5
        val pad = 8f
        fun y(v: Double) = (pad + (hi - v) / (hi - lo) * (h - 2 * pad)).toFloat()
        fun x(i: Int) = (pad + i.toFloat() / (points.size - 1) * (w - 2 * pad))
        if (goal != null) {
            val p = paint(ctx.getColor(R.color.w_muted), 3f).apply { pathEffect = android.graphics.DashPathEffect(floatArrayOf(10f, 10f), 0f) }
            c.drawLine(pad, y(goal), w - pad, y(goal), p)
        }
        val line = Path()
        points.forEachIndexed { i, v -> if (i == 0) line.moveTo(x(i), y(v)) else line.lineTo(x(i), y(v)) }
        c.drawPath(line, paint(ctx.getColor(R.color.w_fast), 6f).apply { strokeJoin = Paint.Join.ROUND })
        c.drawCircle(x(points.size - 1), y(points.last()), 9f, paint(ctx.getColor(R.color.w_fast)))
        return bmp
    }

    /** Five weeks of fasts, one square a day, darker for longer fasts (as on the iPhone widget). */
    fun heatmap(ctx: Context, hours: List<Double>, goal: Double, w: Int = 640, h: Int = 120): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        // Oldest first, left to right, wrapped into rows.
        val perRow = hours.size.coerceAtMost(18)
        val rows = (hours.size + perRow - 1) / perRow
        val sq = min((w - 4f) / perRow, (h - 4f) / rows) * 0.84f
        val stepX = (w - 4f) / perRow
        val stepY = (h - 4f) / rows
        val fast = ctx.getColor(R.color.w_fast)
        val track = ctx.getColor(R.color.w_track)
        hours.forEachIndexed { i, v ->
            val col = i % perRow
            val row = i / perRow
            val x = 2 + col * stepX + (stepX - sq) / 2
            val y = 2 + row * stepY + (stepY - sq) / 2
            val alpha = if (v <= 0) 0 else (70 + 185 * min(1.0, v / goal)).roundToInt()
            c.drawRoundRect(RectF(x, y, x + sq, y + sq), 6f, 6f, paint(if (v <= 0) track else ColorUtils.setAlphaComponent(fast, alpha)))
        }
        return bmp
    }

    fun glass(ctx: Context, fraction: Double, w: Int = 84, h: Int = 138): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val outline = Path().apply { moveTo(4f, 4f); lineTo(w - 4f, 4f); lineTo(w - 12f, h - 4f); lineTo(12f, h - 4f); close() }
        c.drawPath(outline, paint(ctx.getColor(R.color.w_track)))
        val f = fraction.coerceIn(0.0, 1.0)
        if (f > 0) {
            c.save()
            c.clipPath(outline)
            c.drawRect(0f, (h - 4f) - (f * (h - 8f)).toFloat(), w.toFloat(), h.toFloat(), paint(ctx.getColor(R.color.w_water)))
            c.restore()
        }
        return bmp
    }
}

/** Rough stages of a fast, as in ios/Shared/FastZones.swift and public/js/lib/zones.js. */
data class FastZone(val name: String, val short: String, val from: Double, val to: Double) {
    companion object {
        val all = listOf(
            FastZone("Fed", "FED", 0.0, 4.0),
            FastZone("Settling", "SETTLING", 4.0, 12.0),
            FastZone("Fat burning", "FAT BURN", 12.0, 18.0),
            FastZone("Ketosis", "KETOSIS", 18.0, 24.0),
            FastZone("Autophagy", "AUTOPHAGY", 24.0, 72.0),
        )
        fun at(hours: Double) = all.lastOrNull { hours >= it.from } ?: all[0]
        fun next(hours: Double) = all.firstOrNull { it.from > hours }
        fun scale(hours: Double, goal: Double) = if (max(hours, goal) >= 24) 36.0 else 24.0
        fun shown(scale: Double) = all.filter { it.from < scale }
    }
}

// ---------- The widgets ----------

class FastRingWidget : FungaWidget(R.layout.widget_fast) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://fast"))
        val fast = s.fast
        if (fast == null) {
            v.setImageViewBitmap(R.id.ring, Widgets.ring(ctx, 0.0, ctx.getColor(R.color.w_fast)))
            v.setTextViewText(R.id.label, "NOT FASTING")
            Widgets.timer(v, R.id.timer, null, s.now)
            v.setTextViewText(R.id.sub, s.lastEnd?.let { "Ate ${Widgets.duration(s.now - it)} ago" } ?: "")
            v.setViewVisibility(R.id.start, View.VISIBLE)
            v.setTextViewText(R.id.start, "Start ${FastNotification.formatHours(s.goalHours)}")
            v.setOnClickPendingIntent(R.id.start, Widgets.action(ctx, ActionReceiver.START_FAST))
            return
        }
        val fraction = s.elapsedHours / fast.goalHours
        v.setImageViewBitmap(R.id.ring, Widgets.ring(ctx, fraction, ctx.getColor(R.color.w_fast)))
        v.setTextViewText(R.id.label, FastZone.at(s.elapsedHours).short)
        Widgets.timer(v, R.id.timer, fast, s.now)
        v.setTextViewText(R.id.sub, if (fraction >= 1) "Goal reached" else "of ${FastNotification.formatHours(fast.goalHours)}")
        v.setViewVisibility(R.id.start, View.GONE)
    }
}

class ZonesWidget : FungaWidget(R.layout.widget_zones) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://fast"))
        val fast = s.fast
        val hours = s.elapsedHours
        v.setImageViewBitmap(R.id.bar, Widgets.zoneBar(ctx, hours, s.goalHours))
        Widgets.timer(v, R.id.timer, fast, s.now)
        if (fast == null) {
            v.setTextViewText(R.id.label, "Not fasting")
            v.setTextViewText(R.id.sub, s.lastEnd?.let { "Last fast ended ${Widgets.duration(s.now - it)} ago" } ?: "Start a fast to see its stages")
            v.setTextViewText(R.id.start, "Start ${FastNotification.formatHours(s.goalHours)} fast")
            v.setOnClickPendingIntent(R.id.start, Widgets.action(ctx, ActionReceiver.START_FAST))
            v.setViewVisibility(R.id.extend, View.GONE)
            return
        }
        val zone = FastZone.at(hours)
        val next = FastZone.next(hours)
        v.setTextViewText(R.id.label, zone.name)
        val goal = if (s.now >= fast.goalAt) "Goal reached" else "Goal at ${Widgets.clock(fast.goalAt)}"
        v.setTextViewText(R.id.sub, if (next != null) "$goal · ${next.name} in ${Widgets.duration(((next.from - hours) * 3_600_000).toLong())}" else goal)
        v.setTextViewText(R.id.start, ctx.getString(R.string.end_fast))
        v.setOnClickPendingIntent(R.id.start, Widgets.action(ctx, ActionReceiver.END_FAST))
        v.setViewVisibility(R.id.extend, View.VISIBLE)
        v.setOnClickPendingIntent(R.id.extend, Widgets.action(ctx, ActionReceiver.EXTEND_FAST))
    }
}

class WaterWidget : FungaWidget(R.layout.widget_water) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://log/water"))
        v.setTextViewText(R.id.value, Widgets.water(s.waterMl, s.waterOz))
        val glasses = (s.waterMl / s.glassMl).roundToInt()
        val total = (s.waterGoal / s.glassMl).roundToInt()
        v.setTextViewText(R.id.sub, "$glasses of $total glasses")
        v.setImageViewBitmap(R.id.glass, Widgets.glass(ctx, s.waterMl / s.waterGoal))
        v.setTextViewText(R.id.add, "+ ${Widgets.water(s.glassMl, s.waterOz)}")
        v.setOnClickPendingIntent(R.id.add, Widgets.action(ctx, ActionReceiver.ADD_WATER))
    }
}

class TodayWidget : FungaWidget(R.layout.widget_today) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://fast"))
        val fast = s.fast
        v.setImageViewBitmap(R.id.ring_fast, Widgets.ring(ctx, if (fast != null) s.elapsedHours / fast.goalHours else 0.0, ctx.getColor(R.color.w_fast), 220, 22f))
        v.setTextViewText(R.id.value_fast, if (fast != null) Widgets.duration(s.now - fast.start) else "—")
        v.setTextViewText(R.id.label_fast, if (fast != null) "of ${FastNotification.formatHours(fast.goalHours)}" else "Not fasting")

        v.setImageViewBitmap(R.id.ring_water, Widgets.ring(ctx, s.waterMl / s.waterGoal, ctx.getColor(R.color.w_water), 220, 22f))
        v.setTextViewText(R.id.value_water, Widgets.water(s.waterMl, s.waterOz))
        v.setTextViewText(R.id.label_water, "Water")

        val steps = s.data.optJSONObject("steps")
        if (steps != null) {
            val value = if (s.fresh) steps.optDouble("value", 0.0) else 0.0
            val goal = steps.optDouble("goal", 10000.0).takeIf { it > 0 } ?: 10000.0
            v.setImageViewBitmap(R.id.ring_third, Widgets.ring(ctx, value / goal, ctx.getColor(R.color.w_steps), 220, 22f))
            v.setTextViewText(R.id.value_third, NumberFormat.getIntegerInstance().format(value.roundToInt()))
            v.setTextViewText(R.id.label_third, "Steps")
        } else {
            val kcal = s.data.optJSONObject("kcal") ?: JSONObject()
            val eaten = if (s.fresh) kcal.optDouble("eaten", 0.0) else 0.0
            val goal = kcal.optDouble("goal", 2000.0).takeIf { it > 0 } ?: 2000.0
            v.setImageViewBitmap(R.id.ring_third, Widgets.ring(ctx, eaten / goal, ctx.getColor(R.color.w_steps), 220, 22f))
            v.setTextViewText(R.id.value_third, NumberFormat.getIntegerInstance().format(eaten.roundToInt()))
            v.setTextViewText(R.id.label_third, "kcal")
        }
    }
}

class StreakWidget : FungaWidget(R.layout.widget_streak) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://analytics"))
        val streak = s.data.optJSONObject("streak") ?: JSONObject()
        val days = streak.optInt("days", 0)
        v.setTextViewText(R.id.value, "$days")
        v.setTextViewText(R.id.sub, "${if (days == 1) "day" else "days"} · best ${streak.optInt("best", 0)}")
        val arr = streak.optJSONArray("week")
        val week = (0 until 7).map { i -> if (arr == null || arr.isNull(i)) null else arr.optDouble(i, 0.0) }
        v.setImageViewBitmap(R.id.week, Widgets.weekDots(ctx, week))
    }
}

class JourneyWidget : FungaWidget(R.layout.widget_journey) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://analytics"))
        val weight = s.data.optJSONObject("weight")
        val lb = weight?.optString("unit") == "lb"
        fun fmt(kg: Double) = if (lb) "%.1f lb".format(kg * 2.20462) else "%.1f kg".format(kg)
        if (weight == null) {
            v.setTextViewText(R.id.value, "No weigh-ins yet")
            v.setTextViewText(R.id.sub, "Log your weight to see the trend")
            v.setImageViewBitmap(R.id.chart, Widgets.weightChart(ctx, emptyList(), null))
        } else {
            val latest = weight.optDouble("latestKg")
            val change = latest - weight.optDouble("firstKg", latest)
            val goal = if (weight.isNull("goalKg")) null else weight.optDouble("goalKg")
            v.setTextViewText(R.id.value, fmt(latest))
            val sign = if (change > 0) "+" else if (change < 0) "−" else ""
            val toGoal = goal?.let { " · ${fmt(abs(latest - it))} to goal" } ?: ""
            v.setTextViewText(R.id.sub, "$sign${fmt(abs(change))} since ${DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(weight.optLong("firstAt")))}$toGoal")
            val arr = weight.optJSONArray("points")
            val points = (0 until (arr?.length() ?: 0)).map { arr!!.optDouble(it) }
            v.setImageViewBitmap(R.id.chart, Widgets.weightChart(ctx, points, goal))
        }
        val heat = s.data.optJSONArray("heat")
        val hours = (0 until (heat?.length() ?: 0)).map { heat!!.optDouble(it, 0.0) }
        v.setImageViewBitmap(R.id.heat, Widgets.heatmap(ctx, hours, s.goalHours))
        val streak = s.data.optJSONObject("streak") ?: JSONObject()
        v.setTextViewText(R.id.foot, "${streak.optInt("days")} day streak · ${streak.optInt("fasts30")} fasts in 30 days · avg ${streak.optDouble("avgHours", 0.0)}h")
    }
}

class IdeaWidget : FungaWidget(R.layout.widget_idea) {
    override fun fill(ctx: Context, v: RemoteViews, s: WidgetState) {
        v.setOnClickPendingIntent(R.id.root, Widgets.open(ctx, "fasting://fast"))
        val idea = s.data.optJSONObject("idea")
        v.setTextViewText(R.id.label, if (s.fast != null) "BREAK YOUR FAST WITH" else "NEXT MEAL IDEA")
        if (idea == null) {
            v.setTextViewText(R.id.emoji, "🍽️")
            v.setTextViewText(R.id.value, "Open Funga for an idea")
            v.setTextViewText(R.id.sub, "")
            return
        }
        v.setTextViewText(R.id.emoji, idea.optString("emoji", "🍽️"))
        v.setTextViewText(R.id.value, idea.optString("name"))
        v.setTextViewText(R.id.sub, "${idea.optInt("kcal")} kcal · ${idea.optInt("protein")} g protein")
    }
}
