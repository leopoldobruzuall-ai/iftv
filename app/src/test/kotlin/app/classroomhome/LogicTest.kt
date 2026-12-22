package app.classroomhome

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LogicTest {
    @Test
    fun normalizeUrl_acceptsSitesAndRejectsEverythingElse() {
        assertEquals("https://kahoot.it", normalizeUrl("  kahoot.it "))
        assertEquals("https://Example.com/a?b=1", normalizeUrl("HTTPS://Example.com/a?b=1"))
        assertEquals("http://library", normalizeUrl("http://library")) // school intranet host, typed explicitly
        assertNull(normalizeUrl("hello"))
        assertNull(normalizeUrl("javascript:alert(1)"))
        assertNull(normalizeUrl("ftp://example.com"))
        assertNull(normalizeUrl("two words.com"))
        assertNull(normalizeUrl("https://"))
        assertNull(normalizeUrl(""))
    }

    @Test
    fun search_ranksPrefixThenWordThenAnywhere() {
        val labels = listOf("Calculator", "Uncle Bob", "Google Classroom", "Clock")
        assertEquals(listOf("Clock", "Google Classroom", "Uncle Bob"), search(labels, "cl") { it })
        assertEquals(listOf("Música"), search(listOf("Música", "Maps"), "musi") { it })
        assertEquals(emptyList<String>(), search(labels, "  ") { it })
    }

    @Test
    fun moveItem_movesAndClamps() {
        assertEquals(listOf("b", "a", "c"), moveItem(listOf("a", "b", "c"), 1, 0))
        assertEquals(listOf("b", "c", "a"), moveItem(listOf("a", "b", "c"), 0, 9))
        assertEquals(listOf("c", "a", "b"), moveItem(listOf("a", "b", "c"), 2, -3))
    }

    @Test
    fun toolRank_findsClassroomToolsOnly() {
        assertEquals(0, toolRank("Whiteboard", "com.vendor.note", false))
        assertEquals(1, toolRank("MimioMobile", "com.mimio.mobile", false))
        assertEquals(0, toolRank("EasiNote", "com.seewo.easinote", false)) // the whiteboard on the user's CE65SG display
        assertEquals(2, toolRank("Chrome", "com.android.chrome", true))
        assertEquals(3, toolRank("Files", "com.android.documentsui", false))
        assertEquals(4, toolRank("Screen Share", "com.ex.eshare", false))
        assertEquals(5, toolRank("Input Source", "com.vendor.tv", false))
        assertEquals(-1, toolRank("Profile", "com.ex.profile", false))
        assertEquals(-1, toolRank("Podcasts", "com.google.android.apps.podcasts", false))
        assertEquals(-1, toolRank("Calculator", "com.android.calculator2", false))
    }

    @Test
    fun isStoreName_matchesStoresNotLookalikes() {
        assertTrue(isStoreName("Play Store"))
        assertTrue(isStoreName("MimioMarket"))
        assertTrue(isStoreName("CleverStore"))
        assertTrue(isStoreName("Amazon Appstore"))
        assertTrue(isStoreName("com.sahara.cleverlivestore"))
        assertFalse(isStoreName("Backup & Restore"))
        assertFalse(isStoreName("Marketing Hub"))
    }

    @Test
    fun inflyJson_readsRawDeflateCodesLikeApplesZlib() {
        val json = """{"kind":"text","size":"small","text":{"layout":"quote","text":"Make it yours."}}"""
        val deflater = java.util.zip.Deflater(java.util.zip.Deflater.DEFAULT_COMPRESSION, true) // raw, as Apple writes it
        deflater.setInput(json.toByteArray())
        deflater.finish()
        val buffer = ByteArray(1024)
        val size = deflater.deflate(buffer)
        deflater.end()
        val code = "INFLY1:" + java.util.Base64.getEncoder().encodeToString(buffer.copyOf(size))
        assertEquals(json, inflyJson(code))
        assertEquals(json, inflyJson("  $code\n"))
        assertNull(inflyJson("INFLY1:%%%"))
        assertNull(inflyJson("INFLY1:" + java.util.Base64.getEncoder().encodeToString("plain text".toByteArray())))
        assertNull(inflyJson("hello"))
    }

    @Test
    fun catalogActions_onlyOffersRealRoutes() {
        assertEquals(listOf(CatalogAction.OPEN), catalogActions(true, true, true, true, true))
        assertEquals(
            listOf(CatalogAction.STORE, CatalogAction.DOWNLOAD_PAGE, CatalogAction.WEB_VERSION),
            catalogActions(false, true, true, true, true),
        )
        assertEquals(emptyList<CatalogAction>(), catalogActions(false, false, true, true, false)) // no browser
        assertEquals(listOf(CatalogAction.WEB_VERSION), catalogActions(false, false, false, true, true))
    }
}
