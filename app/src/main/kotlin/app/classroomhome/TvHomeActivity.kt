package app.classroomhome

import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityOptions
import android.app.AlertDialog
import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

private val HOST = webHost("engine") // shared with Infly Engine, so both see the same wallpaper

/**
 * Classroom Home's home screen: the Apple TV–style web UI in assets/engine/index.html, with a
 * small JavaScript bridge (window.ClassroomHome) to list, open and manage the real apps. If the
 * page doesn't start, or its renderer keeps crashing, the classic native screen takes over, so
 * the display is never stuck on a blank Home.
 */
class TvHomeActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var loader: AppLoader
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var web: WebView? = null
    @Volatile private var snap: Snapshot? = null
    @Volatile private var snapJson = ""
    private val pngs = ConcurrentHashMap<String, ByteArray>()
    private lateinit var frame: ScaledFrame
    private lateinit var calendars: Calendars
    private lateinit var photos: Photos
    @Volatile private var link: LinkServer? = null
    @Volatile private var linkError = ""
    @Volatile private var inFront = false
    private var ready = false
    private var loadedAt = 0L
    private var crashes = 0
    private var standIn = false // Classic Home is up only because the page isn't yet
    private val fallback = Runnable { if (!ready) standIn() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Android starts a second copy when Home is opened from its icon as well as by the Home button. Two would draw,
        // load and hold memory twice, and only one could answer linked devices, so the newest one stays.
        live?.finishAndRemoveTask()
        live = this
        prefs = Prefs(this)
        loader = AppLoader(this, (resources.displayMetrics.widthPixels / 15).coerceIn(96, 256), tiles = true) // as large as a tile shows them
        calendars = Calendars(this) { tell("native-calendar") }
        photos = Photos(this) { "https://$HOST/__photo.jpg?$it" }
        frame = ScaledFrame(this).also { it.quality = prefs.quality }
        setContentView(frame)
        createWeb()
        if (prefs.link) startLink()
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
        main.post(calendarTick)
    }

    private val calendarTick = object : Runnable {
        override fun run() {
            if (inFront) calendars.sync(now = false)
            main.postDelayed(this, 60_000)
        }
    }

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) = changed()
        override fun onLost(network: Network) = changed()
        private fun changed() {
            tell("native-system")
            tell("native-link") // the link's address changed with it
        }
    }

    private fun createWeb() {
        val w = pageView(this).fitPage()
        web = w
        w.addJavascriptInterface(Bridge(), "ClassroomHome")
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                return when {
                    url.host != HOST -> emptyResponse()
                    url.path == "/__icon.png" -> icon(url.getQueryParameter("k").orEmpty())
                    url.path == "/__photo.jpg" -> photos.open(url.getQueryParameter("id").orEmpty(), url.getQueryParameter("small") == "1")
                        ?.let { WebResourceResponse("image/jpeg", null, it) } ?: emptyResponse()
                    else -> assetResponse(assets, "engine", url)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                openLink(request.url.toString())
                return true
            }

            // The page's renderer died (out of memory, or a WebView update): start a fresh one.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view == web) recover()
                return true
            }
        }
        frame.page = w
        w.requestFocus() // or the remote's first arrow press only wakes the page
        ready = false
        main.removeCallbacks(fallback)
        main.postDelayed(fallback, 12_000)
        loadedAt = SystemClock.uptimeMillis()
        w.loadUrl("https://$HOST/index.html")
    }

    private fun recover() {
        frame.page = null
        web?.destroy()
        web = null
        crashes++
        if (crashes > 2) openClassicHome() else createWeb()
    }

    override fun onResume() {
        super.onResume()
        inFront = true
        web?.onResume()
        calendars.sync(now = false)
        refresh() // picks up installs and removals made while we were away
        js("window.dispatchEvent(new Event('native-resume'))")
        tell("native-link") // "Work over other apps" may just have been changed
    }

    override fun onPause() {
        inFront = false
        web?.onPause() // hides the page, so its wallpaper animation stops while other apps run
        super.onPause()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.hasCategory(Intent.CATEGORY_HOME)) { // Home pressed while already home
            if (ready) js("window.__home && window.__home()")
            else if (SystemClock.uptimeMillis() - loadedAt > 5_000) standIn() // stuck; an impatient second press while it starts is not
        }
    }

    // targetSdk 35 still routes Back here on every Android version; revisit before targeting 36 (predictive back).
    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        val w = web ?: return super.onBackPressed()
        if (w.canGoBack()) return w.goBack() // Standby keeps a history entry, so Back leaves it
        w.evaluateJavascript("window.__back ? window.__back() : false") { handled ->
            // Nothing sits behind Home; used as a normal app, Back returns to the original launcher.
            if (handled != "true" && !intent.hasCategory(Intent.CATEGORY_HOME) && !isDefaultHome()) finish()
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_MENU && ready) { // the remote's Menu key opens a tile's options
            if (event.action == KeyEvent.ACTION_UP) js("window.__menu && window.__menu()")
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_HOME) toast(getString(if (isDefaultHome()) R.string.home_now_default else R.string.home_not_changed))
    }

    override fun onDestroy() {
        if (live === this) live = null
        main.removeCallbacksAndMessages(null)
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        link?.close()
        calendars.close()
        web?.destroy()
        worker.shutdownNow()
        super.onDestroy()
    }

    private fun js(code: String) {
        web?.evaluateJavascript(code, null)
    }

    /** Has the page read that part again. Any thread. */
    private fun tell(event: String) = main.post { js("window.dispatchEvent(new Event('$event'))") }

    // ---- Installed apps, as JSON for the page --------------------------------------------------

    private fun refresh() = worker.execute {
        val s = loader.load()
        val json = toJson(s)
        snap = s
        if (json == snapJson) return@execute
        snapJson = json
        main.post { js("window.dispatchEvent(new Event('native-snapshot'))") }
    }

    private fun toJson(s: Snapshot): String {
        fun app(a: AppEntry) = JSONObject()
            .put("key", a.key)
            .put("label", a.label)
            .put("pkg", a.pkg)
            .put("icon", "https://$HOST/__icon.png?k=${Uri.encode(a.key)}&v=${System.identityHashCode(a.icon)}")
            .put("art", a.art?.kind).put("color", a.art?.color).put("color2", a.art?.color2).put("glow", a.art?.glow)
            .put("tool", toolRank(a.label, a.pkg, a.pkg in s.browsers))
            .put("browser", a.pkg in s.browsers)
            .put("store", a.pkg in s.markets || isStoreName(a.label) || isStoreName(a.pkg))
        val installed = s.apps.associateBy { it.pkg }
        val catalog = JSONArray()
        for (c in CATALOG) {
            val entry = installed[c.pkg]
            val actions = catalogActions(entry != null, s.markets.isNotEmpty(), c.downloadPage != null, c.web != null, s.browsers.isNotEmpty())
            catalog.put(
                JSONObject().put("name", c.name).put("pkg", c.pkg).put("about", c.about).put("note", c.note ?: "")
                    .put("actions", JSONArray(actions.map { ACTION_NAMES.getValue(it) }))
                    .put("installed", entry?.key ?: JSONObject.NULL)
                    .put("downloadPage", c.downloadPage ?: "").put("web", c.web ?: ""),
            )
        }
        val metrics = resources.displayMetrics
        val device = "${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), " +
            "${metrics.widthPixels} × ${metrics.heightPixels} at ${metrics.densityDpi} dpi, ${Build.SUPPORTED_ABIS.joinToString()}"
        return JSONObject()
            .put("apps", JSONArray(s.apps.map(::app)))
            .put("homes", JSONArray(s.homes.map(::app)))
            .put("settings", s.settings?.let(::app) ?: JSONObject.NULL)
            .put("hasBrowser", s.browsers.isNotEmpty())
            .put("storeName", s.apps.filter { it.pkg in s.markets }.map { it.label }.distinct().singleOrNull() ?: "")
            .put("hasMarket", s.markets.isNotEmpty())
            .put("hasPlayServices", s.hasPlayServices)
            .put("catalog", catalog)
            .put("version", packageManager.getPackageInfo(packageName, 0).versionName)
            .put("device", device)
            .toString()
    }

    private fun icon(key: String): WebResourceResponse {
        val s = snap ?: return emptyResponse()
        val entry = (s.apps + s.homes + listOfNotNull(s.settings)).firstOrNull { it.key == key } ?: return emptyResponse()
        val id = "$key@${System.identityHashCode(entry.icon)}"
        val bytes = pngs.getOrPut(id) {
            ByteArrayOutputStream().also { (entry.art?.bitmap ?: entry.icon).compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        }
        return WebResourceResponse("image/png", null, ByteArrayInputStream(bytes))
    }

    // ---- Opening things ----------------------------------------------------------------------

    private fun start(intent: Intent, label: CharSequence, from: Rect? = null) {
        try {
            val options = from?.takeIf { it.width() > 0 }?.let { r ->
                fun px(v: Int) = v * frame.width / PAGE_WIDTH
                ActivityOptions.makeScaleUpAnimation(frame, px(r.left), px(r.top), px(r.width()), px(r.height())).toBundle()
            }
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), options)
        } catch (e: ActivityNotFoundException) {
            toast(getString(R.string.cant_open, label))
        } catch (e: SecurityException) {
            toast(getString(R.string.cant_open, label))
        }
    }

    private fun online() = getSystemService(ConnectivityManager::class.java)?.activeNetwork != null

    /** "ok", "offline" or "none" (no app can open it), so the page can say what happened. */
    private fun openLink(url: String): String {
        val uri = Uri.parse(url)
        if (uri.scheme != "http" && uri.scheme != "https") return "none"
        if (!online()) return "offline"
        val intent = Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
        if (intent.resolveActivity(packageManager) == null) return "none"
        main.post { start(intent, uri.host ?: url) }
        return "ok"
    }

    private fun opens(intent: Intent) = (intent.resolveActivity(packageManager) != null).also { if (it) main.post { start(intent, getString(R.string.app_name)) } }

    // ---- Linked iPhones, iPads and Macs ----------------------------------------------------------

    private fun startLink(tries: Int = 3) {
        worker.execute {
            if (link != null || !prefs.link) return@execute
            try {
                link = LinkServer(linkHost, prefs.devices)
                linkError = ""
            } catch (e: IOException) {
                // The port can stay taken for a moment after an earlier Home closed.
                if (tries > 0) main.postDelayed({ startLink(tries - 1) }, 1_500) else linkError = "Couldn’t start linking on this display (${e.message})."
            }
            tell("native-link")
        }
    }

    private fun linkJson(): String {
        val server = link
        val ip = lanAddress()
        val waiting = server?.pending
        return JSONObject()
            .put("on", prefs.link)
            .put("name", prefs.displayName)
            .put("over", Settings.canDrawOverlays(this))
            .put("url", if (server != null && ip.isNotEmpty()) "http://$ip:${server.port}/#k=${server.secret}" else "")
            .put("error", linkError.ifEmpty { if (prefs.link && ip.isEmpty()) "Connect this display to a network first." else "" })
            .put("pending", waiting?.let { JSONObject().put("id", it.id).put("name", it.name).put("code", it.code) } ?: JSONObject.NULL)
            .put("devices", JSONArray((server?.devices() ?: prefs.devices).map { JSONObject().put("id", it.id).put("name", it.name).put("lastSeen", it.lastSeen) }))
            .toString()
    }

    private val linkHost = object : LinkHost {
        override fun file(path: String): Pair<String, ByteArray>? {
            val name = path.removePrefix("/").ifEmpty { "index.html" }
            val type = REMOTE_FILES[name] ?: return null
            return type to assets.open("remote/$name").use { it.readBytes() }
        }

        override fun changed() {
            link?.let { prefs.devices = it.devices() }
            tell("native-link")
        }

        override fun photo(bytes: ByteArray): String {
            val problem = photos.add(bytes)
            if (problem.isEmpty()) {
                tell("native-photos")
                page(JSONObject().put("type", "photo"))
            }
            return answer(problem)
        }

        override fun run(form: Map<String, String>): String = answer(command(form))
    }

    private fun answer(problem: String) = JSONObject().put("name", prefs.displayName).put("home", inFront).put("error", problem).toString()

    private fun page(command: JSONObject) = main.post { js("window.__remote && window.__remote(${JSONObject.quote(command.toString())})") }

    /** Does one thing a linked device asked for. "" or what went wrong. Everything it sends is checked here. */
    private fun command(form: Map<String, String>): String {
        fun text(name: String, max: Int) = form[name].orEmpty().trim().take(max)
        val type = form["type"].orEmpty()
        if (type == "state") return ""
        if (type == "calendar") return calendars.add(text("name", 40).ifEmpty { "Calendar" }, text("url", 2000), "#0a84ff")
        if (!inFront) {
            // Android only lets an app come to the front by itself with this permission.
            if (!Settings.canDrawOverlays(this)) return "Another app is open. Go Home on the display first, or turn on Work Over Other Apps in its Settings, under Apple Devices."
            if (type == "key" && form["key"] != "home") return "Another app is open. Tap Home first."
            val home = if (isDefaultHome()) Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME) else Intent(this, TvHomeActivity::class.java)
            if (type != "open") main.post { start(home, getString(R.string.app_name)) }
            if (type == "key") return ""
        }
        val message = JSONObject().put("type", type)
        when (type) {
            "key" -> message.put("key", form["key"]?.takeIf { it in REMOTE_KEYS } ?: return "Unknown key.")
            "text" -> message.put("text", text("text", 120))
            "timer" -> message.put("minutes", form["minutes"]?.toIntOrNull()?.takeIf { it in 1..180 } ?: return "Pick 1 to 180 minutes.")
            "message" -> message.put("title", text("title", 60).ifEmpty { return "Type a title first." }).put("text", text("text", 240))
            "standby" -> message.put("on", form["on"] == "on")
            "open" -> return when (openLink(normalizeUrl(text("url", 2000)) ?: return "That isn’t a web address.")) {
                "offline" -> "The display is offline."
                "none" -> "No web browser is installed on the display."
                else -> ""
            }
            else -> return "This display can’t do that. Update Classroom Home."
        }
        page(message)
        return ""
    }

    // ---- iCloud ------------------------------------------------------------------------------------

    /** Typed here, in Android's own dialog, so the password never passes through the page. */
    private fun askICloud() {
        val view = layoutInflater.inflate(R.layout.dialog_icloud, FrameLayout(this), false)
        val email = view.findViewById<EditText>(R.id.icloud_email)
        val password = view.findViewById<EditText>(R.id.icloud_password)
        val status = view.findViewById<TextView>(R.id.icloud_status)
        val dialog = AlertDialog.Builder(this).setTitle(R.string.icloud_title).setView(view)
            .setPositiveButton(R.string.icloud_sign_in, null).setNegativeButton(R.string.cancel, null).create()
        dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE) // never in a screenshot or a shared screen
        dialog.setOnShowListener {
            val go = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
            go.setOnClickListener {
                val account = email.text.toString().trim()
                val key = appPassword(password.text.toString())
                if ('@' !in account) return@setOnClickListener status.setText(R.string.icloud_bad_email)
                if (key == null) return@setOnClickListener status.setText(R.string.icloud_bad_password)
                go.isEnabled = false
                status.setText(R.string.icloud_checking)
                calendars.signIn(account, key) { problem ->
                    main.post {
                        go.isEnabled = true
                        status.text = problem
                        if (problem.isEmpty() && dialog.isShowing) dialog.dismiss()
                    }
                }
            }
        }
        dialog.show()
    }

    private fun standIn() {
        standIn = true
        openClassicHome()
    }

    private fun openClassicHome() {
        main.removeCallbacks(fallback)
        start(Intent(this, HomeActivity::class.java), getString(R.string.app_name))
    }

    private fun toast(text: CharSequence) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    /** What the page can ask of Android. Called on a background thread; anything visual goes to the main one. */
    private inner class Bridge {
        @JavascriptInterface
        fun snapshot(): String = snapJson

        @JavascriptInterface
        fun launch(key: String, x: Int, y: Int, w: Int, h: Int): Boolean {
            val s = snap ?: return false
            val (intent, label) = when {
                key == "settings" -> Intent(Settings.ACTION_SETTINGS) to (s.settings?.label ?: "Settings")
                key.startsWith("home:") -> s.homes.firstOrNull { it.key == key.removePrefix("home:") }
                    ?.let { Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setComponent(it.component) to it.label }
                else -> s.apps.firstOrNull { it.key == key }?.let {
                    Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(it.component)
                        .addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED) to it.label
                }
            } ?: return false
            main.post { start(intent, label, Rect(x, y, x + w, y + h)) }
            return true
        }

        @JavascriptInterface
        fun openUrl(url: String): String = openLink(url)

        @JavascriptInterface
        fun webSearch(q: String): String {
            if (!online()) return "offline"
            val intent = Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, q)
            if (intent.resolveActivity(packageManager) == null) return openLink("https://www.google.com/search?q=" + Uri.encode(q))
            main.post { start(intent, q) }
            return "ok"
        }

        @JavascriptInterface
        fun openStore(pkg: String): Boolean {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + Uri.encode(pkg)))
            if (intent.resolveActivity(packageManager) == null) return false
            main.post { start(intent, pkg) }
            return true
        }

        @JavascriptInterface
        fun appInfo(pkg: String) {
            main.post { start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)), pkg) }
        }

        @JavascriptInterface
        fun openWebApp(app: String) {
            if (app != "engine" && app != "gradient") return
            main.post {
                start(Intent(this@TvHomeActivity, WebAppActivity::class.java).putExtra(WebAppActivity.EXTRA_APP, app), getString(if (app == "engine") R.string.infly_engine else R.string.gradient))
            }
        }

        @JavascriptInterface
        fun homeStatus(): String = JSONObject().put("alias", isHomeAliasEnabled()).put("isDefault", isDefaultHome()).toString()

        @JavascriptInterface
        fun useAsHome() {
            main.post {
                setHomeAlias(true)
                requestDefaultHome()
            }
        }

        @JavascriptInterface
        fun chooseHome() {
            main.post { requestDefaultHome() }
        }

        @JavascriptInterface
        fun stopUsingAsHome() {
            main.post { setHomeAlias(false) }
        }

        @JavascriptInterface
        fun openClassic() {
            main.post { openClassicHome() }
        }

        @JavascriptInterface
        fun inflyDecode(code: String): String = inflyJson(code) ?: ""

        @JavascriptInterface
        fun legacy(): String = prefs.legacyJson()

        @JavascriptInterface
        fun system(): String = systemJson()
            .put("screenShare", shareApp()?.label.orEmpty())
            .put("quality", prefs.quality)
            .put("still", frame.still)
            .put("drawn", frame.drawn)
            .toString()

        @JavascriptInterface
        fun openNetwork() {
            if (!opens(Intent(Settings.ACTION_WIFI_SETTINGS))) opens(Intent(Settings.ACTION_SETTINGS))
        }

        @JavascriptInterface
        fun setVolume(level: Double) = setMusicVolume(level)

        @JavascriptInterface
        fun openInput(id: String): Boolean = switchInput(id)

        @JavascriptInterface
        fun openInputMenu(): Boolean = opens(Intent(inputMenuIntent))

        @JavascriptInterface
        fun openScreenShare(): Boolean = shareApp()?.let { launch(it.key, 0, 0, 0, 0) } ?: false

        /** The app that receives AirPlay and casting. EShare is the one that speaks AirPlay on these displays. */
        private fun shareApp() = snap?.apps?.filter { toolRank(it.label, it.pkg, false) == 4 }?.let { all -> all.firstOrNull { "eshare" in it.pkg } ?: all.firstOrNull() }

        @JavascriptInterface
        fun setQuality(quality: String) {
            if (quality !in listOf("auto", "fast", "balanced", "sharp")) return
            prefs.quality = quality
            main.post {
                frame.quality = quality
                frame.post { tell("native-system") } // after it has a new size
            }
        }

        @JavascriptInterface
        fun calendar(): String = calendars.json()

        @JavascriptInterface
        fun addCalendar(name: String, url: String, color: String): String = calendars.add(name, url, color)

        @JavascriptInterface
        fun editCalendar(id: String, name: String, color: String, on: Boolean) = calendars.edit(id, name, color, on)

        @JavascriptInterface
        fun removeCalendar(id: String) = calendars.remove(id)

        @JavascriptInterface
        fun signInICloud() {
            main.post { askICloud() }
        }

        @JavascriptInterface
        fun syncCalendars() = calendars.sync(now = true)

        @JavascriptInterface
        fun link(): String = linkJson()

        @JavascriptInterface
        fun setLink(on: Boolean) {
            prefs.link = on
            if (on) startLink() else {
                link?.close()
                link = null
                linkError = ""
            }
            tell("native-link")
        }

        /** Opens Android's page for it; only a person there can turn it on or off. */
        @JavascriptInterface
        fun changeOver(): Boolean = opens(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", packageName, null)))

        @JavascriptInterface
        fun renameDisplay(name: String) {
            prefs.displayName = name.trim().take(30).ifEmpty { return }
            tell("native-link")
        }

        @JavascriptInterface
        fun answerDevice(id: String, yes: Boolean) {
            link?.answer(id, yes)
        }

        @JavascriptInterface
        fun forgetDevice(id: String) {
            link?.forget(id) ?: run { prefs.devices = prefs.devices.filter { it.id != id } }
            tell("native-link")
        }

        @JavascriptInterface
        fun photos(): String = photos.json()

        @JavascriptInterface
        fun deletePhoto(id: String) {
            photos.delete(id)
            tell("native-photos")
        }

        @JavascriptInterface
        fun ready() {
            main.post {
                ready = true
                main.removeCallbacks(fallback)
                if (standIn) HomeActivity.live?.finish() // a slow start, not a broken page
                standIn = false
            }
        }
    }

    private companion object {
        @SuppressLint("StaticFieldLeak") // cleared in onDestroy
        var live: TvHomeActivity? = null // main thread only
        val REMOTE_KEYS = setOf("ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "back", "home", "menu")
        val REMOTE_FILES = mapOf("index.html" to "text/html; charset=utf-8", "style.css" to "text/css", "remote.js" to "text/javascript; charset=utf-8", "sign.js" to "text/javascript; charset=utf-8", "icon.png" to "image/png")
        val ACTION_NAMES = mapOf(
            CatalogAction.OPEN to "open",
            CatalogAction.STORE to "store",
            CatalogAction.DOWNLOAD_PAGE to "download",
            CatalogAction.WEB_VERSION to "web",
        )
    }
}
