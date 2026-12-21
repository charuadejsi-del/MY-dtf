package com.mydtf.core

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Pure presentation geometry. Never receives credentials or session data. */
object PasswordMotionGeometry {
    fun ease(value: Float): Float {
        val t = value.coerceIn(0f, 1f)
        return t * t * (3f - 2f * t)
    }
    fun phase(t: Float, from: Float, to: Float): Float = ease((t - from) / (to - from))
    fun mix(a: Float, b: Float, t: Float): Float = a + (b - a) * t
    fun arc(cx: Float, bottom: Float, length: Float, half: Float, u: Float): Pair<Float, Float> {
        val a = half.coerceAtLeast(.0001f).toDouble()
        val theta = (2.0 * u - 1.0) * a
        val r = length / (2.0 * a)
        return (cx + r * sin(theta)).toFloat() to (bottom + r * (cos(theta) - 1.0)).toFloat()
    }
    fun radius(width: Float, height: Float, fieldWidth: Float): Float =
        minOf(width * .28f, height * .17f, fieldWidth * .26f).coerceAtLeast(1f)
    fun curl(t: Float): Float = mix(.0001f, PI.toFloat(), phase(t, .12f, .54f))
    fun sling(t: Float): Float =
        (phase(t, 0f, .23f) - 1.22f * phase(t, .23f, .39f)) * (1f - phase(t, .39f, .78f))
}
