package com.mydtf.core

/** Keep expiry and retry policy separate from UI or authorization. */
fun adminSessionUsable(expiresAtMs:Long?,nowMs:Long):Boolean =
    expiresAtMs!=null && expiresAtMs>nowMs && expiresAtMs-nowMs>5_000L
fun adminReconnectDelay(failures:Int):Long =
    (5_000L shl failures.coerceIn(0,4)).coerceAtMost(60_000L)
fun adminLiveMaxAge(active:Boolean,leased:Boolean):Long =
    if(active&&!leased)8_000L else if(active)20_000L else 30_000L

// A constantly invalidated snapshot must not cause unlimited network requests.
const val OPERATIONAL_READ_ATTEMPTS=3
