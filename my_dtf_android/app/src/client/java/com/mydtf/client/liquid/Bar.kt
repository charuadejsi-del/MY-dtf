package com.mydtf.client.liquid

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.core.tr
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

internal data class TabUi(val route: String, val label: String, val icon: ImageVector, val dot: Boolean = false)

/** Bouton vert du scan, toujours à portée ; le point jaune dit qu'une commande attend. */
@Composable
internal fun ScanButton(waiting: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(modifier.tap(if (waiting) tr("امسح علبتك، طلبية جاهزة") else tr("امسح علبتك"), onClick = onClick).size(70.dp).gloss(null), contentAlignment = Alignment.Center) {
        Icon(I.Scan, null, tint = Color.White, modifier = Modifier.size(32.dp))
        if (waiting) Box(Modifier.align(Alignment.TopEnd).size(17.dp).background(C.Bg, CircleShape), contentAlignment = Alignment.Center) { Box(Modifier.size(11.dp).background(C.Amber, CircleShape)) }
    }
}

/** Barre du bas en verre ; une loupe liquide glisse d'un onglet à l'autre et se tire au doigt. */
@Composable
internal fun LiquidBar(tabs: List<TabUi>, index: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val motion = motionEnabled()
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val at = remember { Animatable(index.toFloat()) }
    var drag by remember { mutableStateOf(false) }
    val select by rememberUpdatedState(onSelect)
    LaunchedEffect(index) { if (motion) at.animateTo(index.toFloat(), spring(dampingRatio = .58f, stiffness = 260f)) else at.snapTo(index.toFloat()) }
    val sx by animateFloatAsState(if (drag) 1.16f else 1f, spring(dampingRatio = .45f, stiffness = 320f), label = "sx")
    val sy by animateFloatAsState(if (drag) 1.20f else 1f, spring(dampingRatio = .45f, stiffness = 320f), label = "sy")
    val inside = rememberBackdrop()
    BoxWithConstraints(modifier.fillMaxWidth().height(70.dp)) {
        val slot = (maxWidth - 12.dp) / tabs.size
        val slotPx = with(androidx.compose.ui.platform.LocalDensity.current) { slot.toPx() }
        val lens = (slot + 2.dp).coerceAtMost(84.dp)
        val near = at.value.roundToInt().coerceIn(0, tabs.lastIndex)
        Box(
            Modifier.fillMaxSize().pointerInput(rtl, slotPx, tabs.size) {
                detectHorizontalDragGestures(
                    onDragStart = { drag = true },
                    onDragCancel = { drag = false; scope.launch { at.animateTo(at.value.roundToInt().toFloat()) } },
                    onDragEnd = { drag = false; val k = at.value.roundToInt().coerceIn(0, tabs.lastIndex); scope.launch { at.animateTo(k.toFloat(), spring(dampingRatio = .58f, stiffness = 260f)) }; select(k) },
                ) { change, dx ->
                    change.consume()
                    val before = at.value.roundToInt()
                    val next = (at.value + (if (rtl) -dx else dx) / slotPx).coerceIn(0f, tabs.lastIndex.toFloat())
                    if (next.roundToInt() != before) haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    scope.launch { at.snapTo(next) }
                }
            },
        ) {
            Box(Modifier.fillMaxSize().backdropSource(inside)) {
                Box(Modifier.fillMaxSize().glass(35.dp, Glass.Bar))
                Row(Modifier.fillMaxSize().padding(horizontal = 6.dp).selectableGroup(), verticalAlignment = Alignment.CenterVertically) {
                    tabs.forEachIndexed { i, t ->
                        val tint = if (i == near) C.Mint else Color.White
                        Column(
                            Modifier.weight(1f).fillMaxHeight().selectable(i == index, remember { MutableInteractionSource() }, null, role = Role.Tab) { select(i) },
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                        ) {
                            Box {
                                Icon(t.icon, null, tint = tint, modifier = Modifier.size(26.dp))
                                if (t.dot) Box(Modifier.align(Alignment.TopEnd).offset(3.dp, (-1).dp).size(10.dp).background(C.Amber, CircleShape))
                            }
                            T(t.label, 13, FontWeight.SemiBold, tint, lines = 1)
                        }
                    }
                }
            }
            CompositionLocalProvider(LocalBackdrop provides inside) {
                Box(
                    Modifier.offset { IntOffset((6.dp.toPx() + at.value * slotPx + (slotPx - lens.toPx()) / 2).roundToInt(), 5.dp.roundToPx()) }
                        .graphicsLayer { scaleX = sx; scaleY = sy }.size(lens, 60.dp).glass(30.dp, if (drag) Glass.Lens else Glass.Rest),
                )
            }
        }
    }
}
