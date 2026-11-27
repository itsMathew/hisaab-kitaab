# Hisaab Kitaab

Voice-first WhatsApp personal accountant for elderly users.

## Quick Start (Docker)

The app starts with **no `.env` file and no secret keys** using the built-in web simulator and rule-based parser:

```bash
docker compose up --build
```

Open `http://localhost:3000` in your browser.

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

## Speech-to-Text Setup (Sarvam AI & Wispr Flow)

Hisaab Kitaab supports **Sarvam AI** (`saaras:v3`) as the preferred STT provider for Indian languages and code-mixed audio, with **Wispr Flow** as a fallback.

1. Get an API subscription key from [Sarvam AI](https://dashboard.sarvam.ai/).
2. Copy `.env.example` to `.env` (or pass environment variables directly) and set `SARVAM_API_KEY`:
   ```env
   SARVAM_API_KEY=your_sarvam_key_here
   ```
3. Optional: set `STT_PROVIDER=sarvam` | `wispr` | `none`. When unset, the bot uses Sarvam if `SARVAM_API_KEY` is set, otherwise Wispr if `WISPR_API_KEY` is set, otherwise disables voice.
4. Restart the app and use the **Voice Note Test** controls (Record Voice or Upload Audio) in the Chat Simulator on `http://localhost:3000`.
