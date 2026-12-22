package app.classroomhome

import org.w3c.dom.Element
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Base64
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory
import javax.xml.parsers.DocumentBuilderFactory

// Private iCloud calendars over CalDAV, the way Apple lets other companies' apps read them: the
// account's email and an app-specific password. Both are only ever sent to icloud.com, over TLS.

class DavCalendar(val url: String, val name: String, val color: String)

class DavError(message: String) : IOException(message)

const val REJECTED = "iCloud didn’t accept that email and app-specific password."

/** An app-specific password (abcd-efgh-ijkl-mnop) without its dashes, or null. Keeps someone from typing their real one here. */
fun appPassword(typed: String): String? =
    typed.filterNot { it.isWhitespace() || it == '-' }.lowercase().takeIf { p -> p.length == 16 && p.all { it in 'a'..'z' } }

fun isICloud(url: URL) = url.protocol == "https" && (url.host == "icloud.com" || url.host.endsWith(".icloud.com"))

class ICloud(email: String, password: String) {
    private val auth = "Basic " + Base64.getEncoder().encodeToString("$email:$password".toByteArray())

    fun calendars(): List<DavCalendar> {
        val root = URL("https://caldav.icloud.com/")
        val me = davHref(ask("PROPFIND", root, 0, "<d:propfind $NS><d:prop><d:current-user-principal/></d:prop></d:propfind>"), "current-user-principal") ?: throw DavError(ODD)
        val account = URL(root, me)
        val home = davHref(ask("PROPFIND", account, 0, "<d:propfind $NS><d:prop><c:calendar-home-set/></d:prop></d:propfind>"), "calendar-home-set") ?: throw DavError(ODD)
        val calendars = URL(account, home)
        return davCalendars(ask("PROPFIND", calendars, 1, "<d:propfind $NS><d:prop><d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/></d:prop></d:propfind>"), calendars)
    }

    /** iCalendar text for everything between the two times. */
    fun events(calendar: String, from: Long, to: Long): List<String> {
        val span = "start=\"${STAMP.format(Instant.ofEpochMilli(from))}\" end=\"${STAMP.format(Instant.ofEpochMilli(to))}\""
        return davData(ask("REPORT", URL(calendar), 1, "<c:calendar-query $NS><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name=\"VCALENDAR\"><c:comp-filter name=\"VEVENT\"><c:time-range $span/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>"))
    }

    /** Java's HttpURLConnection refuses PROPFIND and REPORT, so this speaks just enough HTTP itself. */
    private fun ask(method: String, url: URL, depth: Int, xml: String, hops: Int = 0): String {
        if (!isICloud(url)) throw DavError(ODD) // the password must never follow a link anywhere else
        val port = if (url.port > 0) url.port else 443
        val plain = Socket()
        plain.connect(InetSocketAddress(url.host, port), 12_000)
        plain.soTimeout = 25_000
        ((SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(plain, url.host, port, true) as SSLSocket).use { s ->
            s.sslParameters = s.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" } // checks the certificate is really for this host
            s.startHandshake()
            val body = "<?xml version=\"1.0\" encoding=\"utf-8\"?>$xml".toByteArray()
            s.outputStream.write(
                ("$method ${url.file.ifEmpty { "/" }} HTTP/1.1\r\nHost: ${url.host}\r\nAuthorization: $auth\r\nDepth: $depth\r\nUser-Agent: ClassroomHome\r\n" +
                    "Content-Type: application/xml; charset=utf-8\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n").toByteArray() + body,
            )
            val answer = readHttp(s.inputStream)
            return when (answer.code) {
                in 200..299 -> answer.body.toString(Charsets.UTF_8)
                301, 302, 307, 308 -> if (hops < 3) ask(method, URL(url, answer.headers["location"] ?: throw DavError(ODD)), depth, xml, hops + 1) else throw DavError(ODD)
                401, 403 -> throw DavError(REJECTED)
                else -> throw DavError("iCloud is having a problem (${answer.code}).")
            }
        }
    }

    private companion object {
        const val NS = "xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\" xmlns:a=\"http://apple.com/ns/ical/\""
        const val ODD = "iCloud sent an answer this app doesn’t understand."
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)
    }
}

