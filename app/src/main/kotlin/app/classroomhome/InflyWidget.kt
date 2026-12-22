package app.classroomhome

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.text.format.DateFormat
import android.view.View
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.Calendar
import java.util.TimeZone
import java.util.zip.Inflater
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private const val INFLY_PREFIX = "INFLY1:"
private const val APPLE_EPOCH_MS = 978_307_200_000L // Swift's JSONEncoder writes dates as seconds since 2001-01-01
private const val INK = 0xFF1C1C1E.toInt()

/** Unpacks an Infly widget code ("INFLY1:" + base64 of DEFLATE-compressed JSON). Null when it isn't one. */
fun inflyJson(code: String): String? {
    val text = code.trim()
    if (!text.startsWith(INFLY_PREFIX) || text.length > 8_000) return null
    val packed = try {
        Base64.getMimeDecoder().decode(text.substring(INFLY_PREFIX.length))
    } catch (e: IllegalArgumentException) {
        return null
    }
    // Apple's "zlib" compression is raw DEFLATE with no header; accept a wrapped stream too.
    return inflate(packed, nowrap = true) ?: inflate(packed, nowrap = false)
}

private fun inflate(bytes: ByteArray, nowrap: Boolean): String? = try {
    val inflater = Inflater(nowrap)
    inflater.setInput(bytes + 0) // raw mode wants one extra byte at the end
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(4096)
    while (!inflater.finished() && out.size() < 64_000) {
        val n = inflater.inflate(buffer)
        if (n == 0 && (inflater.needsInput() || inflater.needsDictionary())) break
        out.write(buffer, 0, n)
    }
    val done = inflater.finished()
    inflater.end()
    if (done) out.toString("UTF-8") else null
} catch (e: Exception) {
    null
}

/**
 * Draws an Infly design (clock, text, countdown or photo) natively, following the design's
 * colors, font, weight, text size, position, padding, sheen, frame and shadow. Photos live on the
 * iPhone, so only Infly's bundled sample photos can be shown.
 */
@SuppressLint("ViewConstructor")
class InflyWidgetView(context: Context, private val design: JSONObject) : View(context) {
    private val density = resources.displayMetrics.density
    private val style = design.optJSONObject("style") ?: JSONObject()
    private val background = style.optJSONObject("background") ?: JSONObject()
    private val kind = design.optString("kind")
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val photo: Bitmap? = loadPhoto()
    private val tick = object : Runnable {
        override fun run() {
            invalidate()
            postDelayed(this, 20_000)
        }
    }

