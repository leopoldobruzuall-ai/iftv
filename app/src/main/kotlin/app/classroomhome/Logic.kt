package app.classroomhome

import java.net.URI
import java.net.URISyntaxException
import java.text.Normalizer

// Pure helpers with no Android dependencies, so plain JVM unit tests cover them (LogicTest).

/** Turns what someone typed into an http(s) URL, or null when it can't be one. */
fun normalizeUrl(input: String): String? {
    val text = input.trim()
    if (text.isEmpty() || text.any { it.isWhitespace() }) return null
    val explicit = "://" in text
    val url = if (explicit) text else "https://$text"
    val uri = try { URI(url) } catch (e: URISyntaxException) { return null }
    val scheme = uri.scheme?.lowercase()
    if (scheme != "http" && scheme != "https") return null
    val host = uri.host ?: return null
    if (!explicit && '.' !in host) return null // "hello" is a search, not a site
    return scheme + url.substring(scheme.length) // intent filters match the scheme case-sensitively
}

private val MARKS = Regex("\\p{Mn}+")
private val WORD_BREAK = Regex("[^\\p{L}\\p{N}]+")

/** Lowercases and strips accents, so "musica" finds "Música". */
fun fold(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFD).replace(MARKS, "").lowercase().trim()

/** Matching items: name prefix first, then word prefix, then anywhere. Ties keep the input order. */
fun <T> search(items: List<T>, query: String, label: (T) -> String): List<T> {
    val q = fold(query)
    if (q.isEmpty()) return emptyList()
    return items.mapNotNull { item ->
        val l = fold(label(item))
        when {
            l.startsWith(q) -> 0 to item
            WORD_BREAK.split(l).any { it.startsWith(q) } -> 1 to item
            q in l -> 2 to item
            else -> null
        }
    }.sortedBy { it.first }.map { it.second }
}

fun <T> moveItem(list: List<T>, from: Int, to: Int): List<T> {
    val result = list.toMutableList()
    val item = result.removeAt(from)
    result.add(to.coerceIn(0, result.size), item)
    return result
}

private val TOOL_PATTERNS = listOf(
    """whiteboard|easinote|equilnote|\blynx|annotat|\bnotes?\b|\bdraw""",
    """mimio|boxlight|clevertouch|\bclever|sahara""",
    """\bfiles?\b|file ?(manager|explorer|browser)|documentsui|\bfinder\b|\bexplorer\b""",
    """\bcast(ing)?\b|screen ?shar|clevershare|\bmirror|eshare|airplay|miracast""",
    """\bsources?\b|\binputs?\b|\bhdmi""",
).map { Regex(it, RegexOption.IGNORE_CASE) }

/**
 * Order of a classroom/display tool in the tools row (whiteboard, Mimio, browser, files, casting,
 * input), or -1 when the app isn't one. Name matching can only surface apps that are really
 * installed; a miss just leaves the app in All apps.
 */
fun toolRank(label: String, pkg: String, isBrowser: Boolean): Int {
    val i = TOOL_PATTERNS.indexOfFirst { it.containsMatchIn("$label $pkg") }
    return when {
        i == 0 || i == 1 -> i
        isBrowser -> 2
        i >= 2 -> i + 1
        else -> -1
    }
}

private val STORE_NAME = Regex(
    """\bstore\b|cleverstore|cleverlivestore|appstore|market(?!ing)|app ?gallery|app ?center|f-droid""",
    RegexOption.IGNORE_CASE,
)

/** Vendor stores such as CleverStore or MimioMarket don't always open market:// links, so names count too. */
fun isStoreName(label: String) = STORE_NAME.containsMatchIn(label)

enum class CatalogAction { OPEN, STORE, DOWNLOAD_PAGE, WEB_VERSION }

/** What a catalog entry can honestly offer on this display. No install route means "Not supported". */
fun catalogActions(
    installed: Boolean,
    hasStore: Boolean,
    hasDownloadPage: Boolean,
    hasWeb: Boolean,
    hasBrowser: Boolean,
): List<CatalogAction> =
    if (installed) listOf(CatalogAction.OPEN) else buildList {
        if (hasStore) add(CatalogAction.STORE)
        if (hasDownloadPage && hasBrowser) add(CatalogAction.DOWNLOAD_PAGE)
        if (hasWeb && hasBrowser) add(CatalogAction.WEB_VERSION)
    }
