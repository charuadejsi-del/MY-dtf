package com.mydtf.core

/** Which primary reads are necessary after a valid checkpoint. Uncovered machine/stock
 * freshness and server-side authorization remain the caller's responsibility. */
fun adminRecoveryReads(reset:Boolean, sections:Set<String>):Set<String> =
    if(reset)setOf("orders","messages","config","services","colors")
    else buildSet {
        if("orders" in sections)add("orders")
        if("messages" in sections)add("messages")
        if("config" in sections){add("config");add("services")}
        if("catalog" in sections)add("services")
        if("colors" in sections)add("colors")
    }
