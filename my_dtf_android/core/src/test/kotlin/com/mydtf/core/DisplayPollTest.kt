package com.mydtf.core
import kotlin.test.*

class DisplayPollTest {
    @Test fun fastResumeDoesNotResetDeadline(){
        assertEquals(0L,displayPollWait(1000L,null,30000L))
        for(i in 1L..20L)assertEquals(30000L-i*1000L,displayPollWait(1000L+i*1000L,1000L,30000L))
        assertEquals(0L,displayPollWait(31000L,1000L,30000L))
    }
    @Test fun fasterVisibleModeKeepsExistingDeadline(){
        assertEquals(5000L,displayPollWait(6000L,1000L,10000L))
        assertEquals(0L,displayPollWait(11000L,1000L,10000L))
        assertEquals(0L,displayPollWait(0L,1000L,30000L))
    }
}
