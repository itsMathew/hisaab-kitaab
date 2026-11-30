import { config } from '../config';
import {
  checkPayment,
  clearPendingAction,
  clearPendingCash,
  deletePaymentById,
  findMatchingPayees,
  generateUserPairingCode,
  getBreakdown,
  getDb,
  getPendingAction,
  getPendingCash,
  getTotalSpent,
  getUserState,
  incrementSttFailures,
  insertPayment,
  listDistinctPayees,
  resetSttFailures,
  setPendingAction,
  setPendingCash,
  setUserLanguage,
  SqliteDb,
  updatePaymentAmount,
  updateUserContext,
} from '../db';
import { getTemplates } from '../i18n/templates';
import { Language } from '../i18n/types';
import { formatIsoDate, parseUserMessage, parseWithRules } from '../nlu';
import { defaultSttRouter, SttRouter } from '../stt';
import { SttError, SttProviderName } from '../stt/types';

export interface IncomingTextRequest {
  userId: string;
  text: string;
  preferredLanguage?: Language;
  detectedLanguageHint?: Language;
  db?: SqliteDb;
}

export interface IncomingAudioRequest {
  userId: string;
  audioBuffer: Buffer;
  mimeType: string;
  filename?: string;
  preferredLanguage?: Language;
  sttRouter?: SttRouter;
  db?: SqliteDb;
}

export interface PendingSummary {
  type: 'log' | 'edit' | 'delete';
  summary: string;
}

export interface BotReply {
  reply: string;
  language: Language;
  extraMessages?: string[];
  transcript?: string;
  sttProvider?: SttProviderName;
  detectedLanguage?: Language;
  pending?: PendingSummary | null;
}

function getPendingSummary(db: SqliteDb, userId: string): PendingSummary | null {
  const action = getPendingAction(db, userId);
  if (action) {
    return {
      type: action.action_type,
      summary:
        action.action_type === 'edit'
          ? `${action.payee}: ₹${action.old_amount} → ₹${action.new_amount ?? action.old_amount}`
          : `Delete ₹${action.old_amount} to ${action.payee}`,
    };
  }
  const cash = getPendingCash(db, userId);
  if (cash) {
    return {
      type: 'log',
      summary: `₹${cash.amount} to ${cash.payee} (${cash.date})`,
    };
  }
  return null;
}

const VOICE_NOT_CONFIGURED_REPLIES: Record<Language, string> = {
  en: "Voice isn't set up yet, please send text.",
  hi: 'आवाज़ की सुविधा अभी चालू नहीं है, कृपया लिखकर भेजें।',
  mr: 'आवाजाची सुविधा अजून सुरू नाही, कृपया टाइप करून पाठवा.',
  ml: 'വോയ്സ് സൗകര്യം ഇതുവരെ സജ്ജമാക്കിയിട്ടില്ല, ദയവായി ടെക്സ്റ്റ് അയക്കൂ.',
};

const AUDIO_TOO_LONG_REPLIES: Record<Language, string> = {
  en: 'That voice note is too long. Please send a shorter message (under 30 seconds).',
  hi: 'यह वॉइस नोट बहुत लंबा है। कृपया 30 सेकंड से छोटा संदेश भेजें।',
  mr: 'हा व्हॉइस मेसेज खूप मोठा आहे. कृपया 30 सेकंदांपेक्षा छोटा संदेश पाठवा.',
  ml: 'ഈ വോയ്സ് സന്ദേശം വളരെ വലുതാണ്. ദയവായി 30 സെക്കൻഡിൽ താഴെയുള്ള ചെറിയ സന്ദേശം അയക്കൂ.',
};

const STT_FAILED_REPLIES: Record<Language, string> = {
  en: "I couldn't hear that clearly. Please repeat or send a text message.",
  hi: 'मुझे ठीक से सुनाई नहीं दिया। कृपया फिर से बोलें या लिखकर भेजें।',
  mr: 'मला नीट ऐकू आले नाही. कृपया पुन्हा बोला किंवा टाइप करून पाठवा.',
  ml: 'എനിക്ക് വ്യക്തമായി കേൾക്കാൻ കഴിഞ്ഞില്ല. ദയവായി വീണ്ടും പറയൂ അല്ലെങ്കിൽ ടെക്സ്റ്റ് അയക്കൂ.',
};

function resolveReplyLanguage(
  detectedScript: Language | null,
  savedLang: Language,
  explicitFallback?: Language,
  detectedHint?: Language
): Language {
  if (detectedScript === 'ml') {
    return 'ml';
  }
  if (detectedScript === 'hi') {
    return savedLang === 'mr' ? 'mr' : 'hi';
  }
  if (detectedScript === 'en') {
    return 'en';
  }
  return detectedHint ?? explicitFallback ?? savedLang;
}

