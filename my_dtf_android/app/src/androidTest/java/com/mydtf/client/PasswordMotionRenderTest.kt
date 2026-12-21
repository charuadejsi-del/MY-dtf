package com.mydtf.client

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.mydtf.client.ui.components.PasswordMotionOverlay
import com.mydtf.client.ui.components.PasswordMotionState
import com.mydtf.client.ui.theme.MyDtfTheme
import kotlinx.coroutines.launch
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.assertTrue

@RunWith(AndroidJUnit4::class)
class PasswordMotionRenderTest {
    @get:Rule val rule = createComposeRule()

    @Test fun acceptedPasswordRendersGreenCircleBeforeNextStageEvenWithoutFieldBounds() {
        runScenario(true)
    }
    @Test fun rejectedPasswordRendersRedElasticAndReturnsToLogin() {
        runScenario(false)
    }
    private fun runScenario(success: Boolean) {
        rule.mainClock.autoAdvance = false
        rule.setContent {
            MyDtfTheme {
                val motion = remember { PasswordMotionState(true) }
                val scope = rememberCoroutineScope()
                var done by remember { mutableStateOf(false) }
                Box(Modifier.fillMaxSize()) {
                    if (done) Text(if (success) "MFA next" else "Login restored")
                    else Button(onClick = { scope.launch { motion.play(success); done = true } }) { Text("Test login") }
                    PasswordMotionOverlay(motion, Modifier.matchParentSize())
                }
            }
        }
        rule.onNodeWithText("Test login").performClick()
        rule.mainClock.advanceTimeBy(200)
        val tag = if (success) "password-motion-success" else "password-motion-reject"
        rule.onNodeWithTag(tag).assertIsDisplayed()
        rule.mainClock.advanceTimeBy(if (success) 700 else 100)
        rule.onNodeWithText(if (success) "MFA next" else "Login restored").assertDoesNotExist()
        val pixels = rule.onNodeWithTag(tag).captureToImage().toPixelMap()
        var colored = 0
        for (y in 0 until pixels.height step 2) for (x in 0 until pixels.width step 2) {
            val c = pixels[x,y]
            val green = c.green > .4f && c.green > c.red + .12f && c.green > c.blue + .06f
            val red = c.red > .55f && c.red > c.green + .18f && c.red > c.blue + .12f
            if (if(success) green else red) colored++
        }
        assertTrue("Expected visible colored animation pixels; found $colored", colored > 12)
        rule.mainClock.advanceTimeBy(1900)
        rule.onNodeWithText(if (success) "MFA next" else "Login restored").assertIsDisplayed()
        rule.onNodeWithTag(tag).assertDoesNotExist()
    }
}
