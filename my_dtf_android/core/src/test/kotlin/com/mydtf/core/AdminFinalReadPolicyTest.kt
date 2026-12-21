package com.mydtf.core
import kotlin.test.*
class AdminFinalReadPolicyTest {
    @Test fun monitorNormalAndElevated(){assertEquals(60000L,adminMonitorInterval(33.0));assertEquals(30000L,adminMonitorInterval(150.0));assertEquals(30000L,adminMonitorInterval(null))}
    @Test fun unknownIsNotIdle(){assertEquals(AdminJobRead.UNKNOWN,adminJobRead(false,false));assertEquals(AdminJobRead.IDLE,adminJobRead(true,false));assertEquals(AdminJobRead.ACTIVE,adminJobRead(true,true));assertEquals(AdminJobRead.ACTIVE,adminJobRead(false,true))}
    @Test fun historyFallback(){assertEquals(90000L,adminHistoryMaxAge(true));assertEquals(30000L,adminHistoryMaxAge(false))}
}
