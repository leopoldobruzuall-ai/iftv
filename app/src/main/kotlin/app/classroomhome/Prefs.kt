package app.classroomhome

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class Shortcut(val name: String, val url: String)

val DEFAULT_SHORTCUTS = listOf(
    Shortcut("Khan Academy", "https://www.khanacademy.org"),
    Shortcut("PhET Simulations", "https://phet.colorado.edu"),
    Shortcut("Desmos Calculator", "https://www.desmos.com/calculator"),
    Shortcut("GeoGebra", "https://www.geogebra.org/calculator"),
    Shortcut("Wikipedia", "https://www.wikipedia.org"),
    Shortcut("Kahoot! (join a game)", "https://kahoot.it"),
)

/** Everything the user customizes, in one SharedPreferences file so it survives restarts. */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("home", Context.MODE_PRIVATE)

    /** Ordered tile keys; null until the first launch seeds it. */
    var favorites: List<String>?
        get() = sp.getString(FAVORITES, null)?.split('\n')?.filter { it.isNotEmpty() }
        set(v) = sp.edit().putString(FAVORITES, v.orEmpty().distinct().joinToString("\n")).apply()

    var shortcuts: List<Shortcut>
        get() = sp.getString(SHORTCUTS, null)?.split('\n')?.mapNotNull { line ->
            line.split('\t').takeIf { it.size == 2 }?.let { Shortcut(it[0], it[1]) }
        } ?: DEFAULT_SHORTCUTS
        set(v) = sp.edit().putString(SHORTCUTS, v.joinToString("\n") { "${it.name.oneLine()}\t${it.url.oneLine()}" }).apply()

    /** Ordered widget keys ("timer", "note", "infly:<code>"); null until the first launch seeds it. */
    var widgets: List<String>?
        get() = sp.getString(WIDGETS, null)?.split('\n')?.filter { it.isNotEmpty() }
        set(v) = sp.edit().putString(WIDGETS, v.orEmpty().distinct().joinToString("\n")).apply()

    var note: String
        get() = sp.getString(NOTE, null) ?: "Today: warm-up · mini-lesson · practice · exit ticket"
        set(v) = sp.edit().putString(NOTE, v).apply()

    var wallpaper: String
        get() = sp.getString(WALLPAPER, null) ?: "midnight"
        set(v) = sp.edit().putString(WALLPAPER, v).apply()

    /** How sharply Home is drawn: auto, fast, balanced or sharp. */
    var quality: String
        get() = sp.getString("quality", null) ?: "auto"
        set(v) = sp.edit().putString("quality", v).apply()

    /** Whether iPhones, iPads and Macs may link to this display. */
    var link: Boolean
        get() = sp.getBoolean("link", false)
        set(v) = sp.edit().putBoolean("link", v).apply()

    var displayName: String
        get() = sp.getString("display_name", null) ?: "Classroom Display"
        set(v) = sp.edit().putString("display_name", v).apply()

    var devices: List<LinkDevice>
        get() = JSONArray(sp.getString("devices", null) ?: "[]").let { a ->
            List(a.length()) { i -> a.getJSONObject(i).let { LinkDevice(it.getString("id"), it.getString("name"), it.getString("key"), it.getLong("seen")) } }
        }
        set(v) = sp.edit().putString("devices", JSONArray(v.map { JSONObject().put("id", it.id).put("name", it.name).put("key", it.key).put("seen", it.lastSeen) }).toString()).apply()

    /** What the new home screen imports once from this one: Favorites, websites, widgets and the note. */
    fun legacyJson(): String = JSONObject()
        .put("favorites", favorites?.let { JSONArray(it) } ?: JSONObject.NULL)
        .put("shortcuts", JSONArray(shortcuts.map { JSONObject().put("name", it.name).put("url", it.url) }))
        .put("widgets", widgets?.let { JSONArray(it) } ?: JSONObject.NULL)
        .put("note", note)
        .toString()

    private fun String.oneLine() = replace(Regex("[\t\r\n]+"), " ").trim()

    private companion object {
        const val FAVORITES = "favorites"
        const val SHORTCUTS = "shortcuts"
        const val WALLPAPER = "wallpaper"
        const val WIDGETS = "widgets"
        const val NOTE = "note"
    }
}
