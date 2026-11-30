package com.hisaabkitaab.reader.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hisaabkitaab.reader.R
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.net.HisaabApiClient
import com.hisaabkitaab.reader.net.LedgerPayment
import com.hisaabkitaab.reader.ui.theme.HisaabColors
import com.hisaabkitaab.reader.ui.theme.HisaabDimens
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

private enum class LedgerFilter {
    TODAY,
    WEEK,
    MONTH,
    ALL
}

private fun formatInr(amount: Int): String {
    val fmt = NumberFormat.getIntegerInstance(Locale("en", "IN"))
    return "₹${fmt.format(amount)}"
}

@Composable
fun LedgerScreen(
    prefs: SecurePrefs,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var filter by remember { mutableStateOf(LedgerFilter.MONTH) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var payments by remember { mutableStateOf<List<LedgerPayment>>(emptyList()) }
    var selected by remember { mutableStateOf<LedgerPayment?>(null) }
    var editing by remember { mutableStateOf<LedgerPayment?>(null) }
    var deleting by remember { mutableStateOf<LedgerPayment?>(null) }
    var refreshTick by remember { mutableStateOf(0) }

    fun dateRangeFor(f: LedgerFilter): Pair<String?, String?> {
        val today = LocalDate.now()
        return when (f) {
            LedgerFilter.TODAY -> today.toString() to today.toString()
            LedgerFilter.WEEK -> today.minusDays(7).toString() to today.toString()
            LedgerFilter.MONTH -> today.withDayOfMonth(1).toString() to today.toString()
            LedgerFilter.ALL -> null to null
        }
    }

    LaunchedEffect(filter, refreshTick) {
        loading = true
        error = null
        val (from, to) = dateRangeFor(filter)
        val res = withContext(Dispatchers.IO) {
            HisaabApiClient.getPayments(prefs.serverUrl, prefs.pairingCode, from, to)
        }
        loading = false
        res.onSuccess { list ->
            payments = list
        }.onFailure {
            error = context.getString(R.string.err_request_failed)
        }
    }

    // Detail screen if a card is tapped
    val detail = selected
    if (detail != null) {
        Column(
            modifier = modifier
                .fillMaxSize()
                .background(HisaabColors.Background)
                .padding(HisaabDimens.ScreenPadding),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            OutlinedButton(
                onClick = { selected = null },
                modifier = Modifier.height(HisaabDimens.MinTapTarget)
            ) {
                Text("← ${stringResource(R.string.back)}", fontSize = 18.sp)
            }

            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = HisaabColors.Surface),
                border = BorderStroke(1.dp, HisaabColors.Border)
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(detail.payee, style = MaterialTheme.typography.headlineMedium)
                    Text(
                        formatInr(detail.amount),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        color = HisaabColors.Accent
                    )
                    Text("${detail.date} • ${detail.method.uppercase()}", style = MaterialTheme.typography.bodyLarge)
                    val sourceLabel = when (detail.source) {
                        "sms" -> stringResource(R.string.source_sms)
                        "whatsapp" -> stringResource(R.string.source_whatsapp)
                        else -> stringResource(R.string.source_app)
                    }
                    Text(sourceLabel, style = MaterialTheme.typography.bodyMedium)
                }
            }

            Button(
                onClick = { editing = detail },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(HisaabDimens.MinTapTarget)
            ) {
                Text(stringResource(R.string.edit_payment), fontSize = 20.sp)
            }

            Button(
                onClick = { deleting = detail },
                colors = ButtonDefaults.buttonColors(containerColor = HisaabColors.Destructive),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(HisaabDimens.MinTapTarget)
            ) {
                Text(stringResource(R.string.delete_payment), fontSize = 20.sp)
            }
        }
    } else {
        Column(
            modifier = modifier
                .fillMaxSize()
                .background(HisaabColors.Background)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(stringResource(R.string.ledger_title), style = MaterialTheme.typography.headlineMedium)

            val total = payments.sumOf { it.amount }
            Surface(
                color = HisaabColors.AccentSoft,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = stringResource(R.string.ledger_month_total, formatInr(total)),
                    style = MaterialTheme.typography.titleLarge,
                    color = HisaabColors.AccentText,
                    modifier = Modifier.padding(16.dp)
                )
            }

            // Filter chips row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                val filterChips = listOf(
                    LedgerFilter.TODAY to stringResource(R.string.filter_today),
                    LedgerFilter.WEEK to stringResource(R.string.filter_week),
                    LedgerFilter.MONTH to stringResource(R.string.filter_month),
                    LedgerFilter.ALL to stringResource(R.string.filter_all)
                )
                filterChips.forEach { (f, label) ->
                    val active = filter == f
                    OutlinedButton(
                        onClick = { filter = f },
                        modifier = Modifier.height(HisaabDimens.MinTapTarget),
                        border = BorderStroke(1.dp, if (active) HisaabColors.Accent else HisaabColors.Border),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = if (active) HisaabColors.AccentSoft else HisaabColors.Surface
                        )
                    ) {
                        Text(label, fontSize = 18.sp, color = HisaabColors.TextPrimary)
                    }
                }
            }

            if (loading) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = HisaabColors.Accent)
                }
            } else if (error != null) {
                Column(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(error!!, style = MaterialTheme.typography.bodyLarge, color = HisaabColors.Destructive)
                    Button(
                        onClick = { refreshTick++ },
                        modifier = Modifier.height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.retry), fontSize = 18.sp)
                    }
                }
            } else if (payments.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(stringResource(R.string.ledger_empty), style = MaterialTheme.typography.bodyLarge)
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                withContext(Dispatchers.IO) {
                                    HisaabApiClient.simulateText(
                                        prefs.serverUrl,
                                        prefs.pairingCode,
                                        "I paid Sunita 700 rupees today",
                                        "en",
                                        false
                                    )
                                    HisaabApiClient.simulateText(
                                        prefs.serverUrl,
                                        prefs.pairingCode,
                                        "yes",
                                        "en",
                                        false
                                    )
                                }
                                refreshTick++
                            }
                        },
                        modifier = Modifier.height(HisaabDimens.MinTapTarget)
                    ) {
                        Text(stringResource(R.string.load_demo_data), fontSize = 18.sp)
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(payments, key = { it.id }) { p ->
                        Card(
                            onClick = { selected = p },
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(containerColor = HisaabColors.Surface),
                            border = BorderStroke(1.dp, HisaabColors.Border)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        p.payee,
                                        style = MaterialTheme.typography.titleLarge,
                                        color = HisaabColors.TextPrimary
                                    )
                                    val sourceText = when (p.source) {
                                        "sms" -> stringResource(R.string.source_sms)
                                        "whatsapp" -> stringResource(R.string.source_whatsapp)
                                        else -> stringResource(R.string.source_app)
                                    }
                                    Text(
                                        "${p.date} • $sourceText",
                                        style = MaterialTheme.typography.bodyMedium
                                    )
                                }
                                Text(
                                    formatInr(p.amount),
                                    fontSize = 22.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = HisaabColors.Accent
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    // Edit dialog
    editing?.let { target ->
        var amtText by remember(target.id) { mutableStateOf(target.amount.toString()) }
        var payeeText by remember(target.id) { mutableStateOf(target.payee) }
        var dateText by remember(target.id) { mutableStateOf(target.date) }

        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text(stringResource(R.string.edit_payment), style = MaterialTheme.typography.titleLarge) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = amtText,
                        onValueChange = { amtText = it },
                        label = { Text(stringResource(R.string.amount_label)) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = payeeText,
                        onValueChange = { payeeText = it },
                        label = { Text(stringResource(R.string.payee_label)) },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = dateText,
                        onValueChange = { dateText = it },
                        label = { Text(stringResource(R.string.date_label)) },
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = amtText.trim().toIntOrNull() ?: target.amount
                        val payee = payeeText.trim().ifBlank { target.payee }
                        val date = dateText.trim().ifBlank { target.date }
                        editing = null
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                HisaabApiClient.updatePayment(
                                    prefs.serverUrl,
                                    prefs.pairingCode,
                                    target.id,
                                    amt,
                                    payee,
                                    date
                                )
                            }
                            res.onSuccess { updated ->
                                selected = updated
                                refreshTick++
                            }
                        }
                    },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.save), fontSize = 18.sp)
                }
            },
            dismissButton = {
                OutlinedButton(
                    onClick = { editing = null },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.cancel), fontSize = 18.sp)
                }
            }
        )
    }

    // Delete confirmation dialog
    deleting?.let { target ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text(stringResource(R.string.delete_confirm_title), style = MaterialTheme.typography.titleLarge) },
            text = {
                Text(
                    stringResource(R.string.delete_confirm_msg, formatInr(target.amount), target.payee),
                    style = MaterialTheme.typography.bodyLarge
                )
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = HisaabColors.Destructive),
                    onClick = {
                        deleting = null
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                HisaabApiClient.deletePayment(
                                    prefs.serverUrl,
                                    prefs.pairingCode,
                                    target.id
                                )
                            }
                            res.onSuccess {
                                selected = null
                                refreshTick++
                            }
                        }
                    },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.delete_payment), fontSize = 18.sp)
                }
            },
            dismissButton = {
                OutlinedButton(
                    onClick = { deleting = null },
                    modifier = Modifier.height(HisaabDimens.MinTapTarget)
                ) {
                    Text(stringResource(R.string.cancel), fontSize = 18.sp)
                }
            }
        )
    }
}
