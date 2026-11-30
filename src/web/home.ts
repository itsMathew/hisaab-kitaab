import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Express, Request, Response } from 'express';
import { config } from '../config';
import { renderDemoPage } from './demo';
import { renderLandingPage } from './landing';
import {
  deletePaymentById,
  findUserByPairingCode,
  generateUserPairingCode,
  getDb,
  insertPayment,
  listPayments,
  PaymentMethod,
  setUserLanguage,
  updatePaymentById,
} from '../db';
import { isSupportedLanguage, Language } from '../i18n/types';
import { parseBankSms } from '../nlu/smsParser';
import { defaultSarvamTts } from '../tts/sarvam';
import { handleIncomingAudioMessage, handleIncomingTextMessage } from '../whatsapp/handler';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractBearerToken(req: Request): string {
  const authHeader = req.header('authorization') ?? '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function requirePairingAuth(req: Request, res: Response): string | null {
  const token = extractBearerToken(req);
  const userId = token ? findUserByPairingCode(getDb(), token) : null;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  return userId;
}

function mapPaymentSource(source: string): 'sms' | 'whatsapp' | 'app' {
  if (source === 'sms') return 'sms';
  if (source === 'voice' || source === 'whatsapp') return 'whatsapp';
  return 'app';
}

export function registerWebRoutes(app: Express): void {
  app.get('/', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderLandingPage());
  });

  app.get('/demo', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderDemoPage());
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json({
      whatsappBotNumber: config.whatsappBotNumber,
    });
  });

  const serveApk = (_req: Request, res: Response) => {
    const externalUrl = process.env.APK_DOWNLOAD_URL?.trim();
    if (externalUrl) {
      res.redirect(302, externalUrl);
      return;
    }

    const candidates = [
      process.env.APK_PATH ? path.resolve(process.env.APK_PATH) : '',
      path.resolve(process.cwd(), 'public/hisaab-kitaab.apk'),
      path.resolve(process.cwd(), 'android/app/release/app-release.apk'),
    ].filter(Boolean);

    const apkPath = candidates.find((p) => fs.existsSync(p));
    if (!apkPath) {
      res.status(404).json({ error: 'APK file not found on server' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.download(apkPath, 'hisaab-kitaab.apk');
  };

  app.get('/download/hisaab-kitaab.apk', serveApk);
  app.get('/apk', serveApk);

  app.get('/pair', (req: Request, res: Response) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
    const safeCode = /^HK-[A-Z0-9]{4,12}$/.test(rawCode) ? rawCode : '';
    const deepLink = safeCode
      ? `hisaab://pair?code=${encodeURIComponent(safeCode)}`
      : 'hisaab://pair';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Link Hisaab Kitaab Reader</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f6f8f6; color: #1b241b; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: #fff; border: 1px solid #dce3dc; border-radius: 16px; padding: 28px; max-width: 420px; width: 100%; text-align: center; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
    h1 { color: #0f766e; margin: 0 0 10px 0; font-size: 1.5rem; }
    .code { font-size: 1.8rem; font-weight: 700; letter-spacing: 2px; background: #e6f4f1; color: #134e4a; padding: 12px 16px; border-radius: 10px; margin: 16px 0; user-select: all; }
    .btn { display: block; background: #0f766e; color: #fff; text-decoration: none; font-size: 1.15rem; font-weight: 600; padding: 14px 20px; border-radius: 10px; margin-top: 16px; }
    p { color: #4b5563; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Hisaab Kitaab Reader</h1>
    <p>Tap below to open the app and link your WhatsApp automatically.</p>
    ${safeCode ? `<div class="code">${escapeHtml(safeCode)}</div>` : ''}
    <a class="btn" href="${escapeHtml(deepLink)}">Open Hisaab Kitaab Reader</a>
    <p style="font-size:0.9rem;margin-top:16px;">If the app doesn't open automatically, copy the code above and paste it into the app.</p>
  </div>
  <script>
    setTimeout(function () { window.location.href = ${JSON.stringify(deepLink)}; }, 150);
  </script>
</body>
</html>`);
  });

  app.post('/api/pair/validate', (req: Request, res: Response) => {
    const body = req.body as { code?: unknown };
    const rawCode =
      typeof body?.code === 'string' && body.code.trim()
        ? body.code.trim()
        : extractBearerToken(req);
    const userId = rawCode ? findUserByPairingCode(getDb(), rawCode) : null;
    if (!userId) {
      res.status(401).json({ error: 'Invalid pairing code' });
      return;
    }
    res.json({ ok: true, userId });
  });

  app.post('/api/pair/quick', (req: Request, res: Response) => {
    const body = req.body as { language?: unknown; demo?: unknown };
    const db = getDb();
    const rawLang = typeof body?.language === 'string' ? body.language : 'hi';
    const lang: Language = isSupportedLanguage(rawLang) ? rawLang : 'hi';

    if (body?.demo === true) {
      setUserLanguage(db, 'simulator-user', lang);
      res.json({ ok: true, code: 'HK-DEMO01', userId: 'simulator-user' });
      return;
    }

    const userId = `app-${crypto.randomBytes(6).toString('hex')}`;
    setUserLanguage(db, userId, lang);
    const code = generateUserPairingCode(db, userId);
    res.json({ ok: true, code, userId });
  });

  app.post('/api/simulate', async (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    const body = req.body as {
      text?: unknown;
      language?: unknown;
      speak?: unknown;
    };
    const text = typeof body?.text === 'string' ? body.text : '';
    const rawLang = typeof body?.language === 'string' ? body.language : 'hi';
    const preferredLanguage: Language = isSupportedLanguage(rawLang) ? rawLang : 'hi';

    const result = await handleIncomingTextMessage({
      userId,
      text,
      preferredLanguage,
    });

    const shouldSpeak = body?.speak === true || (body?.speak === undefined && config.ttsMode === 'all');
    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    if (shouldSpeak && defaultSarvamTts.isConfigured()) {
      try {
        const synth = await defaultSarvamTts.synthesize({
          text: result.reply,
          language: result.language,
        });
        audioBase64 = synth.audioBase64;
        audioMimeType = synth.mimeType;
      } catch (err) {
        console.warn('[TTS] /api/simulate synthesis failed:', err instanceof Error ? err.message : err);
      }
    }

    res.json({ ...result, audioBase64, audioMimeType });
  });

  app.post('/api/simulate-audio', async (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      filename?: unknown;
      language?: unknown;
      speak?: unknown;
    };

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64 : '';
    if (!audioBase64) {
      res.status(400).json({ error: 'audioBase64 is required' });
      return;
    }

    const mimeType =
      typeof body?.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'audio/ogg';
    const filename =
      typeof body?.filename === 'string' && body.filename.trim()
        ? body.filename.trim()
        : 'voice.ogg';
    const rawLang = typeof body?.language === 'string' ? body.language : 'hi';
    const preferredLanguage: Language = isSupportedLanguage(rawLang) ? rawLang : 'hi';

    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const result = await handleIncomingAudioMessage({
      userId,
      audioBuffer,
      mimeType,
      filename,
      preferredLanguage,
    });

    const shouldSpeak =
      body?.speak === true || (body?.speak === undefined && config.ttsMode !== 'none');
    let replyAudioBase64: string | undefined;
    let audioMimeType: string | undefined;
    if (shouldSpeak && defaultSarvamTts.isConfigured()) {
      try {
        const synth = await defaultSarvamTts.synthesize({
          text: result.reply,
          language: result.language,
        });
        replyAudioBase64 = synth.audioBase64;
        audioMimeType = synth.mimeType;
      } catch (err) {
        console.warn(
          '[TTS] /api/simulate-audio synthesis failed:',
          err instanceof Error ? err.message : err
        );
      }
    }

    res.json({ ...result, audioBase64: replyAudioBase64, audioMimeType });
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    if (!defaultSarvamTts.isConfigured()) {
      res.status(503).json({ error: 'SARVAM_API_KEY is not configured' });
      return;
    }
    const body = req.body as { text?: unknown; language?: unknown };
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'text is required' });
      return;
    }
    const rawLang = typeof body?.language === 'string' ? body.language : 'hi';
    const language: Language = isSupportedLanguage(rawLang) ? rawLang : 'hi';

    try {
      const synth = await defaultSarvamTts.synthesize({ text, language });
      res.json({ audioBase64: synth.audioBase64, mimeType: synth.mimeType });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'TTS synthesis failed',
      });
    }
  });

  app.get('/api/payments', (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from.trim())
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to.trim())
        ? req.query.to.trim()
        : undefined;

    const payments = listPayments(getDb(), 200, userId, from, to).map((p) => ({
      ...p,
      source: mapPaymentSource(p.source),
    }));
    res.json({ count: payments.length, payments });
  });

  app.patch('/api/payments/:id', (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment id' });
      return;
    }

    const body = req.body as { amount?: unknown; payee?: unknown; date?: unknown };
    const updates: { amount?: number; payee?: string; date?: string } = {};
    if (typeof body?.amount === 'number' && Number.isFinite(body.amount) && body.amount > 0) {
      updates.amount = body.amount;
    }
    if (typeof body?.payee === 'string' && body.payee.trim()) {
      updates.payee = body.payee.trim();
    }
    if (typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())) {
      updates.date = body.date.trim();
    }

    const updated = updatePaymentById(getDb(), userId, paymentId, updates);
    if (!updated) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    res.json({
      payment: {
        ...updated,
        source: mapPaymentSource(updated.source),
      },
    });
  });

  app.delete('/api/payments/:id', (req: Request, res: Response) => {
    const userId = requirePairingAuth(req, res);
    if (!userId) return;

    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment id' });
      return;
    }

    const deleted = deletePaymentById(getDb(), userId, paymentId);
    if (!deleted) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    res.json({ ok: true, id: paymentId });
  });

  app.post('/api/sms', (req: Request, res: Response) => {
    const body = req.body as { text?: unknown; sms?: unknown; body?: unknown; userId?: unknown };
    const userId =
      typeof body?.userId === 'string' && body.userId.trim()
        ? body.userId.trim()
        : undefined;
    const rawText =
      typeof body?.text === 'string'
        ? body.text
        : typeof body?.sms === 'string'
          ? body.sms
          : typeof body?.body === 'string'
            ? body.body
            : '';

    if (!rawText.trim()) {
      res.status(400).json({ error: 'SMS text is required in "text" field' });
      return;
    }

    const parsed = parseBankSms(rawText);
    if (parsed.type === 'ignored') {
      res.json({ status: 'ignored', reason: parsed.reason });
      return;
    }

    const db = getDb();
    const result = insertPayment(db, {
      userId,
      amount: parsed.amount,
      payee: parsed.payee,
      method: parsed.method,
      date: parsed.date,
      source: 'sms',
      reference: parsed.reference,
      confirmed: 1,
    });

    if (result.duplicate) {
      res.json({
        status: 'duplicate',
        reference: parsed.reference,
        existingId: result.id,
      });
      return;
    }

    res.status(201).json({
      status: 'saved',
      id: result.id,
      payment: {
        amount: parsed.amount,
        payee: parsed.payee,
        method: parsed.method,
        date: parsed.date,
        reference: parsed.reference,
        last4: parsed.last4,
      },
    });
  });

  app.post('/api/transactions', (req: Request, res: Response) => {
    const authHeader = req.header('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const db = getDb();
    const targetUserId = token ? findUserByPairingCode(db, token) : null;
    if (!targetUserId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const body = req.body as { payments?: unknown };
    if (!Array.isArray(body?.payments)) {
      res.status(400).json({ error: 'payments must be an array' });
      return;
    }

    let inserted = 0;
    let skipped = 0;

    for (const item of body.payments) {
      if (!item || typeof item !== 'object') {
        skipped++;
        continue;
      }
      const p = item as {
        amount?: unknown;
        payee?: unknown;
        method?: unknown;
        reference?: unknown;
        accountLast4?: unknown;
        timestamp?: unknown;
      };

      const amount = typeof p.amount === 'number' && Number.isFinite(p.amount) ? p.amount : NaN;
      const payee = typeof p.payee === 'string' ? p.payee.trim() : '';
      const timestamp = typeof p.timestamp === 'string' ? p.timestamp.trim() : '';
      const dateMatch = timestamp.match(/^(\d{4}-\d{2}-\d{2})/);

      if (!(amount > 0) || !payee || !dateMatch) {
        skipped++;
        continue;
      }

      const rawMethod = typeof p.method === 'string' ? p.method.toLowerCase().trim() : 'bank';
      const method: PaymentMethod =
        rawMethod === 'upi' ? 'upi' : rawMethod === 'cash' ? 'cash' : 'bank';

      const explicitRef =
        typeof p.reference === 'string' && p.reference.trim() ? p.reference.trim() : null;
      const last4 =
        typeof p.accountLast4 === 'string' && p.accountLast4.trim()
          ? p.accountLast4.trim()
          : '';
      const minuteStamp = timestamp.slice(0, 16);
      const fallbackHash =
        'HASH-' +
        crypto
          .createHash('sha256')
          .update(`${Math.round(amount)}|${payee.toLowerCase()}|${minuteStamp}|${last4}`)
          .digest('hex')
          .slice(0, 16);

      const resInsert = insertPayment(db, {
        userId: targetUserId,
        amount,
        payee,
        method,
        date: dateMatch[1],
        source: 'sms',
        reference: explicitRef ?? fallbackHash,
        confirmed: 1,
      });

      if (resInsert.inserted) {
        inserted++;
      } else {
        skipped++;
      }
    }

    res.json({ inserted, skipped });
  });
}
