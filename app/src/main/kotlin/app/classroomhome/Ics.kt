package app.classroomhome

import java.time.DateTimeException
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

// Reads iCalendar text (RFC 5545), the format iCloud, Google and Outlook all share calendars in.
// No Android dependencies, so plain JVM tests cover it (IcsTest).

/** One event, or one repeat of it. Times are epoch milliseconds; an all-day event ends at the next midnight. */
class CalItem(val id: String, val title: String, val start: Long, val end: Long, val allDay: Boolean, val location: String)

private class Line(val name: String, val params: Map<String, String>, val value: String)

private class Raw {
    var uid = ""
    var title = ""
    var location = ""
    var start: Line? = null
    var end: Line? = null
    var duration = ""
    var rule = ""
    var replaces: Line? = null // which repeat this one stands in for
    var cancelled = false
    val skip = ArrayList<Line>()
    val extra = ArrayList<Line>()
}

/** A date, or a date and time in its own zone. */
private class When(val local: LocalDateTime, val zone: ZoneId, val allDay: Boolean) {
    val ms: Long get() = local.atZone(zone).toInstant().toEpochMilli()
}

private val STAMP = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")
private val ESCAPE = Regex("""\\(.)""")
private val WEEKS = Regex("""P(\d+)W""")
private val DAY_CODES = mapOf(
    "MO" to DayOfWeek.MONDAY, "TU" to DayOfWeek.TUESDAY, "WE" to DayOfWeek.WEDNESDAY, "TH" to DayOfWeek.THURSDAY,
    "FR" to DayOfWeek.FRIDAY, "SA" to DayOfWeek.SATURDAY, "SU" to DayOfWeek.SUNDAY,
)

/**
 * Every event that touches [from]..[to], with repeats written out. [here] is the display's time zone;
 * [zoneName] turns a name Java doesn't know (Outlook writes "Eastern Standard Time") into one it does.
 */
fun parseIcs(text: String, from: Long, to: Long, here: ZoneId, zoneName: (String) -> String? = { null }): List<CalItem> {
    fun zone(id: String?): ZoneId {
        if (id == null) return here
        // Some apps write "/mozilla.org/20050126_1/America/New_York"
        for (name in listOf(id, id.trim('/').split('/').takeLast(2).joinToString("/"), zoneName(id))) {
            try { return ZoneId.of(name ?: continue) } catch (e: DateTimeException) { /* try the next spelling */ }
        }
        return here
    }

    fun time(value: String, zoneId: String?): When? = try {
        when {
            value.length == 8 -> When(LocalDate.parse(value, DateTimeFormatter.BASIC_ISO_DATE).atStartOfDay(), here, true)
            value.endsWith("Z") -> When(LocalDateTime.parse(value.dropLast(1), STAMP), ZoneOffset.UTC, false)
            else -> When(LocalDateTime.parse(value, STAMP), zone(zoneId), false)
        }
    } catch (e: DateTimeException) {
        null
    }

    fun times(lines: List<Line>) = lines.flatMap { l -> l.value.split(',').mapNotNull { time(it.substringBefore('/').trim(), l.params["TZID"]) } }

    val events = read(text)
    val replaced = events.filter { it.replaces != null }.groupBy { it.uid }.mapValues { (_, list) -> times(list.map { it.replaces!! }).map { it.ms }.toSet() }
    val out = ArrayList<CalItem>()
    for (e in events) {
        if (e.cancelled) continue
        val start = times(listOfNotNull(e.start)).firstOrNull() ?: continue
        val end = times(listOfNotNull(e.end)).firstOrNull()
        val length = when {
            end != null -> end.ms - start.ms
            e.duration.isNotEmpty() -> lengthOf(e.duration)
            else -> if (start.allDay) DAY else 0
        }.coerceAtLeast(0)
        val days = if (start.allDay) ((length + DAY / 2) / DAY).coerceAtLeast(1) else 0 // rounded: a day is 23 or 25 hours when clocks change

        fun add(at: LocalDateTime) {
            val begin = at.atZone(start.zone).toInstant().toEpochMilli()
            val finish = if (start.allDay) at.plusDays(days).atZone(start.zone).toInstant().toEpochMilli() else begin + length
            if (begin < to && (finish > from || begin >= from)) out += CalItem("${e.uid}@$begin", e.title, begin, finish, start.allDay, e.location)
        }

        val rule = if (e.replaces == null && e.rule.isNotEmpty()) Rule.of(e.rule) else null
        if (rule == null && e.extra.isEmpty()) {
            add(start.local)
            continue
        }
        val skip = times(e.skip)
        val gone = skip.filterNot { it.allDay }.map { it.ms }.toSet() + replaced[e.uid].orEmpty()
        val goneDays = skip.filter { it.allDay }.map { it.local.toLocalDate() }.toSet()
        val first = start.local.toLocalDate()
        val until = rule?.until?.let { time(it, null) }
        val lastDay = LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(to), start.zone).toLocalDate()
        val firstDay = LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(from - length - DAY), start.zone).toLocalDate()
        val dates = (rule?.days(first, firstDay, lastDay) ?: emptySequence())
            .map { it.atTime(start.local.toLocalTime()) }
            .takeWhile { until == null || (if (until.allDay) it.toLocalDate() <= until.local.toLocalDate() else it.atZone(start.zone).toInstant().toEpochMilli() <= until.ms) }
        val extra = times(e.extra).map { it.local.atZone(it.zone).withZoneSameInstant(start.zone).toLocalDateTime() }
        for (at in (sequenceOf(start.local) + dates + extra).distinct()) {
            if (at.atZone(start.zone).toInstant().toEpochMilli() !in gone && at.toLocalDate() !in goneDays) add(at)
        }
    }
    return out.sortedBy { it.start }
}

