import { config } from '../config';
import { getDb, listPayments } from '../db';
import { SUPPORTED_LANGUAGES } from '../i18n/types';
import { defaultSttRouter } from '../stt';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderDemoPage(): string {
  const activeStt = defaultSttRouter.getActiveProviderName();
  const sttConfigured = activeStt !== 'none';
  let payments: ReturnType<typeof listPayments> = [];
  try {
    payments = listPayments(getDb(), 50);
  } catch {
    payments = [];
  }

  const ledgerRows = payments
    .map((p) => {
      const amountText = `₹${Math.round(p.amount).toLocaleString('en-IN')}`;
      return `
        <tr>
          <td><small>${escapeHtml(p.date)}</small></td>
          <td><strong>${escapeHtml(p.payee)}</strong></td>
          <td><span class="badge-neutral">${escapeHtml(p.method.toUpperCase())}</span></td>
          <td><strong>${escapeHtml(amountText)}</strong></td>
          <td><small>${escapeHtml(p.source)}</small></td>
        </tr>
      `;
    })
    .join('\n');

  const languageOptions = SUPPORTED_LANGUAGES.map(
    (l) => `<option value="${l.code}">${escapeHtml(l.label)}</option>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Hisaab Kitaab</title>
  <style>
    :root {
      --bg: #f4f6f4;
      --surface: #ffffff;
      --border: #dce3dc;
      --text: #111c18;
      --muted: #54656f;
      --wa-teal: #075e54;
      --wa-green: #00a884;
      --wa-green-hover: #008f70;
      --wa-bg: #efeae2;
      --wa-user: #d9fdd3;
      --wa-bot: #ffffff;
      --danger: #dc2626;
    }

    *, *::before, *::after { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      flex-direction: column;
    }

    /* Minimal Top Bar */
    .topbar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .topbar-link {
      color: var(--wa-teal);
      text-decoration: none;
      font-weight: 600;
      font-size: 0.92rem;
    }

    .topbar-link:hover { text-decoration: underline; }

    .ledger-toggle {
      background: var(--surface);
      color: var(--wa-teal);
      border: 1px solid var(--wa-teal);
      border-radius: 999px;
      padding: 8px 16px;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .ledger-toggle:hover {
      background: #e7f4f0;
    }

    /* Centered WhatsApp Simulator */
    .stage {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px 16px 28px;
    }

    .wa-shell {
      width: 100%;
      max-width: 520px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 12px 36px rgba(17, 28, 24, 0.08);
      display: flex;
      flex-direction: column;
    }

    .wa-header {
      background: var(--wa-teal);
      color: #fff;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .wa-profile {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .wa-avatar {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: #128c7e;
      display: grid;
      place-items: center;
      font-weight: 700;
      font-size: 0.95rem;
      flex-shrink: 0;
    }

    .wa-name {
      font-weight: 600;
      font-size: 1rem;
      line-height: 1.2;
    }

    .wa-sub {
      font-size: 0.76rem;
      opacity: 0.85;
    }

    .wa-settings {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .wa-settings select {
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 8px;
      padding: 4px 8px;
      font-size: 0.78rem;
      cursor: pointer;
    }

    .wa-settings select option {
      color: var(--text);
      background: #fff;
    }

    .chat-box {
      background: var(--wa-bg);
      padding: 16px;
      height: 380px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .msg {
      max-width: 82%;
      padding: 9px 13px;
      border-radius: 12px;
      font-size: 0.94rem;
      line-height: 1.42;
      word-wrap: break-word;
      box-shadow: 0 1px 1px rgba(0, 0, 0, 0.08);
    }

    .msg-user {
      align-self: flex-end;
      background: var(--wa-user);
      border-top-right-radius: 4px;
    }

    .msg-bot {
      align-self: flex-start;
      background: var(--wa-bot);
      border-top-left-radius: 4px;
    }

    /* WhatsApp Input Bar */
    .composer {
      background: #f0f2f5;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .composer input[type="text"] {
      flex: 1;
      border: none;
      background: #ffffff;
      border-radius: 24px;
      padding: 11px 16px;
      font-size: 0.95rem;
      color: var(--text);
      outline: none;
    }

    .composer input[type="text"]:focus {
      box-shadow: 0 0 0 2px rgba(0, 168, 132, 0.25);
    }

    .action-circle {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: none;
      background: var(--wa-green);
      color: #fff;
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.15s ease, transform 0.1s ease;
    }

    .action-circle:hover {
      background: var(--wa-green-hover);
    }

    .action-circle:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .action-circle.recording {
      background: var(--danger);
      animation: pulse 1.2s infinite;
    }

    @keyframes pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.06); }
    }

    /* Below input: Upload Audio + quick prompts */
    .below-bar {
      background: var(--surface);
      border-top: 1px solid var(--border);
      padding: 10px 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .upload-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .upload-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #e7f4f0;
      color: var(--wa-teal);
      border: 1px solid #bfe0d6;
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }

    .upload-btn:hover {
      background: #d6ede6;
    }

    .voice-status {
      font-size: 0.82rem;
      color: var(--muted);
    }

    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .chip {
      background: #f0f4f1;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 5px 10px;
      font-size: 0.78rem;
      font-weight: 500;
      cursor: pointer;
    }

    .chip:hover {
      background: #e1ebe4;
    }

    /* Slide-in Ledger Drawer on the Right */
    .drawer-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(17, 28, 24, 0.35);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.22s ease;
      z-index: 40;
    }

    .drawer-backdrop.open {
      opacity: 1;
      pointer-events: auto;
    }

    .ledger-drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      width: min(500px, 100vw);
      background: var(--surface);
      border-left: 1px solid var(--border);
      box-shadow: -8px 0 32px rgba(0, 0, 0, 0.14);
      transform: translateX(100%);
      transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
      z-index: 50;
      display: flex;
      flex-direction: column;
    }

    .ledger-drawer.open {
      transform: translateX(0);
    }

    .drawer-head {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .drawer-head h2 {
      margin: 0;
      font-size: 1.08rem;
      font-weight: 700;
    }

    .drawer-close {
      background: #f0f2f5;
      color: var(--text);
      border: none;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      font-size: 1.2rem;
      line-height: 1;
      cursor: pointer;
      display: grid;
      place-items: center;
    }

    .drawer-close:hover {
      background: #e2e6ea;
    }

    .ledger-wrap {
      flex: 1;
      overflow-y: auto;
      padding: 0 20px 20px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
    }

    th, td {
      text-align: left;
      padding: 10px 6px;
      border-bottom: 1px solid #eef2ee;
    }

    th {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      position: sticky;
      top: 0;
      background: var(--surface);
    }

    .badge-neutral {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 0.72rem;
      font-weight: 600;
      background: #eef2ee;
      color: #374151;
    }

    @media (max-width: 520px) {
      .chat-box { height: 340px; }
      .wa-settings select { max-width: 92px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .ledger-drawer, .drawer-backdrop { transition: none; }
      .action-circle.recording { animation: none; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-left">
      <a class="topbar-link" href="/">← Home</a>
      <button type="button" id="waNoticeBtn" class="topbar-link" style="background:none;border:none;padding:0;cursor:pointer;font:inherit;">WhatsApp Bot</button>
      <a class="topbar-link" href="/download/hisaab-kitaab.apk">Download APK</a>
    </div>
    <button id="viewLedgerBtn" type="button" class="ledger-toggle" aria-expanded="false" aria-controls="ledgerDrawer">
      View Ledger (<span id="ledgerCount">${payments.length}</span>)
    </button>
  </header>

  <main class="stage">
    <section class="wa-shell" aria-label="WhatsApp Simulator">
      <div class="wa-header">
        <div class="wa-profile">
          <div class="wa-avatar">HK</div>
          <div>
            <div class="wa-name">Hisaab Kitaab</div>
            <div class="wa-sub">${sttConfigured ? `Voice ready (${escapeHtml(activeStt)})` : 'Voice key not set · Text mode'}</div>
          </div>
        </div>
        <div class="wa-settings">
          <select id="langSelect" aria-label="Language">
            ${languageOptions}
          </select>
          <select id="ttsModeSelect" aria-label="Voice Replies">
            <option value="voice_only"${config.ttsMode === 'voice_only' ? ' selected' : ''}>Voice replies</option>
            <option value="all"${config.ttsMode === 'all' ? ' selected' : ''}>Speak all</option>
            <option value="none"${config.ttsMode === 'none' ? ' selected' : ''}>Text only</option>
          </select>
        </div>
      </div>

      <div id="chatBox" class="chat-box">
        <div class="msg msg-bot">Namaste! Ask me about your payments or log a cash expense.</div>
      </div>

      <form id="simForm" class="composer">
        <input id="msgInput" type="text" placeholder="Message" autocomplete="off" />
        <button id="primaryActionBtn" type="button" class="action-circle" aria-label="Record voice note" title="Record voice note">
          <svg id="micIcon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11z"/>
          </svg>
          <svg id="sendIcon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="display:none;">
            <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
          </svg>
          <svg id="stopIcon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="display:none;">
            <rect x="6" y="6" width="12" height="12" rx="2"/>
          </svg>
        </button>
      </form>

      <div class="below-bar">
        <div class="upload-row">
          <label class="upload-btn">
            <input id="audioFileInput" type="file" accept="audio/*" style="display:none;" />
            <span>Upload Audio</span>
          </label>
          <span id="voiceStatus" class="voice-status">${sttConfigured ? 'Ready for voice or text' : 'Key not set (text works)'}</span>
        </div>

        <div class="chips">
          <button type="button" class="chip" data-text="Did I pay Rahul 500?">Did I pay Rahul 500?</button>
          <button type="button" class="chip" data-text="Have I paid my electricity bill?">Electricity bill?</button>
          <button type="button" class="chip" data-text="I paid Sunita 700 rupees today">Paid Sunita 700 today</button>
          <button type="button" class="chip" data-text="Who all did I send money to today?">Who all today?</button>
          <button type="button" class="chip" data-text="क्या मैंने राहुल को 500 दिए?">क्या मैंने राहुल को 500 दिए?</button>
        </div>
      </div>
    </section>
  </main>

  <div id="drawerBackdrop" class="drawer-backdrop"></div>
  <aside id="ledgerDrawer" class="ledger-drawer" aria-hidden="true">
    <div class="drawer-head">
      <h2>Payment Ledger (<span id="drawerCount">${payments.length}</span>)</h2>
      <button id="closeLedgerBtn" type="button" class="drawer-close" aria-label="Close ledger">×</button>
    </div>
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
        <tbody id="ledgerBody">
          ${ledgerRows}
        </tbody>
      </table>
    </div>
  </aside>

  <script>
    const chatBox = document.getElementById('chatBox');
    const simForm = document.getElementById('simForm');
    const msgInput = document.getElementById('msgInput');
    const langSelect = document.getElementById('langSelect');
    const ttsModeSelect = document.getElementById('ttsModeSelect');
    const primaryActionBtn = document.getElementById('primaryActionBtn');
    const micIcon = document.getElementById('micIcon');
    const sendIcon = document.getElementById('sendIcon');
    const stopIcon = document.getElementById('stopIcon');
    const audioFileInput = document.getElementById('audioFileInput');
    const voiceStatus = document.getElementById('voiceStatus');

    const viewLedgerBtn = document.getElementById('viewLedgerBtn');
    const closeLedgerBtn = document.getElementById('closeLedgerBtn');
    const ledgerDrawer = document.getElementById('ledgerDrawer');
    const drawerBackdrop = document.getElementById('drawerBackdrop');
    const ledgerBody = document.getElementById('ledgerBody');
    const ledgerCount = document.getElementById('ledgerCount');
    const drawerCount = document.getElementById('drawerCount');

    const STT_CONFIGURED = ${sttConfigured ? 'true' : 'false'};
    const BCP47_MAP = { hi: 'hi-IN', en: 'en-IN', mr: 'mr-IN', ml: 'ml-IN' };
    let mediaRecorder = null;
    let recordedChunks = [];

    function syncActionButton() {
      const isRecording = mediaRecorder && mediaRecorder.state === 'recording';
      const hasText = msgInput.value.trim().length > 0;

      if (isRecording) {
        micIcon.style.display = 'none';
        sendIcon.style.display = 'none';
        stopIcon.style.display = 'block';
        primaryActionBtn.classList.add('recording');
        primaryActionBtn.type = 'button';
        primaryActionBtn.setAttribute('aria-label', 'Stop recording');
        primaryActionBtn.title = 'Stop recording';
      } else if (hasText) {
        micIcon.style.display = 'none';
        sendIcon.style.display = 'block';
        stopIcon.style.display = 'none';
        primaryActionBtn.classList.remove('recording');
        primaryActionBtn.type = 'submit';
        primaryActionBtn.setAttribute('aria-label', 'Send message');
        primaryActionBtn.title = 'Send message';
      } else {
        micIcon.style.display = 'block';
        sendIcon.style.display = 'none';
        stopIcon.style.display = 'none';
        primaryActionBtn.classList.remove('recording');
        primaryActionBtn.type = 'button';
        primaryActionBtn.setAttribute('aria-label', 'Record voice note');
        primaryActionBtn.title = 'Record voice note';
      }
    }

    msgInput.addEventListener('input', syncActionButton);
    syncActionButton();

    function openLedger() {
      ledgerDrawer.classList.add('open');
      drawerBackdrop.classList.add('open');
      ledgerDrawer.setAttribute('aria-hidden', 'false');
      viewLedgerBtn.setAttribute('aria-expanded', 'true');
      refreshLedger();
    }

    function closeLedger() {
      ledgerDrawer.classList.remove('open');
      drawerBackdrop.classList.remove('open');
      ledgerDrawer.setAttribute('aria-hidden', 'true');
      viewLedgerBtn.setAttribute('aria-expanded', 'false');
    }

    viewLedgerBtn.addEventListener('click', () => {
      if (ledgerDrawer.classList.contains('open')) {
        closeLedger();
      } else {
        openLedger();
      }
    });
    closeLedgerBtn.addEventListener('click', closeLedger);
    drawerBackdrop.addEventListener('click', closeLedger);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ledgerDrawer.classList.contains('open')) {
        closeLedger();
      }
    });

    async function refreshLedger() {
      try {
        const res = await fetch('/api/payments', {
          headers: { 'Authorization': 'Bearer HK-DEMO01' }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data.payments)) return;
        ledgerCount.textContent = String(data.payments.length);
        drawerCount.textContent = String(data.payments.length);
        ledgerBody.innerHTML = '';
        data.payments.forEach((p) => {
          const tr = document.createElement('tr');
          const tdDate = document.createElement('td');
          const smallDate = document.createElement('small');
          smallDate.textContent = p.date || '';
          tdDate.appendChild(smallDate);

          const tdPayee = document.createElement('td');
          const strongPayee = document.createElement('strong');
          strongPayee.textContent = p.payee || '';
          tdPayee.appendChild(strongPayee);

          const tdMethod = document.createElement('td');
          const badge = document.createElement('span');
          badge.className = 'badge-neutral';
          badge.textContent = String(p.method || '').toUpperCase();
          tdMethod.appendChild(badge);

          const tdAmt = document.createElement('td');
          const strongAmt = document.createElement('strong');
          strongAmt.textContent = '₹' + Math.round(Number(p.amount) || 0).toLocaleString('en-IN');
          tdAmt.appendChild(strongAmt);

          const tdSrc = document.createElement('td');
          const smallSrc = document.createElement('small');
          smallSrc.textContent = p.source || '';
          tdSrc.appendChild(smallSrc);

          tr.append(tdDate, tdPayee, tdMethod, tdAmt, tdSrc);
          ledgerBody.appendChild(tr);
        });
      } catch {}
    }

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
        btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
        btn.title = 'Play voice reply';
        btn.setAttribute('aria-label', 'Play voice reply');
        btn.style.cssText = 'background:transparent;color:var(--wa-teal);border:none;padding:0 0 0 6px;cursor:pointer;vertical-align:middle;display:inline-flex;align-items:center;';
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
      syncActionButton();
      primaryActionBtn.disabled = true;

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
        refreshLedger();
      } catch (err) {
        appendMessage('Error connecting to server.', 'bot');
      } finally {
        primaryActionBtn.disabled = false;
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
        refreshLedger();
      } catch (err) {
        appendMessage('Error sending voice note.', 'bot');
      } finally {
        if (voiceStatus) {
          voiceStatus.textContent = STT_CONFIGURED ? 'Ready for voice or text' : 'Key not set (text works)';
        }
      }
    }

    function showVoiceKeyNotSet() {
      if (voiceStatus) voiceStatus.textContent = 'Key not set (SARVAM_API_KEY)';
      appendMessage('Voice key not set (SARVAM_API_KEY). Please type a message instead.', 'bot');
    }

    async function toggleVoiceRecording() {
      if (!STT_CONFIGURED) {
        showVoiceKeyNotSet();
        return;
      }
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        syncActionButton();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        recordedChunks = [];
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) recordedChunks.push(e.data);
        };
        mediaRecorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
          syncActionButton();
          sendAudioBlob(blob, 'recorded-voice.webm');
        };
        mediaRecorder.start();
        syncActionButton();
        if (voiceStatus) voiceStatus.textContent = 'Recording... tap stop to send';
      } catch (err) {
        if (voiceStatus) voiceStatus.textContent = 'Microphone access denied';
      }
    }

    primaryActionBtn.addEventListener('click', () => {
      if (msgInput.value.trim().length > 0 && !(mediaRecorder && mediaRecorder.state === 'recording')) {
        return; // form submit handles sending text
      }
      toggleVoiceRecording();
    });

    if (audioFileInput) {
      audioFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        audioFileInput.value = '';
        if (!STT_CONFIGURED) {
          showVoiceKeyNotSet();
          return;
        }
        sendAudioBlob(file, file.name);
      });
    }

    simForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (msgInput.value.trim().length > 0) {
        sendMessage(msgInput.value);
      }
    });

    document.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        sendMessage(btn.getAttribute('data-text') || '');
      });
    });

    const waNoticeBtn = document.getElementById('waNoticeBtn');
    if (waNoticeBtn) {
      waNoticeBtn.addEventListener('click', () => {
        alert("WhatsApp can only be used by approved testers, so you can't test it directly. Please use this Web Demo instead.");
      });
    }
  </script>
</body>
</html>`;
}
