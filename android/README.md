# Hisaab Kitaab Reader (Android)

Minimal, privacy-first Android SMS parser for **Hisaab Kitaab**.

## Privacy Guarantee
> **Only amount, payee, date and reference of payments are shared. Message text is never sent.**

- All SMS reading, filtering, and parsing happen locally on the phone.
- Raw SMS bodies are **never** sent over the network, **never** logged (including Logcat), and **never** stored after parsing.
- Only messages from bank/UPI/wallet sender IDs (`SenderAllowlist.kt`) are inspected; OTPs, credits, balance alerts, and promotions are discarded immediately.

## Build (Android Studio / Gradle)

1. Open `android/` in **Android Studio** (or run from CLI with Java 17 + Android SDK installed):
   ```bash
   ./gradlew assembleDebug
   ```
   The debug APK is generated at `app/build/outputs/apk/debug/app-debug.apk`.
2. Run unit tests:
   ```bash
   ./gradlew test
   ```

## Pointing at a Local Backend via ngrok

- **Debug builds** allow plain `http://` (e.g., `http://10.0.2.2:3000` on Android Emulator) as well as `https://`.
- **Release builds** require `https://`.

To test on a real phone against your local backend:
1. Start the Node.js backend with `PAIRING_CODE` set in `.env`:
   ```env
   PAIRING_CODE=my-secret-code
   ```
2. Expose port 3000 with ngrok:
   ```bash
   ngrok http 3000
   ```
3. In the app setup screen, enter:
   - **Server URL:** `https://<your-ngrok-domain>` (or your Railway URL)
   - **Pairing Code:** `my-secret-code`
   - **Parent WhatsApp Number:** digits only with country code (e.g., `919876543210`)
