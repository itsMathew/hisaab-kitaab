import { Express, Request, Response } from 'express';
import { config, getServiceStatuses } from '../config';
import { getDb, listPayments } from '../db';
import { isSupportedLanguage, Language, SUPPORTED_LANGUAGES } from '../i18n/types';
import { defaultSttRouter } from '../stt';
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
  let ledgerCount = 0;
  try {
    ledgerCount = listPayments(getDb(), 500).length;
  } catch {
    ledgerCount = 0;
  }

  const statusRows = statuses
    .map((s) => {
      const badgeClass = s.configured ? 'badge-ok' : 'badge-warn';
      return `
        <tr>
          <td><strong>${escapeHtml(s.name)}</strong><br><small>${escapeHtml(s.envKey)}</small></td>
          <td><span class="badge ${badgeClass}">${escapeHtml(s.statusText)}</span></td>
          <td><small>${escapeHtml(s.description)}</small></td>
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
      max-width: 960px;
      margin: 0 auto;
      display: grid;
      gap: 20px;
    }
    header {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px 24px;
    }
    header h1 {
      margin: 0 0 6px 0;
      font-size: 1.6rem;
      color: var(--accent);
    }
    header p {
      margin: 0;
      color: var(--muted);
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
    }
    @media (max-width: 820px) {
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
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.92rem;
    }
    th, td {
      text-align: left;
      padding: 8px 6px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    small { color: var(--muted); }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-ok { background: var(--ok-bg); color: var(--ok-fg); }
    .badge-warn { background: var(--warn-bg); color: var(--warn-fg); }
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
      <p>Voice-first WhatsApp personal accountant for elderly users. Status: <strong>Running</strong></p>
    </header>

    <div class="grid">
      <section class="card">
        <h2>Service Configuration</h2>
        <p style="margin-top:0;color:var(--muted);font-size:0.9rem;">
          Active STT provider:
          <span class="badge ${sttConfigured ? 'badge-ok' : 'badge-warn'}">${escapeHtml(activeStt)}</span>
          <small>${escapeHtml(sttOverrideLabel)}</small>
          &nbsp;|&nbsp; Ledger: <strong>${ledgerCount} payments</strong> (<a href="/api/payments">/api/payments</a>)
        </p>
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Status</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            ${statusRows}
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>Chat Simulator</h2>
        <div class="sim-controls">
          <label for="langSelect"><strong>Language:</strong></label>
          <select id="langSelect">
            ${languageOptions}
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
          <button type="button" class="chip" data-text="I gave Sunita 700 rupees cash today">Gave Sunita 700 cash</button>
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
    const sendBtn = document.getElementById('sendBtn');
    const recordBtn = document.getElementById('recordBtn');
    const audioFileInput = document.getElementById('audioFileInput');
    const voiceStatus = document.getElementById('voiceStatus');

    function appendMessage(text, sender) {
      const div = document.createElement('div');
      div.className = 'msg ' + (sender === 'user' ? 'msg-user' : 'msg-bot');
      div.textContent = text;
      chatBox.appendChild(div);
      chatBox.scrollTop = chatBox.scrollHeight;
    }

    async function sendMessage(text) {
      if (!text.trim()) return;
      appendMessage(text, 'user');
      msgInput.value = '';
      sendBtn.disabled = true;

      try {
        const res = await fetch('/api/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: 'simulator-user',
            text,
            language: langSelect.value
          })
        });
        const data = await res.json();
        appendMessage(data.reply || data.error || 'No response', 'bot');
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: 'simulator-user',
            audioBase64,
            mimeType: blob.type || 'audio/ogg',
            filename,
            language: langSelect.value
          })
        });
        const data = await res.json();
        if (data.transcript) {
          appendMessage('Transcript (' + (data.sttProvider || 'stt') + '): ' + data.transcript, 'bot');
        }
        appendMessage(data.reply || data.error || 'No response', 'bot');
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

export function registerWebRoutes(app: Express): void {
  app.get('/', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderHomePage());
  });

  app.post('/api/simulate', async (req: Request, res: Response) => {
    const body = req.body as { userId?: unknown; text?: unknown; language?: unknown };
    const text = typeof body?.text === 'string' ? body.text : '';
    const userId =
      typeof body?.userId === 'string' && body.userId.trim()
        ? body.userId.trim()
        : 'simulator-user';
    const rawLang = typeof body?.language === 'string' ? body.language : 'hi';
    const preferredLanguage: Language = isSupportedLanguage(rawLang) ? rawLang : 'hi';

    const result = await handleIncomingTextMessage({
      userId,
      text,
      preferredLanguage,
    });

    res.json(result);
  });

  app.post('/api/simulate-audio', async (req: Request, res: Response) => {
    const body = req.body as {
      userId?: unknown;
      audioBase64?: unknown;
      mimeType?: unknown;
      filename?: unknown;
      language?: unknown;
    };

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64 : '';
    if (!audioBase64) {
      res.status(400).json({ error: 'audioBase64 is required' });
      return;
    }

    const userId =
      typeof body?.userId === 'string' && body.userId.trim()
        ? body.userId.trim()
        : 'simulator-user';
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

    res.json(result);
  });

  app.get('/api/payments', (_req: Request, res: Response) => {
    const payments = listPayments(getDb(), 200);
    res.json({ count: payments.length, payments });
  });
}
