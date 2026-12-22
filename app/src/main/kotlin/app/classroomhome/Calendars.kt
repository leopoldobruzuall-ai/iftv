package app.classroomhome

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.UnknownHostException
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import java.util.UUID
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The calendars added in Settings and their events, kept on this display. [changed] runs whenever the
 * page should read [json] again. Links and iCloud calendars are fetched again every quarter of an hour
 * while Home is on screen; the last good events stay when the display is offline.
 */
internal class Calendars(context: Context, private val changed: () -> Unit) {
    private class Source(
        val id: String, var name: String, val kind: String, val url: String, var color: String, var on: Boolean,
        val account: String, var lastSync: Long, var error: String, var events: JSONArray,
    )

    private val sp = context.getSharedPreferences("calendars", Context.MODE_PRIVATE)
    private val file = File(context.filesDir, "calendars.json")
    private val worker = Executors.newSingleThreadExecutor()
    private val sources = ArrayList<Source>()
    private var syncing = false
    private var lastTry = 0L

    init {
        try {
            val saved = if (file.exists()) JSONArray(file.readText()) else JSONArray()
            for (i in 0 until saved.length()) saved.getJSONObject(i).let {
                sources += Source(it.getString("id"), it.getString("name"), it.getString("kind"), it.getString("url"), it.getString("color"), it.getBoolean("on"), it.getString("account"), it.getLong("lastSync"), it.getString("error"), it.getJSONArray("events"))
            }
        } catch (e: JSONException) {
            file.renameTo(File(file.path + ".bad")) // a half-written file: start over rather than crash, but keep it
        }
    }

    @Synchronized
    fun json(): String {
        val list = JSONArray()
        val events = JSONArray()
        for (s in sources) {
            // Never the address: a private link is as good as a password.
            list.put(JSONObject().put("id", s.id).put("name", s.name).put("kind", s.kind).put("color", s.color).put("on", s.on).put("account", s.account).put("lastSync", s.lastSync).put("error", s.error))
            for (i in 0 until s.events.length()) {
                val e = s.events.getJSONObject(i)
                events.put(JSONObject(e.toString()).put("id", s.id + e.getString("id")).put("color", s.color).put("calendar", s.name))
            }
        }
        return JSONObject().put("sources", list).put("events", events).put("syncing", syncing).toString()
    }

    /** "" when it was added, or what's wrong with the link. Its events arrive a moment later; if they can't, its row says why. */
    fun add(name: String, link: String, color: String): String {
        val url = link.trim().replaceFirst(Regex("^webcal://", RegexOption.IGNORE_CASE), "https://")
        if (!url.startsWith("https://", true)) return "That link isn’t secure. Use one that starts with webcal:// or https://."
        val source = synchronized(this) {
            if (sources.any { it.url == url }) return "That calendar is already here."
            Source(UUID.randomUUID().toString(), unique(name), "link", url, color, true, "", 0, "", JSONArray()).also { sources += it; save() }
        }
        changed()
        worker.execute {
            val problem = fetch(source)
            synchronized(this) { source.error = problem; save() }
            changed()
        }
        return ""
    }

    @Synchronized
    fun edit(id: String, name: String, color: String, on: Boolean) {
        val s = sources.firstOrNull { it.id == id } ?: return
        if (name.isNotBlank() && name != s.name) s.name = unique(name)
        s.color = color
        s.on = on
        save()
        changed()
    }

    @Synchronized
    fun remove(id: String) {
        val s = sources.firstOrNull { it.id == id } ?: return
        sources.remove(s)
        if (s.account.isNotEmpty() && sources.none { it.account == s.account }) sp.edit().remove(s.account).apply() // the last one takes the password with it
        save()
        changed()
    }

    /** Adds every calendar in the account. [done] gets "" or what went wrong, on a background thread. */
    fun signIn(email: String, password: String, done: (String) -> Unit) = worker.execute {
        val problem = try {
            val found = ICloud(email, password).calendars()
            sp.edit().putString(email, seal(password)).apply()
            synchronized(this) {
                for (c in found) if (sources.none { it.url == c.url }) sources += Source(UUID.randomUUID().toString(), unique(c.name), "icloud", c.url, c.color, true, email, 0, "", JSONArray())
                save()
            }
            if (found.isEmpty()) "That account has no calendars." else ""
        } catch (e: Exception) {
            explain(e, "iCloud")
        }
        done(problem)
        if (problem.isEmpty()) sync(true)
    }

    /** Fetches everything again, unless that was done in the last quarter of an hour and [now] is false. */
    fun sync(now: Boolean) {
        synchronized(this) {
            if (syncing || sources.isEmpty() || (!now && System.currentTimeMillis() - lastTry < 15 * 60_000)) return
            syncing = true
            lastTry = System.currentTimeMillis()
        }
        changed()
        worker.execute {
            for (s in synchronized(this) { sources.toList() }) {
                if (!now && (s.error == REJECTED || s.error == SIGN_IN)) continue // don't keep knocking with a wrong password; Apple locks accounts for that
                val problem = fetch(s)
                synchronized(this) { s.error = problem }
            }
            synchronized(this) { syncing = false; save() }
            changed()
        }
    }

