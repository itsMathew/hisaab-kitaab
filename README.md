# Hisaab Kitaab

Voice-first WhatsApp personal accountant for elderly users.

## Quick Start (Docker)

The app starts with **no `.env` file and no secret keys** using the built-in web simulator and rule-based parser:

```bash
docker compose up --build
```

Open `http://localhost:3000` in your browser to view the live Payment Ledger and Chat Simulator.

## Local Development

```bash
npm install
npm run build
npm start
```

Run tests:

```bash
npm test
```

## Speech-to-Text & NLU Setup (Sarvam AI & Wispr Flow)

Hisaab Kitaab supports **Sarvam AI** (`saaras:v3` for STT, `sarvam-105b-conversations` for NLU) as the preferred provider for Indian languages and code-mixed audio, with **Wispr Flow** as STT fallback.

1. Get an API subscription key from [Sarvam AI](https://dashboard.sarvam.ai/).
2. Copy `.env.example` to `.env` and set `SARVAM_API_KEY`:
   ```env
   SARVAM_API_KEY=your_sarvam_key_here
   ```
3. Optional: set `STT_PROVIDER=sarvam` | `wispr` | `none`. When unset, the bot uses Sarvam if `SARVAM_API_KEY` is set, otherwise Wispr if `WISPR_API_KEY` is set, otherwise disables voice.
4. Restart the app and use the **Voice Note Test** controls (Record Voice or Upload Audio) in the Chat Simulator on `http://localhost:3000`.

## Connecting Meta WhatsApp Cloud API (Test Number + ngrok)

1. Expose your local server with ngrok:
   ```bash
   ngrok http 3000
   ```
2. In `.env`, set:
   ```env
   WHATSAPP_TOKEN=your_meta_temp_or_permanent_token
   WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
   VERIFY_TOKEN=my_verify_token
   APP_SECRET=your_app_secret
   ```
3. In the Meta Developer Dashboard (**WhatsApp -> Configuration**):
   - Callback URL: `https://<your-ngrok-domain>/webhook`
   - Verify token: `my_verify_token`
   - Subscribe to the `messages` webhook field.

## Sample `/api/sms` Request

```bash
curl -X POST http://localhost:3000/api/sms \
  -H "Content-Type: application/json" \
  -d '{"text":"Rs. 420.00 debited from A/c XX1234 on 27-Nov-26 to Ramesh Kirana via UPI. UPI Ref No 9988776655."}'
```

## Android App & Hackathon Demo Script

### Running the Android App
1. Start the backend (`PORT=4000`, `SARVAM_API_KEY=...` in `.env`, then `npm start`) and expose it with `ngrok http 4000` (or use your hosted URL).
2. Open `android/` in Android Studio (or build `android/app/build/outputs/apk/debug/app-debug.apk` with Gradle).
3. In debug builds, you can override the **Debug Server URL** on the WhatsApp pairing step to point at your ngrok URL.

### 6-Step Demo Script
1. **Splash & Onboarding**: Open the app → watch the 4-script splash → pick **Hindi** (or **English**), enter a name, keep **Only when you speak**, allow Mic & SMS (runs local 90-day scan), and enter your WhatsApp pairing code (`HK-XXXXXX` from sending `"pair"` to the bot, or `HK-DEMO01` for local demo).
2. **Voice Query**: Tap the big **96dp Mic** button and ask *"Who did I pay today?"* (or *"आज किस-किस को पैसे दिए?"*) → see transcript, reply, and hear spoken audio.
3. **Voice Log + Confirmation**: Tap the mic and say *"I paid Sunita 700 rupees today"* → tap the **Yes** button inside the bot bubble → hear confirmation.
4. **Ledger**: Switch to the **Ledger** tab → see the payment appear with **This month** total and filter chips.
5. **Edit & Delete**: Tap the Sunita ₹700 card → **Edit** to ₹500 → **Delete** with confirmation dialog.
6. **Settings**: Switch to **Settings** → change Language or Voice replies (`Always` / `Only when you speak` / `Never`) and see the UI update immediately.
