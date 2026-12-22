package app.classroomhome

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class IcsTest {
    private val ny = ZoneId.of("America/New_York")
    private fun ms(text: String) = LocalDateTime.parse(text).atZone(ny).toInstant().toEpochMilli()

    /** Each event as "local start/minutes title", in New York time. */
    private fun read(body: String, from: String, to: String, zoneName: (String) -> String? = { null }) =
        parseIcs("BEGIN:VCALENDAR\r\n${body.trimIndent().replace("\n", "\r\n")}\r\nEND:VCALENDAR", ms("${from}T00:00"), ms("${to}T00:00"), ny, zoneName)
            .map { "${LocalDateTime.ofInstant(Instant.ofEpochMilli(it.start), ny)}/${(it.end - it.start) / 60_000} ${it.title}" }

    @Test
    fun weeklyClass_keepsItsTimeWhenClocksChange_andHonorsSkippedAndMovedDays() {
        val body = """
            BEGIN:VEVENT
            UID:bio
            DTSTART;TZID=America/New_York:20261026T100500
            DTEND;TZID=America/New_York:20261026T105500
            RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261112T045959Z
            EXDATE;TZID=America/New_York:20261028T100500
            SUMMARY:Period 3\, Biology
            BEGIN:VALARM
            SUMMARY:not this
            END:VALARM
            END:VEVENT
            BEGIN:VEVENT
            UID:bio
            RECURRENCE-ID;TZID=America/New_York:20261104T100500
            DTSTART;TZID=America/New_York:20261104T130000
            DTEND;TZID=America/New_York:20261104T135000
            SUMMARY:Biology (moved)
            END:VEVENT"""
        assertEquals(
            listOf("2026-10-26T10:05/50 Period 3, Biology", "2026-11-02T10:05/50 Period 3, Biology", "2026-11-04T13:00/50 Biology (moved)", "2026-11-09T10:05/50 Period 3, Biology", "2026-11-11T10:05/50 Period 3, Biology"),
            read(body, "2026-10-01", "2026-12-01"), // clocks changed on November 1
        )
        assertEquals(listOf("2026-11-09T10:05/50 Period 3, Biology"), read(body, "2026-11-09", "2026-11-10")) // starts near the window
    }

    @Test
    fun rules_lastFriday_everyOtherWeek_count_andYearly() {
        fun starts(rule: String, start: String, from: String, to: String) =
            read("BEGIN:VEVENT\nUID:x\nDTSTART:$start\nDURATION:PT1H\nRRULE:$rule\nSUMMARY:x\nEND:VEVENT", from, to).map { it.substringBefore('T').substring(5) }
        assertEquals(listOf("10-30", "11-27", "12-25"), starts("FREQ=MONTHLY;BYDAY=-1FR", "20260130T090000", "2026-10-01", "2027-01-01"))
        assertEquals(listOf("10-30", "11-30", "12-31"), starts("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", "20260831T090000", "2026-10-01", "2027-01-01")) // last weekday
        assertEquals(listOf("12-01", "12-15", "12-29"), starts("FREQ=WEEKLY;INTERVAL=2", "20261020T090000", "2026-11-20", "2027-01-01"))
        assertEquals(listOf("11-04", "11-05", "11-06"), starts("FREQ=DAILY;COUNT=5", "20261102T090000", "2026-11-04", "2027-01-01"))
        assertEquals(listOf("11-30", "12-31"), starts("FREQ=MONTHLY;BYMONTHDAY=-1", "20260131T090000", "2026-11-01", "2027-01-01"))
        assertEquals(listOf("11-26"), starts("FREQ=YEARLY;BYMONTH=11;BYDAY=4TH", "20201126T090000", "2026-01-01", "2027-01-01"))
    }

    @Test
    fun allDayEvents_coverWholeDays_evenAcrossAClockChange() {
        val body = """
            BEGIN:VEVENT
            UID:break
            DTSTART;VALUE=DATE:20261030
            DTEND;VALUE=DATE:20261103
            SUMMARY:Fall
              break
            END:VEVENT
            BEGIN:VEVENT
            UID:birthday
            DTSTART;VALUE=DATE:20100314
            RRULE:FREQ=YEARLY
            SUMMARY:Birthday
            END:VEVENT
            BEGIN:VEVENT
            UID:off
            DTSTART;VALUE=DATE:20261101
            STATUS:CANCELLED
            SUMMARY:Cancelled
            END:VEVENT"""
        assertEquals(listOf("2026-10-30T00:00/${4 * 1440 + 60} Fall break"), read(body, "2026-11-01", "2026-12-01")) // 25-hour day inside
        assertEquals(listOf("2027-03-14T00:00/${1440 - 60} Birthday"), read(body, "2027-03-01", "2027-04-01")) // 23-hour day
    }

    @Test
    fun otherZonesAndOutlookNames_areConverted() {
        val body = """
            BEGIN:VEVENT
            UID:a
            DTSTART;TZID=Europe/London:20261210T150000
            DTEND;TZID=Europe/London:20261210T153000
            SUMMARY:London call
            END:VEVENT
            BEGIN:VEVENT
            UID:b
            DTSTART;TZID="Pacific Standard Time":20261210T080000
            SUMMARY:Outlook
            END:VEVENT
            BEGIN:VEVENT
            UID:c
            DTSTART:20261210T170000Z
            SUMMARY:UTC
            END:VEVENT
            BEGIN:VEVENT
            UID:broken
            DTSTART:tomorrow
            SUMMARY:Broken
            END:VEVENT"""
        assertEquals(
            listOf("2026-12-10T10:00/30 London call", "2026-12-10T11:00/0 Outlook", "2026-12-10T12:00/0 UTC"),
            read(body, "2026-12-10", "2026-12-11") { if (it == "Pacific Standard Time") "America/Los_Angeles" else null },
        )
    }
}