/**
 * Shared text-message entrypoint used by both the web simulator and WhatsApp webhook.
 */
export async function handleIncomingTextMessage(
  input: IncomingTextRequest
): Promise<BotReply> {
  const db = input.db ?? getDb();
  const result = await processIncomingTextMessage(input, db);
  return {
    ...result,
    pending: getPendingSummary(db, input.userId),
  };
}

async function processIncomingTextMessage(
  input: IncomingTextRequest,
  db: SqliteDb
): Promise<BotReply> {
  const userState = getUserState(db, input.userId);
  const trimmed = input.text.trim();

  if (!trimmed) {
    const lang = input.preferredLanguage ?? userState.preferred_language;
    return {
      reply: getTemplates(lang).emptyInput(),
      language: lang,
    };
  }

  const knownPayees = listDistinctPayees(db, input.userId);
  let parsed = await parseUserMessage(trimmed, new Date(), {
    lastPayee: userState.last_payee,
    lastDateFrom: userState.last_date_from,
    lastDateTo: userState.last_date_to,
    knownPayees,
  });

  // If the user replied with an exact payee name from their ledger (e.g. "Sunita Devi" after disambiguation)
  const exactLedgerMatch = knownPayees.find(
    (p) => p.toLowerCase() === trimmed.toLowerCase()
  );
  if (exactLedgerMatch && (parsed.intent === 'unknown' || parsed.intent === 'check_payment')) {
    parsed = {
      ...parsed,
      intent: 'check_payment',
      payee: exactLedgerMatch,
      isOpenEndedPayee: false,
      isFollowUp: false,
    };
  }

  // Guard: greetings & pairing commands must work deterministically
  const ruleCheck = parseWithRules(trimmed);
  if (ruleCheck.intent === 'greeting' || ruleCheck.intent === 'pair_device') {
    parsed = ruleCheck;
  }

  // Language switch command
  if (parsed.intent === 'change_language' && parsed.targetLanguage) {
    setUserLanguage(db, input.userId, parsed.targetLanguage);
    resetSttFailures(db, input.userId);
    const tpl = getTemplates(parsed.targetLanguage);
    return {
      reply: tpl.languageChanged(parsed.targetLanguage),
      language: parsed.targetLanguage,
    };
  }

  const lang = resolveReplyLanguage(
    parsed.detectedScriptLanguage,
    userState.preferred_language,
    input.preferredLanguage,
    input.detectedLanguageHint
  );
  const tpl = getTemplates(lang);

  if (parsed.intent === 'greeting') {
    resetSttFailures(db, input.userId);
    return {
      reply: tpl.greeting(),
      language: lang,
    };
  }

  // Pending edit/delete confirmation flow
  const pendingAction = getPendingAction(db, input.userId);
  if (pendingAction) {
    if (parsed.intent === 'confirm_yes') {
      clearPendingAction(db, input.userId);
      resetSttFailures(db, input.userId);
      if (pendingAction.action_type === 'edit' && pendingAction.new_amount !== null) {
        updatePaymentAmount(
          db,
          input.userId,
          pendingAction.payment_id,
          pendingAction.new_amount
        );
        return {
          reply: tpl.editSaved(
            pendingAction.old_amount,
            pendingAction.new_amount,
            pendingAction.payee
          ),
          language: lang,
        };
      }
      deletePaymentById(db, input.userId, pendingAction.payment_id);
      return {
        reply: tpl.deleteSaved(pendingAction.old_amount, pendingAction.payee),
        language: lang,
      };
    }
    if (parsed.intent === 'confirm_no') {
      clearPendingAction(db, input.userId);
      resetSttFailures(db, input.userId);
      return {
        reply: tpl.actionDiscarded(),
        language: lang,
      };
    }
  }

  if (parsed.intent === 'pair_device') {
    if (input.userId === 'simulator-user') {
      return {
        reply:
          lang === 'en'
            ? 'Phone pairing is only available on WhatsApp. Please send "pair" to the WhatsApp bot.'
            : 'फ़ोन पेयरिंग केवल WhatsApp पर उपलब्ध है। कृपया WhatsApp बॉट को "pair" भेजें।',
        language: lang,
      };
    }
    const code = generateUserPairingCode(db, input.userId);
    const pairUrl = `${config.publicUrl.replace(/\/+$/, '')}/pair?code=${encodeURIComponent(code)}`;
    resetSttFailures(db, input.userId);
    return {
      reply: tpl.pairingCodeGenerated(code, pairUrl),
      extraMessages: [code],
      language: lang,
    };
  }

  // Pending cash confirmation flow
  const pending = getPendingCash(db, input.userId);
  if (pending) {
    if (parsed.intent === 'confirm_yes') {
      insertPayment(db, {
        userId: input.userId,
        amount: pending.amount,
        payee: pending.payee,
        method: 'cash',
        date: pending.date,
        source: 'voice',
        confirmed: 1,
      });
      clearPendingCash(db, input.userId);
      resetSttFailures(db, input.userId);
      return {
        reply: tpl.cashSaved(pending.amount, pending.payee),
        language: lang,
      };
    }
    if (parsed.intent === 'confirm_no') {
      clearPendingCash(db, input.userId);
      resetSttFailures(db, input.userId);
      return {
        reply: tpl.cashDiscarded(),
        language: lang,
      };
    }
  }

  if (parsed.intent === 'edit_payment') {
    let payee = parsed.payee ?? null;
    if (payee) {
      const matches = findMatchingPayees(db, payee, input.userId);
      if (matches.length > 1) {
        resetSttFailures(db, input.userId);
        return {
          reply: tpl.multiplePayees(matches),
          language: lang,
        };
      }
      if (matches.length === 1) {
        payee = matches[0];
      }
    }

    if (parsed.amount === null) {
      return {
        reply: tpl.unclearInput(),
        language: lang,
      };
    }

    const rows = checkPayment(db, {
      userId: input.userId,
      payee: payee ?? undefined,
      amount: parsed.oldAmount ?? undefined,
      dateFrom: parsed.dateRange?.from,
      dateTo: parsed.dateRange?.to,
    });

    if (rows.length === 0) {
      return {
        reply: tpl.paymentNotFound(payee, parsed.oldAmount ?? null, parsed.dateRange?.label),
        language: lang,
      };
    }

    const target = rows[0];
    setPendingAction(db, input.userId, {
      actionType: 'edit',
      paymentId: target.id,
      oldAmount: target.amount,
      newAmount: parsed.amount,
      payee: target.payee,
      date: target.date,
    });
    resetSttFailures(db, input.userId);
    return {
      reply: tpl.editConfirmPrompt(target.amount, parsed.amount, target.payee, target.date),
      language: lang,
    };
  }

  if (parsed.intent === 'delete_payment') {
    let payee = parsed.payee ?? null;
    if (payee) {
      const matches = findMatchingPayees(db, payee, input.userId);
      if (matches.length > 1) {
        resetSttFailures(db, input.userId);
        return {
          reply: tpl.multiplePayees(matches),
          language: lang,
        };
      }
      if (matches.length === 1) {
        payee = matches[0];
      }
    }

    const rows = checkPayment(db, {
      userId: input.userId,
      payee: payee ?? undefined,
      amount: parsed.amount ?? undefined,
      dateFrom: parsed.dateRange?.from,
      dateTo: parsed.dateRange?.to,
    });

    if (rows.length === 0) {
      return {
        reply: tpl.paymentNotFound(payee, parsed.amount, parsed.dateRange?.label),
        language: lang,
      };
    }

    const target = rows[0];
    setPendingAction(db, input.userId, {
      actionType: 'delete',
      paymentId: target.id,
      oldAmount: target.amount,
      payee: target.payee,
      date: target.date,
    });
    resetSttFailures(db, input.userId);
    return {
      reply: tpl.deleteConfirmPrompt(target.amount, target.payee, target.date),
      language: lang,
    };
  }

  if (parsed.intent === 'log_cash') {
    if (parsed.amount !== null && parsed.payee !== null) {
      const date = parsed.dateRange?.from ?? formatIsoDate(new Date());
      const dateLabel = parsed.dateRange?.label ?? 'today';
      setPendingCash(db, input.userId, {
        amount: parsed.amount,
        payee: parsed.payee,
        date,
      });
      resetSttFailures(db, input.userId);
      return {
        reply: tpl.cashConfirmPrompt(parsed.amount, parsed.payee, dateLabel),
        language: lang,
      };
    }
  }

  if (
    parsed.intent === 'check_payment' ||
    parsed.intent === 'list_payments' ||
    parsed.intent === 'total_spent'
  ) {
    const isOpenEnded = Boolean(parsed.isOpenEndedPayee) || parsed.intent === 'list_payments';
    const isFollowUp = !isOpenEnded && parsed.isFollowUp === true;
    let payee = isOpenEnded ? null : (parsed.payee ?? (isFollowUp ? userState.last_payee : null));
    const dateFrom =
      parsed.dateRange?.from ?? (isFollowUp ? userState.last_date_from ?? undefined : undefined);
    const dateTo =
      parsed.dateRange?.to ?? (isFollowUp ? userState.last_date_to ?? undefined : undefined);

    if (payee) {
      const matches = findMatchingPayees(db, payee, input.userId);
      if (matches.length > 1) {
        updateUserContext(db, input.userId, {
          lastPayee: payee,
          lastDateFrom: dateFrom ?? null,
          lastDateTo: dateTo ?? null,
        });
        resetSttFailures(db, input.userId);
        return {
          reply: tpl.multiplePayees(matches),
          language: lang,
        };
      }
      if (matches.length === 1) {
        payee = matches[0];
      }
    }

    updateUserContext(db, input.userId, {
      lastPayee: payee ?? null,
      lastDateFrom: dateFrom ?? null,
      lastDateTo: dateTo ?? null,
    });
    resetSttFailures(db, input.userId);

    if (parsed.intent === 'list_payments') {
      const rows = checkPayment(db, {
        userId: input.userId,
        payee: payee ?? undefined,
        amount: parsed.amount ?? undefined,
        dateFrom,
        dateTo,
      });
      return {
        reply: tpl.listPaymentsReply(rows, parsed.dateRange?.label),
        language: lang,
      };
    }

    if (parsed.intent === 'check_payment') {
      const rows = checkPayment(db, {
        userId: input.userId,
        payee: payee ?? undefined,
        amount: parsed.amount ?? undefined,
        dateFrom,
        dateTo,
      });
      return {
        reply:
          rows.length > 0
            ? tpl.paymentFound(rows)
            : tpl.paymentNotFound(payee, parsed.amount, parsed.dateRange?.label),
        language: lang,
      };
    }

    const totalRes = getTotalSpent(db, {
      userId: input.userId,
      payee: payee ?? undefined,
      dateFrom,
      dateTo,
    });
    return {
      reply: tpl.totalSpent(totalRes.total, totalRes.count, payee, parsed.dateRange?.label),
      language: lang,
    };
  }

  if (parsed.intent === 'breakdown') {
    const dateFrom = parsed.dateRange?.from ?? userState.last_date_from ?? undefined;
    const dateTo = parsed.dateRange?.to ?? userState.last_date_to ?? undefined;
    updateUserContext(db, input.userId, {
      lastDateFrom: dateFrom ?? null,
      lastDateTo: dateTo ?? null,
    });
    resetSttFailures(db, input.userId);
    const result = getBreakdown(db, { userId: input.userId, dateFrom, dateTo });
    return {
      reply: tpl.breakdown(result.items, result.grandTotal, parsed.dateRange?.label),
      language: lang,
    };
  }

  // Unknown or out-of-context confirmation
  const failures = incrementSttFailures(db, input.userId);
  return {
    reply: failures >= 2 ? tpl.unclearSuggestText() : tpl.unclearInput(),
    language: lang,
  };
}

