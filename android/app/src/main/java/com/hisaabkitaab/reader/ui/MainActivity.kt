package com.hisaabkitaab.reader.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.hisaabkitaab.reader.BuildConfig
import com.hisaabkitaab.reader.data.AppDatabase
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.sms.InboxScanner
import com.hisaabkitaab.reader.work.UploadWorker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private enum class SetupStep {
    WELCOME,
    BACKEND,
    PERMISSIONS,
    SCAN,
    DONE
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFFF7F9F7)) {
                    HisaabReaderApp()
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun HisaabReaderApp() {
    val context = LocalContext.current
    val prefs = remember { SecurePrefs(context) }
    val dao = remember { AppDatabase.getInstance(context).paymentQueueDao() }
    val scope = rememberCoroutineScope()

    var step by remember {
        mutableStateOf(if (prefs.setupComplete) SetupStep.DONE else SetupStep.WELCOME)
    }
    var serverUrl by remember { mutableStateOf(prefs.serverUrl) }
    var pairingCode by remember { mutableStateOf(prefs.pairingCode) }
    var whatsappNumber by remember { mutableStateOf(prefs.whatsappNumber) }
    var validationError by remember { mutableStateOf<String?>(null) }
    var permissionDenied by remember { mutableStateOf(false) }

    var scanning by remember { mutableStateOf(false) }
    var foundCount by remember { mutableIntStateOf(0) }
    val sentCount by dao.observeSent().collectAsState(initial = 0)
    val waitingCount by dao.observePending().collectAsState(initial = 0)
    var unreadableCount by remember { mutableIntStateOf(prefs.unreadableCount) }

    LaunchedEffect(step) {
        if (step == SetupStep.DONE) {
            unreadableCount = prefs.unreadableCount
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        val ok = granted[Manifest.permission.READ_SMS] == true &&
            granted[Manifest.permission.RECEIVE_SMS] == true
        if (ok) {
            permissionDenied = false
            step = SetupStep.SCAN
        } else {
            permissionDenied = true
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = "Hisaab Kitaab Reader",
            fontSize = 26.sp,
            fontWeight = FontWeight.Bold,
            color = Color(0xFF0F766E),
            modifier = Modifier.combinedClickable(
                onClick = {},
                onLongClick = { step = SetupStep.WELCOME }
            )
        )

        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFE6F4F1))) {
            Text(
                text = "Only amount, payee, date and reference of payments are shared. Message text is never sent.",
                fontSize = 18.sp,
                color = Color(0xFF134E4A),
                modifier = Modifier.padding(14.dp)
            )
        }

        when (step) {
            SetupStep.WELCOME -> {
                Text(
                    text = "This app reads your bank payment SMS on this phone so you can ask about your payments on WhatsApp.",
                    fontSize = 20.sp,
                    color = Color(0xFF1B241B)
                )
                Button(
                    onClick = { step = SetupStep.BACKEND },
                    modifier = Modifier.fillMaxWidth().height(54.dp)
                ) {
                    Text("Start Setup", fontSize = 18.sp)
                }
            }

            SetupStep.BACKEND -> {
                Text("Step 1: Family Setup", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("Server URL", fontSize = 18.sp) },
                    placeholder = { Text("https://your-server.up.railway.app") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = pairingCode,
                    onValueChange = { pairingCode = it },
                    label = { Text("Pairing Code (send \"pair\" on WhatsApp)", fontSize = 18.sp) },
                    placeholder = { Text("HK-XXXXXX") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = whatsappNumber,
                    onValueChange = { whatsappNumber = it.filter { ch -> ch.isDigit() } },
                    label = { Text("Parent WhatsApp Number (digits + country code)", fontSize = 18.sp) },
                    placeholder = { Text("919876543210") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                validationError?.let {
                    Text(it, fontSize = 18.sp, color = Color(0xFFB91C1C))
                }
                Button(
                    onClick = {
                        val url = serverUrl.trim().trimEnd('/')
                        val digits = whatsappNumber.filter { it.isDigit() }
                        when {
                            url.isEmpty() -> validationError = "Please enter the server URL."
                            BuildConfig.REQUIRE_HTTPS && !url.startsWith("https://") ->
                                validationError = "Release build requires an https:// URL."
                            !url.startsWith("http://") && !url.startsWith("https://") ->
                                validationError = "URL must start with http:// or https://"
                            pairingCode.trim().isEmpty() ->
                                validationError = "Please enter the pairing code."
                            digits.length < 8 ->
                                validationError = "Enter WhatsApp number with country code (e.g. 919876543210)."
                            else -> {
                                validationError = null
                                prefs.serverUrl = url
                                prefs.pairingCode = pairingCode
                                prefs.whatsappNumber = digits
                                step = SetupStep.PERMISSIONS
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(54.dp)
                ) {
                    Text("Save & Continue", fontSize = 18.sp)
                }
            }

            SetupStep.PERMISSIONS -> {
                Text("Step 2: SMS Permission", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    text = "Only bank and payment messages are read.",
                    fontSize = 20.sp,
                    color = Color(0xFF1B241B)
                )
                if (permissionDenied) {
                    Text(
                        text = "SMS permission was denied. Please grant permission so payment alerts can be read.",
                        fontSize = 18.sp,
                        color = Color(0xFFB91C1C)
                    )
                }
                Button(
                    onClick = {
                        val hasRead = ContextCompat.checkSelfPermission(
                            context,
                            Manifest.permission.READ_SMS
                        ) == PackageManager.PERMISSION_GRANTED
                        val hasRecv = ContextCompat.checkSelfPermission(
                            context,
                            Manifest.permission.RECEIVE_SMS
                        ) == PackageManager.PERMISSION_GRANTED
                        if (hasRead && hasRecv) {
                            step = SetupStep.SCAN
                        } else {
                            permissionLauncher.launch(
                                arrayOf(
                                    Manifest.permission.READ_SMS,
                                    Manifest.permission.RECEIVE_SMS
                                )
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(54.dp)
                ) {
                    Text("Allow SMS Access", fontSize = 18.sp)
                }
            }

            SetupStep.SCAN -> {
                Text("Step 3: Scan Last 90 Days", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                LaunchedEffect(Unit) {
                    scanning = true
                    val res = InboxScanner.scanLast90Days(context)
                    foundCount = res.foundCount
                    unreadableCount = prefs.unreadableCount
                    scanning = false
                }
                if (scanning) {
                    CircularProgressIndicator()
                    Text("Checking bank SMS on this phone...", fontSize = 19.sp)
                } else {
                    Text(
                        text = "Found $foundCount payments",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF0F766E)
                    )
                    Button(
                        onClick = {
                            prefs.setupComplete = true
                            step = SetupStep.DONE
                        },
                        modifier = Modifier.fillMaxWidth().height(54.dp)
                    ) {
                        Text("Finish", fontSize = 18.sp)
                    }
                }
            }

            SetupStep.DONE -> {
                Text("Status", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                StatusRow("Pairing", if (prefs.isPaired()) "Paired OK" else "Not Paired")
                StatusRow("Payments sent", sentCount.toString())
                StatusRow("Payments waiting", waitingCount.toString())
                StatusRow("Messages that couldn't be read", unreadableCount.toString())

                Spacer(modifier = Modifier.height(6.dp))
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            val ok = withContext(Dispatchers.IO) {
                                UploadWorker.uploadAllPending(context)
                            }
                            if (!ok) UploadWorker.enqueue(context)
                            unreadableCount = prefs.unreadableCount
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(50.dp)
                ) {
                    Text("Retry Pending Now", fontSize = 18.sp)
                }
                Text(
                    text = "You can close this app now. Long-press the title above to re-run setup.",
                    fontSize = 16.sp,
                    color = Color(0xFF4B5563)
                )
            }
        }
    }
}

@Composable
private fun StatusRow(label: String, value: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(label, fontSize = 16.sp, color = Color(0xFF4B5563))
            Text(value, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Color(0xFF111827))
        }
    }
}
