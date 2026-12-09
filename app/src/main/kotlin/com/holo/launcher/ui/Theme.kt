package com.holo.launcher.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

val Neon = Color(0xFF00E5FF)
val Violet = Color(0xFF8A5CFF)
val Void = Color(0xFF05060F)

@Composable
fun HoloTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(primary = Neon, secondary = Violet, background = Void, surface = Color(0xFF0D1024)),
        content = content,
    )
}

/** Animated perspective grid floor with a glowing horizon. */
@Composable
fun HoloBackground(modifier: Modifier = Modifier) {
    val t by rememberInfiniteTransition(label = "grid").animateFloat(
        0f, 1f, infiniteRepeatable(tween(4000, easing = LinearEasing), RepeatMode.Restart), label = "t",
    )
    Box(modifier.background(Brush.verticalGradient(listOf(Void, Color(0xFF0B0830), Color(0xFF14083A))))) {
        Canvas(Modifier.fillMaxSize()) {
            val horizon = size.height * 0.55f
            val line = Neon.copy(alpha = 0.22f)
            // Converging vertical lines.
            for (i in -12..12) {
                val x = size.width / 2 + i * size.width / 6
                drawLine(line, Offset(size.width / 2 + i * 12f, horizon), Offset(x, size.height), 2f)
            }
            // Horizontal lines scroll toward the viewer with perspective spacing.
            for (i in 0..10) {
                val p = ((i + t) / 10f)
                val y = horizon + (size.height - horizon) * p * p
                drawLine(Violet.copy(alpha = 0.10f + 0.25f * p), Offset(0f, y), Offset(size.width, y), 2f)
            }
            drawRect(
                Brush.verticalGradient(listOf(Color.Transparent, Neon.copy(alpha = 0.18f), Color.Transparent),
                    startY = horizon - 120f, endY = horizon + 120f),
            )
        }
    }
}
