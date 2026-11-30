package com.hisaabkitaab.reader.ui

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.sp
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.hisaabkitaab.reader.R
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.net.HisaabApiClient
import com.hisaabkitaab.reader.ui.screens.HomeScreen
import com.hisaabkitaab.reader.ui.screens.LedgerScreen
import com.hisaabkitaab.reader.ui.screens.OnboardingScreen
import com.hisaabkitaab.reader.work.UploadWorker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import com.hisaabkitaab.reader.ui.screens.SettingsScreen
import com.hisaabkitaab.reader.ui.screens.SplashScreen
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import com.hisaabkitaab.reader.ui.theme.HisaabTheme

class MainActivity : ComponentActivity() {
    private var deepLinkCodeState = mutableStateOf<String?>(null)

    private fun extractPairingCode(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme == "hisaab" && data.host == "pair") {
            return data.getQueryParameter("code")?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
        }
        return null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        deepLinkCodeState.value = extractPairingCode(intent)
        setContent {
            val baseContext = LocalContext.current
            val prefs = remember { SecurePrefs(baseContext) }
            var currentLanguage by remember { mutableStateOf(prefs.language) }
            val localizedCtx = remember(currentLanguage) {
                LocaleHelper.localizedContext(baseContext, currentLanguage)
            }

            CompositionLocalProvider(
                LocalContext provides localizedCtx,
                LocalActivityResultRegistryOwner provides this@MainActivity,
                LocalOnBackPressedDispatcherOwner provides this@MainActivity
            ) {
                HisaabTheme {
                    HisaabAppRoot(
                        prefs = prefs,
                        deepLinkCode = deepLinkCodeState.value,
                        onDeepLinkHandled = { deepLinkCodeState.value = null },
                        onLanguageChanged = { currentLanguage = it }
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractPairingCode(intent)?.let { code ->
            deepLinkCodeState.value = code
        }
    }
}

private enum class MainTab {
    LEDGER,
    SPEAK,
    SETTINGS
}

@Composable
private fun HisaabAppRoot(
    prefs: SecurePrefs,
    deepLinkCode: String?,
    onDeepLinkHandled: () -> Unit,
    onLanguageChanged: (String) -> Unit
) {
    val navController = rememberNavController()
    val rootContext = LocalContext.current

    LaunchedEffect(deepLinkCode) {
        val code = deepLinkCode ?: return@LaunchedEffect
        val res = withContext(Dispatchers.IO) {
            HisaabApiClient.validatePairingCode(prefs.serverUrl, code)
        }
        res.onSuccess { userId ->
            prefs.pairingCode = code
            prefs.whatsappNumber = userId
            prefs.setupComplete = true
            withContext(Dispatchers.IO) {
                val uploaded = UploadWorker.uploadAllPending(rootContext)
                if (!uploaded) UploadWorker.enqueue(rootContext)
            }
            navController.navigate("main") {
                popUpTo(0) { inclusive = true }
            }
        }
        onDeepLinkHandled()
    }

    NavHost(navController = navController, startDestination = "splash") {
        composable("splash") {
            SplashScreen(
                setupComplete = prefs.setupComplete,
                onDone = { goToMain ->
                    navController.navigate(if (goToMain) "main" else "onboarding") {
                        popUpTo("splash") { inclusive = true }
                    }
                }
            )
        }
        composable("onboarding") {
            OnboardingScreen(
                prefs = prefs,
                onLanguageChanged = onLanguageChanged,
                onFinished = {
                    navController.navigate("main") {
                        popUpTo("onboarding") { inclusive = true }
                    }
                }
            )
        }
        composable("main") {
            val mainContext = LocalContext.current
            LaunchedEffect(Unit) {
                if (prefs.isPaired()) {
                    val uploaded = withContext(Dispatchers.IO) {
                        UploadWorker.uploadAllPending(mainContext)
                    }
                    if (!uploaded) UploadWorker.enqueue(mainContext)
                }
            }
            var tab by remember { mutableStateOf(MainTab.SPEAK) }
            Scaffold(
                containerColor = HisaabColors.Background,
                bottomBar = {
                    NavigationBar(containerColor = HisaabColors.Surface) {
                        NavigationBarItem(
                            selected = tab == MainTab.LEDGER,
                            onClick = { tab = MainTab.LEDGER },
                            icon = { Icon(Icons.Rounded.Book, contentDescription = null) },
                            label = { Text(stringResource(R.string.tab_ledger), fontSize = 15.sp) }
                        )
                        NavigationBarItem(
                            selected = tab == MainTab.SPEAK,
                            onClick = { tab = MainTab.SPEAK },
                            icon = { Icon(Icons.Rounded.Mic, contentDescription = null) },
                            label = { Text(stringResource(R.string.tab_mic), fontSize = 15.sp) }
                        )
                        NavigationBarItem(
                            selected = tab == MainTab.SETTINGS,
                            onClick = { tab = MainTab.SETTINGS },
                            icon = { Icon(Icons.Rounded.Settings, contentDescription = null) },
                            label = { Text(stringResource(R.string.tab_settings), fontSize = 15.sp) }
                        )
                    }
                }
            ) { inner ->
                when (tab) {
                    MainTab.LEDGER -> LedgerScreen(
                        prefs = prefs,
                        modifier = Modifier.padding(inner)
                    )
                    MainTab.SPEAK -> HomeScreen(
                        prefs = prefs,
                        onLanguageChanged = onLanguageChanged,
                        modifier = Modifier.padding(inner)
                    )
                    MainTab.SETTINGS -> SettingsScreen(
                        prefs = prefs,
                        onLanguageChanged = onLanguageChanged,
                        onRepairWhatsapp = {
                            prefs.pairingCode = ""
                            prefs.whatsappNumber = ""
                            prefs.onboardingStep = 5
                            prefs.setupComplete = false
                            navController.navigate("onboarding") {
                                popUpTo("main") { inclusive = true }
                            }
                        },
                        modifier = Modifier.padding(inner)
                    )
                }
            }
        }
    }
}
