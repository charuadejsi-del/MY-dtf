package com.mydtf.client.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mydtf.client.R

/** Logo debieb Graphic : rond, sans cadre, léger halo vert. Utilisé sur les écrans d'ouverture et de connexion. */
@Composable
fun BrandLogo(size: Dp = 96.dp, modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(R.drawable.brand_logo),
        contentDescription = "debieb Graphic",
        modifier = modifier.size(size).shadow(size / 6, CircleShape, ambientColor = Color(0xFF2FA463), spotColor = Color(0xFF2FA463)).clip(CircleShape),
    )
}
