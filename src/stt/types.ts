import { Language } from '../i18n/types';

export type SttProviderName = 'sarvam' | 'wispr';

export interface TranscribeInput {
  audioBuffer: Buffer;
  mimeType: string;
  filename?: string;
  savedLanguage?: Language;
  timeoutMs?: number;
}

export interface TranscribeResult {
  transcript: string;
  detectedLanguage?: Language;
  rawLanguageCode?: string;
  provider: SttProviderName;
}

export type SttErrorCode =
  | 'NOT_CONFIGURED'
  | 'EMPTY_TRANSCRIPT'
  | 'AUDIO_TOO_LONG'
  | 'PROVIDER_ERROR'
  | 'TIMEOUT';

export class SttError extends Error {
  readonly code: SttErrorCode;
  readonly provider?: SttProviderName;
  readonly statusCode?: number;

  constructor(
    code: SttErrorCode,
    message: string,
    options?: { provider?: SttProviderName; statusCode?: number }
  ) {
    super(message);
    this.name = 'SttError';
    this.code = code;
    this.provider = options?.provider;
    this.statusCode = options?.statusCode;
  }
}

export interface SttProvider {
  readonly name: SttProviderName;
  isConfigured(): boolean;
  transcribe(input: TranscribeInput): Promise<TranscribeResult>;
}
