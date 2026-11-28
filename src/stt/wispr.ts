import { Language } from '../i18n/types';
import { SttError, SttProvider, TranscribeInput, TranscribeResult } from './types';

export interface WisprProviderOptions {
  apiKey: string;
  endpoint?: string;
  fetchFn?: typeof fetch;
}

const DEFAULT_WISPR_ENDPOINT = 'https://api.wisprflow.ai/v1/transcribe';
const DEFAULT_TIMEOUT_MS = 15000;

function mapLanguageHint(lang?: Language): string | undefined {
  if (!lang) return undefined;
  return lang;
}

export class WisprSttProvider implements SttProvider {
  readonly name = 'wispr' as const;
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: WisprProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.endpoint = options.endpoint ?? DEFAULT_WISPR_ENDPOINT;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    if (!this.isConfigured()) {
      throw new SttError('NOT_CONFIGURED', 'Wispr API key is not configured', {
        provider: this.name,
      });
    }

    const controller = new AbortController();
    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const form = new FormData();
      const mime = (input.mimeType || 'audio/ogg').split(';')[0].trim().toLowerCase() || 'audio/ogg';
      const blob = new Blob([new Uint8Array(input.audioBuffer)], { type: mime });
      form.append('file', blob, input.filename ?? 'voice.ogg');
      const langHint = mapLanguageHint(input.savedLanguage);
      if (langHint) {
        form.append('language', langHint);
      }

      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new SttError(
          'PROVIDER_ERROR',
          `Wispr STT failed with status ${response.status}`,
          { provider: this.name, statusCode: response.status }
        );
      }

      const data = (await response.json()) as { text?: unknown; transcript?: unknown };
      const rawTranscript =
        typeof data.transcript === 'string'
          ? data.transcript
          : typeof data.text === 'string'
            ? data.text
            : '';
      const transcript = rawTranscript.trim();

      if (!transcript) {
        throw new SttError('EMPTY_TRANSCRIPT', 'Wispr STT returned an empty transcript', {
          provider: this.name,
        });
      }

      return {
        transcript,
        provider: this.name,
      };
    } catch (err) {
      if (err instanceof SttError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SttError('TIMEOUT', 'Wispr STT request timed out', {
          provider: this.name,
        });
      }
      throw new SttError(
        'PROVIDER_ERROR',
        `Wispr STT network error: ${err instanceof Error ? err.message : 'unknown error'}`,
        { provider: this.name }
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