    fun close() = worker.shutdownNow()

    /** Replaces a calendar's events with fresh ones; on failure the old ones stay and the reason comes back. */
    private fun fetch(s: Source): String = try {
        val here = ZoneId.systemDefault()
        val today = LocalDate.now(here)
        val from = today.withDayOfMonth(1).minusDays(7).atStartOfDay(here).toInstant().toEpochMilli()
        val to = today.plusDays(62).atStartOfDay(here).toInstant().toEpochMilli()
        val texts = if (s.kind == "icloud") ICloud(s.account, open(sp.getString(s.account, null) ?: throw DavError(SIGN_IN))).events(s.url, from, to) else listOf(download(s.url))
        val events = JSONArray()
        for (text in texts) for (e in parseIcs(text, from, to, here) { android.icu.util.TimeZone.getIDForWindowsID(it, "US") }.take(2_000)) {
            events.put(JSONObject().put("id", e.id).put("title", e.title.ifEmpty { "Busy" }).put("start", e.start).put("end", e.end).put("allDay", e.allDay).put("location", e.location))
        }
        synchronized(this) { s.events = events; s.lastSync = System.currentTimeMillis() }
        ""
    } catch (e: Exception) {
        explain(e, s.name)
    }

    private fun download(link: String): String {
        val c = URL(link).openConnection() as HttpURLConnection
        c.connectTimeout = 12_000
        c.readTimeout = 25_000
        c.setRequestProperty("User-Agent", "ClassroomHome")
        c.setRequestProperty("Accept", "text/calendar, */*;q=0.5")
        try {
            if (c.responseCode == 404 || c.responseCode == 410) throw DavError("That calendar isn’t shared any more. Turn on Public Calendar again and copy the new link.")
            if (c.responseCode !in 200..299) throw DavError("That calendar’s server answered with an error (${c.responseCode}).")
            val text = c.inputStream.use { input ->
                val bytes = input.readNBytesCapped(8_000_000) ?: throw DavError("That calendar is too large for this display.")
                bytes.toString(Charsets.UTF_8)
            }
            if (!text.trimStart('\uFEFF', ' ', '\r', '\n').startsWith("BEGIN:VCALENDAR", true)) throw DavError("That link isn’t a calendar. Copy the one the Calendar app shows for a public calendar.")
            return text
        } finally {
            c.disconnect()
        }
    }

    private fun explain(e: Exception, what: String): String {
        Log.w("ClassroomHome", "calendar: ${e.javaClass.simpleName}: ${e.message}")
        return when (e) {
            is DavError -> e.message.orEmpty()
            is UnknownHostException -> "This display can’t reach the internet right now."
            is GeneralSecurityException -> SIGN_IN // the saved password can't be read any more, for example after a system reset
            is IOException -> "Couldn’t reach $what."
            else -> "Couldn’t read $what."
        }
    }

    /** Events point at their calendar by name, so two can't share one. */
    @Synchronized
    private fun unique(name: String): String {
        val base = name.trim().take(40).ifEmpty { "Calendar" }
        return (listOf(base) + (2..99).map { "$base $it" }).first { n -> sources.none { it.name == n } }
    }

    private fun save() {
        val all = JSONArray()
        for (s in sources) all.put(
            JSONObject().put("id", s.id).put("name", s.name).put("kind", s.kind).put("url", s.url).put("color", s.color).put("on", s.on)
                .put("account", s.account).put("lastSync", s.lastSync).put("error", s.error).put("events", s.events),
        )
        val next = File(file.path + ".new")
        next.writeText(all.toString())
        next.renameTo(file) // all or nothing, even if the display loses power
    }

    // ---- The iCloud password, locked with a key that never leaves this display's secure hardware ----

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(KEY, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply {
            init(
                KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
            )
        }.generateKey()
    }

    private fun seal(text: String): String {
        val c = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, key()) }
        return Base64.getEncoder().encodeToString(c.iv + c.doFinal(text.toByteArray()))
    }

    private fun open(sealed: String): String {
        val b = Base64.getDecoder().decode(sealed)
        val c = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12)) }
        return String(c.doFinal(b, 12, b.size - 12))
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val KEY = "icloud"
        const val AES = "AES/GCM/NoPadding"
        const val SIGN_IN = "Sign in to iCloud again."
    }
}

/** Everything in the stream, or null when there's more than [max] bytes. */
internal fun java.io.InputStream.readNBytesCapped(max: Int): ByteArray? {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(16_384)
    while (true) {
        val n = read(buffer)
        if (n < 0) return out.toByteArray()
        if (out.size() + n > max) return null
        out.write(buffer, 0, n)
    }
}
