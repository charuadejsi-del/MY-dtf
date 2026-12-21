package com.mydtf.core
import kotlin.test.*
class AdminRecoveryTest {
    @Test fun noChangeMeansNoPrimaryRead(){assertEquals(emptySet(),adminRecoveryReads(false,emptySet()))}
    @Test fun changedOrderDoesNotReadChatOrCatalog(){assertEquals(setOf("orders"),adminRecoveryReads(false,setOf("orders","cut")))}
    @Test fun changedChatDoesNotReadOrders(){assertEquals(setOf("messages"),adminRecoveryReads(false,setOf("messages")))}
    @Test fun resetIsConservative(){assertEquals(setOf("orders","messages","config","services","colors"),adminRecoveryReads(true,emptySet()))}
}
