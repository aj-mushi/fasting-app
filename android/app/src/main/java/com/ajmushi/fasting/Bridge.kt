package com.ajmushi.fasting

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume

/**
 * Messages from the web app (public/js/native.js), the same ones the iPhone app answers in
 * ios/Fasting/Bridge.swift. Each returns the value the web app's postMessage promise resolves to.
 */
class Bridge(private val activity: MainActivity) {
    private val ctx get() = activity.applicationContext

    suspend fun handle(body: JSONObject): Any? = when (body.optString("type")) {
        "state" -> {
            // Taps the web app hasn't recorded yet win: hand them over first, and the web app
            // sends its state again once it has applied them.
            if (Store.hasPendingActions(ctx)) {
                activity.deliverPendingActions()
                JSONObject().put("ok", true).put("deferred", true)
            } else {
                updateFast(body)
                JSONObject().put("ok", true)
            }
        }
        "reminders" -> reminders(body)
        "widgets" -> {
            if (Store.hasPendingActions(ctx)) {
                activity.deliverPendingActions()
                JSONObject().put("ok", true).put("deferred", true)
            } else {
                body.optJSONObject("data")?.let { Store.setWidgetData(ctx, it) }
                Widgets.refreshAll(ctx)
                JSONObject().put("ok", true)
            }
        }
        "pendingActions" -> Store.takePendingActions(ctx)
        "health" -> JSONObject().put("available", false) // Health Connect comes in a later step
        "haptic" -> {
            val tick = if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_FREQUENT_TICK else HapticFeedbackConstants.CLOCK_TICK
            activity.webView.performHapticFeedback(tick)
            JSONObject().put("ok", true)
        }
        "biometrics" -> biometrics(body)
        "appLock" -> {
            activity.setSecure(body.optBoolean("on", false))
            JSONObject().put("ok", true)
        }
        "theme" -> {
            val bar = body.optString("bar").takeIf { it.startsWith("#") }
            if (bar != null) runCatching { Color.parseColor(bar) }.getOrNull()?.let { activity.setBarColor(bar) }
            JSONObject().put("ok", true)
        }
        "shareImage" -> Share.image(activity, body)
        "shareFile" -> Share.file(activity, body)
        "shareText" -> Share.text(activity, body)
        else -> throw IllegalArgumentException("Unknown message ${body.optString("type")}")
    }

    private suspend fun updateFast(body: JSONObject) {
        val fast = Store.ActiveFast.from(body.optJSONObject("activeFast"))
        Store.setActiveFast(ctx, fast)
        Store.setLastEnd(ctx, body.optDouble("lastEnd", 0.0).toLong().takeIf { it > 0 })
        // The first fast is the moment to ask for notifications, so the timer can show.
        if (fast != null && !Store.askedNotifications(ctx)) {
            Store.setAskedNotifications(ctx)
            activity.ensurePermission(Manifest.permission.POST_NOTIFICATIONS)
        }
        FastNotification.update(ctx)
        Widgets.refreshAll(ctx)
        Tiles.refresh(ctx)
    }

    private suspend fun reminders(body: JSONObject): JSONObject {
        val granted = if (Build.VERSION.SDK_INT >= 33) {
            val has = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            has || (body.optBoolean("ask") && activity.ensurePermission(Manifest.permission.POST_NOTIFICATIONS))
        } else true
        if (!granted) {
            Reminders.schedule(ctx, JSONArray())
            return JSONObject().put("granted", false).put("scheduled", 0)
        }
        val count = Reminders.schedule(ctx, body.optJSONArray("jobs") ?: JSONArray())
        return JSONObject().put("granted", true).put("scheduled", count)
    }

    // Fingerprint or face unlock for the app lock (public/js/lock.js).
    private suspend fun biometrics(body: JSONObject): JSONObject {
        val available = BiometricManager.from(ctx).canAuthenticate(BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS
        if (body.optString("action") != "unlock") {
            return JSONObject().put("available", available).put("kind", if (available) biometricKind() else JSONObject.NULL)
        }
        if (!available) return JSONObject().put("ok", false)
        val ok = suspendCancellableCoroutine { cont ->
            val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(ctx), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (cont.isActive) cont.resume(true)
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (cont.isActive) cont.resume(false)
                }
            })
            prompt.authenticate(
                BiometricPrompt.PromptInfo.Builder()
                    .setTitle(activity.getString(R.string.unlock_title))
                    .setNegativeButtonText(activity.getString(R.string.use_pin))
                    .setAllowedAuthenticators(BIOMETRIC_WEAK)
                    .build()
            )
            cont.invokeOnCancellation { prompt.cancelAuthentication() }
        }
        return JSONObject().put("ok", ok)
    }

    private fun biometricKind(): String {
        val pm = ctx.packageManager
        val finger = pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
        val face = Build.VERSION.SDK_INT >= 29 && pm.hasSystemFeature(PackageManager.FEATURE_FACE)
        return when {
            finger && !face -> "fingerprint"
            face && !finger -> "face unlock"
            else -> "fingerprint or face"
        }
    }
}
