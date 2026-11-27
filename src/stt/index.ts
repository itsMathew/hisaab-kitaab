import { config, SttProviderOption } from '../config';
import { SarvamSttProvider } from './sarvam';
import { SttError, SttProvider, SttProviderName, TranscribeInput, TranscribeResult } from './types';
import { WisprSttProvider } from './wispr';

export interface SttRouterOptions {
  sttProvider?: SttProviderOption;
  sarvamProvider: SttProvider;
  wisprProvider: SttProvider;
  logger?: Pick<Console, 'warn' | 'error'>;
}

export class SttRouter {
  private readonly sttProvider: SttProviderOption;
  private readonly sarvamProvider: SttProvider;
  private readonly wisprProvider: SttProvider;
  private readonly logger: Pick<Console, 'warn' | 'error'>;

  constructor(options: SttRouterOptions) {
    this.sttProvider = options.sttProvider ?? '';
    this.sarvamProvider = options.sarvamProvider;
    this.wisprProvider = options.wisprProvider;
    this.logger = options.logger ?? console;
  }

  getActiveProviderName(): SttProviderName | 'none' {
    const chain = this.getProviderChain();
    return chain.length > 0 ? chain[0].name : 'none';
  }

  getProviderChain(): SttProvider[] {
    if (this.sttProvider === 'none') {
      return [];
    }

    const sarvamReady = this.sarvamProvider.isConfigured();
    const wisprReady = this.wisprProvider.isConfigured();

    if (this.sttProvider === 'sarvam') {
      const chain: SttProvider[] = [];
      if (sarvamReady) chain.push(this.sarvamProvider);
      if (wisprReady) chain.push(this.wisprProvider);
      return chain;
    }

    if (this.sttProvider === 'wispr') {
      const chain: SttProvider[] = [];
      if (wisprReady) chain.push(this.wisprProvider);
      if (sarvamReady) chain.push(this.sarvamProvider);
      return chain;
    }

    // Auto-select: prefer Sarvam when its key is set, else Wispr
    const chain: SttProvider[] = [];
    if (sarvamReady) chain.push(this.sarvamProvider);
    if (wisprReady) chain.push(this.wisprProvider);
    return chain;
  }

  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    const chain = this.getProviderChain();
    if (chain.length === 0) {
      throw new SttError('NOT_CONFIGURED', 'No STT provider is configured');
    }

    let lastError: SttError | undefined;
    for (const provider of chain) {
      try {
        return await provider.transcribe(input);
      } catch (err) {
        const sttErr =
          err instanceof SttError
            ? err
            : new SttError('PROVIDER_ERROR', 'Unexpected STT failure', {
                provider: provider.name,
              });
        lastError = sttErr;
        this.logger.warn(
          `[STT] Provider "${provider.name}" failed (${sttErr.code}): ${sttErr.message}`
        );
        if (sttErr.code === 'AUDIO_TOO_LONG' && chain.length === 1) {
          throw sttErr;
        }
      }
    }

    throw (
      lastError ??
      new SttError('PROVIDER_ERROR', 'All configured STT providers failed')
    );
  }
}

export function createDefaultSttRouter(): SttRouter {
  return new SttRouter({
    sttProvider: config.sttProvider,
    sarvamProvider: new SarvamSttProvider({ apiKey: config.sarvamApiKey }),
    wisprProvider: new WisprSttProvider({ apiKey: config.wisprApiKey }),
  });
}

export const defaultSttRouter = createDefaultSttRouter();
