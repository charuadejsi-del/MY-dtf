package com.mydtf.core
data class AlertEvent(val id:String,val at:Long)
fun alertWindowStart(previous: Long?, now: Long): Long =
    maxOf(minOf(previous ?: now, now) - 120_000L, now - 86_400_000L)

fun newAlertEvents(previous:Long?,seen:Set<String>,events:List<AlertEvent>,now:Long):List<AlertEvent> =
    if(previous==null) emptyList() else events.filter {
        it.id !in seen && it.at >= alertWindowStart(previous, now) && it.at <= now+15000L
    }.distinctBy { it.id }.sortedBy { it.at }
fun alertTransitions(previous:Map<String,String>?,current:Map<String,String>):List<String> =
    if(previous==null) emptyList() else current.keys.filter { previous[it]!=null && previous[it]!=current[it] }
fun alertQuiet(hour:Int,start:Int,end:Int):Boolean =
    if(start==end) false else if(start<end) hour in start until end else hour>=start || hour<end
