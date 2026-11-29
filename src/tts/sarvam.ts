import { config } from '../config';
import { Language } from '../i18n/types';

const SARVAM_TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';
const DEFAULT_TTS_MODEL = 'bulbul:v3';
const DEFAULT_TTS_SPEAKER = 'shubh';

const LANG_TO_BCP47: Record<Language, string> = {
  hi: 'hi-IN',
  en: 'en-IN',
  mr: 'mr-IN',
  ml: 'ml-IN',
};

export interface SynthesizeInput {
  text: string;
  language: Language;
}

export interface SynthesizeResult {
  audioBuffer: Buffer;
  audioBase64: string;
  mimeType: 'audio/mpeg';
}

export class SarvamTtsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SarvamTtsError';
  }
}

export interface SarvamTtsOptions {
  apiKey?: string;
  endpoint?: string;
  model?: string;
  speaker?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export class SarvamTtsProvider {
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly model: string;
  private readonly speaker: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: SarvamTtsOptions = {}) {
    this.apiKey = (options.apiKey ?? config.sarvamApiKey).trim();
    this.endpoint = options.endpoint ?? SARVAM_TTS_ENDPOINT;
    this.model = options.model ?? DEFAULT_TTS_MODEL;
    this.speaker = options.speaker ?? DEFAULT_TTS_SPEAKER;
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async synthesize(input: SynthesizeInput): Promise<SynthesizeResult> {
    if (!this.isConfigured()) {
      throw new SarvamTtsError('SARVAM_API_KEY is not configured');
    }
    const text = input.text.trim();
    if (!text) {
      throw new SarvamTtsError('Cannot synthesize empty text');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': this.apiKey,
        },
        body: JSON.stringify({
          text: text.slice(0, 2400),
          target_language_code: LANG_TO_BCP47[input.language] ?? 'hi-IN',
          model: this.model,
          speaker: this.speaker,
          output_audio_codec: 'mp3',
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        console.warn(`[Sarvam TTS] HTTP ${response.status}: ${bodyText.slice(0, 200)}`);
        throw new SarvamTtsError(`Sarvam TTS failed with HTTP ${response.status}`);
      }

      const payload = (await response.json()) as { audios?: string[] };
      const audioBase64 = payload.audios?.[0]?.trim();
      if (!audioBase64) {
        throw new SarvamTtsError('Sarvam TTS returned empty audio');
      }

      return {
        audioBuffer: Buffer.from(audioBase64, 'base64'),
        audioBase64,
        mimeType: 'audio/mpeg',
      };
    } catch (err) {
      if (err instanceof SarvamTtsError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SarvamTtsError('Sarvam TTS request timed out');
      }
      throw new SarvamTtsError(
        err instanceof Error ? err.message : 'Sarvam TTS request failed'
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

export const defaultSarvamTts = new SarvamTtsProvider();
