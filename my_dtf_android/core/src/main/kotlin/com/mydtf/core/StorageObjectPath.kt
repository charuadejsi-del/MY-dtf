package com.mydtf.core

fun storageObjectPath(path: String?): String? =
    path?.takeIf { key -> key.any { it != '/' && !it.isWhitespace() } }

fun previewObjectPath(original: String?, thumbnail: String?, isR2: Boolean): String? =
    storageObjectPath(thumbnail) ?: if (isR2) null else storageObjectPath(original)
