import 'dotenv/config';

export type SttProviderOption = 'sarvam' | 'none' | '';
export type TtsModeOption = 'voice_only' | 'all' | 'none';

export interface AppConfig {
  port: number;
  dbPath: string;
  whatsappToken: string;
  whatsappPhoneNumberId: string;
  whatsappBotNumber: string;
  verifyToken: string;
  appSecret: string;
  sarvamApiKey: string;
  sttProvider: SttProviderOption;
  ttsMode: TtsModeOption;
  llmApiKey: string;
  publicUrl: string;
}

export interface ServiceStatus {
  name: string;
  envKey: string;
  configured: boolean;
  statusText: string;
  description: string;
}

function readEnv(key: string, fallback = ''): string {
  const val = process.env[key];
  return typeof val === 'string' ? val.trim() : fallback;
}

function readSttProvider(): SttProviderOption {
  const val = readEnv('STT_PROVIDER').toLowerCase();
  if (val === 'sarvam' || val === 'none') {
    return val;
  }
  return '';
}

function readTtsMode(): TtsModeOption {
  const val = readEnv('TTS_MODE').toLowerCase();
  if (val === 'all' || val === 'none' || val === 'voice_only') {
    return val;
  }
  return 'voice_only';
}

// Single source of truth for the WhatsApp bot's public phone number (digits only, with country code).
// Override at runtime via the WHATSAPP_BOT_NUMBER environment variable.
export const DEFAULT_WHATSAPP_BOT_NUMBER = '15556369399';

function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export const config: AppConfig = {
  port: Number(readEnv('PORT', '3000')) || 3000,
  dbPath: readEnv('DB_PATH', './data/hisaab.db'),
  whatsappToken: readEnv('WHATSAPP_TOKEN'),
  whatsappPhoneNumberId: readEnv('WHATSAPP_PHONE_NUMBER_ID'),
  whatsappBotNumber:
    normalizePhoneDigits(readEnv('WHATSAPP_BOT_NUMBER', DEFAULT_WHATSAPP_BOT_NUMBER)) ||
    DEFAULT_WHATSAPP_BOT_NUMBER,
  verifyToken: readEnv('VERIFY_TOKEN'),
  appSecret: readEnv('APP_SECRET'),
  sarvamApiKey: readEnv('SARVAM_API_KEY'),
  sttProvider: readSttProvider(),
  ttsMode: readTtsMode(),
  llmApiKey: readEnv('LLM_API_KEY'),
  publicUrl:
    readEnv('PUBLIC_URL') ||
    (readEnv('RAILWAY_PUBLIC_DOMAIN')
      ? `https://${readEnv('RAILWAY_PUBLIC_DOMAIN')}`
      : 'https://hisaab-kitaab-production-192da128.up.railway.app'),
};

export function getServiceStatuses(): ServiceStatus[] {
  const checks: Array<{ name: string; envKey: string; value: string; description: string }> = [
    {
      name: 'WhatsApp Access Token',
      envKey: 'WHATSAPP_TOKEN',
      value: config.whatsappToken,
      description: 'Required to send WhatsApp replies and download voice notes',
    },
    {
      name: 'WhatsApp Phone Number ID',
      envKey: 'WHATSAPP_PHONE_NUMBER_ID',
      value: config.whatsappPhoneNumberId,
      description: 'Sender phone number ID from Meta Cloud API',
    },
    {
      name: 'Webhook Verify Token',
      envKey: 'VERIFY_TOKEN',
      value: config.verifyToken,
      description: 'Used by Meta to verify GET /webhook',
    },
    {
      name: 'WhatsApp App Secret',
      envKey: 'APP_SECRET',
      value: config.appSecret,
      description: 'Optional HMAC-SHA256 verification for X-Hub-Signature-256',
    },
    {
      name: 'Sarvam AI STT',
      envKey: 'SARVAM_API_KEY',
      value: config.sarvamApiKey,
      description: 'Speech-to-text & text-to-speech provider for Indian languages',
    },
    {
      name: 'Sarvam NLU Parser',
      envKey: 'LLM_API_KEY',
      value: config.llmApiKey || config.sarvamApiKey,
      description: 'Uses Sarvam AI (sarvam-105b-conversations) when set; falls back to rules',
    },
  ];

  return checks.map((item) => ({
    name: item.name,
    envKey: item.envKey,
    configured: item.value.length > 0,
    statusText: item.value.length > 0 ? 'configured' : 'key not set',
    description: item.description,
  }));
}
