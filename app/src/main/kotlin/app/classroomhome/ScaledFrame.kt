package app.classroomhome

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.SurfaceControl
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebView
import kotlin.math.roundToInt

/** Every page is laid out this wide, whatever the panel. */
internal const val PAGE_WIDTH = 1280

/**
 * Keeps a page smooth on a 4K panel without making it soft. While it moves it is drawn at 1080p on a surface of its own,
 * which the system stretches as it puts the screen together: four times fewer pixels, every picture on time. Once it
 * rests, this window shows it in every pixel the panel has.
 *
 * Before Android 11 the page is always drawn small, and stretched here.
 */
internal class ScaledFrame(context: Context) : ViewGroup(context), SurfaceHolder.Callback2 {
    var quality = "auto"
        set(v) { field = v; requestLayout() }

    var page: View? = null
        set(v) {
            field?.let(::removeView)
            field = v
            if (v == null) settle() else addView(v)
        }

    /** What the page is drawn at while it moves, such as "1920 × 1080". */
    val drawn: String
        get() = if (usable) small.holder.surfaceFrame.run { "${width()} × ${height()}" } else still

    /** What the page is drawn at when nothing moves. */
    val still: String
        get() = page?.let { "${it.measuredWidth} × ${it.measuredHeight}" }.orEmpty()

    private val small = SurfaceView(context).apply {
        setZOrderOnTop(true) // on top and opaque, so the system skips this window's own 4K picture underneath
        holder.setFormat(PixelFormat.RGBX_8888)
        holder.addCallback(this@ScaledFrame)
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private var usable = false // drawing on [small] saves something here
    private var refused = false // this display can't: its window shows the page, stretched, as before Android 11
    private var moving = false // [small] shows the page, or is about to
    private var touched = false
    private var changed = 0L // when the page last did
    private var streak = 0 // changes in quick succession
    private var waiting = false
    private val paintNow = Runnable { waiting = false; paint() }

    init { addView(small) }

    private fun scale(width: Int): Float = when (quality) {
        "fast" -> 1920f / width
        "balanced" -> 2560f / width
        "sharp" -> 1f
        else -> if (width > 2560) 1920f / width else 1f
    }.coerceAtMost(1f)

    // With Android's usual "wrap content", a WebView takes 100vh as 0 and every sheet collapses.
    override fun generateDefaultLayoutParams() = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val w = MeasureSpec.getSize(widthSpec)
        val h = MeasureSpec.getSize(heightSpec)
        setMeasuredDimension(w, h)
        val s = scale(w.coerceAtLeast(1))
        usable = !refused && s < 1f && w > 0 && h > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        if (!usable) settle()
        val own = if (usable) 1f else s
        page?.measure(exactly(w * own), exactly(h * own))
        small.visibility = if (usable) VISIBLE else GONE
        if (usable) {
            small.holder.setFixedSize((w * s).roundToInt(), (h * s).roundToInt())
            small.measure(exactly(w.toFloat()), exactly(h.toFloat()))
        }
    }