private const val DAY = 86_400_000L

private fun lengthOf(text: String): Long =
    WEEKS.matchEntire(text)?.let { it.groupValues[1].toLong() * 7 * DAY } ?: try { Duration.parse(text).toMillis() } catch (e: DateTimeException) { 0 }

private fun read(text: String): List<Raw> {
    val out = ArrayList<Raw>()
    var event: Raw? = null
    var nested = 0 // alarms inside an event have their own fields
    for (l in unfold(text).mapNotNull(::line)) {
        val e = event
        when {
            l.name == "BEGIN" && l.value.equals("VEVENT", true) -> { event = Raw(); nested = 0 }
            e == null -> Unit
            l.name == "BEGIN" -> nested++
            l.name == "END" && nested > 0 -> nested--
            l.name == "END" -> { out += e; event = null }
            nested > 0 -> Unit
            else -> when (l.name) {
                "UID" -> e.uid = l.value
                "SUMMARY" -> e.title = plain(l.value)
                "LOCATION" -> e.location = plain(l.value).substringBefore('\n')
                "DTSTART" -> e.start = l
                "DTEND" -> e.end = l
                "DURATION" -> e.duration = l.value.trim()
                "RRULE" -> e.rule = l.value
                "RECURRENCE-ID" -> e.replaces = l
                "EXDATE" -> e.skip += l
                "RDATE" -> e.extra += l
                "STATUS" -> e.cancelled = l.value.trim().equals("CANCELLED", true)
            }
        }
    }
    return out
}

/** Long lines are folded: a line starting with a space carries on the one before. */
private fun unfold(text: String) = sequence {
    var held: StringBuilder? = null
    for (l in text.lineSequence()) {
        if (l.startsWith(' ') || l.startsWith('\t')) {
            held?.append(l, 1, l.length)
        } else {
            held?.let { yield(it.toString()) }
            held = StringBuilder(l)
        }
    }
    held?.let { yield(it.toString()) }
}

/** `NAME;PARAM=x;PARAM="a:b":value` */
private fun line(raw: String): Line? {
    val parts = ArrayList<String>()
    var quoted = false
    var from = 0
    for (i in raw.indices) {
        val c = raw[i]
        if (c == '"') quoted = !quoted
        if (quoted || (c != ';' && c != ':')) continue
        parts += raw.substring(from, i)
        from = i + 1
        if (c == ':') {
            val params = parts.drop(1).associate { it.substringBefore('=').uppercase() to it.substringAfter('=', "").trim('"') }
            return Line(parts[0].uppercase(), params, raw.substring(from))
        }
    }
    return null
}

private fun plain(text: String) = ESCAPE.replace(text) { if (it.groupValues[1].equals("n", true)) "\n" else it.groupValues[1] }.trim()

