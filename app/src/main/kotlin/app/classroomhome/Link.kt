package app.classroomhome

import java.io.BufferedInputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

// The small web server behind "Link iPhone, iPad and Mac". No Android dependencies, so JVM tests cover it
// (LinkTest). It only runs while that switch is on, and this is how it stays closed to everyone else:
//  - The QR code holds a one-time secret after the address's #, a part browsers never send.
//  - A device that scanned it proves so with an HMAC. Then someone at the display has to allow it, after
//    checking that both screens show the same four digits. Every answer makes a new code.
//  - From then on each request is signed with a key only that device and this display know, and carries a
//    number that must go up, so a copied request does nothing.
// Requests are signed but not secret: someone on the same network could read them. Settings says so.

class LinkDevice(val id: String, val name: String, val key: String, @Volatile var lastSeen: Long) {
    internal var seq = 0L
}

class LinkRequest(val id: String, val name: String, val key: String, val code: String, val at: Long)

interface LinkHost {
    /** The page a phone opens: content type and bytes. */
    fun file(path: String): Pair<String, ByteArray>?

    /** Does what a linked device asks and answers in JSON. */
    fun run(form: Map<String, String>): String
    fun photo(bytes: ByteArray): String

    /** Devices or the waiting request changed: save them and tell the page. */
    fun changed()
}

const val LINK_PORT = 8737

class LinkServer(private val host: LinkHost, saved: List<LinkDevice>, port: Int = LINK_PORT, private val clock: () -> Long = System::currentTimeMillis) {
    private class Answer(val code: Int, val body: String)

    private val devices = LinkedHashMap<String, LinkDevice>().apply { saved.forEach { put(it.id, it) } }
    private val session = random() // new each time the server starts, so nothing recorded earlier works again
    private val socket = ServerSocket().apply { reuseAddress = true; bind(InetSocketAddress(port), 16) }
    // shortcut: four slow or hostile clients can hold the remote up for others (never the display itself); add a total deadline per request if that happens
    private val pool = ThreadPoolExecutor(4, 4, 20, TimeUnit.SECONDS, ArrayBlockingQueue(16)).apply { allowCoreThreadTimeOut(true) }

    @get:Synchronized
    var secret = random()
        private set

    @get:Synchronized
    var pending: LinkRequest? = null
        get() = field?.takeIf { clock() - it.at < WAIT }
        private set

    val port: Int get() = socket.localPort

    init {
        Thread({ accept() }, "link").apply { isDaemon = true; start() }
    }

    @Synchronized
    fun devices(): List<LinkDevice> = devices.values.toList()

    /** Someone at the display said yes or no to the waiting device. Either way the QR code they used is spent. */
    fun answer(id: String, yes: Boolean) {
        synchronized(this) {
            val p = pending?.takeIf { it.id == id } ?: return
            pending = null
            if (yes) devices[id] = LinkDevice(id, p.name, p.key, clock())
            secret = random()
        }
        host.changed()
    }

    fun forget(id: String) {
        synchronized(this) { devices.remove(id) ?: return }
        host.changed()
    }

    fun close() {
        socket.close()
        pool.shutdownNow()
    }

    private fun accept() {
        while (!socket.isClosed) {
            val s = try { socket.accept() } catch (e: IOException) { continue }
            try {
                pool.execute { s.use { try { serve(it) } catch (e: IOException) { /* they hung up */ } } }
            } catch (e: RejectedExecutionException) {
                s.close()
            }
        }
    }

    private fun serve(s: Socket) {
        s.soTimeout = 8_000
        val input = BufferedInputStream(s.getInputStream())
        val request = httpLine(input).split(' ')
        val headers = httpHeaders(input)
        val path = request.getOrElse(1) { "" }.substringBefore('?')
        val length = headers["content-length"]?.toLongOrNull() ?: 0
        when {
            request[0] == "GET" -> {
                val (type, bytes) = host.file(path) ?: return send(s, 404, "text/plain", ByteArray(0))
                send(s, 200, type, bytes)
            }
            request[0] != "POST" -> send(s, 405, "text/plain", ByteArray(0))
            else -> {
                val answer = if (path == "/pair") pair(length, input) else signed(path, headers["x-auth"].orEmpty(), length, input)
                send(s, answer.code, "application/json", answer.body.toByteArray())
            }
        }
    }

