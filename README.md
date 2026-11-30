# Hisaab Kitaab

Voice-first WhatsApp personal accountant for elderly users. Reads Indian bank/UPI debit SMS via an Android companion app, logs cash expenses by voice or text, and answers spending questions in **Hindi, Marathi, Malayalam, and English**.

- **Hosted Site:** https://hisaab-kitaab-production-192da128.up.railway.app ([Web Demo](https://hisaab-kitaab-production-192da128.up.railway.app/demo) · [Download APK](https://hisaab-kitaab-production-192da128.up.railway.app/download/hisaab-kitaab.apk))
- **WhatsApp Bot:** https://wa.me/15558745298 (`+1 (555) 874-5298`)

---

## Web Routes

| Route | Description |
| :--- | :--- |
| `GET /` | Landing page leading to the **Web Demo**, **WhatsApp Bot** (approved-testers notice), and **Android APK** |
| `GET /demo` | WhatsApp-style web simulator (text, mic recording, audio upload) with a slide-in **Payment Ledger** |
| `GET /download/hisaab-kitaab.apk` | Downloads/redirects to the Android companion APK (`APK_DOWNLOAD_URL`, `APK_PATH`, `public/hisaab-kitaab.apk`, or `android/app/release/app-release.apk`) |
| `GET /pair?code=HK-XXXXXX` | Redirect page that opens the Android app via `hisaab://pair?code=...` |
| `GET /api/config` | Returns public client config (`{ "whatsappBotNumber": "..." }`) used by the Android app |
| `GET / POST /webhook` | Meta WhatsApp Cloud API webhook (marks incoming messages read with typing indicators) |

---

## 1. Quick Start (Local Development)

**Prerequisites:** Node.js `>= 20.0.0`

```bash
npm install
cp .env.example .env
npm run build
npm start
```

For hot-reload during development:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser for the landing page, or `http://localhost:3000/demo` for the web simulator.

> **Note:** The server starts even without API keys using the rule-based NLU parser and a seeded demo ledger (`HK-DEMO01`).

### Docker

```bash
docker compose up --build
```

---

## 2. Environment Configuration

Copy `.env.example` to `.env` and fill in the values you need:

### Server & APK
- `PORT` — HTTP port (default: `3000`)
- `DB_PATH` — SQLite file path (default: `./data/hisaab.db`)
- `PUBLIC_URL` — Public HTTPS base URL (used for WhatsApp pairing links; falls back to `RAILWAY_PUBLIC_DOMAIN` if deployed on Railway)
- `APK_DOWNLOAD_URL` — Optional external URL (e.g. a GitHub Release asset) that `/download/hisaab-kitaab.apk` redirects to
- `APK_PATH` — Optional local path to the Android APK served at `/download/hisaab-kitaab.apk` (otherwise checks `public/hisaab-kitaab.apk`, then `android/app/release/app-release.apk`)

### WhatsApp Bot Number (Single Source of Truth)
- `WHATSAPP_BOT_NUMBER` — The bot's public phone number (digits only, with country code, e.g. `15558745298`).
  Changing this single variable updates:
  - The WhatsApp links on `/` and `/demo`
  - `GET /api/config`, which the Android app fetches so the bot number does not need to be hardcoded in the APK

### Speech-to-Text, TTS & NLU (Sarvam AI)
Hisaab Kitaab uses **Sarvam AI** (`saaras:v3` for STT, `bulbul:v3` for TTS, and `sarvam-105b-conversations` for NLU).

1. Get an API key from [Sarvam AI](https://dashboard.sarvam.ai/).
2. Set in `.env`:
   ```env
   SARVAM_API_KEY=your_sarvam_key_here
   STT_PROVIDER=sarvam
   TTS_MODE=voice_only
   ```
   - `STT_PROVIDER`: `sarvam` or `none` (leave blank to auto-enable Sarvam when `SARVAM_API_KEY` is set).
   - `TTS_MODE`: `voice_only` (speak replies to voice notes), `all` (speak all replies), or `none` (text only).
   - `LLM_API_KEY` / `SARVAM_CHAT_MODEL`: optional overrides (defaults to `SARVAM_API_KEY` and `sarvam-105b-conversations`).

### Meta WhatsApp Cloud API
1. Expose your local server (for example with ngrok) or deploy to Railway:
   ```bash
   ngrok http 3000
   ```
2. Set in `.env`:
   ```env
   WHATSAPP_TOKEN=your_meta_token
   WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
   WHATSAPP_BOT_NUMBER=15558745298
   VERIFY_TOKEN=my_verify_token
   APP_SECRET=your_app_secret
   PUBLIC_URL=https://your-domain.example
   ```
3. In the Meta Developer Dashboard (**WhatsApp -> Configuration**):
   - **Callback URL:** `https://<your-domain>/webhook`
   - **Verify token:** matches `VERIFY_TOKEN`
   - Subscribe to the `messages` webhook field.

---

## 3. Android Companion App Setup

The Android app (`android/`) reads bank and UPI debit SMS locally and syncs them to the user's WhatsApp ledger.

1. Open the `android/` directory in **Android Studio** and let Gradle sync.
2. Check `android/app/build.gradle.kts` if you want to customize the default `BACKEND_URL`:
   - `release`: `https://hisaab-kitaab-production-192da128.up.railway.app`
   - `debug`: `http://10.0.2.2:3000` (Android emulator localhost; also editable on the WhatsApp pairing screen in debug builds)
3. Build and run on a device/emulator, or generate the release APK (`Build -> Generate Signed Bundle / APK`) at `android/app/release/app-release.apk`.
   - Because `android/app/release/` is gitignored, either copy the built APK to `public/hisaab-kitaab.apk` (which is tracked by git) or upload it to GitHub Releases and set `APK_DOWNLOAD_URL` so `/download/hisaab-kitaab.apk` works in production.

### How Pairing Works
- During onboarding, the app fetches the live WhatsApp bot number from `GET /api/config` (falling back to `BuildConfig.BOT_WHATSAPP_NUMBER` if offline).
- Tapping **Open WhatsApp** opens a chat with the bot pre-filled with `pair`.
- The bot replies with a pairing code (`HK-XXXXXX`) and a clickable `https://<PUBLIC_URL>/pair?code=HK-XXXXXX` link that deep-links back into the app (`hisaab://pair?code=...`).
- Once paired, SMS transactions are uploaded to `POST /api/transactions` with `Authorization: Bearer HK-XXXXXX`.

---

## 4. Testing

Run the TypeScript build and unit/integration test suite:

```bash
npm run build
npm test
```

### Sample `/api/sms` Request

```bash
curl -X POST http://localhost:3000/api/sms \
  -H "Content-Type: application/json" \
  -d '{"text":"Rs. 420.00 debited from A/c XX1234 on 27-Nov-26 to Ramesh Kirana via UPI. UPI Ref No 9988776655."}'
```
