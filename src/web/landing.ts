import { config } from '../config';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDisplayPhone(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 12 && clean.startsWith('91')) {
    return `+91 ${clean.slice(2, 7)} ${clean.slice(7)}`;
  }
  if (clean.length === 11 && clean.startsWith('1')) {
    return `+1 (${clean.slice(1, 4)}) ${clean.slice(4, 7)}-${clean.slice(7)}`;
  }
  return clean ? `+${clean}` : '';
}

export function renderLandingPage(botNumber = config.whatsappBotNumber): string {
  const cleanNumber = botNumber.replace(/\D/g, '');
  const displayPhone = formatDisplayPhone(cleanNumber);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Hisaab Kitaab — Voice-first personal accountant on WhatsApp</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --paper: #f9faf7;
      --surface: #ffffff;
      --ink: #111c18;
      --muted: #4b5e56;
      --line: #dce3dc;
      --emerald: #0d6e52;
      --emerald-hover: #095640;
      --emerald-soft: #e4f2ec;
      --saffron: #c26d1f;
      --saffron-soft: #fdf3e7;
      --wa-chat-bg: #efeae2;
      --wa-out: #d9fdd3;
    }

    *, *::before, *::after { box-sizing: border-box; }

    html { scroll-behavior: smooth; }

    body {
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: 'DM Sans', system-ui, -apple-system, sans-serif;
      font-size: 16px;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }

    a:focus-visible, button:focus-visible {
      outline: 3px solid var(--emerald);
      outline-offset: 3px;
    }

    .wrap {
      max-width: 1120px;
      margin: 0 auto;
      padding: 0 24px;
    }

    /* Top Navigation */
    .topbar {
      border-bottom: 1px solid var(--line);
      background: rgba(249, 250, 247, 0.92);
      backdrop-filter: blur(8px);
      position: sticky;
      top: 0;
      z-index: 20;
    }

    .topbar-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      min-height: 68px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--ink);
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-weight: 800;
      font-size: 1.15rem;
      letter-spacing: -0.02em;
    }

    .brand-mark {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: var(--emerald);
      color: #fff;
      display: grid;
      place-items: center;
      font-weight: 800;
      font-size: 1.05rem;
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .nav-link {
      text-decoration: none;
      color: var(--muted);
      font-weight: 500;
      font-size: 0.95rem;
      padding: 8px 12px;
      border-radius: 8px;
    }

    .nav-link:hover {
      color: var(--ink);
      background: var(--emerald-soft);
    }

    .nav-cta {
      text-decoration: none;
      background: var(--emerald);
      color: #fff;
      font-weight: 600;
      font-size: 0.92rem;
      padding: 9px 16px;
      border-radius: 8px;
    }

    .nav-cta:hover {
      background: var(--emerald-hover);
    }

    /* Hero */
    .hero {
      padding: 64px 0 56px;
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
      gap: 48px;
      align-items: center;
    }

    .hero h1 {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-weight: 800;
      font-size: clamp(2.1rem, 4.2vw, 3.25rem);
      line-height: 1.12;
      letter-spacing: -0.03em;
      margin: 0 0 18px;
      max-width: 18ch;
    }

    .hero-copy {
      color: var(--muted);
      font-size: 1.125rem;
      max-width: 52ch;
      margin: 0 0 28px;
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      text-decoration: none;
      font-weight: 600;
      font-size: 1rem;
      padding: 13px 22px;
      border-radius: 10px;
      border: 1px solid transparent;
      min-height: 48px;
    }

    .btn-primary {
      background: var(--emerald);
      color: #fff;
    }

    .btn-primary:hover {
      background: var(--emerald-hover);
    }

    .btn-secondary {
      background: var(--surface);
      color: var(--ink);
      border-color: var(--line);
    }

    .btn-secondary:hover {
      border-color: var(--emerald);
      background: var(--emerald-soft);
    }

    .hero-note {
      margin-top: 16px;
      font-size: 0.9rem;
      color: var(--muted);
    }

    /* Realistic WhatsApp Preview */
    .phone-frame {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 22px;
      overflow: hidden;
      box-shadow: 0 16px 40px rgba(17, 28, 24, 0.08);
    }

    .wa-header {
      background: #075e54;
      color: #fff;
      padding: 14px 18px;
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .wa-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: #128c7e;
      display: grid;
      place-items: center;
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-weight: 700;
      font-size: 0.95rem;
    }

    .wa-title {
      font-weight: 600;
      font-size: 0.98rem;
      line-height: 1.25;
    }

    .wa-sub {
      font-size: 0.78rem;
      opacity: 0.85;
    }

    .wa-body {
      background: var(--wa-chat-bg);
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .bubble {
      max-width: 86%;
      padding: 10px 13px;
      border-radius: 12px;
      font-size: 0.93rem;
      line-height: 1.45;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
    }

    .bubble-user {
      align-self: flex-end;
      background: var(--wa-out);
      border-top-right-radius: 4px;
    }

    .bubble-bot {
      align-self: flex-start;
      background: #ffffff;
      border-top-left-radius: 4px;
    }

    .voice-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
      color: var(--emerald);
      font-weight: 600;
      margin-bottom: 4px;
    }

    .bubble-time {
      display: block;
      text-align: right;
      font-size: 0.72rem;
      color: #667781;
      margin-top: 4px;
    }

    /* 3 Destinations */
    .section {
      padding: 40px 0 56px;
      border-top: 1px solid var(--line);
    }

    .section-head {
      margin-bottom: 28px;
      max-width: 60ch;
    }

    .section-head h2 {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-weight: 700;
      font-size: clamp(1.5rem, 2.8vw, 2rem);
      letter-spacing: -0.02em;
      margin: 0 0 8px;
    }

    .section-head p {
      margin: 0;
      color: var(--muted);
    }

    .destinations {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 20px;
    }

    .dest-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 26px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 20px;
    }

    .dest-card.featured {
      border-color: var(--emerald);
      background: linear-gradient(180deg, #ffffff 0%, #f3faf7 100%);
    }

    .dest-icon {
      width: 44px;
      height: 44px;
      border-radius: 11px;
      display: grid;
      place-items: center;
      margin-bottom: 14px;
      font-weight: 700;
      font-size: 1.2rem;
    }

    .icon-demo {
      background: #eef2ff;
      color: #3730a3;
    }

    .icon-wa {
      background: var(--emerald-soft);
      color: var(--emerald);
    }

    .icon-apk {
      background: var(--saffron-soft);
      color: var(--saffron);
    }

    .dest-card h3 {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-weight: 700;
      font-size: 1.25rem;
      margin: 0 0 8px;
    }

    .dest-card p {
      margin: 0;
      color: var(--muted);
      font-size: 0.96rem;
    }

    .dest-meta {
      margin-top: 12px;
      font-size: 0.86rem;
      color: var(--ink);
      font-weight: 500;
    }

    .dest-card .btn {
      width: 100%;
    }

    /* Chronological 3-step sequence */
    .steps {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 20px;
    }

    .step {
      padding: 20px 0 0;
      border-top: 2px solid var(--line);
    }

    .step-num {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-weight: 700;
      font-size: 0.9rem;
      color: var(--emerald);
      margin-bottom: 8px;
    }

    .step h3 {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 1.08rem;
      margin: 0 0 6px;
    }

    .step p {
      margin: 0;
      color: var(--muted);
      font-size: 0.94rem;
    }

    /* Footer */
    footer {
      border-top: 1px solid var(--line);
      padding: 28px 0 40px;
      color: var(--muted);
      font-size: 0.9rem;
    }

    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
    }

    .footer-links a {
      color: var(--muted);
      text-decoration: none;
    }

    .footer-links a:hover {
      color: var(--ink);
      text-decoration: underline;
    }

    @media (max-width: 900px) {
      .hero {
        grid-template-columns: 1fr;
        padding: 40px 0 36px;
        gap: 32px;
      }
      .destinations, .steps {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 560px) {
      .nav-links .nav-link {
        display: none;
      }
      .hero-actions .btn {
        width: 100%;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
    }

    dialog.wa-modal {
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 24px;
      max-width: 420px;
      width: calc(100% - 32px);
      background: var(--surface);
      color: var(--ink);
      box-shadow: 0 20px 50px rgba(17, 28, 24, 0.18);
    }
    dialog.wa-modal::backdrop {
      background: rgba(17, 28, 24, 0.45);
    }
    dialog.wa-modal h3 {
      margin: 0 0 10px;
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 1.2rem;
    }
    dialog.wa-modal p {
      margin: 0 0 18px;
      color: var(--muted);
      font-size: 0.96rem;
    }
    .modal-actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">₹</span>
        <span>Hisaab Kitaab</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a class="nav-link" href="/demo">Web Demo</a>
        <button type="button" class="nav-link" data-wa-notice style="background:none;border:none;cursor:pointer;font:inherit;">WhatsApp Bot</button>
        <a class="nav-link" href="/download/hisaab-kitaab.apk">Download APK</a>
        <a class="nav-cta" href="/demo">Open web demo</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <div>
        <h1>Track every rupee by talking on WhatsApp.</h1>
        <p class="hero-copy">
          Hisaab Kitaab reads your bank and UPI alerts automatically, logs cash expenses by voice, and answers spending questions in Hindi, Marathi, Malayalam, or English.
        </p>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" data-wa-notice style="cursor:pointer;">Message on WhatsApp</button>
          <a class="btn btn-secondary" href="/demo">Open web demo</a>
          <a class="btn btn-secondary" href="/download/hisaab-kitaab.apk">Download Android APK</a>
        </div>
        <p class="hero-note">
          WhatsApp bot number: <strong>${escapeHtml(displayPhone)}</strong>
        </p>
      </div>

      <aside class="phone-frame" aria-label="Example WhatsApp conversation">
        <div class="wa-header">
          <div class="wa-avatar">HK</div>
          <div>
            <div class="wa-title">Hisaab Kitaab</div>
            <div class="wa-sub">Voice &amp; text ledger assistant</div>
          </div>
        </div>
        <div class="wa-body">
          <div class="bubble bubble-user">
            <div class="voice-pill">Voice note • 0:04</div>
            "Ramesh ko 500 bheje the kya?"
            <span class="bubble-time">10:14 AM</span>
          </div>
          <div class="bubble bubble-bot">
            Haan, Ramesh ko ₹500 UPI se bheje gaye the (12 Nov).
            <span class="bubble-time">10:14 AM</span>
          </div>
          <div class="bubble bubble-user">
            Aaj doodh ke 120 cash diye
            <span class="bubble-time">10:15 AM</span>
          </div>
          <div class="bubble bubble-bot">
            Save karun? Doodh — ₹120 (Cash, aaj). Haan ya Nahi bolein.
            <span class="bubble-time">10:15 AM</span>
          </div>
        </div>
      </aside>
    </section>

    <section class="section" aria-labelledby="get-started-heading">
      <div class="section-head">
        <h2 id="get-started-heading">Choose where to start</h2>
        <p>Test the assistant in your browser, message the live WhatsApp bot, or install the Android SMS companion app.</p>
      </div>

      <div class="destinations">
        <article class="dest-card">
          <div>
            <div class="dest-icon icon-demo" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2"/>
                <path d="M8 21h8"/>
                <path d="M12 17v4"/>
              </svg>
            </div>
            <h3>Web Demo</h3>
            <p>
              Try voice notes and text queries right in your browser, test Indian bank SMS parsing, and inspect the live payment ledger.
            </p>
            <p class="dest-meta">No install required</p>
          </div>
          <a class="btn btn-secondary" href="/demo">Open web demo</a>
        </article>

        <article class="dest-card featured">
          <div>
            <div class="dest-icon icon-wa" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
              </svg>
            </div>
            <h3>WhatsApp Bot</h3>
            <p>
              Send a voice note or text message on WhatsApp to ask about past payments, check monthly totals, or log cash expenses.
            </p>
            <p class="dest-meta">Bot number: ${escapeHtml(displayPhone)}</p>
          </div>
          <button type="button" class="btn btn-primary" data-wa-notice style="cursor:pointer;">Message on WhatsApp</button>
        </article>

        <article class="dest-card">
          <div>
            <div class="dest-icon icon-apk" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </div>
            <h3>Android App (APK)</h3>
            <p>
              Install the companion app on Android to automatically read UPI and bank debit SMS and sync them to your WhatsApp account.
            </p>
            <p class="dest-meta">Fetches bot config directly from server</p>
          </div>
          <a class="btn btn-secondary" href="/download/hisaab-kitaab.apk">Download APK</a>
        </article>
      </div>
    </section>

    <section class="section" aria-labelledby="how-heading">
      <div class="section-head">
        <h2 id="how-heading">How it works</h2>
        <p>Built for parents and elders who prefer speaking over typing into expense apps.</p>
      </div>
      <div class="steps">
        <div class="step">
          <div class="step-num">1. Sync bank alerts</div>
          <h3>Install the Android companion</h3>
          <p>The app reads debit SMS locally, pairs with your WhatsApp account, and keeps your ledger up to date.</p>
        </div>
        <div class="step">
          <div class="step-num">2. Ask by voice</div>
          <h3>Speak naturally on WhatsApp</h3>
          <p>Send a voice note in Hindi, Marathi, Malayalam, or English to check a payment or record cash spent.</p>
        </div>
        <div class="step">
          <div class="step-num">3. Hear the answer</div>
          <h3>Instant text and audio replies</h3>
          <p>Hisaab Kitaab replies in your chosen language with both a clear message and a voice note.</p>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap footer-inner">
      <span>Hisaab Kitaab</span>
      <div class="footer-links">
        <a href="/demo">Web Demo</a>
        <button type="button" data-wa-notice style="background:none;border:none;padding:0;color:var(--muted);font:inherit;cursor:pointer;">WhatsApp Bot</button>
        <a href="/download/hisaab-kitaab.apk">Download APK</a>
        <a href="/api/config">Bot Config API</a>
      </div>
    </div>
  </footer>

  <dialog id="waNoticeModal" class="wa-modal" aria-labelledby="waNoticeTitle">
    <h3 id="waNoticeTitle">WhatsApp is for approved testers only</h3>
    <p>
      The WhatsApp bot can only be used by pre-approved testers in Meta's sandbox, so you can't test it directly on WhatsApp. Please try the Web Demo instead.
    </p>
    <div class="modal-actions">
      <button type="button" id="closeWaNotice" class="btn btn-secondary" style="cursor:pointer;">Close</button>
      <a class="btn btn-primary" href="/demo">Open web demo</a>
    </div>
  </dialog>

  <script>
    (function () {
      const modal = document.getElementById('waNoticeModal');
      const closeBtn = document.getElementById('closeWaNotice');
      document.querySelectorAll('[data-wa-notice]').forEach(function (el) {
        el.addEventListener('click', function () {
          if (modal && typeof modal.showModal === 'function') {
            modal.showModal();
          } else {
            alert("WhatsApp can only be used by approved testers, so you can't test it directly. Please use the Web Demo instead.");
          }
        });
      });
      if (closeBtn && modal) {
        closeBtn.addEventListener('click', function () { modal.close(); });
        modal.addEventListener('click', function (e) {
          if (e.target === modal) modal.close();
        });
      }
    })();
  </script>
</body>
</html>`;
}
