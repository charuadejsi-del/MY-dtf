package com.mydtf.core

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LangTest {
    @AfterTest fun arabic() { Lang.french = false }
    private fun slots(s: String) = Regex("\\{\\d+\\}|%[^ ]*[fds]").findAll(s).map { it.value }.toSortedSet()

    @Test fun arabicStaysTheDefault() {
        assertEquals("طلبية #12", tr("طلبية #{0}", 12))
        assertEquals("\u20661\u202F500\u2069 دج", formatDa(1500.0))
        assertEquals("09 - البليدة · Blida", Algeria.wilayas.first { it.c == 9 }.label)
    }
    @Test fun frenchTextsMoneyAndPlaces() {
        Lang.french = true
        assertEquals("Commande #12", tr("طلبية #{0}", 12))
        assertEquals("\u20661\u202F500\u2069 DA", formatDa(1500.0))
        assertEquals("09 - Blida", Algeria.wilayas.first { it.c == 9 }.label)
        assertEquals("نص بلا ترجمة", tr("نص بلا ترجمة"))
    }
    @Test fun everyTranslationIsFrenchAndKeepsItsValues() {
        val arabic = Regex("[\\u0600-\\u06ff]")
        for ((ar, fr) in FR) {
            assertTrue(arabic.containsMatchIn(ar), ar)
            if (ar != "العربية") assertFalse(arabic.containsMatchIn(fr), fr)
            assertEquals(slots(ar), slots(fr), ar)
            assertEquals(ar.startsWith(" "), fr.startsWith(" "), ar)
            assertEquals(ar.endsWith(" "), fr.endsWith(" "), ar)
        }
    }
    @Test fun valuesAreInsertedAsIs() { assertEquals("طلبية #\$1{0}", tr("طلبية #{0}", "\$1{0}")) }
}
