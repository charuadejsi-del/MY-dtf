package com.mydtf.core
import kotlin.test.*
class AdminReadPolicyTest {
    @Test fun sessionExpiryGuard(){
        assertFalse(adminSessionUsable(null,1000))
        assertFalse(adminSessionUsable(1000,1000))
        assertFalse(adminSessionUsable(6000,1000))
        assertTrue(adminSessionUsable(6001,1000))
    }
    @Test fun operationalReadsHaveFiniteAttemptBudget(){ assertEquals(3,OPERATIONAL_READ_ATTEMPTS) }
    @Test fun retriesAreBounded(){
        assertEquals(listOf(5000L,10000L,20000L,40000L,60000L,60000L),(0..5).map(::adminReconnectDelay))
    }
    @Test fun activeUnleasedMachinesRetainFastReads(){
        assertEquals(8000L,adminLiveMaxAge(true,false))
        assertEquals(20000L,adminLiveMaxAge(true,true))
        assertEquals(30000L,adminLiveMaxAge(false,false))
    }
}
