package com.mydtf.core

/** Preserve the existing active/idle display-read deadline across view changes. */
fun displayPollWait(now:Long,lastAttempt:Long?,interval:Long):Long {
    if(lastAttempt==null||now<lastAttempt)return 0L
    return (interval.coerceAtLeast(0L)-(now-lastAttempt)).coerceAtLeast(0L)
}
