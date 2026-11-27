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
