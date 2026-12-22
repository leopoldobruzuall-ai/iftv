package app.classroomhome

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.net.URL

class ICloudTest {
    @Test
    fun appPassword_onlyTakesAppSpecificOnes() {
        assertEquals("abcdefghijklmnop", appPassword(" abcd-efgh-ijkl-mnop "))
        assertNull(appPassword("MyRealPassword1!"))
        assertNull(appPassword("abcd-efgh"))
    }

    @Test
    fun isICloud_neverTrustsLookalikes() {
        assertTrue(isICloud(URL("https://caldav.icloud.com/")))
        assertTrue(isICloud(URL("https://p42-caldav.icloud.com:443/1/calendars/")))
        for (bad in listOf("http://caldav.icloud.com/", "https://icloud.com.evil.com/", "https://evilicloud.com/", "https://evil.com/?icloud.com")) assertFalse(bad, isICloud(URL(bad)))
    }

    @Test
    fun readsAppleStyleAnswers() {
        val principal = """<?xml version="1.0"?><multistatus xmlns="DAV:"><response><href>/</href><propstat><prop><current-user-principal><href>/123/principal/</href></current-user-principal></prop></propstat></response></multistatus>"""
        assertEquals("/123/principal/", davHref(principal, "current-user-principal"))
        assertNull(davHref(principal, "calendar-home-set"))
        val list = """<multistatus xmlns="DAV:">
            <response><href>/123/calendars/</href><propstat><prop><resourcetype><collection/></resourcetype></prop></propstat></response>
            <response><href>/123/calendars/work/</href><propstat><prop><displayname>School &amp; Work</displayname><calendar-color xmlns="http://apple.com/ns/ical/">#FF2968FF</calendar-color>
              <resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype>
              <supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VEVENT"/></supported-calendar-component-set></prop></propstat></response>
            <response><href>/123/calendars/tasks/</href><propstat><prop><displayname>Reminders</displayname><resourcetype><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype>
              <supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VTODO"/></supported-calendar-component-set></prop></propstat></response></multistatus>"""
        val found = davCalendars(list, URL("https://p42-caldav.icloud.com:443/123/calendars/"))
        assertEquals(listOf("https://p42-caldav.icloud.com:443/123/calendars/work/ School & Work #ff2968"), found.map { "${it.url} ${it.name} ${it.color}" })
        val data = """<multistatus xmlns="DAV:"><response><propstat><prop><calendar-data xmlns="urn:ietf:params:xml:ns:caldav"><![CDATA[BEGIN:VCALENDAR]]></calendar-data></prop></propstat></response></multistatus>"""
        assertEquals(listOf("BEGIN:VCALENDAR"), davData(data))
    }

    @Test
    fun readHttp_understandsEveryWayABodyCanEnd() {
        fun read(text: String) = readHttp(text.byteInputStream()).let { "${it.code} ${String(it.body)}" }
        assertEquals("207 hello world", read("HTTP/1.1 207 Multi-Status\r\nTransfer-Encoding: chunked\r\n\r\n6\r\nhello \r\n5;x=1\r\nworld\r\n0\r\n\r\n"))
        assertEquals("200 hello", read("HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello and more"))
        assertEquals("200 to the end", read("HTTP/1.1 200 OK\r\n\r\nto the end"))
        try {
            read("HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\nshort")
            throw AssertionError("a cut-off answer must not pass as whole")
        } catch (e: IOException) {
            // expected
        }
    }
}
