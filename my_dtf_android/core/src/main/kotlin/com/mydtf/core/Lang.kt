package com.mydtf.core

/**
 * Langue de l'application des clients. L'arabe est la langue d'origine (les clés), le français vient de [FR] ;
 * un texte sans traduction reste en arabe. Les applications de l'équipe n'activent jamais [french].
 */
object Lang {
    @Volatile var french: Boolean = false
}

/** Texte affiché : tr("طلبية #{0}", code). Les {0}, {1}… sont remplacés par les valeurs, dans l'ordre de chaque langue. */
fun tr(key: String, vararg values: Any?): String {
    val text = if (Lang.french) FR[key] ?: key else key
    if (values.isEmpty()) return text
    return PLACEHOLDER.replace(text) { m -> values.getOrNull(m.groupValues[1].toInt())?.toString().orEmpty() }
}

private val PLACEHOLDER = Regex("\\{(\\d+)\\}")

/** Nom d'une wilaya ou d'une commune dans la langue choisie. */
val Wilaya.placeName: String get() = if (Lang.french) fr else ar
val Commune.placeName: String get() = if (Lang.french) fr else ar