    private fun exactly(size: Float) = MeasureSpec.makeMeasureSpec(size.roundToInt(), MeasureSpec.EXACTLY)

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        if (usable) small.layout(0, 0, r - l, b - t)
        page?.run {
            layout(0, 0, measuredWidth, measuredHeight)
            pivotX = 0f
            pivotY = 0f
            scaleX = (r - l) / measuredWidth.coerceAtLeast(1).toFloat()
            scaleY = (b - t) / measuredHeight.coerceAtLeast(1).toFloat()
            setLayerType(if (scaleX > 1.01f) LAYER_TYPE_HARDWARE else LAYER_TYPE_NONE, null) // drawn once at its own size, then stretched
        }
    }

    // A touch or an arrow key is about to move something. Switching now means the first picture of it is on time too.
    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { touched = true; move() }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> touched = false
        }
        return super.dispatchTouchEvent(e)
    }

    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        if (e.action == KeyEvent.ACTION_DOWN && e.keyCode in KeyEvent.KEYCODE_DPAD_UP..KeyEvent.KEYCODE_DPAD_CENTER) move()
        return super.dispatchKeyEvent(e)
    }

    @SuppressLint("MissingSuperCall") // while the page moves, the window would only draw a 4K picture nobody sees
    override fun onDescendantInvalidated(child: View, target: View) {
        if (!usable || child !== page) return super.onDescendantInvalidated(child, target)
        val now = SystemClock.uptimeMillis()
        if (now - changed > 4) streak = if (now - changed < 60) streak + 1 else 0 // reports 0 to 4 ms apart belong to one picture
        changed = now
        if (!moving && streak < 3) return super.onDescendantInvalidated(child, target) // a clock's tick can stay sharp
        move()
        if (!waiting) waiting = handler?.postAtFrontOfQueue(paintNow) == true // still in this frame: the page asks at its start
    }

    private fun move() {
        if (!usable || moving) return
        moving = true
        paint()
        swapOnceDrawn()
        postDelayed(rest, REST)
    }

    private val rest = object : Runnable {
        override fun run() {
            val left = changed + REST - SystemClock.uptimeMillis()
            if (moving && (touched || left > 0)) { postDelayed(this, left.coerceAtLeast(40)); return }
            if (!moving || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return // only moves from Android 11 on
            moving = false
            viewTreeObserver.registerFrameCommitCallback { swapOnceDrawn() }
            page?.invalidate()
        }
    }

    // Two pictures of the same page swap places, so nobody may see one that is out of date. Reading a pixel back answers
    // only when the graphics chip has finished that picture, and the next refresh shows it.
    private val corner = Rect(0, 0, 1, 1)
    private val pixel = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

    private fun swapOnceDrawn() {
        val main = handler ?: return
        val done = PixelCopy.OnPixelCopyFinishedListener { postDelayed({ reveal(moving) }, 17) }
        try {
            if (moving) PixelCopy.request(small, corner, pixel, done, main) else PixelCopy.request((context as Activity).window, corner, pixel, done, main)
        } catch (_: IllegalArgumentException) { // nothing on screen to read: another app is in front
            reveal(moving)
        }
    }

    private fun settle() {
        moving = false
        reveal(false)
    }

    private fun reveal(on: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || !small.holder.surface.isValid) return
        SurfaceControl.Transaction().use { it.setVisibility(small.surfaceControl, on).apply() }
    }

    private fun paint() {
        val from = page ?: return
        val surface = small.holder.surface
        if (!moving || !surface.isValid) return
        try {
            val canvas = surface.lockHardwareCanvas()
            try {
                canvas.scale(canvas.width / from.width.toFloat(), canvas.height / from.height.toFloat())
                from.draw(canvas)
            } finally {
                surface.unlockCanvasAndPost(canvas)
            }
        } catch (_: RuntimeException) { // slower is fine, but this is the Home screen: it must never go down
            refused = true
            requestLayout()
        }
    }

    override fun surfaceRedrawNeeded(holder: SurfaceHolder) = paint()
    override fun surfaceCreated(holder: SurfaceHolder) = reveal(moving)
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = reveal(moving)
    override fun surfaceDestroyed(holder: SurfaceHolder) { touched = false }

    private companion object {
        const val REST = 110L // ms without a change before the page counts as still
    }
}

/** A WebView for the pages bundled in this app. */
@SuppressLint("SetJavaScriptEnabled")
internal fun pageView(context: Context) = WebView(context).apply {
    setBackgroundColor(Color.BLACK)
    overScrollMode = View.OVER_SCROLL_NEVER
    webChromeClient = WebChromeClient() // lets the page show confirm() dialogs
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true // the pages keep their settings in localStorage
    settings.allowFileAccess = false
    settings.allowContentAccess = false
}

/** For pages that ask to be [PAGE_WIDTH] wide: fits that to the view, on any panel. */
internal fun WebView.fitPage() = apply {
    settings.useWideViewPort = true
    settings.loadWithOverviewMode = true
    settings.textZoom = 100 // Android's own font size would break the layout; Home has Larger Text instead
    isVerticalScrollBarEnabled = false
    isHorizontalScrollBarEnabled = false
}
