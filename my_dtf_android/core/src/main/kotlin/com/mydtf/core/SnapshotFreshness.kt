package com.mydtf.core

/** Timestamp is the real completion of a read, never a cache hit. */
data class SnapshotFreshness(val owner:String,val revision:Long,val at:Long) {
    fun usable(owner:String,revision:Long,now:Long,maxAge:Long):Boolean =
        this.owner==owner&&this.revision==revision&&now>=at&&now-at<maxAge
}
