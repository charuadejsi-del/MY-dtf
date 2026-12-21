package com.mydtf.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertTrue

class PasswordMotionGeometryTest {
    @Test fun elasticClosesIntoARealCircle() {
        val g = PasswordMotionGeometry
        val a = g.arc(150f, 220f, 280f, .0001f, 0f)
        val b = g.arc(150f, 220f, 280f, .0001f, 1f)
        assertTrue(abs(a.first - 10f) < .01f && abs(b.first - 290f) < .01f)
        val r = 55f
        val start = g.arc(150f, 220f, (2 * PI * r).toFloat(), PI.toFloat(), 0f)
        val end = g.arc(150f, 220f, (2 * PI * r).toFloat(), PI.toFloat(), 1f)
        assertTrue(abs(start.first-end.first)<.01f && abs(start.second-end.second)<.01f)
        assertTrue(abs(start.second - 110f) < .01f)
    }
    @Test fun geometryIsFiniteAndReboundsOnPhoneAndTablet() {
        val g = PasswordMotionGeometry
        for (w in listOf(160f, 320f, 600f, 1000f)) {
            val radius = g.radius(w, w * 1.6f, w * .8f)
            assertTrue(radius > 0f && radius < w / 2)
            for (i in 0..100) {
                val t = i / 100f
                for (j in 0..20) {
                    val p = g.arc(w / 2, 220f, g.mix(w*.8f, (2*PI*radius).toFloat(), t), g.curl(t), j/20f)
                    assertTrue(p.first.isFinite() && p.second.isFinite())
                }
                assertTrue(g.sling(t).isFinite())
            }
        }
        assertTrue(g.sling(.23f) > 0f && g.sling(.39f) < 0f && abs(g.sling(1f)) < .001f)
    }
}
