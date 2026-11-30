package com.hisaabkitaab.reader.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object HisaabColors {
    val Background = Color(0xFFFAFAF7)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceMuted = Color(0xFFF0F2EE)
    val TextPrimary = Color(0xFF111811)
    val TextSecondary = Color(0xFF3E4A3E)
    val Accent = Color(0xFF0F766E)
    val AccentSoft = Color(0xFFE6F4F1)
    val AccentText = Color(0xFF134E4A)
    val UserBubble = Color(0xFFD9FDD3)
    val Destructive = Color(0xFFB91C1C)
    val DestructiveSoft = Color(0xFFFEE2E2)
    val Border = Color(0xFFDCE3DC)
    val OnAccent = Color(0xFFFFFFFF)
}

object HisaabDimens {
    val ScreenPadding = 20.dp
    val ItemSpacing = 16.dp
    val MinTapTarget = 56.dp
    val MicButtonSize = 96.dp
    val CardRadius = 12.dp
}

private val LightPalette = lightColorScheme(
    primary = HisaabColors.Accent,
    onPrimary = HisaabColors.OnAccent,
    secondary = HisaabColors.AccentText,
    background = HisaabColors.Background,
    onBackground = HisaabColors.TextPrimary,
    surface = HisaabColors.Surface,
    onSurface = HisaabColors.TextPrimary,
    surfaceVariant = HisaabColors.SurfaceMuted,
    onSurfaceVariant = HisaabColors.TextSecondary,
    error = HisaabColors.Destructive,
    onError = Color.White,
    outline = HisaabColors.Border
)

private val HisaabTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 34.sp,
        color = HisaabColors.TextPrimary
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 30.sp,
        color = HisaabColors.TextPrimary
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 20.sp,
        lineHeight = 28.sp,
        color = HisaabColors.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 18.sp,
        lineHeight = 25.sp,
        color = HisaabColors.TextSecondary
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp
    )
)

@Composable
fun HisaabTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightPalette,
        typography = HisaabTypography,
        content = content
    )
}
