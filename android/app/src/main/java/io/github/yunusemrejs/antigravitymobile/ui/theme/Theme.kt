package io.github.yunusemrejs.antigravitymobile.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

@Immutable
data class AntigravityStatusColors(
    val running: Color,
    val runningContainer: Color,
    val waiting: Color,
    val waitingContainer: Color,
    val swarm: Color,
    val swarmContainer: Color,
    val error: Color,
    val errorContainer: Color,
    val neutral: Color,
    val neutralContainer: Color,
    val surfaceElevated: Color,
    val sidebarSurface: Color,
    val composerPill: Color,
    val borderSubtle: Color,
    val userBubble: Color,
    val codeBackground: Color,
    val codeHeader: Color,
)

/**
 * ChatGPT Mobile Warm Charcoal Dark status & surface tokens:
 * #171717 canvas, #212121 sidebar, #2B2B2F bubbles/composer pill,
 * #ECECEC primary ink, #9B9B9F muted ink, #10A37F live emerald dot.
 */
private val WarmCharcoalDarkStatusColors = AntigravityStatusColors(
    running = Color(0xFF10A37F),
    runningContainer = Color(0xFF0E2922),
    waiting = Color(0xFFF59E0B),
    waitingContainer = Color(0xFF2B200B),
    swarm = Color(0xFFD4D4D8),
    swarmContainer = Color(0xFF2B2B2F),
    error = Color(0xFFEF4444),
    errorContainer = Color(0xFF311417),
    neutral = Color(0xFF9B9B9F),
    neutralContainer = Color(0xFF262629),
    surfaceElevated = Color(0xFF212121),
    sidebarSurface = Color(0xFF212121),
    composerPill = Color(0xFF2B2B2F),
    borderSubtle = Color(0x16FFFFFF), // rgba(255, 255, 255, 0.086)
    userBubble = Color(0xFF2B2B2F),
    codeBackground = Color(0xFF0F0F11),
    codeHeader = Color(0xFF1E1E22),
)

/**
 * Crisp Paper-White Light status & surface tokens:
 * #FFFFFF canvas, #F9F9F9 sidebar, #F4F4F4 bubbles/composer pill,
 * #0D0D0D primary ink, #6E6E80 muted ink, #10A37F live emerald dot.
 */
private val PaperWhiteLightStatusColors = AntigravityStatusColors(
    running = Color(0xFF10A37F),
    runningContainer = Color(0xFFE9F8F3),
    waiting = Color(0xFFD97706),
    waitingContainer = Color(0xFFFFFBEB),
    swarm = Color(0xFF27272A),
    swarmContainer = Color(0xFFF0F0F2),
    error = Color(0xFFDC2626),
    errorContainer = Color(0xFFFEF2F2),
    neutral = Color(0xFF6E6E80),
    neutralContainer = Color(0xFFF4F4F4),
    surfaceElevated = Color(0xFFF9F9F9),
    sidebarSurface = Color(0xFFF9F9F9),
    composerPill = Color(0xFFF4F4F4),
    borderSubtle = Color(0x140D0D0D), // rgba(13, 13, 13, 0.08)
    userBubble = Color(0xFFF4F4F4),
    codeBackground = Color(0xFFF7F7F8),
    codeHeader = Color(0xFFECECEF),
)

val LocalAntigravityStatusColors = staticCompositionLocalOf { WarmCharcoalDarkStatusColors }

/**
 * ChatGPT Mobile Warm Charcoal Dark ColorScheme:
 * #171717 canvas, #212121 sidebar & cards, #2B2B2F composer & bubbles,
 * #ECECEC primary ink, #9B9B9F secondary ink, #10A37F live telemetry emerald.
 */
private val WarmCharcoalDarkColorScheme = darkColorScheme(
    primary = Color(0xFFECECEC),
    onPrimary = Color(0xFF171717),
    primaryContainer = Color(0xFF2B2B2F),
    onPrimaryContainer = Color(0xFFECECEC),
    secondary = Color(0xFF10A37F),
    onSecondary = Color(0xFF042016),
    secondaryContainer = Color(0xFF0E2922),
    onSecondaryContainer = Color(0xFFA7F3D0),
    tertiary = Color(0xFFF59E0B),
    onTertiary = Color(0xFF2B200B),
    tertiaryContainer = Color(0xFF2B200B),
    onTertiaryContainer = Color(0xFFFDE68A),
    background = Color(0xFF171717),
    onBackground = Color(0xFFECECEC),
    surface = Color(0xFF171717),
    onSurface = Color(0xFFECECEC),
    surfaceVariant = Color(0xFF212121),
    onSurfaceVariant = Color(0xFF9B9B9F),
    surfaceContainerLowest = Color(0xFF121212),
    surfaceContainerLow = Color(0xFF1C1C1E),
    surfaceContainer = Color(0xFF212121),
    surfaceContainerHigh = Color(0xFF2B2B2F),
    surfaceContainerHighest = Color(0xFF34343A),
    outline = Color(0xFF3E3E44),
    outlineVariant = Color(0xFF2C2C30),
    error = Color(0xFFEF4444),
    onError = Color(0xFF2D070A),
    errorContainer = Color(0xFF311417),
    onErrorContainer = Color(0xFFFECACA),
)

/**
 * ChatGPT Mobile Paper-White Light ColorScheme (#FFFFFF / #F9F9F9 / #F4F4F4 / #0D0D0D).
 */
private val PaperWhiteLightColorScheme = lightColorScheme(
    primary = Color(0xFF0D0D0D),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFF4F4F4),
    onPrimaryContainer = Color(0xFF0D0D0D),
    secondary = Color(0xFF10A37F),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE9F8F3),
    onSecondaryContainer = Color(0xFF065F46),
    tertiary = Color(0xFFD97706),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFFBEB),
    onTertiaryContainer = Color(0xFF78350F),
    background = Color(0xFFFFFFFF),
    onBackground = Color(0xFF0D0D0D),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0D0D0D),
    surfaceVariant = Color(0xFFF9F9F9),
    onSurfaceVariant = Color(0xFF6E6E80),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFCFCFC),
    surfaceContainer = Color(0xFFF9F9F9),
    surfaceContainerHigh = Color(0xFFF4F4F4),
    surfaceContainerHighest = Color(0xFFEAEAEF),
    outline = Color(0xFFD9D9E3),
    outlineVariant = Color(0xFFEAEAEF),
    error = Color(0xFFDC2626),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFEF2F2),
    onErrorContainer = Color(0xFF991B1B),
)

private val AntigravityTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.4).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.25).sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 15.5.sp,
        lineHeight = 21.sp,
        letterSpacing = (-0.15).sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.5.sp,
        lineHeight = 24.5.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.1.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Normal,
        fontSize = 11.5.sp,
        lineHeight = 15.sp,
    ),
)

@Composable
fun AntigravityMobileTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> WarmCharcoalDarkColorScheme
        else -> PaperWhiteLightColorScheme
    }
    val statusColors = if (darkTheme) WarmCharcoalDarkStatusColors else PaperWhiteLightStatusColors

    CompositionLocalProvider(LocalAntigravityStatusColors provides statusColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = AntigravityTypography,
            content = content,
        )
    }
}