/**
 * Shared audio-message entrypoint used by both the web simulator and WhatsApp webhook.
 */
export async function handleIncomingAudioMessage(
  input: IncomingAudioRequest
): Promise<BotReply> {
  const db = input.db ?? getDb();
  const userState = getUserState(db, input.userId);
  const savedLang: Language = input.preferredLanguage ?? userState.preferred_language;
  const router = input.sttRouter ?? defaultSttRouter;

  try {
    const sttResult = await router.transcribe({
      audioBuffer: input.audioBuffer,
      mimeType: input.mimeType,
      filename: input.filename,
      savedLanguage: savedLang,
    });

    const textReply = await handleIncomingTextMessage({
      userId: input.userId,
      text: sttResult.transcript,
      preferredLanguage: input.preferredLanguage,
      detectedLanguageHint: sttResult.detectedLanguage,
      db,
    });

    return {
      ...textReply,
      transcript: sttResult.transcript,
      sttProvider: sttResult.provider,
      detectedLanguage: sttResult.detectedLanguage,
    };
  } catch (err) {
    if (err instanceof SttError) {
      if (err.code === 'NOT_CONFIGURED') {
        return {
          reply: VOICE_NOT_CONFIGURED_REPLIES[savedLang],
          language: savedLang,
        };
      }
      if (err.code === 'AUDIO_TOO_LONG') {
        return {
          reply: AUDIO_TOO_LONG_REPLIES[savedLang],
          language: savedLang,
        };
      }
    }

    const failures = incrementSttFailures(db, input.userId);
    const tpl = getTemplates(savedLang);
    return {
      reply: failures >= 2 ? tpl.unclearSuggestText() : STT_FAILED_REPLIES[savedLang],
      language: savedLang,
    };
  }
}
