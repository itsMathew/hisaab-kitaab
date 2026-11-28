import { Language } from '../i18n/types';
import { SttError, SttProvider, TranscribeInput, TranscribeResult } from './types';

export interface SarvamProviderOptions {
  apiKey: string;
  endpoint?: string;
  fetchFn?: typeof fetch;
}

const DEFAULT_SARVAM_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
const DEFAULT_TIMEOUT_MS = 15000;

const TO_SARVAM_LANGUAGE: Record<Language, string> = {
  hi: 'hi-IN',
  en: 'en-IN',
  mr: 'mr-IN',
  ml: 'ml-IN',
};

const FROM_SARVAM_LANGUAGE: Record<string, Language> = {
  'hi-in': 'hi',
  hi: 'hi',
  'en-in': 'en',
  en: 'en',
  'mr-in': 'mr',
  mr: 'mr',
  'ml-in': 'ml',
  ml: 'ml',
};

export function toSarvamLanguageCode(lang?: Language): string {
  return lang ? TO_SARVAM_LANGUAGE[lang] : 'unknown';
}

export function fromSarvamLanguageCode(code?: string): Language | undefined {
  if (!code) return undefined;
  return FROM_SARVAM_LANGUAGE[code.trim().toLowerCase()];
}

function isDurationTooLongError(status: number, bodyText: string): boolean {
  if (status !== 400 && status !== 413 && status !== 422) {
    return false;
  }
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('30 second') ||
    lower.includes('30s') ||
    lower.includes('duration') ||
    lower.includes('too long')
  );
}

function normalizeAudioMimeType(rawMime: string, filename?: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'application/ogg' || base === 'audio/opus') {
    return 'audio/ogg';
  }
  if (base && base !== 'application/octet-stream') {
    return base;
  }
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  return 'audio/ogg';
}

export class SarvamSttProvider implements SttProvider {
  readonly name = 'sarvam' as const;
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: SarvamProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.endpoint = options.endpoint ?? DEFAULT_SARVAM_ENDPOINT;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    if (!this.isConfigured()) {
      throw new SttError('NOT_CONFIGURED', 'Sarvam API key is not configured', {
        provider: this.name,
      });
    }

    const controller = new AbortController();
    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const form = new FormData();
      const mime = normalizeAudioMimeType(input.mimeType || '', input.filename);
      const blob = new Blob([new Uint8Array(input.audioBuffer)], { type: mime });
      form.append('file', blob, input.filename ?? 'voice.ogg');
      form.append('model', 'saaras:v3');
      form.append('mode', 'transcribe');
      form.append('language_code', toSarvamLanguageCode(input.savedLanguage));

      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          'api-subscription-key': this.apiKey,
        },
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        console.warn(`[Sarvam STT] HTTP ${response.status}: ${errorText.slice(0, 200)}`);
        if (isDurationTooLongError(response.status, errorText)) {
          throw new SttError(
            'AUDIO_TOO_LONG',
            'Audio clip exceeds Sarvam 30-second REST limit',
            { provider: this.name, statusCode: response.status }
          );
        }
        throw new SttError(
          'PROVIDER_ERROR',
          `Sarvam STT failed with status ${response.status}`,
          { provider: this.name, statusCode: response.status }
        );
      }

      const data = (await response.json()) as {
        transcript?: unknown;
        language_code?: unknown;
      };

      const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
      if (!transcript) {
        throw new SttError('EMPTY_TRANSCRIPT', 'Sarvam STT returned an empty transcript', {
          provider: this.name,
        });
      }

      const rawLanguageCode =
        typeof data.language_code === 'string' ? data.language_code : undefined;

      return {
        transcript,
        detectedLanguage: fromSarvamLanguageCode(rawLanguageCode),
        rawLanguageCode,
        provider: this.name,
      };
    } catch (err) {
      if (err instanceof SttError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SttError('TIMEOUT', 'Sarvam STT request timed out', {
          provider: this.name,
        });
      }
      throw new SttError(
        'PROVIDER_ERROR',
        `Sarvam STT network error: ${err instanceof Error ? err.message : 'unknown error'}`,
        { provider: this.name }
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
