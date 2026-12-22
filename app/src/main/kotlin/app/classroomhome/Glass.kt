package app.classroomhome

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Drawable

/**
 * Liquid-glass material without blur (Android 11 has no blur APIs): a translucent body, a rim
 * that catches light at the top edge, and a specular sheen. Brightens when pressed, gets a
 * white ring when focused by the remote or keyboard. [tint] colors the body (the YouTube tile).
 */
class GlassDrawable(private val radius: Float, private val density: Float, private val tint: Int = 0) : Drawable() {
    private val body = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sheen = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val rect = RectF()
    private var focused = false
    private var pressed = false

    override fun isStateful() = true

    override fun onStateChange(state: IntArray): Boolean {
        val f = android.R.attr.state_focused in state
        val p = android.R.attr.state_pressed in state || android.R.attr.state_hovered in state
        if (f == focused && p == pressed) return false
        focused = f
        pressed = p
        shade()
        invalidateSelf()
        return true
    }

    override fun onBoundsChange(bounds: Rect) = shade()

    private fun shade() {
        val b = bounds
        if (b.isEmpty) return
        val top = b.top.toFloat()
        val h = b.height().toFloat()
        val lift = if (focused) 1.9f else if (pressed) 1.5f else 1f
        body.shader = if (tint != 0) {
            LinearGradient(0f, top, b.width().toFloat(), top + h, mix(tint, Color.WHITE, 0.18f), mix(tint, Color.BLACK, 0.22f), Shader.TileMode.CLAMP)
        } else {
            LinearGradient(0f, top, 0f, top + h, intArrayOf(white(0.17f * lift), white(0.075f * lift), white(0.05f * lift)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        }
        sheen.shader = LinearGradient(0f, top, 0f, top + h * 0.55f, white(if (tint != 0) 0.22f else 0.13f), 0, Shader.TileMode.CLAMP)
        rim.strokeWidth = (if (focused) 3f else 1.3f) * density
        rim.shader = if (focused) null else LinearGradient(
            0f, top, 0f, top + h, intArrayOf(white(0.62f), white(0.1f), white(0.26f)), floatArrayOf(0f, 0.5f, 1f), Shader.TileMode.CLAMP,
        )
        rim.color = Color.WHITE
    }

    override fun draw(canvas: Canvas) {
        rect.set(bounds)
        val r = minOf(radius, rect.height() / 2, rect.width() / 2)
        canvas.drawRoundRect(rect, r, r, body)
        canvas.drawRoundRect(rect, r, r, sheen)
        val inset = rim.strokeWidth / 2
        rect.inset(inset, inset)
        canvas.drawRoundRect(rect, r - inset, r - inset, rim)
    }

    override fun getOutline(outline: Outline) {
        outline.setRoundRect(bounds, minOf(radius, bounds.height() / 2f, bounds.width() / 2f))
    }

    override fun setAlpha(alpha: Int) = Unit
    override fun setColorFilter(colorFilter: ColorFilter?) = Unit

    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.TRANSLUCENT

    private fun white(a: Float) = Color.argb((a.coerceIn(0f, 1f) * 255).toInt(), 255, 255, 255)

    private fun mix(a: Int, b: Int, t: Float) = Color.argb(
        235,
        (Color.red(a) + (Color.red(b) - Color.red(a)) * t).toInt(),
        (Color.green(a) + (Color.green(b) - Color.green(a)) * t).toInt(),
        (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t).toInt(),
    )
}
