package com.mydtf.core
import kotlin.test.*

class SnapshotFreshnessTest {
    @Test fun sharedReadersKeepOriginalDeadline(){
        val s=SnapshotFreshness("admin",1,1000)
        for(i in 0L..24L)assertTrue(s.usable("admin",1,1000+i*1000,25000))
        assertFalse(s.usable("admin",1,26000,25000))
    }
    @Test fun invalidationAndAccountSwitchRejectOldData(){
        val s=SnapshotFreshness("admin",1,1000)
        assertFalse(s.usable("admin",2,1001,30000))
        assertFalse(s.usable("other",1,1001,30000))
        assertFalse(s.usable("admin",1,999,30000))
    }
}
