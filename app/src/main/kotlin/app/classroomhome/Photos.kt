package app.classroomhome

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/** Pictures sent from linked devices, kept as wallpapers. [url] turns a photo's id and size into the page's address for it. */
internal class Photos(context: Context, private val url: (String) -> String) {
    private val dir = File(context.filesDir, "photos").apply { mkdirs() }

    fun json(): String {
        val list = JSONArray()
        for (f in files().sortedByDescending { it.lastModified() }) {
            val id = f.name.removeSuffix(".jpg")
            list.put(JSONObject().put("id", id).put("url", url("id=$id")).put("thumb", url("id=$id&small=1")).put("added", f.lastModified()))
        }
        return list.toString()
    }

    /** "" when it was kept, or what's wrong with it. */
    @Synchronized
    fun add(bytes: ByteArray): String {
        if (files().size >= MAX) return "This display already has $MAX photos. Remove some in Settings, under Wallpaper, first."
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        if (size.outWidth < 1 || size.outHeight < 1) return "That file isn’t a photo this display can read."
        val step = BitmapFactory.Options().apply { inSampleSize = max(size.outWidth, size.outHeight) / (EDGE * 2) + 1 }
        val photo = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, step) ?: return "That file isn’t a photo this display can read."
        val id = UUID.randomUUID().toString()
        write(photo, File(dir, "$id-small.jpg"), 480)
        write(photo, File(dir, "$id.jpg"), EDGE) // last: this is the one that makes it count
        return ""
    }

    @Synchronized
    fun delete(id: String) {
        if (!ID.matches(id)) return
        File(dir, "$id.jpg").delete()
        File(dir, "$id-small.jpg").delete()
    }

    fun open(id: String, small: Boolean): InputStream? =
        if (ID.matches(id)) File(dir, if (small) "$id-small.jpg" else "$id.jpg").takeIf { it.exists() }?.inputStream() else null

    private fun files() = dir.listFiles { f -> f.name.endsWith(".jpg") && !f.name.endsWith("-small.jpg") }.orEmpty()

    private fun write(photo: Bitmap, file: File, edge: Int) {
        val scale = minOf(1f, edge / max(photo.width, photo.height).toFloat())
        val sized = Bitmap.createScaledBitmap(photo, max(1, (photo.width * scale).roundToInt()), max(1, (photo.height * scale).roundToInt()), true)
        file.outputStream().use { sized.compress(Bitmap.CompressFormat.JPEG, 88, it) }
    }

    private companion object {
        const val MAX = 40
        const val EDGE = 2560
        val ID = Regex("[0-9a-f-]{36}")
    }
}
