package app.classroomhome

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URL

class LinkTest {
    private val asked = ArrayList<String>()
    private var now = 1_000_000L
    private val host = object : LinkHost {
        override fun file(path: String) = if (path == "/") "text/html" to "<h1>hi</h1>".toByteArray() else null
        override fun run(form: Map<String, String>): String { asked += form.toString(); return "{\"ok\":true}" }
        override fun photo(bytes: ByteArray): String { asked += "photo ${bytes.size}"; return "{}" }
        override fun changed() = Unit
    }
    private val server = LinkServer(host, emptyList(), 0) { now }
    private val id = "0123456789abcdef0123456789abcdef"

    @After fun stop() = server.close()

    private fun post(path: String, body: ByteArray, auth: String = ""): Pair<Int, String> {
        val c = URL("http://127.0.0.1:${server.port}$path").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.doOutput = true
        c.setRequestProperty("X-Auth", auth)
        c.outputStream.use { it.write(body) }
        val stream = if (c.responseCode < 400) c.inputStream else c.errorStream
        return c.responseCode to (stream?.readBytes()?.toString(Charsets.UTF_8) ?: "")
    }

    private fun pair(secret: String, id: String = this.id, name: String = "iPhone") =
        post("/pair", "id=$id&name=$name&mac=${hmac(secret, "pair|$id|$name")}".toByteArray()).first

    private fun sign(key: String, path: String, session: String, seq: Long, body: ByteArray, id: String = this.id) =
        "$id.$session.$seq.${hmac(key, "$path\n$session\n$seq\n${hex(sha256(body))}")}"

    private fun link(): Pair<String, String> { // the device's key and the server's session
        val key = hmac(server.secret, "key|$id")
        assertEquals(202, pair(server.secret))
        server.answer(id, true)
        val (code, body) = post("/do", ByteArray(0), sign(key, "/do", "none", 1, ByteArray(0)))
        assertEquals(409, code)
        return key to body.substringAfter("\"session\":\"").substringBefore('"')
    }

    @Test
    fun aDeviceGetsIn_onlyAfterSomeoneAllowsIt() {
        val first = server.secret
        val key = hmac(first, "key|$id")
        val body = "type=state".toByteArray()
        assertEquals(403, pair("not the code"))
        assertNull(server.pending)
        assertEquals(401, post("/do", body, sign(key, "/do", "x", 1, body)).first)
        assertEquals(202, pair(first))
        assertEquals(code(first, id), server.pending?.code)
        assertEquals(409, pair(first, id = "f".repeat(32))) // someone else has to wait their turn
        assertEquals(202, post("/do", body, sign(key, "/do", "x", 1, body)).first) // waiting: nothing runs yet
        assertEquals(emptyList<String>(), asked)
        server.answer(id, false)
        assertEquals(401, post("/do", body, sign(key, "/do", "x", 1, body)).first)
        assertNotEquals(first, server.secret)
        assertEquals(403, pair(first)) // a used code is no use to anyone
    }

    @Test
    fun signedRequestsRunOnce_andChangedOnesNever() {
        val (key, session) = link()
        val body = "type=open&url=https%3A%2F%2Fexample.com%2F%3Fa%3D1%262".toByteArray()
        val auth = sign(key, "/do", session, 5, body)
        assertEquals(200, post("/do", body, auth).first)
        assertEquals(listOf("{type=open, url=https://example.com/?a=1&2}"), asked)
        assertEquals(409, post("/do", body, auth).first) // the same request again
        assertEquals(409, post("/do", body, sign(key, "/do", session, 4, body)).first) // an older one
        assertEquals(401, post("/do", "type=open&url=evil".toByteArray(), sign(key, "/do", session, 6, body)).first) // another body
        assertEquals(401, post("/photo", body, sign(key, "/do", session, 7, body)).first) // another place
        assertEquals(401, post("/do", body, sign("wrong", "/do", session, 8, body)).first)
        assertEquals(1, asked.size)
        server.forget(id)
        assertEquals(401, post("/do", body, sign(key, "/do", session, 9, body)).first)
    }

    @Test
    fun largeBodies_areOnlyForPhotosFromLinkedDevices() {
        val (key, session) = link()
        val big = ByteArray(200_000) { it.toByte() }
        assertEquals(200, post("/photo", big, sign(key, "/photo", session, 2, big)).first)
        assertEquals(listOf("photo 200000"), asked)
        Socket("127.0.0.1", server.port).use { s -> // only the size is sent, so nothing big is ever read
            s.getOutputStream().write("POST /photo HTTP/1.1\r\nX-Auth: ${"a".repeat(32)}.x.1.x\r\nContent-Length: 9000000\r\n\r\n".toByteArray())
            assertEquals("HTTP/1.1 401 No", httpLine(s.getInputStream()))
        }
        Socket("127.0.0.1", server.port).use { s ->
            s.getOutputStream().write("POST /do HTTP/1.1\r\nX-Auth: $id.$session.3.x\r\nContent-Length: 9000000\r\n\r\n".toByteArray())
            assertEquals("HTTP/1.1 413 No", httpLine(s.getInputStream()))
        }
    }

    @Test
    fun aRequestNobodyAnswers_expires() {
        assertEquals(202, pair(server.secret))
        now += 121_000
        assertNull(server.pending)
        assertEquals(202, pair(server.secret, id = "e".repeat(32)))
    }

    @Test
    fun hmac_matchesThePublishedExample() { // RFC 4231, test case 2
        assertEquals("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", hmac("Jefe", "what do ya want for nothing?"))
    }
}
