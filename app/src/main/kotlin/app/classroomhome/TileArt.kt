package app.classroomhome

import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import kotlin.math.roundToInt

/**
 * An app's picture for Home's wide tiles. [kind] is "banner" (artwork made for TVs, fills the tile),
 * "glyph" (just the symbol, on the icon's own colors) or "icon" (the finished icon, for older ones).
 */
internal class TileArt(val kind: String, val bitmap: Bitmap, val color: String, val color2: String, val glow: String)

internal fun tileArt(pm: PackageManager, info: ActivityInfo, icon: Drawable, px: Int): TileArt {
    val banner = info.loadBanner(pm)
    if (banner != null) {
        val b = draw(banner, px * 16 / 9, px)
        val main = mainColor(b)
        return TileArt("banner", b, css(main), css(dim(main)), css(main))
    }
    val foreground = (icon as? AdaptiveIconDrawable)?.foreground
    if (foreground == null) {
        val b = draw(icon, px, px)
        val main = mainColor(b)
        return TileArt("icon", b, css(main), css(dim(main)), css(main))
    }
    val symbol = layer(foreground, px)
    val back = icon.background?.let { layer(it, 24) }
    val whole = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    Canvas(whole).run {
        clipPath(Path().apply { addRoundRect(0f, 0f, px.toFloat(), px.toFloat(), px * 0.225f, px * 0.225f, Path.Direction.CW) })
        icon.background?.let { drawBitmap(layer(it, px), 0f, 0f, null) }
        drawBitmap(symbol, 0f, 0f, null)
    }
    val main = mainColor(whole)
    val covered = covered(symbol)
    val alone = covered in 0.02f..0.9f && back != null && covered(back) > 0.99f && corners(symbol) < 2 // a real symbol on a solid background
    if (!alone) return TileArt("icon", whole, css(main), css(dim(main)), css(main))
    fade(symbol)
    return TileArt("glyph", symbol, css(average(back!!, 0, 6)), css(average(back, 18, 24)), css(main))
}

private fun draw(d: Drawable, w: Int, h: Int): Bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also {
    d.setBounds(0, 0, w, h)
    d.draw(Canvas(it))
}

/** The part of an adaptive icon's layer that shows: the middle 72 of its 108 units. */
private fun layer(d: Drawable, px: Int): Bitmap = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888).also {
    d.setBounds(-px / 4, -px / 4, px + px / 4, px + px / 4)
    d.draw(Canvas(it))
}

/** Softens the outer edge, where an icon's long shadow would end in a visible square. */
private fun fade(b: Bitmap) {
    val px = b.width.toFloat()
    val paint = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
    for ((x, y) in listOf(px to 0f, 0f to px)) {
        paint.shader = LinearGradient(0f, 0f, x, y, intArrayOf(0, Color.BLACK, Color.BLACK, 0), floatArrayOf(0f, 0.15f, 0.85f, 1f), Shader.TileMode.CLAMP)
        Canvas(b).drawPaint(paint)
    }
}

private fun pixels(b: Bitmap): IntArray {
    val small = Bitmap.createScaledBitmap(b, 24, 24, true)
    return IntArray(24 * 24).also { small.getPixels(it, 0, 24, 0, 0, 24, 24) }
}

private fun covered(b: Bitmap) = pixels(b).count { Color.alpha(it) > 128 } / 576f

private fun corners(b: Bitmap): Int = pixels(b).let { p -> listOf(25, 46, 24 * 22 + 1, 24 * 22 + 22).count { Color.alpha(p[it]) > 128 } }

private fun average(b: Bitmap, from: Int, to: Int): Int {
    val p = pixels(b).slice(from * 24 until to * 24)
    return Color.rgb(p.sumOf { Color.red(it) } / p.size, p.sumOf { Color.green(it) } / p.size, p.sumOf { Color.blue(it) } / p.size)
}

/** Vivid pixels decide; white and black hardly count. Kept between too dark and too light. */
private fun mainColor(b: Bitmap): Int {
    val hsv = FloatArray(3)
    var red = 0.0
    var green = 0.0
    var blue = 0.0
    var weight = 0.0
    for (c in pixels(b)) {
        if (Color.alpha(c) < 200) continue
        Color.colorToHSV(c, hsv)
        val w = 0.08 + hsv[1] * hsv[2]
        red += Color.red(c) * w
        green += Color.green(c) * w
        blue += Color.blue(c) * w
        weight += w
    }
    if (weight == 0.0) return Color.rgb(0x3a, 0x3f, 0x4a)
    Color.colorToHSV(Color.rgb((red / weight).roundToInt(), (green / weight).roundToInt(), (blue / weight).roundToInt()), hsv)
    hsv[2] = hsv[2].coerceIn(0.3f, 0.78f)
    hsv[1] = (hsv[1] * 1.15f).coerceAtMost(0.88f)
    return Color.HSVToColor(hsv)
}

private fun dim(c: Int) = Color.rgb(Color.red(c) * 7 / 10, Color.green(c) * 7 / 10, Color.blue(c) * 7 / 10)

private fun css(c: Int) = String.format("#%06x", 0xFFFFFF and c)
