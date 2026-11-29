package com.hisaabkitaab.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import kotlinx.coroutines.delay

@Composable
fun SplashScreen(
    setupComplete: Boolean,
    onDone: (goToMain: Boolean) -> Unit
) {
    val titles = remember {
        listOf("हिसाब किताब", "Hisaab Kitaab", "हिशोब किताब", "കണക്ക് പുസ്തകം")
    }
    var index by remember { mutableIntStateOf(0) }

    LaunchedEffect(setupComplete) {
        if (setupComplete) {
            onDone(true)
            return@LaunchedEffect
        }
        for (i in titles.indices) {
            index = i
            delay(375L)
        }
        onDone(false)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(HisaabColors.Background)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = titles[index],
            fontSize = 32.sp,
            fontWeight = FontWeight.Bold,
            color = HisaabColors.Accent,
            textAlign = TextAlign.Center
        )
    }
}
