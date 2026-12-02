package com.mydtf.core
import kotlin.test.*
class AlertRulesTest {
    @Test fun silentFirstScan() {
        assertTrue(newAlertEvents(null,emptySet(),listOf(AlertEvent("a",1000)),1000).isEmpty())
        assertTrue(alertTransitions(null,mapOf("m" to "lost")).isEmpty())
    }
    @Test fun noRepeatOrOldEvents() {
        val now=200000000L
        val rows=listOf(AlertEvent("seen",now-1000),AlertEvent("new",now-2000),AlertEvent("new",now-2000),AlertEvent("old",now-90000000))
        assertEquals(listOf("new"),newAlertEvents(now-5000,setOf("seen"),rows,now).map{it.id})
    }
    @Test fun transitionOnlyForKnownMachines() {
        assertEquals(listOf("a"),alertTransitions(mapOf("a" to "ok","b" to "lost"),mapOf("a" to "lost","b" to "lost","c" to "lost")))
    }
    @Test fun quietHours() {
        assertTrue(alertQuiet(23,22,7)); assertTrue(alertQuiet(5,22,7)); assertFalse(alertQuiet(12,22,7)); assertFalse(alertQuiet(7,7,7))
    }
}
