package com.ajmushi.fasting

import android.content.Intent
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File

/** Android's share sheet for Share your day, CSV and backup files, and printing the doctor report. */
object Share {
    private fun dir(a: MainActivity) = File(a.cacheDir, "shared").apply { mkdirs() }

    private fun send(a: MainActivity, file: File, mime: String) {
        val uri = FileProvider.getUriForFile(a, "${a.packageName}.files", file)
        val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        a.startActivity(Intent.createChooser(send, a.getString(R.string.share)))
    }

    /** { png: 'data:image/png;base64,...' } from Share your day (public/js/views/share.js). */
    fun image(a: MainActivity, body: JSONObject): JSONObject {
        val data = body.optString("png").let { if ("base64," in it) it.substringAfter("base64,") else it }
        if (data.isEmpty()) return JSONObject().put("ok", false)
        val file = File(dir(a), "funga-day.png")
        file.writeBytes(Base64.decode(data, Base64.DEFAULT))
        send(a, file, "image/png")
        return JSONObject().put("ok", true).put("shared", true)
    }

    /** { title, text } from navigator.share() (the web app's share buttons for text). */
    fun text(a: MainActivity, body: JSONObject): JSONObject {
        val text = listOf(body.optString("text"), body.optString("url")).filter { it.isNotBlank() }.joinToString("\n")
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        body.optString("title").takeIf { it.isNotBlank() }?.let { send.putExtra(Intent.EXTRA_SUBJECT, it) }
        a.startActivity(Intent.createChooser(send, a.getString(R.string.share)))
        return JSONObject().put("ok", true)
    }

    /** { name, text } shares a file; { name, html } opens Android's print screen, where "Save as PDF" makes the PDF. */
    fun file(a: MainActivity, body: JSONObject): JSONObject {
        val name = body.optString("name", "funga.txt").replace(Regex("[^A-Za-z0-9._-]"), "_")
        if (body.has("html")) {
            print(a, name.removeSuffix(".pdf"), body.getString("html"))
            return JSONObject().put("ok", true).put("shared", true)
        }
        val file = File(dir(a), name)
        file.writeText(body.optString("text"))
        val mime = when (file.extension.lowercase()) {
            "csv" -> "text/csv"
            "json" -> "application/json"
            else -> "text/plain"
        }
        send(a, file, mime)
        return JSONObject().put("ok", true).put("shared", true)
    }

    private fun print(a: MainActivity, title: String, html: String) {
        val view = WebView(a)
        a.printView = view // kept until the page has loaded
        view.webViewClient = object : WebViewClient() {
            override fun onPageFinished(v: WebView, url: String?) {
                val pm = a.getSystemService(PrintManager::class.java)
                pm.print(title, v.createPrintDocumentAdapter(title), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
                a.printView = null
            }

            override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                a.printView = null
                v.destroy()
                return true
            }
        }
        view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }
}
