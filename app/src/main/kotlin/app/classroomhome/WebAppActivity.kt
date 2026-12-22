package app.classroomhome

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.AssetManager
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.IOException

/** Keep this address: saved settings belong to it. Bundled web apps are served from assets on a private https origin: `<dir>.classroomhome.app`. */
internal fun webHost(dir: String) = "$dir.classroomhome.app"

internal fun emptyResponse() = WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))

internal fun assetResponse(assets: AssetManager, dir: String, url: Uri): WebResourceResponse {
    val path = url.path.orEmpty().trimStart('/').ifEmpty { "index.html" }
    return try {
        WebResourceResponse(mime(path), "utf-8", assets.open("$dir/$path"))
    } catch (e: IOException) {
        WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, ByteArrayInputStream(ByteArray(0)))
    }
}

private fun mime(path: String) = when (path.substringAfterLast('.').lowercase()) {
    "html" -> "text/html"
    "js", "mjs" -> "text/javascript"
    "css" -> "text/css"
    "svg" -> "image/svg+xml"
    "png" -> "image/png"
    "json" -> "application/json"
    "woff2" -> "font/woff2"
    "jpg", "jpeg" -> "image/jpeg"
    else -> "application/octet-stream"
}

/**
 * Runs a web app bundled in the APK (Gradient, or Infly Engine's wallpaper picker) fully offline.
 * Module scripts and localStorage don't work from file:// URLs, so files come from assets on a
 * private https origin per app. Infly Engine shares its origin with IFTV's home screen,
 * so the wallpaper chosen there is the one the home screen shows.
 */
class WebAppActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var dir: String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val fromEngineIcon = intent.component?.className?.endsWith(".EngineLauncher") == true
        dir = intent.getStringExtra(EXTRA_APP)?.takeIf { it in APPS } ?: if (fromEngineIcon) "engine" else "gradient"
        val host = webHost(dir)
        web = pageView(this)
        if (dir == "engine") {
            web.fitPage().addJavascriptInterface(EngineHost(), "InflyHost")
            setContentView(ScaledFrame(this).also { it.quality = Prefs(this).quality; it.page = web }) // drawn like the home screen
        } else {
            setContentView(web)
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (request.url.host == host) assetResponse(assets, dir, request.url) else emptyResponse()

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == host) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
                } catch (e: ActivityNotFoundException) {
                    // no browser; the link simply does nothing
                }
                return true
            }
        }
        val page = if (dir == "engine") "wallpapers.html" else "index.html"
        if (savedInstanceState == null) web.loadUrl("https://$host/$page") else web.restoreState(savedInstanceState)
    }

    /** Infly Engine's Done button returns to wherever it was opened from. */
    private inner class EngineHost {
        @JavascriptInterface
        fun done() = runOnUiThread { finish() }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    // targetSdk 35 still routes Back here; revisit before targeting 36 (predictive back).
    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_APP = "app"
        private val APPS = setOf("gradient", "engine")
    }
}
