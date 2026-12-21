package com.mydtf.core
fun adminMonitorInterval(apiPerMinute:Double?):Long =
    if(apiPerMinute==null||!apiPerMinute.isFinite()||apiPerMinute>=150.0)30_000L else 60_000L
enum class AdminJobRead { ACTIVE, IDLE, UNKNOWN }
fun adminJobRead(known:Boolean,active:Boolean):AdminJobRead =
    if(active)AdminJobRead.ACTIVE else if(known)AdminJobRead.IDLE else AdminJobRead.UNKNOWN
fun adminHistoryMaxAge(healthy:Boolean):Long = if(healthy)90_000L else 30_000L
