package com.hisaabkitaab.reader.ui.screens

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Keyboard
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.hisaabkitaab.reader.R
import com.hisaabkitaab.reader.audio.AudioPlayer
import com.hisaabkitaab.reader.audio.VoiceRecorder
import com.hisaabkitaab.reader.data.AppDatabase
import com.hisaabkitaab.reader.data.ChatMessageEntity
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.net.HisaabApiClient
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import com.hisaabkitaab.reader.ui.theme.HisaabDimens
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private enum class VoiceState {
    IDLE,
    LISTENING,
    UNDERSTANDING,
    SPEAKING
}

fun isOnline(context: Context): Boolean {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        ?: return true
    val network = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(network) ?: return false
    return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(
    prefs: SecurePrefs,
    onLanguageChanged: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val chatDao = remember { AppDatabase.getInstance(context).chatDao() }
    val messages by chatDao.observeAll().collectAsState(initial = emptyList())
    val listState = rememberLazyListState()

    val recorder = remember { VoiceRecorder(context) }
    val player = remember { AudioPlayer(context) }

    var voiceState by remember { mutableStateOf(VoiceState.IDLE) }
    var amplitude by remember { mutableFloatStateOf(0f) }
    var showKeyboard by remember { mutableStateOf(false) }
    var textInput by remember { mutableStateOf("") }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var online by remember { mutableStateOf(isOnline(context)) }

    DisposableEffect(Unit) {
        onDispose {
            recorder.cleanup()
            player.stop()
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    fun sendText(text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        online = isOnline(context)
        if (!online) {
            errorMessage = context.getString(R.string.offline_banner)
            return
        }
        errorMessage = null
        voiceState = VoiceState.UNDERSTANDING

        scope.launch {
            chatDao.clearPendingButtons()
            chatDao.insert(
                ChatMessageEntity(
                    text = trimmed,
                    isUser = true,
                    language = prefs.language
                )
            )
            val speak = prefs.ttsMode == "all"
            val result = withContext(Dispatchers.IO) {
                HisaabApiClient.simulateText(
                    serverUrl = prefs.serverUrl,
                    pairingCode = prefs.pairingCode,
                    text = trimmed,
                    language = prefs.language,
                    speak = speak
                )
            }
            result.onSuccess { res ->
                chatDao.insert(
                    ChatMessageEntity(
                        text = res.reply,
                        isUser = false,
                        audioBase64 = res.audioBase64,
                        language = res.language,
                        pendingType = res.pending?.type,
                        pendingSummary = res.pending?.summary
                    )
                )
                if (speak && !res.audioBase64.isNullOrBlank()) {
                    player.playBase64Mp3(
                        base64 = res.audioBase64,
                        onStart = { voiceState = VoiceState.SPEAKING },
                        onComplete = { voiceState = VoiceState.IDLE }
                    )
                } else {
                    voiceState = VoiceState.IDLE
                }
            }.onFailure {
                voiceState = VoiceState.IDLE
                errorMessage = context.getString(R.string.err_request_failed)
            }
        }
    }

    fun stopAndSendRecording() {
        val recorded = recorder.stop()
        amplitude = 0f
        if (recorded == null) {
            voiceState = VoiceState.IDLE
            errorMessage = context.getString(R.string.err_nothing_heard)
            return
        }
        online = isOnline(context)
        if (!online) {
            voiceState = VoiceState.IDLE
            errorMessage = context.getString(R.string.offline_banner)
            return
        }
        errorMessage = null
        voiceState = VoiceState.UNDERSTANDING

        scope.launch {
            val speak = prefs.ttsMode != "none"
            val result = withContext(Dispatchers.IO) {
                HisaabApiClient.simulateAudio(
                    serverUrl = prefs.serverUrl,
                    pairingCode = prefs.pairingCode,
                    audioBase64 = recorded.base64,
                    mimeType = recorded.mimeType,
                    filename = recorded.filename,
                    language = prefs.language,
                    speak = speak
                )
            }
            result.onSuccess { res ->
                chatDao.clearPendingButtons()
                val userShown = res.transcript?.takeIf { it.isNotBlank() } ?: "🎤"
                chatDao.insert(
                    ChatMessageEntity(
                        text = userShown,
                        isUser = true,
                        transcript = res.transcript,
                        language = res.language
                    )
                )
                chatDao.insert(
                    ChatMessageEntity(
                        text = res.reply,
                        isUser = false,
                        audioBase64 = res.audioBase64,
                        language = res.language,
                        pendingType = res.pending?.type,
                        pendingSummary = res.pending?.summary
                    )
                )
                if (speak && !res.audioBase64.isNullOrBlank()) {
                    player.playBase64Mp3(
                        base64 = res.audioBase64,
                        onStart = { voiceState = VoiceState.SPEAKING },
                        onComplete = { voiceState = VoiceState.IDLE }
                    )
                } else {
                    voiceState = VoiceState.IDLE
                }
            }.onFailure {
                voiceState = VoiceState.IDLE
                errorMessage = context.getString(R.string.err_request_failed)
            }
        }
    }

    fun startRecording() {
        online = isOnline(context)
        if (!online) {
            errorMessage = context.getString(R.string.offline_banner)
            return
        }
        errorMessage = null
        player.stop()
        val ok = recorder.start(
            scope = scope,
            onAmplitude = { amplitude = it },
            onAutoStop = { stopAndSendRecording() }
        )
        if (ok) {
            voiceState = VoiceState.LISTENING
        } else {
            voiceState = VoiceState.IDLE
            errorMessage = context.getString(R.string.err_mic_denied)
        }
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            startRecording()
        } else {
            errorMessage = context.getString(R.string.err_mic_denied)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(HisaabColors.Background)
    ) {
        if (!online) {
            Surface(
                color = HisaabColors.DestructiveSoft,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = stringResource(R.string.offline_banner),
                    style = MaterialTheme.typography.bodyMedium,
                    color = HisaabColors.Destructive,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        // Chat area
        if (messages.isEmpty()) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(HisaabDimens.ScreenPadding),
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)
            ) {
                Text(
                    text = stringResource(R.string.chat_empty),
                    style = MaterialTheme.typography.titleLarge,
                    color = HisaabColors.TextSecondary
                )
                val chips = listOf(
                    stringResource(R.string.chip_who_today),
                    stringResource(R.string.chip_paid_template),
                    stringResource(R.string.chip_edit_template),
                    stringResource(R.string.chip_delete_template)
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    chips.forEach { chipText ->
                        OutlinedButton(
                            onClick = { sendText(chipText) },
                            modifier = Modifier.height(HisaabDimens.MinTapTarget),
                            border = BorderStroke(1.dp, HisaabColors.Border),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = HisaabColors.Surface
                            )
                        ) {
                            Text(chipText, fontSize = 18.sp, color = HisaabColors.TextPrimary)
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(messages, key = { it.id }) { msg ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (msg.isUser) Arrangement.End else Arrangement.Start
                    ) {
                        Surface(
                            color = if (msg.isUser) HisaabColors.UserBubble else HisaabColors.AccentSoft,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, HisaabColors.Border),
                            modifier = Modifier.widthIn(max = 310.dp)
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text(
                                    text = msg.text,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = HisaabColors.TextPrimary
                                )
                                if (!msg.isUser && !msg.audioBase64.isNullOrBlank()) {
                                    OutlinedButton(
                                        onClick = {
                                            player.playBase64Mp3(
                                                base64 = msg.audioBase64,
                                                onStart = { voiceState = VoiceState.SPEAKING },
                                                onComplete = { voiceState = VoiceState.IDLE }
                                            )
                                        },
                                        modifier = Modifier.height(48.dp),
                                        border = BorderStroke(1.dp, HisaabColors.Accent)
                                    ) {
                                        Icon(
                                            Icons.Rounded.VolumeUp,
                                            contentDescription = null,
                                            tint = HisaabColors.Accent
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            stringResource(R.string.play_again),
                                            fontSize = 18.sp,
                                            color = HisaabColors.Accent
                                        )
                                    }
                                }
                                if (!msg.isUser && msg.pendingType != null) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Button(
                                            onClick = { sendText("yes") },
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(HisaabDimens.MinTapTarget)
                                        ) {
                                            Text(stringResource(R.string.yes), fontSize = 18.sp)
                                        }
                                        OutlinedButton(
                                            onClick = { sendText("no") },
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(HisaabDimens.MinTapTarget)
                                        ) {
                                            Text(
                                                stringResource(R.string.no),
                                                fontSize = 18.sp,
                                                color = HisaabColors.TextPrimary
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Error banner
        errorMessage?.let { err ->
            Surface(
                color = HisaabColors.DestructiveSoft,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                shape = RoundedCornerShape(10.dp)
            ) {
                Text(
                    text = err,
                    style = MaterialTheme.typography.bodyMedium,
                    color = HisaabColors.Destructive,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        // Optional text keyboard input
        if (showKeyboard) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = textInput,
                    onValueChange = { textInput = it },
                    placeholder = { Text(stringResource(R.string.type_hint), fontSize = 18.sp) },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.weight(1f)
                )
                Button(
                    onClick = {
                        val toSend = textInput
                        textInput = ""
                        sendText(toSend)
                    },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.send), fontSize = 18.sp)
                }
            }
        }

        // Mic control bar (dynamic ChatGPT-style flat pulsing circle)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(HisaabColors.Surface)
                .padding(vertical = 12.dp, horizontal = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val stateText = when (voiceState) {
                VoiceState.IDLE -> stringResource(R.string.state_idle)
                VoiceState.LISTENING -> stringResource(R.string.state_listening)
                VoiceState.UNDERSTANDING -> stringResource(R.string.state_understanding)
                VoiceState.SPEAKING -> stringResource(R.string.state_speaking)
            }
            Text(
                text = stateText,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = HisaabColors.AccentText
            )

            val infiniteTransition = rememberInfiniteTransition(label = "voice_pulse")
            val pulse by infiniteTransition.animateFloat(
                initialValue = 0f,
                targetValue = 1f,
                animationSpec = infiniteRepeatable(
                    animation = tween(durationMillis = 750, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "pulse_value"
            )

            val outerTargetDp = when (voiceState) {
                VoiceState.LISTENING -> (104f + amplitude * 28f).dp
                VoiceState.UNDERSTANDING -> (102f + pulse * 14f).dp
                VoiceState.SPEAKING -> (104f + pulse * 20f).dp
                VoiceState.IDLE -> 100.dp
            }
            val midTargetDp = when (voiceState) {
                VoiceState.LISTENING -> (98f + amplitude * 14f).dp
                VoiceState.UNDERSTANDING -> (98f + pulse * 8f).dp
                VoiceState.SPEAKING -> (98f + pulse * 11f).dp
                VoiceState.IDLE -> 96.dp
            }
            val outerSize by animateDpAsState(
                targetValue = outerTargetDp,
                animationSpec = tween(durationMillis = 120),
                label = "outer_circle"
            )
            val midSize by animateDpAsState(
                targetValue = midTargetDp,
                animationSpec = tween(durationMillis = 120),
                label = "mid_circle"
            )
            val haloColor = if (voiceState == VoiceState.LISTENING) {
                HisaabColors.DestructiveSoft
            } else {
                HisaabColors.AccentSoft
            }
            val midColor = if (voiceState == VoiceState.LISTENING) {
                HisaabColors.Destructive.copy(alpha = 0.22f)
            } else {
                HisaabColors.Accent.copy(alpha = 0.22f)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Quick language chip
                val nextLang = when (prefs.language) {
                    "hi" -> "en"
                    "en" -> "mr"
                    "mr" -> "ml"
                    else -> "hi"
                }
                OutlinedButton(
                    onClick = {
                        prefs.language = nextLang
                        onLanguageChanged(nextLang)
                    },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(prefs.language.uppercase(), fontSize = 18.sp, color = HisaabColors.TextPrimary)
                }

                // Dynamic voice-reactive circle around the 96dp Mic button
                Box(
                    modifier = Modifier.size(134.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .size(outerSize)
                            .background(haloColor, CircleShape)
                    )
                    Box(
                        modifier = Modifier
                            .size(midSize)
                            .background(midColor, CircleShape)
                    )
                    Button(
                        enabled = online && voiceState != VoiceState.UNDERSTANDING,
                        onClick = {
                            if (voiceState == VoiceState.LISTENING) {
                                stopAndSendRecording()
                            } else {
                                val hasPerm = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.RECORD_AUDIO
                                ) == PackageManager.PERMISSION_GRANTED
                                if (hasPerm) {
                                    startRecording()
                                } else {
                                    micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                }
                            }
                        },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (voiceState == VoiceState.LISTENING) {
                                HisaabColors.Destructive
                            } else {
                                HisaabColors.Accent
                            }
                        ),
                        modifier = Modifier.size(HisaabDimens.MicButtonSize)
                    ) {
                        Icon(
                            imageVector = if (voiceState == VoiceState.LISTENING) {
                                Icons.Rounded.Stop
                            } else {
                                Icons.Rounded.Mic
                            },
                            contentDescription = stringResource(R.string.tab_mic),
                            modifier = Modifier.size(40.dp)
                        )
                    }
                }

                // Keyboard toggle with visible label
                TextButton(
                    onClick = { showKeyboard = !showKeyboard },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            Icons.Rounded.Keyboard,
                            contentDescription = null,
                            tint = HisaabColors.TextPrimary
                        )
                        Text(
                            stringResource(R.string.keyboard_label),
                            fontSize = 14.sp,
                            color = HisaabColors.TextPrimary
                        )
                    }
                }
            }
        }
    }
}
