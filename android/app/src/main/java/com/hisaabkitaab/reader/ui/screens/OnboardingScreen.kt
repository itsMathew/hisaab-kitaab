package com.hisaabkitaab.reader.ui.screens

import android.Manifest
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hisaabkitaab.reader.BuildConfig
import com.hisaabkitaab.reader.R
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.net.HisaabApiClient
import com.hisaabkitaab.reader.sms.InboxScanner
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import com.hisaabkitaab.reader.ui.theme.HisaabDimens
import com.hisaabkitaab.reader.work.UploadWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun OnboardingScreen(
    prefs: SecurePrefs,
    onLanguageChanged: (String) -> Unit,
    onFinished: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var step by remember { mutableIntStateOf(prefs.onboardingStep.coerceIn(0, 6)) }

    var nameInput by remember { mutableStateOf(prefs.userName) }
    var ttsMode by remember { mutableStateOf(prefs.ttsMode) }
    var micDenied by remember { mutableStateOf(false) }

    var scanning by remember { mutableStateOf(false) }
    var scanCount by remember { mutableStateOf<Int?>(null) }

    var pairingCode by remember { mutableStateOf(prefs.pairingCode) }
    var serverUrl by remember { mutableStateOf(prefs.serverUrl) }
    var pairingError by remember { mutableStateOf<String?>(null) }
    var validating by remember { mutableStateOf(false) }

    fun goToStep(next: Int) {
        val clamped = next.coerceIn(0, 6)
        step = clamped
        prefs.onboardingStep = clamped
    }

    BackHandler(enabled = step > 0) {
        goToStep(step - 1)
    }

    val micLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        micDenied = !granted
        goToStep(4)
    }

    val smsLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        val ok = granted[Manifest.permission.READ_SMS] == true &&
            granted[Manifest.permission.RECEIVE_SMS] == true
        if (ok) {
            scanning = true
            scope.launch {
                val result = InboxScanner.scanLast90Days(context)
                scanCount = result.foundCount
                scanning = false
            }
        } else {
            goToStep(if (prefs.pairingCode.isNotBlank()) 6 else 5)
        }
    }

    // Existing install migration: skip pairing step if already paired
    LaunchedEffect(step) {
        if (step == 5 && prefs.pairingCode.isNotBlank() && prefs.whatsappNumber.isNotBlank()) {
            goToStep(6)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(HisaabColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(HisaabDimens.ScreenPadding),
        verticalArrangement = Arrangement.spacedBy(HisaabDimens.ItemSpacing)
    ) {
        if (step > 0) {
            TextButton(
                onClick = { goToStep(step - 1) },
                modifier = Modifier.height(HisaabDimens.MinTapTarget)
            ) {
                Text("← ${stringResource(R.string.back)}", fontSize = 18.sp)
            }
        } else {
            Spacer(modifier = Modifier.height(12.dp))
        }

        when (step) {
            // 1. Language
            0 -> {
                Text(
                    text = stringResource(R.string.onb_lang_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                val langs = listOf(
                    "hi" to "हिन्दी (Hindi)",
                    "en" to "English",
                    "mr" to "मराठी (Marathi)",
                    "ml" to "മലയാളം (Malayalam)"
                )
                langs.forEach { (code, label) ->
                    val selected = prefs.language == code
                    OutlinedButton(
                        onClick = {
                            prefs.language = code
                            onLanguageChanged(code)
                            goToStep(1)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(64.dp),
                        border = BorderStroke(
                            width = if (selected) 2.dp else 1.dp,
                            color = if (selected) HisaabColors.Accent else HisaabColors.Border
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = if (selected) HisaabColors.AccentSoft else HisaabColors.Surface
                        )
                    ) {
                        Text(label, fontSize = 20.sp, color = HisaabColors.TextPrimary)
                    }
                }
            }

            // 2. Name (optional)
            1 -> {
                Text(
                    text = stringResource(R.string.onb_name_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                OutlinedTextField(
                    value = nameInput,
                    onValueChange = { nameInput = it },
                    placeholder = { Text(stringResource(R.string.onb_name_hint), fontSize = 18.sp) },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.fillMaxWidth()
                )
                Button(
                    onClick = {
                        prefs.userName = nameInput
                        goToStep(2)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.next), fontSize = 20.sp)
                }
            }

            // 3. Voice replies
            2 -> {
                Text(
                    text = stringResource(R.string.onb_tts_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                val options = listOf(
                    "all" to stringResource(R.string.onb_tts_all),
                    "voice_only" to stringResource(R.string.onb_tts_voice_only),
                    "none" to stringResource(R.string.onb_tts_none)
                )
                options.forEach { (mode, label) ->
                    Card(
                        onClick = { ttsMode = mode },
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = if (ttsMode == mode) HisaabColors.AccentSoft else HisaabColors.Surface
                        ),
                        border = BorderStroke(
                            1.dp,
                            if (ttsMode == mode) HisaabColors.Accent else HisaabColors.Border
                        )
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            RadioButton(selected = ttsMode == mode, onClick = { ttsMode = mode })
                            Text(label, fontSize = 20.sp, modifier = Modifier.padding(start = 8.dp))
                        }
                    }
                }
                Button(
                    onClick = {
                        prefs.ttsMode = ttsMode
                        goToStep(3)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.next), fontSize = 20.sp)
                }
            }

            // 4. Microphone permission
            3 -> {
                Text(
                    text = stringResource(R.string.onb_mic_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                Text(
                    text = stringResource(R.string.onb_mic_desc),
                    style = MaterialTheme.typography.bodyLarge
                )
                if (micDenied) {
                    Text(
                        text = stringResource(R.string.err_mic_denied),
                        style = MaterialTheme.typography.bodyMedium,
                        color = HisaabColors.Destructive
                    )
                }
                Button(
                    onClick = { micLauncher.launch(Manifest.permission.RECORD_AUDIO) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.onb_mic_allow), fontSize = 20.sp)
                }
                OutlinedButton(
                    onClick = { goToStep(4) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.skip_for_now), fontSize = 18.sp)
                }
            }

            // 5. SMS permission + inbox scan
            4 -> {
                Text(
                    text = stringResource(R.string.onb_sms_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                Card(colors = CardDefaults.cardColors(containerColor = HisaabColors.AccentSoft)) {
                    Text(
                        text = stringResource(R.string.onb_sms_desc),
                        style = MaterialTheme.typography.bodyLarge,
                        color = HisaabColors.AccentText,
                        modifier = Modifier.padding(16.dp)
                    )
                }
                if (scanning) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        CircularProgressIndicator(color = HisaabColors.Accent)
                        Text(stringResource(R.string.onb_scanning), style = MaterialTheme.typography.bodyLarge)
                    }
                } else if (scanCount != null) {
                    Text(
                        text = stringResource(R.string.onb_scan_done, scanCount ?: 0),
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = HisaabColors.Accent
                    )
                    Button(
                        onClick = { goToStep(if (prefs.pairingCode.isNotBlank()) 6 else 5) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.next), fontSize = 20.sp)
                    }
                } else {
                    Button(
                        onClick = {
                            smsLauncher.launch(
                                arrayOf(
                                    Manifest.permission.READ_SMS,
                                    Manifest.permission.RECEIVE_SMS
                                )
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.onb_sms_allow), fontSize = 20.sp)
                    }
                    OutlinedButton(
                        onClick = { goToStep(if (prefs.pairingCode.isNotBlank()) 6 else 5) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.skip_for_now), fontSize = 18.sp)
                    }
                }
            }

            // 6. Connect WhatsApp (1-tap quick start + optional WhatsApp pairing)
            5 -> {
                var showWhatsappCode by remember { mutableStateOf(false) }
                var showDebugServer by remember { mutableStateOf(false) }
                var botWhatsappNumber by remember { mutableStateOf(BuildConfig.BOT_WHATSAPP_NUMBER) }

                LaunchedEffect(step, serverUrl) {
                    val fetched = withContext(Dispatchers.IO) {
                        HisaabApiClient.fetchBotWhatsappNumber(serverUrl)
                    }
                    fetched.onSuccess { number ->
                        botWhatsappNumber = number
                    }
                }

                Text(
                    text = stringResource(R.string.onb_wa_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                Text(
                    text = stringResource(R.string.onb_wa_desc),
                    style = MaterialTheme.typography.bodyLarge
                )

                Card(
                    colors = CardDefaults.cardColors(containerColor = HisaabColors.Surface),
                    border = BorderStroke(1.dp, HisaabColors.Border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Note: WhatsApp can only be used by approved testers in Meta's sandbox, so you can't test it directly unless your number is approved. Tap \"Skip for now\" to use the app.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = HisaabColors.TextSecondary,
                        modifier = Modifier.padding(14.dp)
                    )
                }

                Button(
                    onClick = { showWhatsappCode = !showWhatsappCode },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.onb_wa_open), fontSize = 18.sp)
                }

                OutlinedButton(
                    enabled = !validating,
                    onClick = {
                        validating = true
                        pairingError = null
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                HisaabApiClient.quickStart(serverUrl, prefs.language, demo = true)
                            }
                            validating = false
                            prefs.serverUrl = serverUrl
                            res.onSuccess { (code, userId) ->
                                prefs.pairingCode = code
                                prefs.whatsappNumber = userId
                            }.onFailure {
                                if (prefs.pairingCode.isBlank()) prefs.pairingCode = "HK-DEMO01"
                                if (prefs.whatsappNumber.isBlank()) prefs.whatsappNumber = "simulator-user"
                            }
                            scope.launch(Dispatchers.IO) {
                                val uploaded = UploadWorker.uploadAllPending(context)
                                if (!uploaded) UploadWorker.enqueue(context)
                            }
                            goToStep(6)
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    if (validating && !showWhatsappCode) {
                        CircularProgressIndicator(color = HisaabColors.Accent)
                    } else {
                        Text(stringResource(R.string.skip_for_now), fontSize = 18.sp)
                    }
                }

                if (showWhatsappCode) {
                    TextButton(
                        onClick = {
                            val waUri = Uri.parse(
                                "whatsapp://send?phone=${botWhatsappNumber}&text=pair"
                            )
                            val webUri = Uri.parse(
                                "https://wa.me/${botWhatsappNumber}?text=pair"
                            )
                            try {
                                context.startActivity(
                                    Intent(Intent.ACTION_VIEW, waUri)
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            } catch (_: Exception) {
                                try {
                                    context.startActivity(
                                        Intent(Intent.ACTION_VIEW, webUri)
                                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    )
                                } catch (_: Exception) {
                                    pairingError = "Could not open WhatsApp. Message +${botWhatsappNumber} with \"pair\"."
                                }
                            }
                        }
                    ) {
                        Text(
                            text = "Open WhatsApp →",
                            fontSize = 18.sp,
                            color = HisaabColors.Accent,
                            textDecoration = TextDecoration.Underline
                        )
                    }
                    OutlinedTextField(
                        value = pairingCode,
                        onValueChange = { pairingCode = it.uppercase() },
                        label = { Text(stringResource(R.string.onb_wa_code_label), fontSize = 18.sp) },
                        placeholder = { Text("HK-XXXXXX") },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        enabled = !validating,
                        onClick = {
                            val code = pairingCode.trim().uppercase()
                            if (code.isEmpty()) {
                                pairingError = context.getString(R.string.onb_wa_code_error)
                                return@Button
                            }
                            validating = true
                            pairingError = null
                            scope.launch {
                                val res = withContext(Dispatchers.IO) {
                                    HisaabApiClient.validatePairingCode(serverUrl, code)
                                }
                                validating = false
                                res.onSuccess { userId ->
                                    prefs.serverUrl = serverUrl
                                    prefs.pairingCode = code
                                    prefs.whatsappNumber = userId
                                    CoroutineScope(Dispatchers.IO).launch {
                                        val uploaded = UploadWorker.uploadAllPending(context)
                                        if (!uploaded) UploadWorker.enqueue(context)
                                    }
                                    goToStep(6)
                                }.onFailure { err ->
                                    pairingError = err.message ?: context.getString(R.string.onb_wa_code_error)
                                }
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.save), fontSize = 20.sp)
                    }
                }

                pairingError?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = HisaabColors.Destructive)
                }

                if (BuildConfig.DEBUG) {
                    TextButton(onClick = { showDebugServer = !showDebugServer }) {
                        Text("Developer: Server URL", fontSize = 14.sp, color = HisaabColors.TextSecondary)
                    }
                    if (showDebugServer) {
                        OutlinedTextField(
                            value = serverUrl,
                            onValueChange = { serverUrl = it },
                            label = { Text("Debug Server URL", fontSize = 16.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        TextButton(onClick = { serverUrl = "http://10.0.2.2:4000" }) {
                            Text("Use Local Emulator (10.0.2.2:4000)", fontSize = 14.sp)
                        }
                    }
                }
            }

            // 7. Done
            6 -> {
                Text(
                    text = stringResource(R.string.onb_done_title),
                    style = MaterialTheme.typography.headlineMedium
                )
                Text(
                    text = stringResource(R.string.onb_done_desc),
                    style = MaterialTheme.typography.bodyLarge
                )
                Button(
                    onClick = {
                        prefs.setupComplete = true
                        onFinished()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.onb_start), fontSize = 20.sp)
                }
            }
        }
    }
}
