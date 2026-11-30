package com.hisaabkitaab.reader.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.hisaabkitaab.reader.R
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import com.hisaabkitaab.reader.ui.theme.HisaabDimens

private enum class SettingsSubScreen {
    LIST,
    LANGUAGE,
    VOICE,
    NAME,
    WHATSAPP,
    SMS,
    HELP
}

@Composable
fun SettingsScreen(
    prefs: SecurePrefs,
    onLanguageChanged: (String) -> Unit,
    onRepairWhatsapp: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var sub by remember { mutableStateOf(SettingsSubScreen.LIST) }

    BackHandler(enabled = sub != SettingsSubScreen.LIST) {
        sub = SettingsSubScreen.LIST
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(HisaabColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(HisaabDimens.ScreenPadding),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (sub != SettingsSubScreen.LIST) {
            OutlinedButton(
                onClick = { sub = SettingsSubScreen.LIST },
                modifier = Modifier.height(HisaabDimens.MinTapTarget)
            ) {
                Text("← ${stringResource(R.string.back)}", fontSize = 18.sp)
            }
        }

        when (sub) {
            SettingsSubScreen.LIST -> {
                Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium)

                val rows = listOf(
                    SettingsSubScreen.LANGUAGE to stringResource(R.string.set_language),
                    SettingsSubScreen.VOICE to stringResource(R.string.set_voice),
                    SettingsSubScreen.NAME to stringResource(R.string.set_name),
                    SettingsSubScreen.WHATSAPP to stringResource(R.string.set_whatsapp),
                    SettingsSubScreen.SMS to stringResource(R.string.set_sms),
                    SettingsSubScreen.HELP to stringResource(R.string.set_help)
                )
                rows.forEach { (target, title) ->
                    Card(
                        onClick = { sub = target },
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = HisaabColors.Surface),
                        border = BorderStroke(1.dp, HisaabColors.Border)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(18.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(title, style = MaterialTheme.typography.titleLarge)
                            Text("→", fontSize = 22.sp, color = HisaabColors.Accent)
                        }
                    }
                }
            }

            SettingsSubScreen.LANGUAGE -> {
                Text(stringResource(R.string.set_language), style = MaterialTheme.typography.headlineMedium)
                val langs = listOf(
                    "hi" to "हिन्दी (Hindi)",
                    "en" to "English",
                    "mr" to "मराठी (Marathi)",
                    "ml" to "മലയാളം (Malayalam)"
                )
                langs.forEach { (code, label) ->
                    Card(
                        onClick = {
                            prefs.language = code
                            onLanguageChanged(code)
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = if (prefs.language == code) HisaabColors.AccentSoft else HisaabColors.Surface
                        ),
                        border = BorderStroke(1.dp, HisaabColors.Border)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            RadioButton(
                                selected = prefs.language == code,
                                onClick = {
                                    prefs.language = code
                                    onLanguageChanged(code)
                                }
                            )
                            Text(label, fontSize = 20.sp, modifier = Modifier.padding(start = 8.dp))
                        }
                    }
                }
            }

            SettingsSubScreen.VOICE -> {
                Text(stringResource(R.string.set_voice), style = MaterialTheme.typography.headlineMedium)
                val modes = listOf(
                    "all" to stringResource(R.string.onb_tts_all),
                    "voice_only" to stringResource(R.string.onb_tts_voice_only),
                    "none" to stringResource(R.string.onb_tts_none)
                )
                var selectedMode by remember { mutableStateOf(prefs.ttsMode) }
                modes.forEach { (mode, label) ->
                    Card(
                        onClick = {
                            selectedMode = mode
                            prefs.ttsMode = mode
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = if (selectedMode == mode) HisaabColors.AccentSoft else HisaabColors.Surface
                        ),
                        border = BorderStroke(1.dp, HisaabColors.Border)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            RadioButton(
                                selected = selectedMode == mode,
                                onClick = {
                                    selectedMode = mode
                                    prefs.ttsMode = mode
                                }
                            )
                            Text(label, fontSize = 20.sp, modifier = Modifier.padding(start = 8.dp))
                        }
                    }
                }
            }

            SettingsSubScreen.NAME -> {
                var name by remember { mutableStateOf(prefs.userName) }
                Text(stringResource(R.string.set_name), style = MaterialTheme.typography.headlineMedium)
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    placeholder = { Text(stringResource(R.string.onb_name_hint)) },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.fillMaxWidth()
                )
                Button(
                    onClick = {
                        prefs.userName = name
                        sub = SettingsSubScreen.LIST
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.save), fontSize = 20.sp)
                }
            }

            SettingsSubScreen.WHATSAPP -> {
                Text(stringResource(R.string.set_whatsapp), style = MaterialTheme.typography.headlineMedium)
                Text(
                    stringResource(
                        R.string.wa_connected,
                        prefs.whatsappNumber.ifBlank { prefs.pairingCode }
                    ),
                    style = MaterialTheme.typography.bodyLarge
                )
                Button(
                    onClick = onRepairWhatsapp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.wa_repair), fontSize = 20.sp)
                }
            }

            SettingsSubScreen.SMS -> {
                val hasSms = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_SMS
                ) == PackageManager.PERMISSION_GRANTED
                Text(stringResource(R.string.set_sms), style = MaterialTheme.typography.headlineMedium)
                Text(
                    if (hasSms) stringResource(R.string.sms_granted) else stringResource(R.string.sms_missing),
                    style = MaterialTheme.typography.bodyLarge
                )
                Button(
                    onClick = {
                        val intent = Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", context.packageName, null)
                        )
                        context.startActivity(intent)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.open_app_settings), fontSize = 20.sp)
                }
            }

            SettingsSubScreen.HELP -> {
                Text(stringResource(R.string.set_help), style = MaterialTheme.typography.headlineMedium)
                Text(stringResource(R.string.help_body), style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
