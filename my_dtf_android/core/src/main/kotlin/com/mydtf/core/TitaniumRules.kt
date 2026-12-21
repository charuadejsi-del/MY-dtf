package com.mydtf.core
import java.text.Normalizer
import java.util.Locale

/** Search only the caller's already-authorized data, never expand its access. */
object TitaniumRules {
    fun normalize(value:String):String = Normalizer.normalize(value,Normalizer.Form.NFKD)
        .lowercase(Locale.ROOT).map { c -> when(c) {
            in '٠'..'٩' -> '0'+(c-'٠')
            in '۰'..'۹' -> '0'+(c-'۰')
            'ى' -> 'ي'
            'ـ' -> ' '
            else -> c
        }}.joinToString("").replace(Regex("\\p{M}+"),"").replace(Regex("[^\\p{L}\\p{N}]+")," ").trim().replace(Regex("\\s+")," ")
    fun matches(query:String,vararg fields:String?):Boolean {
        val q=normalize(query)
        if(q.isBlank())return false
        val value=normalize(fields.filterNotNull().joinToString(" "))
        return q.split(' ').all{it in value}
    }
    fun currentAge(ageSeconds:Long?):Boolean=ageSeconds!=null&&ageSeconds in -15L..45L
    fun percent(value:Double?):Int?=value?.takeIf{it.isFinite()&&it in 0.0..100.0}?.toInt()
    fun remaining(planned:Double?,printed:Double?,consistent:Boolean):Double? =
        if(consistent&&planned!=null&&printed!=null&&planned.isFinite()&&printed.isFinite()&&planned>0&&printed in 0.0..planned)planned-printed else null
}