    /** A device that scanned the code asks to be let in. Without the code nobody can even make the question appear. */
    private fun pair(length: Long, input: InputStream): Answer {
        if (length !in 1..FORM_MAX) return Answer(413, "{}")
        val form = form(body(input, length.toInt()))
        val id = form["id"].orEmpty()
        val name = form["name"].orEmpty()
        synchronized(this) {
            if (!ID.matches(id) || name.isBlank() || name.length > 30 || !same(form["mac"].orEmpty(), hmac(secret, "pair|$id|$name"))) return Answer(403, "{}")
            if (pending != null && pending?.id != id) return Answer(409, "{}") // one question at a time
            pending = LinkRequest(id, name, hmac(secret, "key|$id"), code(secret, id), clock())
        }
        host.changed()
        return Answer(202, "{}")
    }

    private fun signed(path: String, auth: String, length: Long, input: InputStream): Answer {
        val parts = auth.split('.')
        if (parts.size != 4) return Answer(401, "{}")
        val (id, run, number, mac) = parts
        val device = synchronized(this) { devices[id] }
        val key = device?.key ?: pending?.takeIf { it.id == id }?.key ?: return Answer(401, "{}")
        if (length !in 0..(if (device != null && path == "/photo") PHOTO_MAX else FORM_MAX)) return Answer(413, "{}")
        val body = body(input, length.toInt())
        if (!same(mac, hmac(key, "$path\n$run\n$number\n${hex(sha256(body))}"))) return Answer(401, "{}")
        if (device == null) return Answer(202, "{}") // still waiting for someone to tap Allow
        val quiet: Boolean
        synchronized(this) {
            val seq = number.toLongOrNull() ?: 0
            if (run != session || seq <= device.seq) return Answer(409, "{\"session\":\"$session\",\"seq\":${device.seq}}") // it signs again with these
            device.seq = seq
            quiet = clock() - device.lastSeen < 60_000
            device.lastSeen = clock()
        }
        if (!quiet) host.changed()
        return when (path) {
            "/do" -> Answer(200, host.run(form(body)))
            "/photo" -> Answer(200, host.photo(body))
            else -> Answer(404, "{}")
        }
    }

    private fun send(s: Socket, code: Int, type: String, bytes: ByteArray) {
        val head = "HTTP/1.1 $code ${if (code < 300) "OK" else "No"}\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\nCache-Control: no-store\r\n" +
            "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: $POLICY\r\n\r\n"
        s.getOutputStream().apply { write(head.toByteArray() + bytes); flush() }
    }

    private companion object {
        const val WAIT = 120_000L // how long a device may wait for an answer
        const val FORM_MAX = 16_384L
        const val PHOTO_MAX = 12_000_000L
        const val POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        val ID = Regex("[0-9a-f]{32}")

        fun body(input: InputStream, length: Int): ByteArray {
            val out = ByteArray(length)
            var at = 0
            while (at < length) {
                val n = input.read(out, at, length - at)
                if (n < 0) throw IOException("cut short")
                at += n
            }
            return out
        }

        fun form(body: ByteArray): Map<String, String> = String(body).split('&').filter { '=' in it }.associate {
            try {
                it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8")
            } catch (e: IllegalArgumentException) {
                "" to "" // a broken % code
            }
        }
    }
}

// ---- The arithmetic, the same as assets/remote/sign.js -----------------------------------------

internal fun random(): String = hex(ByteArray(16).also { SecureRandom().nextBytes(it) })

internal fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

internal fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

internal fun hmac(key: String, text: String): String = hex(Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key.toByteArray(), "HmacSHA256")) }.doFinal(text.toByteArray()))

/** The four digits both screens show. */
internal fun code(secret: String, id: String): String = "%04d".format(hmac(secret, "code|$id").take(8).toLong(16) % 10_000)

private fun same(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(), b.toByteArray()) // takes as long whether or not they match
