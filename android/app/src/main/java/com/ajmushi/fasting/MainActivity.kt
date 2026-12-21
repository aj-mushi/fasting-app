package com.ajmushi.fasting

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference

/**
 * The whole interface is the same web app as on iPhone and in the browser, loaded from the Funga
 * server, with a small bridge (Bridge.kt) for the fast notification, reminders, sharing and the
 * app lock. Mirrors ios/Fasting/ContentView.swift.
 */
class MainActivity : AppCompatActivity() {
    lateinit var webView: WebView
        private set
    private lateinit var root: FrameLayout
    private lateinit var errorView: View
    private lateinit var errorText: TextView
    private val bridge = Bridge(this)
    /** The page being printed as the doctor report (Share.kt), kept alive until it has loaded. */
    var printView: WebView? = null
    private val appUri: Uri = Uri.parse(BuildConfig.APP_URL)
    private val appOrigin: String = "${appUri.scheme}://${appUri.authority}"

    // ---------- Permissions and pickers ----------

    private var permissionWait: CompletableDeferred<Boolean>? = null
    private val askPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        permissionWait?.complete(ok)
        permissionWait = null
    }

    /** True if the permission is (now) granted; shows Android's prompt when it can. */
    suspend fun ensurePermission(permission: String): Boolean {
        if (permission == Manifest.permission.POST_NOTIFICATIONS && Build.VERSION.SDK_INT < 33) return true
        if (ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED) return true
        permissionWait?.complete(false)
        val wait = CompletableDeferred<Boolean>()
        permissionWait = wait
        askPermission.launch(permission)
        return wait.await()
    }

    private var healthWait: CompletableDeferred<Set<String>>? = null
    private val askHealth = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
        healthWait?.complete(granted)
        healthWait = null
    }

    /** Shows Health Connect's permission screen; returns what was granted. */
    suspend fun requestHealthPermissions(permissions: Set<String>): Set<String> {
        healthWait?.complete(emptySet())
        val wait = CompletableDeferred<Set<String>>()
        healthWait = wait
        askHealth.launch(permissions)
        return wait.await()
    }

    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var photoUri: Uri? = null
    private fun finishPick(uris: Array<Uri>?) {
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }
    private val pickImage = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        finishPick(uri?.let { arrayOf(it) })
    }
    private val takePhoto = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        finishPick(if (ok) photoUri?.let { arrayOf(it) } else null)
    }
    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        finishPick(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data))
    }

    // ---------- Setup ----------

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = WeakReference(this)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        FastNotification.ensureChannels(this)

        webView = WebView(this)
        root = FrameLayout(this)
        root.addView(webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        errorView = buildErrorView()
        root.addView(errorView)
        setContentView(root)

        // Keep the web app clear of the status bar, navigation bar, camera cutout and keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }
        setBarColor(Store.barColor(this))
        setSecure(Store.appLock(this))

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            setSupportZoom(false)
            userAgentString = "$userAgentString FungaAndroid/${BuildConfig.VERSION_NAME}"
        }
        webView.isVerticalScrollBarEnabled = false
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.setBackgroundColor(Color.TRANSPARENT)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        installBridge()
        webView.webViewClient = Client()
        webView.webChromeClient = Chrome()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
            }
        })

        if (savedInstanceState == null) {
            webView.loadUrl(BuildConfig.APP_URL)
            handleLink(intent)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        runCatching { webView.saveState(outState) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLink(intent)
    }

    override fun onResume() {
        super.onResume()
        deliverPendingActions()
        FastNotification.update(this)
    }

    override fun onDestroy() {
        if (current?.get() === this) current = null
        super.onDestroy()
    }

    // ---------- Bridge ----------

    private fun installBridge() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        val origins = setOf(appOrigin)
        WebViewCompat.addWebMessageListener(webView, "FungaNative", origins) { _, message, _, isMainFrame, reply ->
            if (!isMainFrame) return@addWebMessageListener
            val raw = message.data ?: return@addWebMessageListener
            lifecycleScope.launch {
                val out = JSONObject()
                try {
                    val msg = JSONObject(raw)
                    out.put("id", msg.opt("id"))
                    out.put("result", bridge.handle(msg.getJSONObject("body")) ?: JSONObject.NULL)
                } catch (e: Exception) {
                    out.put("error", e.message ?: "Failed")
                }
                reply.postMessage(out.toString())
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(webView, SHIM, origins)
        }
    }

    /** Hand taps made on the notification to the web app (public/js/native.js apply()). */
    fun deliverPendingActions() {
        if (!::webView.isInitialized || !Store.hasPendingActions(this)) return
        val actions = Store.takePendingActions(this)
        for (i in 0 until actions.length()) {
            val json = actions.optJSONObject(i) ?: continue
            webView.evaluateJavascript("dispatchEvent(new CustomEvent('native-action', { detail: $json }))", null)
        }
    }

    // ---------- Look ----------

    /** Match the bars and the area around the web app to the theme picked in the app. */
    fun setBarColor(hex: String?) {
        val color = hex?.let { runCatching { Color.parseColor(it) }.getOrNull() } ?: getColor(R.color.app_background)
        Store.setBarColor(this, hex)
        root.setBackgroundColor(color)
        window.decorView.setBackgroundColor(color)
        val light = ColorUtils.calculateLuminance(color) > 0.5
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = light
            isAppearanceLightNavigationBars = light
        }
    }

    /** With the app lock on, hide the app's content in Recents (and block screenshots). */
    fun setSecure(on: Boolean) {
        Store.setAppLock(this, on)
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun buildErrorView(): View {
        val pad = (28 * resources.displayMetrics.density).toInt()
        val title = TextView(this).apply {
            text = getString(R.string.offline_title)
            textSize = 20f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(getColor(R.color.ink))
            gravity = Gravity.CENTER
        }
        errorText = TextView(this).apply {
            text = getString(R.string.offline_body)
            textSize = 15f
            setTextColor(getColor(R.color.ink))
            alpha = 0.75f
            gravity = Gravity.CENTER
            setPadding(0, pad / 2, 0, pad)
        }
        val retry = Button(this).apply {
            text = getString(R.string.try_again)
            setOnClickListener { errorView.visibility = View.GONE; webView.loadUrl(BuildConfig.APP_URL) }
        }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(getColor(R.color.app_background))
            visibility = View.GONE
            addView(title); addView(errorText); addView(retry)
        }
    }

    // ---------- Links ----------

    /**
     * fasting://fast, fasting://analytics ... open that tab; fasting://log/weight opens Log > Weight.
     * fasting://do/fast and fasting://do/water (app shortcuts) start or end a fast, or add a glass.
     */
    private fun handleLink(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme != "fasting") return
        if (uri.host == "do") {
            val action = when (uri.pathSegments.firstOrNull()) {
                "fast" -> if (Store.activeFast(this) != null) ActionReceiver.END_FAST else ActionReceiver.START_FAST
                "water" -> ActionReceiver.ADD_WATER
                else -> return
            }
            sendBroadcast(Intent(this, ActionReceiver::class.java).setAction(action))
            webView.evaluateJavascript("location.hash = '#/fast'", null)
            return
        }
        val tab = uri.host?.takeIf { it.all(Char::isLetter) } ?: return
        val sub = uri.pathSegments.firstOrNull()?.takeIf { it.all(Char::isLetter) }
        val hash = if (sub == null) "#/$tab" else "#/$tab?tab=$sub"
        webView.evaluateJavascript("location.hash = '$hash'", null)
    }

    private fun openOutside(uri: Uri) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            val sameSite = uri.scheme == appUri.scheme && uri.authority == appUri.authority
            // The privacy, support and health pages open in the browser, as on iPhone.
            val page = uri.path.orEmpty().trimEnd('/')
            if (sameSite && page !in OUTSIDE_PAGES) return false
            if (uri.scheme == "fasting") { handleLink(Intent(Intent.ACTION_VIEW, uri)); return true }
            openOutside(uri)
            return true
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            // Older WebViews without document-start scripts: add the bridge as early as we can.
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) view.evaluateJavascript(SHIM, null)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            deliverPendingActions()
        }

        // If the page's renderer crashes or is killed for memory, start the screen again
        // instead of letting the whole app crash. The data is safe in the web app's database.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (view !== webView) return false
            root.removeView(webView)
            webView.destroy()
            recreate()
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            errorText.text = getString(R.string.offline_body)
            errorView.visibility = View.VISIBLE
        }
    }

    private inner class Chrome : WebChromeClient() {
        // Meal photos (camera or library), backup files and CSV imports.
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            finishPick(null)
            fileCallback = callback
            val images = params.acceptTypes.any { it.startsWith("image") }
            lifecycleScope.launch {
                when {
                    images && params.isCaptureEnabled && ensurePermission(Manifest.permission.CAMERA) -> {
                        val dir = File(cacheDir, "shared").apply { mkdirs() }
                        val file = File(dir, "meal-${System.currentTimeMillis()}.jpg")
                        photoUri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", file)
                        takePhoto.launch(photoUri!!)
                    }
                    images -> pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    else -> runCatching { pickFile.launch(params.createIntent()) }.onFailure { finishPick(null) }
                }
            }
            return true
        }

        // The barcode scanner uses the camera from the web page.
        override fun onPermissionRequest(request: PermissionRequest) {
            val origin = request.origin.let { "${it.scheme}://${it.authority}" }
            if (origin != appOrigin || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in request.resources) {
                request.deny(); return
            }
            lifecycleScope.launch {
                if (ensurePermission(Manifest.permission.CAMERA)) request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                else request.deny()
            }
        }
    }

    companion object {
        private val OUTSIDE_PAGES = setOf("/privacy", "/support", "/health", "/privacy.html", "/support.html", "/health.html")
        private var current: WeakReference<MainActivity>? = null

        /** Called when a notification button records a tap: if the app is open, pass it on now. */
        fun onPendingAction() {
            current?.get()?.let { a -> a.runOnUiThread { a.deliverPendingActions() } }
        }

        fun openIntent(ctx: Context, link: String): PendingIntent {
            val intent = Intent(ctx, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(link))
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            return PendingIntent.getActivity(ctx, link.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        /**
         * Makes the bridge look like the iPhone app's (window.webkit.messageHandlers.native.postMessage
         * returning a promise), so public/js needs no Android-only code paths to send messages.
         */
        private val SHIM = """
            (function () {
              if (window.__fungaBridge || typeof FungaNative === 'undefined') return;
              window.__fungaBridge = true;
              var seq = 0, waiting = {};
              FungaNative.onmessage = function (e) {
                var m; try { m = JSON.parse(e.data); } catch (x) { return; }
                var w = waiting[m.id]; if (!w) return; delete waiting[m.id];
                if (m.error) w.reject(new Error(m.error)); else w.resolve(m.result);
              };
              var native = { postMessage: function (body) {
                return new Promise(function (resolve, reject) {
                  var id = ++seq; waiting[id] = { resolve: resolve, reject: reject };
                  FungaNative.postMessage(JSON.stringify({ id: id, body: body }));
                });
              } };
              window.webkit = window.webkit || {};
              window.webkit.messageHandlers = window.webkit.messageHandlers || {};
              window.webkit.messageHandlers.native = native;
              // WebView has no Web Share; text shares (feedback, grocery list) go to Android's share sheet.
              if (!navigator.share) {
                navigator.share = function (data) {
                  data = data || {};
                  if (data.files) return Promise.reject(new DOMException('Files are shared by the app', 'NotSupportedError'));
                  return native.postMessage({ type: 'shareText', title: data.title || '', text: data.text || '', url: data.url || '' });
                };
              }
            })();
        """.trimIndent()
    }
}
