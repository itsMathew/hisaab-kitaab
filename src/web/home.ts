import crypto from 'node:crypto';
import { Express, Request, Response } from 'express';
import { config, getServiceStatuses } from '../config';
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
import { isSupportedLanguage, Language, SUPPORTED_LANGUAGES } from '../i18n/types';
import { parseBankSms } from '../nlu/smsParser';
import { defaultSttRouter } from '../stt';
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

function renderHomePage(): string {
  const statuses = getServiceStatuses();
  const activeStt = defaultSttRouter.getActiveProviderName();
  const sttConfigured = activeStt !== 'none';
  let payments: ReturnType<typeof listPayments> = [];
  try {
    payments = listPayments(getDb(), 50);
  } catch {
    payments = [];
  }

  const statusChips = statuses
    .map((s) => {
      const badgeClass = s.configured ? 'badge-ok' : 'badge-warn';
      return `<span class="status-chip" title="${escapeHtml(s.description)}"><strong>${escapeHtml(s.envKey)}:</strong> <span class="badge ${badgeClass}">${escapeHtml(s.statusText)}</span></span>`;
    })
    .join('\n');

  const ledgerRows = payments
    .map((p) => {
      const amountText = `₹${Math.round(p.amount).toLocaleString('en-IN')}`;
      return `
        <tr>
          <td><small>${escapeHtml(p.date)}</small></td>
          <td><strong>${escapeHtml(p.payee)}</strong></td>
          <td><span class="badge badge-neutral">${escapeHtml(p.method.toUpperCase())}</span></td>
          <td><strong>${escapeHtml(amountText)}</strong></td>
          <td><small>${escapeHtml(p.source)}</small></td>
        </tr>
      `;
    })
    .join('\n');

  const languageOptions = SUPPORTED_LANGUAGES.map(
    (l) => `<option value="${l.code}">${escapeHtml(l.label)}</option>`
  ).join('');

  const sttOverrideLabel = config.sttProvider ? ` (override: ${config.sttProvider})` : ' (auto)';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Hisaab Kitaab — WhatsApp Personal Accountant</title>
  <style>
    :root {
      --bg: #f6f8f6;
      --card: #ffffff;
      --border: #dce3dc;
      --text: #1b241b;
      --muted: #5a665a;
      --accent: #0f766e;
      --accent-hover: #0d5e58;
      --ok-bg: #dcfce7;
      --ok-fg: #166534;
      --warn-bg: #fef3c7;
      --warn-fg: #92400e;
      --user-bubble: #d9fdd3;
      --bot-bubble: #ffffff;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container {
      max-width: 1080px;
      margin: 0 auto;
      display: grid;
      gap: 20px;
    }
    header {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px 22px;
    }
    header h1 {
      margin: 0 0 6px 0;
      font-size: 1.6rem;
      color: var(--accent);
    }
    header p {
      margin: 0 0 10px 0;
      color: var(--muted);
    }
    .status-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      font-size: 0.82rem;
    }
    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #f9fbf9;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 3px 8px;
    }
    .grid {
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 20px;
    }
    @media (max-width: 860px) {
      .grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }
    .card h2 {
      margin: 0 0 12px 0;
      font-size: 1.15rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ledger-wrap {
      max-height: 410px;
      overflow-y: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9rem;
    }
    th, td {
      text-align: left;
      padding: 8px 6px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }
    th {
      position: sticky;
      top: 0;
      background: var(--card);
      font-size: 0.82rem;
      color: var(--muted);
      text-transform: uppercase;
    }
    small { color: var(--muted); }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-ok { background: var(--ok-bg); color: var(--ok-fg); }
    .badge-warn { background: var(--warn-bg); color: var(--warn-fg); }
    .badge-neutral { background: #eef3ee; color: var(--text); }
    .sim-controls {
      display: flex;
      gap: 10px;
      align-items: center;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    select, input[type="text"], button {
      font: inherit;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
    }
    button {
      background: var(--accent);
      color: #fff;
      border: none;
      cursor: pointer;
      font-weight: 600;
    }
    button:hover { background: var(--accent-hover); }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-secondary {
      background: #eef3ee;
      color: var(--text);
      border: 1px solid var(--border);
    }
    .btn-secondary:hover { background: #e1ebe1; }
    .chat-box {
      background: #efeae2;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      height: 300px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 12px;
    }
    .msg {
      max-width: 82%;
      padding: 8px 12px;
      border-radius: 10px;
      font-size: 0.95rem;
      white-space: pre-wrap;
      box-shadow: 0 1px 1px rgba(0,0,0,0.06);
    }
    .msg-user {
      align-self: flex-end;
      background: var(--user-bubble);
    }
    .msg-bot {
      align-self: flex-start;
      background: var(--bot-bubble);
    }
    .sim-form {
      display: flex;
      gap: 8px;
    }
    .sim-form input {
      flex: 1;
    }
    .voice-controls {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 10px;
      flex-wrap: wrap;
      padding: 10px;
      background: #f9fbf9;
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }
    .chip {
      background: #eef3ee;
      color: var(--text);
      border: 1px solid var(--border);
      padding: 4px 10px;
      font-size: 0.82rem;
      font-weight: 500;
    }
    .chip:hover {
      background: #e1ebe1;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>Hisaab Kitaab</h1>
      <p>
        Voice-first WhatsApp personal accountant for elderly users.
        Active STT: <span class="badge ${sttConfigured ? 'badge-ok' : 'badge-warn'}">${escapeHtml(activeStt)}</span>
        <small>${escapeHtml(sttOverrideLabel)}</small>
      </p>
      <div class="status-bar">
        ${statusChips}
      </div>
    </header>

    <div class="grid">
      <section class="card">
        <h2>
          <span>Payment Ledger (${payments.length})</span>
          <small><a href="/api/payments">JSON</a></small>
        </h2>
        <div class="ledger-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Payee</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              ${ledgerRows}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <h2>Chat Simulator</h2>
        <div class="sim-controls">
          <label for="langSelect"><strong>Language:</strong></label>
          <select id="langSelect">
            ${languageOptions}
          </select>
          <label for="ttsModeSelect" style="margin-left:10px;"><strong>Voice Replies:</strong></label>
          <select id="ttsModeSelect">
            <option value="voice_only"${config.ttsMode === 'voice_only' ? ' selected' : ''}>Voice notes only</option>
            <option value="all"${config.ttsMode === 'all' ? ' selected' : ''}>All responses</option>
            <option value="none"${config.ttsMode === 'none' ? ' selected' : ''}>None (text only)</option>
          </select>
        </div>

        <div id="chatBox" class="chat-box">
          <div class="msg msg-bot">Namaste! Ask me about your payments or log a cash expense.</div>
        </div>

        <form id="simForm" class="sim-form">
          <input id="msgInput" type="text" placeholder="Type a message (e.g. Did I pay Rahul 500?)" autocomplete="off" required />
          <button id="sendBtn" type="submit">Send</button>
        </form>

        <div class="voice-controls">
          <strong style="font-size:0.88rem;">Voice Note Test:</strong>
          ${
            sttConfigured
              ? `<button id="recordBtn" type="button" class="btn-secondary">Record Voice</button>
                 <label style="font-size:0.85rem;cursor:pointer;">
                   <input id="audioFileInput" type="file" accept="audio/*" style="display:none;" />
                   <span class="badge badge-ok" style="padding:6px 10px;">Upload Audio</span>
                 </label>
                 <small id="voiceStatus">Ready (${escapeHtml(activeStt)})</small>`
              : `<span class="badge badge-warn">key not set</span>
                 <small>Set SARVAM_API_KEY or WISPR_API_KEY to enable voice transcription.</small>`
          }
        </div>

        <div class="chips">
          <button type="button" class="chip" data-text="Did I pay Rahul 500?">Did I pay Rahul 500?</button>
          <button type="button" class="chip" data-text="Have I paid my electricity bill?">Electricity bill?</button>
          <button type="button" class="chip" data-text="I paid Sunita 700 rupees today">Paid Sunita 700 today</button>
          <button type="button" class="chip" data-text="I want to make a correction, I paid Sunita 500 not 700">Edit: Sunita 500 not 700</button>
          <button type="button" class="chip" data-text="Delete my last payment">Delete last payment</button>
          <button type="button" class="chip" data-text="I want to remove a payment">Remove a payment</button>
          <button type="button" class="chip" data-text="Who all did I send money to today?">Who all today?</button>
          <button type="button" class="chip" data-text="क्या मैंने राहुल को 500 दिए?">क्या मैंने राहुल को 500 दिए?</button>
        </div>
      </section>
    </div>
  </div>

  <script>
    const chatBox = document.getElementById('chatBox');
    const simForm = document.getElementById('simForm');
    const msgInput = document.getElementById('msgInput');
    const langSelect = document.getElementById('langSelect');
    const ttsModeSelect = document.getElementById('ttsModeSelect');
    const sendBtn = document.getElementById('sendBtn');
    const recordBtn = document.getElementById('recordBtn');
    const audioFileInput = document.getElementById('audioFileInput');
    const voiceStatus = document.getElementById('voiceStatus');

    const BCP47_MAP = { hi: 'hi-IN', en: 'en-IN', mr: 'mr-IN', ml: 'ml-IN' };

    function playReplyAudio(text, lang, audioBase64, audioMimeType) {
      if (audioBase64) {
        const audio = new Audio('data:' + (audioMimeType || 'audio/mpeg') + ';base64,' + audioBase64);
        audio.play().catch(() => {});
        return;
      }
      if ('speechSynthesis' in window && text) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = BCP47_MAP[lang] || 'hi-IN';
        window.speechSynthesis.speak(utter);
      }
    }

    function appendMessage(text, sender, speechInfo) {
      const div = document.createElement('div');
      div.className = 'msg ' + (sender === 'user' ? 'msg-user' : 'msg-bot');
      div.textContent = text;
      if (sender === 'bot' && speechInfo && speechInfo.shouldSpeak) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = ' 🔊';
        btn.title = 'Play voice reply';
        btn.style.cssText = 'background:transparent;color:inherit;border:none;padding:0 4px;cursor:pointer;font-size:0.95rem;';
        btn.addEventListener('click', () => {
          playReplyAudio(text, speechInfo.lang, speechInfo.audioBase64, speechInfo.audioMimeType);
        });
        div.appendChild(btn);
        playReplyAudio(text, speechInfo.lang, speechInfo.audioBase64, speechInfo.audioMimeType);
      }
      chatBox.appendChild(div);
      chatBox.scrollTop = chatBox.scrollHeight;
    }

    async function sendMessage(text) {
      if (!text.trim()) return;
      appendMessage(text, 'user');
      msgInput.value = '';
      sendBtn.disabled = true;

      const mode = ttsModeSelect ? ttsModeSelect.value : 'voice_only';
      const shouldSpeak = mode === 'all';

      try {
        const res = await fetch('/api/simulate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer HK-DEMO01'
          },
          body: JSON.stringify({
            text,
            language: langSelect.value,
            speak: shouldSpeak
          })
        });
        const data = await res.json();
        const replyText = data.reply || data.error || 'No response';
        appendMessage(replyText, 'bot', {
          shouldSpeak,
          lang: data.language || langSelect.value,
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType
        });
      } catch (err) {
        appendMessage('Error connecting to server.', 'bot');
      } finally {
        sendBtn.disabled = false;
        msgInput.focus();
      }
    }

    async function sendAudioBlob(blob, filename) {
      appendMessage('[Voice note: ' + filename + ']', 'user');
      if (voiceStatus) voiceStatus.textContent = 'Transcribing...';

      const mode = ttsModeSelect ? ttsModeSelect.value : 'voice_only';
      const shouldSpeak = mode !== 'none';

      try {
        const arrayBuf = await blob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const audioBase64 = btoa(binary);

        const res = await fetch('/api/simulate-audio', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer HK-DEMO01'
          },
          body: JSON.stringify({
            audioBase64,
            mimeType: blob.type || 'audio/ogg',
            filename,
            language: langSelect.value,
            speak: shouldSpeak
          })
        });
        const data = await res.json();
        if (data.transcript) {
          appendMessage('Transcript: "' + data.transcript + '"', 'user');
        }
        const replyText = data.reply || data.error || 'No response';
        appendMessage(replyText, 'bot', {
          shouldSpeak,
          lang: data.language || langSelect.value,
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType
        });
      } catch (err) {
        appendMessage('Error sending voice note.', 'bot');
      } finally {
        if (voiceStatus) voiceStatus.textContent = 'Ready';
      }
    }

    if (audioFileInput) {
      audioFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          sendAudioBlob(file, file.name);
          audioFileInput.value = '';
        }
      });
    }

    if (recordBtn) {
      let mediaRecorder = null;
      let chunks = [];
      recordBtn.addEventListener('click', async () => {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          mediaRecorder.stop();
          recordBtn.textContent = 'Record Voice';
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          mediaRecorder = new MediaRecorder(stream);
          chunks = [];
          mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
          };
          mediaRecorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            sendAudioBlob(blob, 'recorded-voice.webm');
          };
          mediaRecorder.start();
          recordBtn.textContent = 'Stop Recording';
          if (voiceStatus) voiceStatus.textContent = 'Recording...';
        } catch (err) {
          if (voiceStatus) voiceStatus.textContent = 'Microphone access denied';
        }
      });
    }

    simForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage(msgInput.value);
    });

    document.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        sendMessage(btn.getAttribute('data-text') || '');
      });
    });
  </script>
</body>
</html>`;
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
    res.send(renderHomePage());
  });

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
