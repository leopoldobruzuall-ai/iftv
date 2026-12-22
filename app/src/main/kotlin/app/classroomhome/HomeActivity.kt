package app.classroomhome

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityOptions
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.LinearGradient
import android.graphics.Shader
import android.media.AudioManager
import android.media.ToneGenerator
import android.view.DragEvent
import android.view.Gravity
import android.view.MotionEvent
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import org.json.JSONObject
import android.app.AlertDialog
import android.app.SearchManager
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.media.ExifInterface
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.text.format.DateFormat
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextClock
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.IOException
import java.util.Locale
import java.util.concurrent.Executors

private const val YOUTUBE_PKG = "com.google.android.youtube"
private const val YOUTUBE_URL = "https://www.youtube.com"
private const val WALLPAPER_FILE = "wallpaper.jpg"
private const val REQUEST_PHOTO = 1

/** A tile on the home screen. [key] is what Favorites stores. */
data class Tile(
    val key: String,
    val label: String,
    val open: (View?) -> Unit,
    val icon: Bitmap? = null,
    val iconRes: Int = 0,
    val badge: String? = null,
    val wide: Boolean = false,
    val youtube: Boolean = false,
    val pinnable: Boolean = true,
    val pkg: String? = null,
    val shortcut: Shortcut? = null,
)

private class Section(val root: View, title: Int) {
    val items: LinearLayout = root.findViewById(R.id.items)
    val note: TextView = root.findViewById(R.id.note)
    var hasContent = false

    init {
        root.findViewById<TextView>(R.id.title).setText(title)
    }
}

/** A dark base gradient plus two colored glows, so the glass has light to catch. */
private class Preset(val name: Int, val glowA: Int, val glowB: Int, vararg val colors: Int)

private val WALLPAPERS = linkedMapOf(
    "midnight" to Preset(R.string.wp_midnight, 0x803D5AFE.toInt(), 0x5900B8D4, 0xFF070B1E.toInt(), 0xFF111C3C.toInt(), 0xFF04060E.toInt()),
    "aurora" to Preset(R.string.wp_aurora, 0x8000C9A7.toInt(), 0x663F51B5, 0xFF03141A.toInt(), 0xFF0B3340.toInt(), 0xFF040B10.toInt()),
    "graphite" to Preset(R.string.wp_graphite, 0x40FFFFFF, 0x33A0A0B4, 0xFF0E0F12.toInt(), 0xFF24262C.toInt(), 0xFF08080A.toInt()),
    "plum" to Preset(R.string.wp_plum, 0x80B04CFF.toInt(), 0x66FF4D8D, 0xFF12081F.toInt(), 0xFF2E1A47.toInt(), 0xFF09050F.toInt()),
    "ember" to Preset(R.string.wp_ember, 0x80FF7A33.toInt(), 0x66FF3D6E, 0xFF170A06.toInt(), 0xFF40200F.toInt(), 0xFF0B0503.toInt()),
)

private val MONOGRAM_COLORS = intArrayOf(
    0xFF3D7BFD.toInt(), 0xFF7A5CFA.toInt(), 0xFF00A88F.toInt(), 0xFFE5832F.toInt(),
    0xFFD9466F.toInt(), 0xFF2F9BD6.toInt(), 0xFF5E9E3A.toInt(), 0xFFB45AC8.toInt(),
)

private fun View.show(visible: Boolean) {
    visibility = if (visible) View.VISIBLE else View.GONE
}

class HomeActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var loader: AppLoader
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val monograms = HashMap<String, Bitmap>()
    private var snap: Snapshot? = null
    private var shownSignature: String? = null
    private var favoriteTiles = emptyList<Tile>()
    private var searchPool = emptyList<Tile>()
    private var results = emptyList<Tile>()
    private var editMode = false
    private var firstRender = true
    private var timerMs = 5 * 60_000L
    private var timerEnd = 0L // set while the class timer runs
    private var timerText: TextView? = null
    private var timerButton: TextView? = null
    private val timerTick = object : Runnable {
        override fun run() {
            updateTimer()
            if (timerEnd > 0) main.postDelayed(this, 250)
        }
    }
    private lateinit var widgets: Section
    private lateinit var editBar: View

    private lateinit var content: View
    private lateinit var scroll: ScrollView
    private lateinit var wallpaper: ImageView
    private lateinit var searchPill: View
    private lateinit var searchBox: View
    private lateinit var search: EditText
    private lateinit var homeButton: View
    private lateinit var favorites: Section
    private lateinit var tools: Section
    private lateinit var media: Section
    private lateinit var store: Section
    private lateinit var gridTitle: TextView
    private lateinit var gridNote: TextView
    private lateinit var grid: LinearLayout
    private var tileWidth = 0
    private var tileGap = 0
    private var pagePadding = 0
    private var iconPx = 0

    private val query get() = search.text.toString().trim()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        live = this
        setContentView(R.layout.activity_home)
        tileWidth = resources.getDimensionPixelSize(R.dimen.tile_width)
        tileGap = resources.getDimensionPixelSize(R.dimen.tile_gap)
        pagePadding = resources.getDimensionPixelSize(R.dimen.page_padding)
        iconPx = resources.getDimensionPixelSize(R.dimen.tile_icon)
        prefs = Prefs(this)
        loader = AppLoader(this, iconPx)

        content = findViewById(R.id.content)
        scroll = findViewById(R.id.scroll)
        wallpaper = findViewById(R.id.wallpaper)
        searchPill = findViewById(R.id.search_pill)
        searchBox = findViewById(R.id.search_box)
        search = findViewById(R.id.search)
        homeButton = findViewById(R.id.home_button)
        favorites = Section(findViewById(R.id.favorites), R.string.favorites)
        tools = Section(findViewById(R.id.tools), R.string.tools)
        media = Section(findViewById(R.id.media), R.string.media)
        store = Section(findViewById(R.id.store), R.string.store)
        gridTitle = findViewById(R.id.grid_title)
        gridNote = findViewById(R.id.grid_note)
        grid = findViewById(R.id.grid)
        widgets = Section(findViewById(R.id.widgets), R.string.widgets)
        editBar = findViewById(R.id.edit_bar)
        findViewById<View>(R.id.edit_done).setOnClickListener { setEditMode(false) }
        findViewById<View>(R.id.edit_add).setOnClickListener { addWidget() }
        val density = resources.displayMetrics.density
        for (id in listOf(R.id.search_pill, R.id.search_box, R.id.home_button, R.id.settings_button, R.id.clear_search, R.id.edit_done, R.id.edit_add)) {
            findViewById<View>(id).background = GlassDrawable(999f, density)
        }

        val datePattern = DateFormat.getBestDateTimePattern(Locale.getDefault(), "EEEEMMMMd")
        findViewById<TextClock>(R.id.date).apply { format12Hour = datePattern; format24Hour = datePattern }

        searchPill.setOnClickListener { openSearch("") }
        findViewById<View>(R.id.clear_search).setOnClickListener { closeSearch() }
        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: Editable?) = renderGrid()
        })
        search.setOnEditorActionListener { v, actionId, event ->
            val enterKey = event?.keyCode == KeyEvent.KEYCODE_ENTER
            if (actionId == EditorInfo.IME_ACTION_SEARCH || (enterKey && event?.action == KeyEvent.ACTION_DOWN)) {
                results.firstOrNull()?.open?.invoke(v)
            }
            actionId == EditorInfo.IME_ACTION_SEARCH || enterKey
        }
        findViewById<View>(R.id.settings_button).setOnClickListener { showSettings() }
        homeButton.setOnClickListener { v -> snap?.homes?.firstOrNull()?.let { launch(v, homeIntent(it), it.label) } }

        content.alpha = 0f
        applyWallpaper()
    }

    override fun onResume() {
        super.onResume()
        refresh() // picks up installs and removals made while we were away
    }

    override fun onStop() {
        super.onStop()
        if (searchBox.visibility == View.VISIBLE) closeSearch() // come back to a clean home screen
    }

    override fun onDestroy() {
        worker.shutdownNow()
        if (live === this) live = null
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.hasCategory(Intent.CATEGORY_HOME)) { // Home pressed while already home
            setEditMode(false)
            closeSearch()
            scroll.smoothScrollTo(0, 0)
        }
    }

    // targetSdk 35 still routes Back here on every Android version; revisit before targeting 36 (predictive back).
    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        when {
            editMode -> setEditMode(false)
            searchBox.visibility == View.VISIBLE -> closeSearch()
            scroll.scrollY > 0 -> scroll.smoothScrollTo(0, 0)
            intent.hasCategory(Intent.CATEGORY_HOME) -> Unit // nothing sits behind Home
            else -> super.onBackPressed() // opened from the home screen's Settings: Back returns there
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            val focused = currentFocus
            if (focused != null && focused.isLongClickable) focused.performLongClick() else showSettings()
            return true
        }
        val c = event.unicodeChar
        if (!search.isFocused && c > ' '.code && !event.isCtrlPressed && !event.isAltPressed && !event.isMetaPressed) {
            openSearch(String(Character.toChars(c))) // start typing anywhere to search
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    // ---- Loading and rendering -------------------------------------------------------------

    private fun refresh() = worker.execute {
        val s = loader.load()
        main.post { if (!isDestroyed) show(s) }
    }

    private fun show(s: Snapshot) {
        snap = s
        if (prefs.favorites == null) prefs.favorites = listOf("youtube", "engine", "gradient") + toolApps(s).take(2).map(::keyOf)
        if (prefs.widgets == null) prefs.widgets = listOf("timer", "note")
        if (s.signature == shownSignature) return
        shownSignature = s.signature
        render()
        if (firstRender) { // rows float up one after another, like Apple TV waking
            firstRender = false
            content.alpha = 1f
            val rows = content as ViewGroup
            for (i in 0 until rows.childCount) rows.getChildAt(i).apply {
                alpha = 0f
                translationY = 56 * resources.displayMetrics.density
                animate().alpha(1f).translationY(0f).setStartDelay(55L * i).setDuration(560)
                    .setInterpolator(DecelerateInterpolator(2.4f)).start()
            }
        }
    }

    /** Rebuilds every row. Runs when apps or preferences change, not on every resume. */
    private fun render() {
        val s = snap ?: return
        val hasBrowser = s.browsers.isNotEmpty()
        val youtube = youtubeTile(s)
        val shortcuts = if (hasBrowser) prefs.shortcuts.map(::shortcutTile) else emptyList()
        val apps = s.apps.map(::appTile)
        val gradient = gradientTile()
        val engine = engineTile()
        val byKey = (apps + shortcuts + gradient + engine + listOfNotNull(youtube)).associateBy { it.key }
        favoriteTiles = prefs.favorites.orEmpty().mapNotNull { byKey[it] }
        // An installed YouTube app is already among the app tiles.
        searchPool = apps + shortcuts + gradient + engine + listOfNotNull(youtube?.takeIf { it.pkg == null })

        fillWidgets()
        fill(favorites, favoriteTiles, if (favoriteTiles.isEmpty()) R.string.favorites_hint else 0, favoriteTiles.map { it.key } to ::saveFavorites)
        fill(tools, listOf(engine, gradient) + toolApps(s).map(::appTile) + systemTiles(s))
        fill(
            media,
            listOfNotNull(youtube) + shortcuts + listOfNotNull(addShortcutTile().takeIf { hasBrowser }),
            if (hasBrowser) 0 else R.string.no_browser,
        )
        val stores = storeApps(s)
        fill(store, stores.map(::appTile) + catalogTile(), if (stores.isEmpty()) R.string.no_store else 0)
        homeButton.show(s.homes.isNotEmpty())
        renderGrid()
    }

    private fun fill(section: Section, tiles: List<Tile>, note: Int = 0, reorder: Pair<List<String>, (List<String>) -> Unit>? = null) {
        section.items.removeAllViews()
        for (t in tiles) section.items.addView(tileView(t, section.items, reorder))
        section.note.show(note != 0)
        if (note != 0) section.note.setText(note)
        section.hasContent = tiles.isNotEmpty() || note != 0
    }

    /** All apps, or the search results while searching. */
    private fun renderGrid() {
        val s = snap ?: return
        val q = query
        val searching = q.isNotEmpty()
        for (section in listOf(widgets, favorites, tools, media, store)) section.root.show(section.hasContent && !searching)
        gridTitle.setText(if (searching) R.string.results else R.string.all_apps)
        results = if (!searching) emptyList() else {
            search(searchPool, q) { it.label }.map { it.copy(wide = false, youtube = false) } +
                listOfNotNull(webSearchTile(q).takeIf { s.browsers.isNotEmpty() })
        }
        gridNote.show(searching && results.isEmpty())
        if (searching) gridNote.text = getString(R.string.no_results, q)
        fillGrid(if (searching) results else s.apps.map(::appTile))
    }

    private fun fillGrid(tiles: List<Tile>) {
        grid.removeAllViews()
        val width = resources.configuration.screenWidthDp * resources.displayMetrics.density - 2 * pagePadding
        val columns = maxOf(2, ((width + tileGap) / (tileWidth + tileGap)).toInt())
        var row = LinearLayout(this)
        var used = columns // so the first tile starts a row
        for (t in tiles) {
            val span = if (t.wide) 2 else 1
            if (used + span > columns) {
                row = LinearLayout(this).apply { clipChildren = false }
                grid.addView(row)
                used = 0
            }
            row.addView(tileView(t, row))
            used += span
        }
    }

    private fun tileView(t: Tile, parent: ViewGroup, reorder: Pair<List<String>, (List<String>) -> Unit>? = null): View {
        val v = layoutInflater.inflate(R.layout.tile, parent, false)
        if (t.wide) v.layoutParams.width = 2 * tileWidth + tileGap
        val card = v.findViewById<View>(R.id.card)
        card.background = GlassDrawable(resources.getDimension(R.dimen.card_radius), resources.displayMetrics.density, if (t.youtube) 0xFFE8132B.toInt() else 0)
        card.clipToOutline = true
        v.findViewById<ImageView>(R.id.icon).apply { if (t.icon != null) setImageBitmap(t.icon) else setImageResource(t.iconRes) }
        v.findViewById<TextView>(R.id.label).text = t.label
        v.findViewById<TextView>(R.id.badge).apply { show(t.badge != null); text = t.badge }
        v.contentDescription = listOfNotNull(t.label, t.badge).joinToString(", ")
        v.setOnClickListener { t.open(it) }
        v.setOnLongClickListener { showOptions(t); true }
        v.setOnContextClickListener { showOptions(t); true } // mouse right-click
        addTilt(v, card, v.findViewById(R.id.glare))
        if (editMode && reorder != null) makeEditable(v, v, card, t.key, reorder.first, reorder.second)
        return v
    }

    // ---- Apple TV-style motion and iPhone-style editing --------------------------------------

    /** Tilts the card toward the finger with a moving glare, then springs back (Apple TV parallax). */
    @SuppressLint("ClickableViewAccessibility")
    private fun addTilt(target: View, card: View, glare: View?) {
        card.cameraDistance = 9000 * resources.displayMetrics.density
        target.setOnTouchListener { _, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                    val nx = (e.x / card.width.coerceAtLeast(1)).coerceIn(0f, 1f) - 0.5f
                    val ny = (e.y / card.height.coerceAtLeast(1)).coerceIn(0f, 1f) - 0.5f
                    card.animate().rotationY(nx * 16f).rotationX(-ny * 16f).setDuration(160).setInterpolator(DecelerateInterpolator()).start()
                    glare?.let {
                        it.translationX = e.x - it.width / 2f
                        it.translationY = e.y - it.height / 2f
                        it.animate().alpha(1f).setDuration(140).start()
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    card.animate().rotationX(0f).rotationY(0f).setDuration(620).setInterpolator(OvershootInterpolator(3.2f)).start()
                    glare?.animate()?.alpha(0f)?.setDuration(420)?.start()
                }
            }
            false // clicks and long-presses still work
        }
    }

    private fun jiggle(view: View) {
        val wobble = ObjectAnimator.ofFloat(view, View.ROTATION, -1.6f, 1.6f).apply {
            duration = 120L + (view.hashCode() and 0x3F)
            repeatMode = ValueAnimator.REVERSE
            repeatCount = ValueAnimator.INFINITE
            start()
        }
        view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(v: View) = Unit
            override fun onViewDetachedFromWindow(v: View) = wobble.cancel()
        })
    }

    /** Edit Home Screen: the item jiggles, shows a remove button, and can be dragged onto another to swap places. */
    private fun makeEditable(touch: View, holder: View, card: View, key: String, keys: List<String>, save: (List<String>) -> Unit) {
        jiggle(card)
        holder.findViewById<View>(R.id.remove)?.apply {
            show(true)
            setOnClickListener { save(keys - key) }
        }
        touch.setOnClickListener(null)
        touch.setOnLongClickListener {
            it.startDragAndDrop(ClipData.newPlainText(key, key), View.DragShadowBuilder(card), key, 0)
            true
        }
        holder.setOnDragListener { v, e ->
            when (e.action) {
                DragEvent.ACTION_DRAG_STARTED -> (e.localState as? String)?.let { it in keys } ?: false
                DragEvent.ACTION_DRAG_ENTERED -> { v.animate().scaleX(1.08f).scaleY(1.08f).setDuration(140).start(); true }
                DragEvent.ACTION_DRAG_EXITED, DragEvent.ACTION_DRAG_ENDED -> { v.animate().scaleX(1f).scaleY(1f).setDuration(200).start(); true }
                DragEvent.ACTION_DROP -> {
                    val dragged = e.localState as? String
                    val from = if (dragged == null) -1 else keys.indexOf(dragged)
                    val to = keys.indexOf(key)
                    if (from >= 0 && to >= 0 && from != to) save(moveItem(keys, from, to))
                    true
                }
                else -> true
            }
        }
    }

    private fun setEditMode(on: Boolean) {
        if (editMode == on) return
        editMode = on
        editBar.show(on)
        searchPill.show(!on && searchBox.visibility != View.VISIBLE)
        render()
    }

    // ---- Widgets ------------------------------------------------------------------------------

    private fun fillWidgets() {
        val keys = prefs.widgets.orEmpty()
        widgets.items.removeAllViews()
        timerText = null
        timerButton = null
        for (key in keys) widgetView(key, keys)?.let(widgets.items::addView)
        widgets.note.show(keys.isEmpty())
        if (keys.isEmpty()) widgets.note.setText(R.string.widgets_hint)
        widgets.hasContent = true
        updateTimer()
    }

    private fun widgetView(key: String, keys: List<String>): View? {
        val density = resources.displayMetrics.density
        val height = resources.getDimensionPixelSize(R.dimen.widget_height)
        val infly = if (key.startsWith("infly:")) inflyJson(key.removePrefix("infly:"))?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return null else null
        val content: View = when {
            key == "timer" -> timerWidget()
            key == "note" -> noteWidget()
            infly != null -> InflyWidgetView(this, infly)
            else -> return null
        }
        val wide = key == "timer" || (content as? InflyWidgetView)?.isWide == true
        val card = FrameLayout(this).apply {
            background = if (infly != null) null else GlassDrawable(resources.getDimension(R.dimen.widget_radius), density)
            outlineProvider = android.view.ViewOutlineProvider.BACKGROUND
            addView(content, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            isLongClickable = true
            setOnLongClickListener { widgetOptions(key); true }
            if (key == "note") setOnClickListener { editNote() }
        }
        val holder = FrameLayout(this).apply {
            clipChildren = false
            addView(card, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            addView(layoutInflater.inflate(R.layout.remove_badge, this, false))
            layoutParams = LinearLayout.LayoutParams(if (wide) 2 * height + tileGap else height, height).apply {
                marginEnd = tileGap
                bottomMargin = tileGap
            }
        }
        addTilt(card, card, null)
        if (editMode) makeEditable(card, holder, card, key, keys, ::saveWidgets)
        return holder
    }

    private fun widgetTitle(text: Int) = TextView(this).apply {
        setText(text)
        isAllCaps = true
        letterSpacing = 0.12f
        textSize = 13f
        setTextColor(getColor(R.color.text_secondary))
        typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
    }

    private fun timerWidget(): View {
        val pad = (18 * resources.displayMetrics.density).toInt()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad / 2, pad, pad / 2)
            addView(widgetTitle(R.string.widget_timer))
            timerText = TextView(context).apply {
                setTextColor(getColor(R.color.text))
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, resources.getDimension(R.dimen.widget_big_text))
                typeface = android.graphics.Typeface.create("sans-serif-light", android.graphics.Typeface.NORMAL)
                fontFeatureSettings = "tnum" // digits don't jiggle while counting down
            }.also(::addView)
            addView(LinearLayout(context).apply {
                gravity = Gravity.CENTER
                addView(miniButton("−1") { adjustTimer(-60_000) })
                timerButton = miniButton(getString(R.string.start)) { toggleTimer() }.also(::addView)
                addView(miniButton("+1") { adjustTimer(60_000) })
                addView(miniButton(getString(R.string.reset)) { resetTimer() })
            })
        }
    }

    private fun miniButton(label: String, onTap: () -> Unit) = TextView(this).apply {
        val density = resources.displayMetrics.density
        text = label
        gravity = Gravity.CENTER
        textSize = 16f
        setTextColor(getColor(R.color.text))
        minWidth = (56 * density).toInt()
        minHeight = (44 * density).toInt()
        setPadding((14 * density).toInt(), 0, (14 * density).toInt(), 0)
        background = GlassDrawable(999f, density)
        isFocusable = true
        setOnClickListener { onTap() }
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            val m = (4 * density).toInt()
            setMargins(m, m, m, 0)
        }
    }

    private fun remaining() = if (timerEnd > 0) maxOf(0L, timerEnd - System.currentTimeMillis()) else timerMs

    private fun toggleTimer() {
        if (timerEnd > 0) {
            timerMs = remaining()
            timerEnd = 0
        } else if (timerMs > 0) {
            timerEnd = System.currentTimeMillis() + timerMs
            main.post(timerTick)
        }
        updateTimer()
    }

    private fun adjustTimer(delta: Long) {
        if (timerEnd > 0) timerEnd = maxOf(System.currentTimeMillis() + 1000, timerEnd + delta)
        else timerMs = (timerMs + delta).coerceIn(0, 99 * 60_000L)
        updateTimer()
    }

    private fun resetTimer() {
        timerEnd = 0
        timerMs = 5 * 60_000L
        updateTimer()
    }

    private fun updateTimer() {
        if (timerEnd > 0 && remaining() == 0L) {
            timerEnd = 0
            timerMs = 0
            timeUp()
        }
        val seconds = (remaining() + 999) / 1000
        timerText?.text = if (timerEnd == 0L && timerMs == 0L) getString(R.string.times_up) else "%d:%02d".format(seconds / 60, seconds % 60)
        timerButton?.setText(if (timerEnd > 0) R.string.pause else R.string.start)
    }

    private fun timeUp() {
        try {
            val tone = ToneGenerator(AudioManager.STREAM_ALARM, 90)
            tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 1200)
            main.postDelayed({ tone.release() }, 1500)
        } catch (e: RuntimeException) {
            // no audio on this display; the flashing is enough
        }
        timerText?.let { ObjectAnimator.ofFloat(it, View.ALPHA, 1f, 0.15f, 1f).apply { duration = 520; repeatCount = 4 }.start() }
    }

    private fun noteWidget(): View {
        val pad = (20 * resources.displayMetrics.density).toInt()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            addView(widgetTitle(R.string.widget_note))
            addView(TextView(context).apply {
                text = prefs.note
                setTextColor(getColor(R.color.text))
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, resources.getDimension(R.dimen.widget_note_text))
                maxLines = 5
                ellipsize = android.text.TextUtils.TruncateAt.END
                setLineSpacing(0f, 1.1f)
                setPadding(0, pad / 3, 0, 0)
            })
        }
    }

    private fun editNote() {
        val input = EditText(this).apply {
            setText(prefs.note)
            minLines = 3
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
        }
        val frame = FrameLayout(this).apply {
            val pad = (24 * resources.displayMetrics.density).toInt()
            setPadding(pad, pad / 2, pad, 0)
            addView(input)
        }
        AlertDialog.Builder(this).setTitle(R.string.widget_note).setView(frame)
            .setPositiveButton(R.string.save) { _, _ -> prefs.note = input.text.toString().trim(); render() }
            .setNegativeButton(android.R.string.cancel, null)
            .create().apply { setCanceledOnTouchOutside(false) }.show()
    }

    private fun saveWidgets(keys: List<String>) {
        prefs.widgets = keys
        render()
    }

    private fun addWidget() {
        val choices = listOf(
            getString(R.string.widget_timer) to { saveWidgets(prefs.widgets.orEmpty() + "timer") },
            getString(R.string.widget_note) to { saveWidgets(prefs.widgets.orEmpty() + "note") },
            getString(R.string.widget_infly) to { pasteInfly(null) },
        )
        AlertDialog.Builder(this).setTitle(R.string.add_widget)
            .setItems(choices.map { it.first }.toTypedArray()) { _, which -> choices[which].second() }
            .setNegativeButton(android.R.string.cancel, null).show()
    }

    /** Infly runs on iPhone; its designs come over as the code Infly copies, and are drawn here natively. */
    private fun pasteInfly(replacing: String?) {
        val input = EditText(this).apply {
            hint = "INFLY1:…"
            minLines = 3
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
        }
        getSystemService(ClipboardManager::class.java)?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text
            ?.toString()?.trim()?.takeIf { it.startsWith("INFLY1:") }?.let(input::setText)
        val frame = FrameLayout(this).apply {
            val pad = (24 * resources.displayMetrics.density).toInt()
            setPadding(pad, 0, pad, 0)
            addView(input)
        }
        val dialog = AlertDialog.Builder(this).setTitle(R.string.widget_infly).setMessage(R.string.infly_message).setView(frame)
            .setPositiveButton(R.string.add, null).setNegativeButton(android.R.string.cancel, null).create()
        dialog.setCanceledOnTouchOutside(false)
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val code = input.text.toString().trim()
                if (inflyJson(code)?.let { runCatching { JSONObject(it) }.getOrNull() } == null) {
                    input.error = getString(R.string.infly_bad)
                    return@setOnClickListener
                }
                val list = prefs.widgets.orEmpty().toMutableList()
                val index = replacing?.let(list::indexOf) ?: -1
                if (index >= 0) list[index] = "infly:$code" else list += "infly:$code"
                saveWidgets(list)
                dialog.dismiss()
            }
        }
        dialog.show()
    }

    private fun widgetOptions(key: String) {
        val actions = ArrayList<Pair<String, () -> Unit>>()
        actions += getString(R.string.edit_home) to { setEditMode(true) }
        if (key == "note") actions += getString(R.string.edit_note) to ::editNote
        if (key.startsWith("infly:")) actions += getString(R.string.replace_code) to { pasteInfly(key) }
        actions += getString(R.string.remove_widget) to { saveWidgets(prefs.widgets.orEmpty() - key) }
        AlertDialog.Builder(this)
            .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
            .setNegativeButton(android.R.string.cancel, null).show()
    }

    /** Gradient and Infly Engine ship inside the APK and run offline in [WebAppActivity]. */
    private fun webAppTile(app: String, label: Int, glyph: String, from: Int, to: Int) = Tile(
        app, getString(label),
        { v -> launch(v, Intent(this, WebAppActivity::class.java).putExtra(WebAppActivity.EXTRA_APP, app), getString(label)) },
        icon = monograms.getOrPut("\u0000$app") {
            val size = iconPx.toFloat()
            Bitmap.createBitmap(iconPx, iconPx, Bitmap.Config.ARGB_8888).also { bitmap ->
                val canvas = Canvas(bitmap)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG)
                paint.shader = LinearGradient(0f, 0f, size, size, from, to, Shader.TileMode.CLAMP)
                canvas.drawRoundRect(0f, 0f, size, size, size * 0.24f, size * 0.24f, paint)
                paint.shader = null
                paint.color = Color.WHITE
                paint.textSize = size * 0.52f
                paint.textAlign = Paint.Align.CENTER
                paint.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                canvas.drawText(glyph, size / 2, size / 2 - (paint.descent() + paint.ascent()) / 2, paint)
            }
        },
    )

    private fun gradientTile() = webAppTile("gradient", R.string.gradient, "∇", 0xFF5B4CF0.toInt(), 0xFF37C3D6.toInt())

    private fun engineTile() = webAppTile("engine", R.string.infly_engine, "i", 0xFF2A1F7A.toInt(), 0xFF2A8BE0.toInt())

    // ---- Tiles -----------------------------------------------------------------------------

    private fun keyOf(a: AppEntry) = if (a.pkg == YOUTUBE_PKG) "youtube" else a.key

    private fun appTile(a: AppEntry) =
        Tile(keyOf(a), a.label, { v -> launch(v, launchIntent(a), a.label) }, icon = a.icon, pkg = a.pkg)

    /** The official app when installed, otherwise youtube.com in the browser, clearly marked WEB. */
    private fun youtubeTile(s: Snapshot): Tile? {
        val app = s.apps.firstOrNull { it.pkg == YOUTUBE_PKG }
        val label = getString(R.string.youtube)
        return when {
            app != null -> appTile(app).copy(wide = true, youtube = true)
            s.browsers.isNotEmpty() -> Tile(
                "youtube", label, { v -> openUrl(v, YOUTUBE_URL, label) },
                iconRes = R.drawable.ic_play, badge = getString(R.string.badge_web), wide = true, youtube = true,
            )
            else -> null
        }
    }

    private fun shortcutTile(sc: Shortcut) = Tile(
        "web:${sc.url}", sc.name, { v -> openUrl(v, sc.url, sc.name) },
        icon = monogram(sc.name), badge = getString(R.string.badge_web), shortcut = sc,
    )

    private fun addShortcutTile() =
        Tile("add", getString(R.string.add_shortcut_short), { editShortcut(null) }, iconRes = R.drawable.ic_add, pinnable = false)

    private fun catalogTile() =
        Tile("catalog", getString(R.string.catalog), { showCatalog() }, iconRes = R.drawable.ic_bag, pinnable = false)

    private fun webSearchTile(q: String) = Tile(
        "websearch", getString(R.string.search_web, q), { v -> webSearch(v, q) },
        iconRes = R.drawable.ic_search, badge = getString(R.string.badge_web), wide = true, pinnable = false,
    )

    /** Android settings and the display's original home screen, so neither is ever out of reach. */
    private fun systemTiles(s: Snapshot): List<Tile> =
        listOfNotNull(s.settings?.let { st ->
            Tile("settings", st.label, { v -> launch(v, Intent(Settings.ACTION_SETTINGS), st.label) }, icon = st.icon, pinnable = false)
        }) + s.homes.map { h ->
            Tile(
                "home:${h.key}", h.label, { v -> launch(v, homeIntent(h), h.label) },
                icon = h.icon, badge = getString(R.string.badge_home), pinnable = false,
            )
        }

    /** Whiteboard, Mimio, browser, files, casting and input apps that are really installed. */
    private fun toolApps(s: Snapshot) = s.apps
        .map { it to toolRank(it.label, it.pkg, it.pkg in s.browsers) }
        .filter { it.second >= 0 }
        .sortedBy { it.second }
        .map { it.first }

    private fun storeApps(s: Snapshot) = s.apps.filter { it.pkg in s.markets || isStoreName(it.label) || isStoreName(it.pkg) }.distinctBy { it.pkg }

    private fun launchIntent(a: AppEntry) = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        .setComponent(a.component).addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)

    private fun homeIntent(a: AppEntry) = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setComponent(a.component)

    /** A letter on a colored rounded square, for web shortcuts and catalog entries (no network icons). */
    private fun monogram(name: String): Bitmap = monograms.getOrPut(name) {
        val size = iconPx.toFloat()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        Bitmap.createBitmap(iconPx, iconPx, Bitmap.Config.ARGB_8888).also { bitmap ->
            val canvas = Canvas(bitmap)
            paint.color = MONOGRAM_COLORS[name.hashCode().mod(MONOGRAM_COLORS.size)]
            canvas.drawRoundRect(0f, 0f, size, size, size * 0.24f, size * 0.24f, paint)
            paint.color = Color.WHITE
            paint.textSize = size * 0.5f
            paint.textAlign = Paint.Align.CENTER
            paint.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            val trimmed = name.trim()
            val letter = if (trimmed.isEmpty()) "?" else String(Character.toChars(trimmed.codePointAt(0))).uppercase()
            canvas.drawText(letter, size / 2, size / 2 - (paint.descent() + paint.ascent()) / 2, paint)
        }
    }

    // ---- Opening things ----------------------------------------------------------------------

    private fun launch(from: View?, intent: Intent, label: CharSequence) {
        try {
            val options = from?.let { ActivityOptions.makeScaleUpAnimation(it, 0, 0, it.width, it.height).toBundle() }
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), options)
        } catch (e: ActivityNotFoundException) {
            toast(getString(R.string.cant_open, label))
        } catch (e: SecurityException) {
            toast(getString(R.string.cant_open, label))
        }
    }

    private fun openUrl(from: View?, url: String, label: CharSequence) {
        if (!online()) return toast(getString(R.string.offline, label))
        launch(from, Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE), label)
    }

    private fun online() = getSystemService(ConnectivityManager::class.java)?.activeNetwork != null

    private fun webSearch(from: View?, q: String) {
        val intent = Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, q)
        when {
            !online() -> toast(getString(R.string.offline, q))
            intent.resolveActivity(packageManager) != null -> launch(from, intent, q)
            else -> openUrl(from, "https://www.google.com/search?q=" + Uri.encode(q), q)
        }
    }

    // ---- Favorites and shortcuts -----------------------------------------------------------

    /** Press-and-hold (or right-click, or the Menu key) options for a tile. */
    private fun showOptions(t: Tile) {
        val keys = favoriteTiles.map { it.key }
        val i = keys.indexOf(t.key)
        val actions = ArrayList<Pair<String, () -> Unit>>()
        fun add(text: Int, run: () -> Unit) {
            actions += getString(text) to run
        }
        add(R.string.edit_home) { setEditMode(true) }
        if (t.pinnable) {
            if (i < 0) {
                add(R.string.pin) { saveFavorites(prefs.favorites.orEmpty() + t.key) }
            } else {
                if (i > 1) add(R.string.move_first) { saveFavorites(moveItem(keys, i, 0)) }
                if (i > 0) add(R.string.move_left) { saveFavorites(moveItem(keys, i, i - 1)) }
                if (i < keys.lastIndex) add(R.string.move_right) { saveFavorites(moveItem(keys, i, i + 1)) }
                add(R.string.unpin) { saveFavorites(prefs.favorites.orEmpty() - t.key) }
            }
        }
        t.shortcut?.let { sc ->
            add(R.string.edit_shortcut) { editShortcut(sc) }
            add(R.string.delete_shortcut) {
                prefs.favorites = prefs.favorites.orEmpty() - t.key
                saveShortcuts(prefs.shortcuts.filterNot { it.url == sc.url && it.name == sc.name })
            }
        }
        t.pkg?.let { pkg ->
            add(R.string.app_info) {
                launch(null, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)), t.label)
            }
        }
        if (actions.isEmpty()) return
        AlertDialog.Builder(this).setTitle(t.label)
            .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun saveFavorites(keys: List<String>) {
        prefs.favorites = keys
        render()
    }

    private fun saveShortcuts(list: List<Shortcut>) {
        prefs.shortcuts = list
        render()
    }

    private fun editShortcut(existing: Shortcut?) {
        val view = layoutInflater.inflate(R.layout.dialog_shortcut, null)
        val name = view.findViewById<EditText>(R.id.shortcut_name)
        val url = view.findViewById<EditText>(R.id.shortcut_url)
        existing?.let { name.setText(it.name); url.setText(it.url) }
        val dialog = AlertDialog.Builder(this)
            .setTitle(if (existing == null) R.string.add_shortcut else R.string.edit_shortcut)
            .setView(view)
            .setPositiveButton(R.string.save, null) // wired below so a bad address keeps the dialog open
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        dialog.setCanceledOnTouchOutside(false) // a stray touch on the board shouldn't throw away typing
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val address = normalizeUrl(url.text.toString())
                if (address == null) {
                    url.error = getString(R.string.bad_url)
                    return@setOnClickListener
                }
                val title = name.text.toString().trim().ifEmpty { Uri.parse(address).host.orEmpty().removePrefix("www.") }
                val list = prefs.shortcuts.toMutableList()
                val index = existing?.let { old -> list.indexOfFirst { it.url == old.url && it.name == old.name } } ?: -1
                if (index >= 0) list[index] = Shortcut(title, address) else list += Shortcut(title, address)
                if (existing != null && existing.url != address) { // keep an edited favorite pinned
                    prefs.favorites = prefs.favorites.orEmpty().map { if (it == "web:${existing.url}") "web:$address" else it }
                }
                saveShortcuts(list)
                dialog.dismiss()
            }
        }
        dialog.show()
    }

    // ---- Settings, wallpaper, Home setup -------------------------------------------------

    private fun showSettings() {
        val s = snap
        val items = ArrayList<Pair<String, () -> Unit>>()
        items += getString(R.string.edit_home) to { setEditMode(true) }
        items += getString(R.string.add_widget) to ::addWidget
        items += getString(R.string.wallpaper) to ::chooseWallpaper
        items += getString(R.string.add_shortcut) to { editShortcut(null) }
        items += getString(R.string.home_setup) to ::homeSetup
        s?.homes?.firstOrNull()?.let { h -> items += getString(R.string.open_original, h.label) to { launch(null, homeIntent(h), h.label) } }
        s?.settings?.let { st -> items += getString(R.string.android_settings) to { launch(null, Intent(Settings.ACTION_SETTINGS), st.label) } }
        items += getString(R.string.about) to ::showAbout
        AlertDialog.Builder(this).setTitle(R.string.app_name)
            .setItems(items.map { it.first }.toTypedArray()) { _, which -> items[which].second() }
            .show()
    }

    private fun chooseWallpaper() {
        val ids = WALLPAPERS.keys.toList() + "photo" + "system"
        val names = WALLPAPERS.values.map { getString(it.name) } + getString(R.string.wallpaper_photo) + getString(R.string.wallpaper_system)
        AlertDialog.Builder(this).setTitle(R.string.wallpaper)
            .setSingleChoiceItems(names.toTypedArray(), ids.indexOf(prefs.wallpaper)) { dialog, which ->
                dialog.dismiss()
                if (ids[which] == "photo") pickPhoto() else { prefs.wallpaper = ids[which]; applyWallpaper() }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun applyWallpaper() {
        val id = prefs.wallpaper
        val system = id == "system"
        if (system) window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WALLPAPER)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WALLPAPER)
        window.setBackgroundDrawable(ColorDrawable(if (system) Color.TRANSPARENT else getColor(R.color.background)))
        wallpaper.setImageDrawable(if (system) null else gradient(WALLPAPERS[id] ?: WALLPAPERS.getValue("midnight")))
        if (id == "photo") worker.execute { // the gradient stays if the picture is gone
            val bitmap = BitmapFactory.decodeFile(File(filesDir, WALLPAPER_FILE).path)
            main.post { if (bitmap != null && !isDestroyed) wallpaper.setImageBitmap(bitmap) }
        }
    }

    private fun gradient(p: Preset): Drawable {
        val size = maxOf(resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels).toFloat()
        fun glow(color: Int, x: Float, y: Float, radius: Float) = GradientDrawable().apply {
            gradientType = GradientDrawable.RADIAL_GRADIENT
            colors = intArrayOf(color, color and 0x00FFFFFF)
            setGradientCenter(x, y)
            gradientRadius = size * radius
        }
        return LayerDrawable(arrayOf(
            GradientDrawable(GradientDrawable.Orientation.TL_BR, p.colors),
            glow(p.glowA, 0.12f, 0.08f, 0.62f),
            glow(p.glowB, 0.92f, 0.95f, 0.58f),
            glow(0x1AFFFFFF, 0.5f, 0f, 0.5f),
        ))
    }

    private fun pickPhoto() {
        val intent = listOf(Intent.ACTION_OPEN_DOCUMENT, Intent.ACTION_GET_CONTENT)
            .map { Intent(it).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*") }
            .firstOrNull { it.resolveActivity(packageManager) != null }
        if (intent == null) toast(getString(R.string.no_picker)) else startActivityForResult(intent, REQUEST_PHOTO)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQUEST_PHOTO -> data?.data?.takeIf { resultCode == RESULT_OK }?.let(::savePhoto)
            REQUEST_HOME -> toast(getString(if (isDefaultHome()) R.string.home_now_default else R.string.home_not_changed))
        }
    }

    /** Copies the picture into app storage, so it survives restarts without storage permissions. */
    private fun savePhoto(uri: Uri) = worker.execute {
        val saved = try {
            val bitmap = decodeScaled(uri)
            val tmp = File(filesDir, "$WALLPAPER_FILE.tmp")
            tmp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 92, it) }
            tmp.renameTo(File(filesDir, WALLPAPER_FILE))
        } catch (e: Exception) {
            false // unreadable or not an image
        }
        main.post {
            if (isDestroyed) return@post
            if (saved) {
                prefs.wallpaper = "photo"
                applyWallpaper()
            } else toast(getString(R.string.photo_failed))
        }
    }

    /** Decodes a picked picture at roughly screen size, the right way up. */
    private fun decodeScaled(uri: Uri): Bitmap {
        val target = maxOf(resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= target) sample *= 2
        val bitmap = contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: throw IOException("not an image")
        val degrees = try {
            contentResolver.openInputStream(uri)?.use {
                when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        } catch (e: IOException) {
            0f
        }
        if (degrees == 0f) return bitmap
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, Matrix().apply { postRotate(degrees) }, true)
    }

    private fun homeSetup() {
        val alias = ComponentName(packageName, HOME_ALIAS)
        val enabled = packageManager.getComponentEnabledSetting(alias) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        val builder = AlertDialog.Builder(this).setTitle(R.string.home_setup).setNegativeButton(android.R.string.cancel, null)
        if (!enabled) {
            builder.setMessage(R.string.home_setup_message).setPositiveButton(R.string.use_as_home) { _, _ ->
                setHomeAlias(true)
                requestDefaultHome()
            }
        } else {
            builder.setMessage(if (isDefaultHome()) R.string.home_is_default else R.string.home_enabled_not_default)
                .setPositiveButton(R.string.choose_home_app) { _, _ -> requestDefaultHome() }
                .setNeutralButton(R.string.stop_using_as_home) { _, _ ->
                    setHomeAlias(false)
                    toast(getString(R.string.home_restored))
                }
        }
        builder.show()
    }

    // ---- App catalog and About -------------------------------------------------------------

    private fun showCatalog() {
        val s = snap ?: return
        val view = layoutInflater.inflate(R.layout.dialog_catalog, null)
        val list = view.findViewById<LinearLayout>(R.id.catalog_list)
        val installed = s.apps.associateBy { it.pkg }
        val storeNames = s.apps.filter { it.pkg in s.markets }.map { it.label }.distinct()
        val storeButton = storeNames.singleOrNull()?.let { getString(R.string.action_store, it) } ?: getString(R.string.action_store_generic)
        val hasBrowser = s.browsers.isNotEmpty()
        lateinit var dialog: AlertDialog
        for (app in CATALOG) {
            val row = layoutInflater.inflate(R.layout.catalog_row, list, false)
            val entry = installed[app.pkg]
            val actions = catalogActions(entry != null, s.markets.isNotEmpty(), app.downloadPage != null, app.web != null, hasBrowser)
            val installable = entry != null || CatalogAction.STORE in actions || CatalogAction.DOWNLOAD_PAGE in actions
            row.findViewById<ImageView>(R.id.catalog_icon).setImageBitmap(entry?.icon ?: monogram(app.name))
            row.findViewById<TextView>(R.id.catalog_name).text = app.name
            row.findViewById<TextView>(R.id.catalog_about).text = app.about
            row.findViewById<TextView>(R.id.catalog_status).apply {
                val (text, color) = when {
                    entry != null -> R.string.status_installed to R.color.status_installed
                    installable -> R.string.status_available to R.color.status_available
                    else -> R.string.status_not_supported to R.color.status_unsupported
                }
                setText(text)
                background = GradientDrawable().apply {
                    setColor(getColor(color))
                    cornerRadius = 6 * resources.displayMetrics.density
                }
            }
            row.findViewById<TextView>(R.id.catalog_note).apply {
                val reason = when {
                    installable -> null
                    app.downloadPage != null -> getString(R.string.needs_browser)
                    else -> getString(R.string.not_supported_reason)
                }
                show(reason != null || app.note != null)
                text = reason ?: app.note
                setTextColor(getColor(if (reason != null) R.color.warning else R.color.text_secondary))
            }
            val buttons = row.findViewById<LinearLayout>(R.id.catalog_buttons)
            fun button(text: String, run: () -> Unit) = buttons.addView(
                Button(this, null, 0, android.R.style.Widget_Material_Button_Borderless_Colored).apply {
                    this.text = text
                    setOnClickListener { dialog.dismiss(); run() }
                },
            )
            for (action in actions) when (action) {
                CatalogAction.OPEN -> button(getString(R.string.action_open)) { launch(null, launchIntent(entry!!), app.name) }
                CatalogAction.STORE -> button(storeButton) {
                    launch(null, Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${app.pkg}")), app.name)
                }
                CatalogAction.DOWNLOAD_PAGE -> button(getString(R.string.action_download)) { openUrl(null, app.downloadPage!!, app.name) }
                CatalogAction.WEB_VERSION -> button(getString(R.string.action_web)) { openUrl(null, app.web!!, app.name) }
            }
            list.addView(row)
        }
        dialog = AlertDialog.Builder(this).setTitle(R.string.catalog).setView(view)
            .setPositiveButton(R.string.close, null)
            .create()
        dialog.show()
    }

    private fun showAbout() {
        val s = snap
        val metrics = resources.displayMetrics
        val config = resources.configuration
        fun names(apps: List<AppEntry>?) = apps.orEmpty().map { it.label }.distinct().joinToString().ifEmpty { getString(R.string.none) }
        fun yesNo(value: Boolean) = getString(if (value) R.string.yes else R.string.no)
        val text = getString(
            R.string.about_text,
            packageManager.getPackageInfo(packageName, 0).versionName,
            "${Build.MANUFACTURER} ${Build.MODEL}",
            Build.VERSION.RELEASE,
            Build.VERSION.SDK_INT,
            metrics.widthPixels, metrics.heightPixels, metrics.densityDpi, config.screenWidthDp, config.screenHeightDp,
            Build.SUPPORTED_ABIS.joinToString(),
            yesNo(s?.hasPlayServices == true),
            names(s?.let(::storeApps)),
            names(s?.let { st -> st.apps.filter { it.pkg in st.browsers } }),
            yesNo(isDefaultHome()),
        )
        AlertDialog.Builder(this).setTitle(R.string.about).setMessage(text).setPositiveButton(R.string.close, null).show()
    }

    // ---- Search ----------------------------------------------------------------------------

    private fun openSearch(initial: String) {
        // Text goes in before focus, so the keyboard service starts from the real contents and can't wipe it.
        search.append(initial)
        search.setSelection(search.length())
        searchPill.show(false)
        searchBox.show(true)
        search.requestFocus()
        search.post { getSystemService(InputMethodManager::class.java)?.showSoftInput(search, 0) }
    }

    private fun closeSearch() {
        getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(search.windowToken, 0)
        search.text.clear()
        searchBox.show(false)
        searchPill.show(true)
    }

    private fun toast(text: CharSequence) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    companion object {
        @SuppressLint("StaticFieldLeak") // cleared in onDestroy
        var live: HomeActivity? = null // main thread only
    }
}