/** A repeat rule. Hourly and faster ones aren't read (the event shows once); calendars for people don't use them. */
private class Rule(
    val unit: ChronoUnit,
    val interval: Long,
    val count: Int?,
    val until: String?,
    val byDay: List<Pair<Int, DayOfWeek>>, // 0 is every one, 2 the second, -1 the last
    val byMonthDay: List<Int>,
    val byMonth: List<Int>,
    val position: List<Int>,
    val weekStart: DayOfWeek,
) {
    /** The days it lands on, in order. Without a count it starts near [from], so old daily events stay quick. */
    fun days(first: LocalDate, from: LocalDate, to: LocalDate) = sequence {
        val base = when (unit) {
            ChronoUnit.DAYS -> first
            ChronoUnit.WEEKS -> first.with(TemporalAdjusters.previousOrSame(weekStart))
            ChronoUnit.MONTHS -> first.withDayOfMonth(1)
            else -> first.withDayOfYear(1)
        }
        var n = if (count == null && from > base) unit.between(base, from) / interval * interval else 0
        var seen = 0
        while (true) {
            val start = base.plus(n, unit)
            if (start > to) break
            val end = start.plus(1, unit)
            var days = generateSequence(start) { it.plusDays(1) }.takeWhile { it < end }.filter { lands(it, first) }.toList()
            if (position.isNotEmpty()) days = position.mapNotNull { days.getOrNull(if (it > 0) it - 1 else days.size + it) }.distinct().sorted()
            for (d in days) {
                if (d < first) continue
                if (count != null && ++seen > count) return@sequence
                yield(d)
            }
            n += interval
        }
    }

    private fun lands(d: LocalDate, first: LocalDate): Boolean {
        if (byMonth.isNotEmpty() && d.monthValue !in byMonth) return false
        if (byMonthDay.isNotEmpty() && d.dayOfMonth !in byMonthDay && d.dayOfMonth - d.lengthOfMonth() - 1 !in byMonthDay) return false
        if (byDay.isNotEmpty()) return byDay.any { (nth, day) -> d.dayOfWeek == day && (nth == 0 || nth in place(d)) }
        if (byMonthDay.isNotEmpty()) return true
        return when (unit) {
            ChronoUnit.DAYS -> true
            ChronoUnit.WEEKS -> d.dayOfWeek == first.dayOfWeek
            ChronoUnit.MONTHS -> d.dayOfMonth == first.dayOfMonth
            else -> d.dayOfMonth == first.dayOfMonth && (byMonth.isNotEmpty() || d.month == first.month)
        }
    }

    /** The day is the 2nd Friday, say, and also the 3rd from last: (2, -3), in its month or its year. */
    private fun place(d: LocalDate): List<Int> {
        val wholeYear = unit == ChronoUnit.YEARS && byMonth.isEmpty()
        val day = if (wholeYear) d.dayOfYear else d.dayOfMonth
        val length = if (wholeYear) d.lengthOfYear() else d.lengthOfMonth()
        return listOf((day - 1) / 7 + 1, -((length - day) / 7 + 1))
    }

    companion object {
        private val UNITS = mapOf("DAILY" to ChronoUnit.DAYS, "WEEKLY" to ChronoUnit.WEEKS, "MONTHLY" to ChronoUnit.MONTHS, "YEARLY" to ChronoUnit.YEARS)

        fun of(text: String): Rule? {
            val p = text.trim().uppercase().split(';').associate { it.substringBefore('=') to it.substringAfter('=', "") }
            fun numbers(name: String) = p[name].orEmpty().split(',').mapNotNull { it.trim().toIntOrNull() }
            return Rule(
                unit = UNITS[p["FREQ"]] ?: return null,
                interval = (p["INTERVAL"]?.toLongOrNull() ?: 1).coerceAtLeast(1),
                count = p["COUNT"]?.toIntOrNull(),
                until = p["UNTIL"],
                byDay = p["BYDAY"].orEmpty().split(',').mapNotNull { c -> DAY_CODES[c.trim().takeLast(2)]?.let { (c.trim().dropLast(2).toIntOrNull() ?: 0) to it } },
                byMonthDay = numbers("BYMONTHDAY"),
                byMonth = numbers("BYMONTH"),
                position = numbers("BYSETPOS"),
                weekStart = DAY_CODES[p["WKST"]] ?: DayOfWeek.MONDAY,
            )
        }
    }
}
