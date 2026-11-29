# Hisaab Kitaab — Hackathon Demo Decisions

## H1 (Backend)
- **Web simulator auth**: `seedPaymentsIfEmpty` ensures `simulator-user` has a default pairing code (`HK-DEMO01`), and the built-in Web Simulator sends `Authorization: Bearer HK-DEMO01`. This keeps `/api/payments`, `/api/simulate`, `/api/simulate-audio`, and `/api/tts` strictly Bearer-authenticated while keeping `http://localhost:<port>` working out-of-the-box for demos.
- **`source` mapping in `GET /api/payments`**: Existing SQLite `payments.source` values (`'sms' | 'voice' | 'seed'`) are preserved for schema compatibility and mapped in `GET /api/payments` to `'sms' | 'whatsapp' | 'app'` (`'sms'` → `'sms'`, `'voice'` → `'whatsapp'`, `'seed'` → `'app'`).
- **Pending confirmation state**: `/api/simulate` and `/api/simulate-audio` return `pending: { type: "log" | "edit" | "delete", summary } | null` derived from `pending_cash` / `pending_actions` after each turn.
- **Pairing validation**: `POST /api/pair/validate` accepts `{ code }` (or `Authorization: Bearer <code>`) and returns `{ ok: true, userId }`.

## H2–H5 (Android)
- **Missing `android/.../data/` directory**: Root `.gitignore` had `data/`, which ignored `android/app/src/main/java/com/hisaabkitaab/reader/data/` (`SecurePrefs`, `AppDatabase`, `QueuedPaymentEntity`, `PaymentQueueDao`) from git. We will update `.gitignore` to `/data/` and recreate the `data/` package cleanly for Room + EncryptedSharedPreferences.