// ---- Just enough HTTP -----------------------------------------------------------------------

class HttpAnswer(val code: Int, val headers: Map<String, String>, val body: ByteArray)

private const val MAX_BODY = 12_000_000

fun readHttp(input: InputStream): HttpAnswer {
    val code = httpLine(input).split(' ').getOrNull(1)?.toIntOrNull() ?: throw IOException("not HTTP")
    val headers = httpHeaders(input)
    val body = ByteArrayOutputStream()
    fun copy(count: Long) {
        val buffer = ByteArray(16_384)
        var left = count
        while (left > 0) {
            val n = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
            if (n < 0) { if (count == Long.MAX_VALUE) return else throw IOException("cut short") }
            body.write(buffer, 0, n)
            if (body.size() > MAX_BODY) throw IOException("too large")
            left -= n
        }
    }
    val length = headers["content-length"]?.toLongOrNull()
    when {
        code == 204 || code == 304 -> Unit
        headers["transfer-encoding"]?.lowercase()?.contains("chunked") == true -> while (true) {
            val size = httpLine(input).substringBefore(';').trim().toLongOrNull(16) ?: throw IOException("bad chunk")
            if (size == 0L) break
            copy(size)
            httpLine(input) // the line break after each chunk
        }
        length != null -> copy(length)
        else -> copy(Long.MAX_VALUE)
    }
    return HttpAnswer(code, headers, body.toByteArray())
}

/** One header line without its line break. Lines are capped, so a stranger can't fill the memory. */
fun httpLine(input: InputStream): String {
    val line = StringBuilder()
    while (true) {
        val c = input.read()
        if (c < 0) throw IOException("cut short")
        if (c == '\n'.code) return line.toString().trimEnd('\r')
        if (line.length > 8_000) throw IOException("line too long")
        line.append(c.toChar())
    }
}

fun httpHeaders(input: InputStream): Map<String, String> {
    val headers = HashMap<String, String>()
    while (true) {
        val l = httpLine(input)
        if (l.isEmpty()) return headers
        if (headers.size > 60) throw IOException("too many headers")
        headers[l.substringBefore(':').trim().lowercase()] = l.substringAfter(':', "").trim()
    }
}

// ---- Reading CalDAV's XML ----------------------------------------------------------------------

private fun xml(text: String): Element =
    DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }.newDocumentBuilder().parse(text.byteInputStream()).documentElement

private fun Element.all(name: String): List<Element> = getElementsByTagNameNS("*", name).let { list -> (0 until list.length).map { list.item(it) as Element } }

/** The address inside a property, such as `<current-user-principal><href>/123/principal/</href>`. */
fun davHref(text: String, property: String): String? = xml(text).all(property).flatMap { it.all("href") }.firstOrNull()?.textContent?.trim()

fun davCalendars(text: String, base: URL): List<DavCalendar> = xml(text).all("response").mapNotNull { r ->
    if (r.all("resourcetype").none { it.all("calendar").isNotEmpty() }) return@mapNotNull null
    val kinds = r.all("comp").map { it.getAttribute("name") }
    if (kinds.isNotEmpty() && "VEVENT" !in kinds) return@mapNotNull null // a Reminders list
    val href = r.all("href").firstOrNull()?.textContent?.trim() ?: return@mapNotNull null
    val color = r.all("calendar-color").firstOrNull()?.textContent.orEmpty().trim()
    DavCalendar(
        URL(base, href).toString(),
        r.all("displayname").firstOrNull()?.textContent?.trim().orEmpty().ifEmpty { "Calendar" },
        if (Regex("#[0-9a-fA-F]{6,8}").matches(color)) color.take(7).lowercase() else "#0a84ff",
    )
}

fun davData(text: String): List<String> = xml(text).all("calendar-data").map { it.textContent }
