package com.mydtf.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class StorageObjectPathTest {
    @Test
    fun emptyObjectPathsNeverReachTheSigningClient() {
        for (path in listOf(null, "", " ", "/", " / / ")) {
            assertNull(storageObjectPath(path))
        }
        assertEquals("designs/ photo 1.png", storageObjectPath("designs/ photo 1.png"))
    }

    @Test
    fun missingThumbnailFallsBackOnlyForObjectsInSupabaseStorage() {
        assertEquals("thumbs/order.jpg", previewObjectPath("r2/design.tif", "thumbs/order.jpg", isR2 = true))
        assertEquals("orders/design.png", previewObjectPath("orders/design.png", " ", isR2 = false))
        assertNull(previewObjectPath("r2/design.tif", "", isR2 = true))
        assertNull(previewObjectPath("", null, isR2 = false))
    }
}