    val isWide get() = design.optString("size") == "medium" || design.optString("size") == "large"

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        post(tick)
    }

    override fun onDetachedFromWindow() {
        removeCallbacks(tick)
        super.onDetachedFromWindow()
    }

    private fun loadPhoto(): Bitmap? {
        if (kind != "photo" && background.optString("fill") != "photo") return null
        val name = (design.optJSONObject("photo") ?: JSONObject()).optString("imageName").removeSuffix(".jpg")
        if (!name.startsWith("sample-")) return null
        return try {
            context.assets.open("infly/$name.jpg").use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = 4 }) }
        } catch (e: Exception) {
            null
        }
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        val r = 28 * density
        val box = RectF(0f, 0f, w, h)
        val clip = Path().apply { addRoundRect(box, r, r, Path.Direction.CW) }
        canvas.save()
        canvas.clipPath(clip)
        drawBackground(canvas, w, h)
        if (style.optBoolean("showsSheen")) {
            paint.shader = LinearGradient(0f, 0f, 0f, h * 0.6f, 0x40FFFFFF, 0, Shader.TileMode.CLAMP)
            canvas.drawRect(box, paint)
            paint.shader = null
        }
        if (kind == "countdown" && countdown().optString("layout") == "ring") drawRing(canvas, w, h)
        drawText(canvas, w, h)
        canvas.restore()
        if (style.optBoolean("showsFrame")) {
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 1.5f * density
            paint.color = 0x66FFFFFF
            box.inset(density, density)
            canvas.drawRoundRect(box, r, r, paint)
            paint.style = Paint.Style.FILL
        }
    }

    private fun drawBackground(canvas: Canvas, w: Float, h: Float) {
        val photo = photo
        if (photo != null) {
            val p = design.optJSONObject("photo") ?: JSONObject()
            val zoom = p.optDouble("zoom", 1.0).toFloat().coerceAtLeast(1f)
            val scale = maxOf(w / photo.width, h / photo.height) * zoom
            val sw = (w / scale).toInt().coerceAtMost(photo.width)
            val sh = (h / scale).toInt().coerceAtMost(photo.height)
            val sx = ((photo.width - sw) * p.optDouble("focusX", 0.5)).toInt()
            val sy = ((photo.height - sh) * p.optDouble("focusY", 0.5)).toInt()
            if (p.optString("filter") == "mono") paint.colorFilter = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(0f) })
            canvas.drawBitmap(photo, Rect(sx, sy, sx + sw, sy + sh), RectF(0f, 0f, w, h), paint)
            paint.colorFilter = null
            val shade = (p.optDouble("shade", 0.3) * 255).roundToInt().coerceIn(0, 255)
            paint.shader = LinearGradient(0f, h * 0.45f, 0f, h, 0, Color.argb(shade, 0, 0, 0), Shader.TileMode.CLAMP)
            canvas.drawRect(0f, 0f, w, h, paint)
            paint.shader = null
            return
        }
        val colors = backgroundColors()
        if (colors.size == 1) {
            canvas.drawColor(colors[0])
        } else {
            // CSS-style angle: 135 runs from the top left to the bottom right.
            val a = Math.toRadians(background.optDouble("angle", 135.0))
            val dx = (sin(a) * w / 2).toFloat()
            val dy = (-cos(a) * h / 2).toFloat()
            paint.shader = LinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy, colors.take(2).toIntArray(), null, Shader.TileMode.CLAMP)
            canvas.drawRect(0f, 0f, w, h, paint)
            if (colors.size > 2) { // aurora: a third color glowing from the lower right
                paint.shader = RadialGradient(w * 0.85f, h * 0.9f, maxOf(w, h) * 0.75f, colors[2], colors[2] and 0x00FFFFFF, Shader.TileMode.CLAMP)
                canvas.drawRect(0f, 0f, w, h, paint)
            }
            paint.shader = null
        }
    }

    private fun backgroundColors(): List<Int> {
        val list = background.optJSONArray("colors")
        fun color(i: Int): Int {
            if (list == null || list.length() == 0) return INK
            return rgba(list.optJSONObject(min(i, list.length() - 1)))
        }
        return when (background.optString("fill", "automatic")) {
            "solid" -> listOf(color(0))
            "gradient" -> listOf(color(0), color(1))
            "aurora" -> listOf(color(0), color(1), color(2))
            "photo" -> listOf(0xFF2A2A2A.toInt())
            else -> listOf(INK) // "automatic" is near-black in dark mode, which the board always uses
        }
    }

    private fun rgba(o: JSONObject?): Int {
        if (o == null) return INK
        fun c(key: String, fallback: Double = 0.0) = (o.optDouble(key, fallback) * 255).roundToInt().coerceIn(0, 255)
        return Color.argb(c("opacity", 1.0), c("red"), c("green"), c("blue"))
    }

    private fun textColor(): Int {
        style.optJSONObject("textColor")?.let { return rgba(it) }
        if (photo != null) return Color.WHITE
        // Infly's rule: white or ink, whichever has the better worst-case WCAG contrast over the background colors.
        fun lum(c: Int): Double {
            fun lin(v: Int) = (v / 255.0).let { if (it <= 0.03928) it / 12.92 else Math.pow((it + 0.055) / 1.055, 2.4) }
            return 0.2126 * lin(Color.red(c)) + 0.7152 * lin(Color.green(c)) + 0.0722 * lin(Color.blue(c))
        }
        fun worst(text: Int) = backgroundColors().minOf { bg -> (maxOf(lum(text), lum(bg)) + 0.05) / (minOf(lum(text), lum(bg)) + 0.05) }
        return if (worst(Color.WHITE) >= worst(INK)) Color.WHITE else INK
    }

    private class Line(val text: String, val size: Float, val bold: Boolean = false, val alpha: Int = 255, val fit: Boolean = false)

    private fun countdown() = design.optJSONObject("countdown") ?: JSONObject()

    private fun lines(scale: Float): List<Line> {
        fun s(f: Float) = f * scale
        return when (kind) {
            "clock" -> {
                val c = design.optJSONObject("clock") ?: JSONObject()
                val zone = c.optString("timeZoneID").takeIf { it.isNotEmpty() }?.let(TimeZone::getTimeZone) ?: TimeZone.getDefault()
                val now = Calendar.getInstance(zone)
                val time = DateFormat.format(if (DateFormat.is24HourFormat(context)) "HH:mm" else "h:mm", now).toString()
                val layout = c.optString("layout")
                buildList {
                    c.optString("label").takeIf { it.isNotEmpty() }?.let { add(Line(it.uppercase(), s(0.075f), alpha = 200)) }
                    if (layout == "stacked") time.split(":").forEach { add(Line(it, s(0.3f), bold = true, fit = true)) }
                    else add(Line(time, s(if (layout == "minimal") 0.36f else 0.3f), bold = true, fit = true))
                    if (c.optBoolean("showsDate", true) && layout != "minimal") add(Line(DateFormat.format("EEEE, MMM d", now).toString(), s(0.085f), alpha = 215))
                    if (layout == "dayProgress") {
                        val minutes = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
                        add(Line("${minutes * 100 / 1440}% of the day", s(0.075f), alpha = 190))
                    }
                }
            }
            "text" -> {
                val t = design.optJSONObject("text") ?: JSONObject()
                val layout = t.optString("layout")
                val main = t.optString("text")
                val detail = t.optString("detail")
                buildList {
                    if (layout == "note") add(Line("NOTE", s(0.07f), bold = true, alpha = 190))
                    add(Line(if (layout == "quote") "“$main”" else main, s(if (layout == "headline") 0.16f else 0.12f), bold = layout == "headline"))
                    if (detail.isNotEmpty()) add(Line(if (layout == "quote") "— $detail" else detail, s(0.075f), alpha = 205))
                }
            }
            "countdown" -> {
                val c = countdown()
                val title = c.optString("title", "Big Day")
                val days = daysUntil(c.optDouble("date", 0.0))
                if (c.optString("layout") == "sentence") listOf(Line(title, s(0.13f), bold = true), Line(phrase(days), s(0.09f), alpha = 220))
                else listOf(Line(abs(days).toString(), s(if (c.optString("layout") == "ring") 0.22f else 0.34f), bold = true, fit = true), Line(caption(days, title), s(0.075f), alpha = 220))
            }
            "photo" -> {
                val p = design.optJSONObject("photo") ?: JSONObject()
                buildList {
                    p.optString("caption").takeIf { it.isNotEmpty() }?.let { add(Line(it, s(0.09f), bold = true)) }
                    if (p.optBoolean("showsDate")) add(Line(DateFormat.format("MMM d", Calendar.getInstance()).toString(), s(0.07f), alpha = 215))
                    if (photo == null) add(Line("The photo stays on the iPhone", s(0.065f), alpha = 170))
                }
            }
            else -> listOf(Line(design.optString("name", "Infly"), s(0.1f), bold = true))
        }
    }

    private fun daysUntil(appleSeconds: Double): Int {
        fun midnight(c: Calendar) = c.apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
        val target = midnight(Calendar.getInstance().apply { timeInMillis = (appleSeconds * 1000).toLong() + APPLE_EPOCH_MS })
        val today = midnight(Calendar.getInstance())
        return ((target.timeInMillis - today.timeInMillis) / 86_400_000.0).roundToInt()
    }

    private fun phrase(days: Int) = when {
        days == 0 -> "is today"
        days == 1 -> "is tomorrow"
        days == -1 -> "was yesterday"
        days > 1 -> "in $days days"
        else -> "was ${-days} days ago"
    }

    private fun caption(days: Int, title: String) = when {
        days == 0 -> title
        days > 0 -> "${if (days == 1) "day" else "days"} until $title"
        else -> "${if (days == -1) "day" else "days"} since $title"
    }

    private fun drawRing(canvas: Canvas, w: Float, h: Float) {
        val c = countdown()
        val start = c.optDouble("start", 0.0)
        val end = c.optDouble("date", 0.0)
        val now = (System.currentTimeMillis() - APPLE_EPOCH_MS) / 1000.0
        val progress = if (end > start) ((now - start) / (end - start)).coerceIn(0.0, 1.0) else 1.0
        val radius = min(w, h) * 0.36f
        val box = RectF(w / 2 - radius, h / 2 - radius, w / 2 + radius, h / 2 + radius)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = radius * 0.16f
        paint.strokeCap = Paint.Cap.ROUND
        paint.color = textColor()
        paint.alpha = 60
        canvas.drawArc(box, 0f, 360f, false, paint)
        paint.alpha = 255
        canvas.drawArc(box, -90f, (360 * progress).toFloat(), false, paint)
        paint.style = Paint.Style.FILL
    }

    private fun drawText(canvas: Canvas, w: Float, h: Float) {
        val base = min(w, h) * style.optDouble("textScale", 1.0).toFloat()
        val all = lines(base)
        if (all.isEmpty()) return
        val pad = style.optDouble("padding", 16.0).toFloat() * min(w, h) / 158f // Infly's sizes are for a 158 pt widget
        val spacing = style.optDouble("spacing", 4.0).toFloat() * min(w, h) / 158f
        val position = style.optString("position", "center")
        val alignment = when {
            position.endsWith("Leading") || position == "leading" -> Layout.Alignment.ALIGN_NORMAL
            position.endsWith("Trailing") || position == "trailing" -> Layout.Alignment.ALIGN_OPPOSITE
            else -> Layout.Alignment.ALIGN_CENTER
        }
        val family = when (style.optString("font")) {
            "serif" -> "serif"
            "mono" -> "monospace"
            "narrow" -> "sans-serif-condensed"
            else -> "sans-serif"
        }
        val weight = mapOf("thin" to 100, "light" to 300, "regular" to 400, "medium" to 500, "semibold" to 600, "bold" to 700, "heavy" to 800, "black" to 900)[style.optString("weight")] ?: 600
        val color = textColor()
        val maxWidth = (w - 2 * pad).toInt().coerceAtLeast(1)
        val wideFont = style.optString("font") == "wide"
        val shadow = style.optBoolean("showsShadow")
        val layouts = all.map { line ->
            val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                textSize = line.size
                this.color = color
                alpha = line.alpha
                typeface = typeface(family, if (line.bold) maxOf(weight, 500) else minOf(weight, 500))
                if (wideFont) letterSpacing = 0.08f
                if (shadow) setShadowLayer(3 * density, 0f, density, 0x66000000)
            }
            if (line.fit) while (paint.measureText(line.text) > maxWidth && paint.textSize > line.size * 0.4f) paint.textSize *= 0.92f
            StaticLayout.Builder.obtain(line.text, 0, line.text.length, paint, maxWidth)
                .setAlignment(alignment).setMaxLines(if (line.fit) 1 else 4).setEllipsize(TextUtils.TruncateAt.END).setIncludePad(false).build()
        }
        val total = layouts.sumOf { it.height } + spacing * (layouts.size - 1)
        var y = when {
            position.startsWith("top") -> pad
            position.startsWith("bottom") -> h - pad - total
            else -> (h - total) / 2
        }
        for (layout in layouts) {
            canvas.save()
            canvas.translate(pad, y)
            layout.draw(canvas)
            canvas.restore()
            y += layout.height + spacing
        }
    }

    private fun typeface(family: String, weight: Int): Typeface {
        val base = Typeface.create(family, Typeface.NORMAL)
        return if (Build.VERSION.SDK_INT >= 28) Typeface.create(base, weight, false)
        else Typeface.create(base, if (weight >= 600) Typeface.BOLD else Typeface.NORMAL)
    }
}
