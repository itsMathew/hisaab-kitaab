import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDb } from '../db';
import { SttRouter } from '../stt';
import { fromSarvamLanguageCode, SarvamSttProvider, toSarvamLanguageCode } from '../stt/sarvam';
import { SttError } from '../stt/types';
import { WisprSttProvider } from '../stt/wispr';
import { handleIncomingAudioMessage } from '../whatsapp/handler';

const SAMPLE_AUDIO = Buffer.from('fake-ogg-opus-audio');

test('SarvamSttProvider transcribes audio and returns detected language', async () => {
  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedForm: FormData | undefined;

  const mockFetch: typeof fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedForm = init?.body as FormData;
    return new Response(
      JSON.stringify({
        request_id: 'req-123',
        transcript: 'light bill 3 hazaar',
        language_code: 'hi-IN',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const provider = new SarvamSttProvider({ apiKey: 'sarvam-secret-key', fetchFn: mockFetch });
  const result = await provider.transcribe({
    audioBuffer: SAMPLE_AUDIO,
    mimeType: 'audio/ogg',
    filename: 'note.ogg',
  });

  assert.equal(capturedUrl, 'https://api.sarvam.ai/speech-to-text');
  assert.equal(capturedHeaders['api-subscription-key'], 'sarvam-secret-key');
  assert.equal(capturedForm?.get('model'), 'saaras:v3');
  assert.equal(capturedForm?.get('mode'), 'transcribe');
  assert.equal(capturedForm?.get('language_code'), 'unknown');
  assert.equal(result.transcript, 'light bill 3 hazaar');
  assert.equal(result.detectedLanguage, 'hi');
  assert.equal(result.provider, 'sarvam');
});

test('SarvamSttProvider maps saved languages to BCP-47 codes', () => {
  assert.equal(toSarvamLanguageCode('hi'), 'hi-IN');
  assert.equal(toSarvamLanguageCode('en'), 'en-IN');
  assert.equal(toSarvamLanguageCode('mr'), 'mr-IN');
  assert.equal(toSarvamLanguageCode('ml'), 'ml-IN');
  assert.equal(toSarvamLanguageCode(undefined), 'unknown');

  assert.equal(fromSarvamLanguageCode('hi-IN'), 'hi');
  assert.equal(fromSarvamLanguageCode('ml-IN'), 'ml');
  assert.equal(fromSarvamLanguageCode('ta-IN'), undefined);
});

test('SarvamSttProvider throws EMPTY_TRANSCRIPT on blank transcript', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ transcript: '   ', language_code: 'hi-IN' }), {
      status: 200,
    });

  const provider = new SarvamSttProvider({ apiKey: 'test-key', fetchFn: mockFetch });
  await assert.rejects(
    () => provider.transcribe({ audioBuffer: SAMPLE_AUDIO, mimeType: 'audio/ogg' }),
    (err: unknown) => err instanceof SttError && err.code === 'EMPTY_TRANSCRIPT'
  );
});

test('SarvamSttProvider handles 403 invalid key without leaking key', async () => {
  const secret = 'super-secret-sarvam-key';
  const mockFetch: typeof fetch = async () =>
    new Response('Invalid subscription key', { status: 403 });

  const provider = new SarvamSttProvider({ apiKey: secret, fetchFn: mockFetch });
  await assert.rejects(
    () => provider.transcribe({ audioBuffer: SAMPLE_AUDIO, mimeType: 'audio/ogg' }),
    (err: unknown) => {
      assert.ok(err instanceof SttError);
      assert.equal(err.code, 'PROVIDER_ERROR');
      assert.equal(err.statusCode, 403);
      assert.ok(!err.message.includes(secret));
      return true;
    }
  );
});

test('SarvamSttProvider handles 429 rate limit', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response('Rate limit exceeded', { status: 429 });

  const provider = new SarvamSttProvider({ apiKey: 'test-key', fetchFn: mockFetch });
  await assert.rejects(
    () => provider.transcribe({ audioBuffer: SAMPLE_AUDIO, mimeType: 'audio/ogg' }),
    (err: unknown) =>
      err instanceof SttError && err.code === 'PROVIDER_ERROR' && err.statusCode === 429
  );
});

test('SarvamSttProvider handles timeout via AbortController', async () => {
  const mockFetch: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    });

  const provider = new SarvamSttProvider({ apiKey: 'test-key', fetchFn: mockFetch });
  await assert.rejects(
    () =>
      provider.transcribe({
        audioBuffer: SAMPLE_AUDIO,
        mimeType: 'audio/ogg',
        timeoutMs: 10,
      }),
    (err: unknown) => err instanceof SttError && err.code === 'TIMEOUT'
  );
});

test('SttRouter prefers Sarvam and falls back to Wispr on Sarvam failure', async () => {
  const sarvamFetch: typeof fetch = async () =>
    new Response('Rate limit', { status: 429 });
  const wisprFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ transcript: 'Did I pay Rahul 500' }), { status: 200 });

  const router = new SttRouter({
    sarvamProvider: new SarvamSttProvider({ apiKey: 's-key', fetchFn: sarvamFetch }),
    wisprProvider: new WisprSttProvider({ apiKey: 'w-key', fetchFn: wisprFetch }),
    logger: { warn: () => {}, error: () => {} },
  });

  assert.equal(router.getActiveProviderName(), 'sarvam');
  const result = await router.transcribe({ audioBuffer: SAMPLE_AUDIO, mimeType: 'audio/ogg' });
  assert.equal(result.provider, 'wispr');
  assert.equal(result.transcript, 'Did I pay Rahul 500');
});

test('handleIncomingAudioMessage returns localized message when no STT provider is set', async () => {
  const db = await createTestDb();
  const router = new SttRouter({
    sarvamProvider: new SarvamSttProvider({ apiKey: '' }),
    wisprProvider: new WisprSttProvider({ apiKey: '' }),
  });

  const resEn = await handleIncomingAudioMessage({
    userId: 'u1',
    audioBuffer: SAMPLE_AUDIO,
    mimeType: 'audio/ogg',
    preferredLanguage: 'en',
    sttRouter: router,
    db,
  });

  assert.equal(resEn.reply, "Voice isn't set up yet, please send text.");
  db.close();
});

test('SarvamSttProvider strips codec parameters from audio/ogg; codecs=opus', async () => {
  let uploadedType = '';
  const mockFetch: typeof fetch = async (_url, init) => {
    const form = init?.body as FormData;
    const file = form.get('file') as File | null;
    uploadedType = file?.type ?? '';
    return new Response(JSON.stringify({ transcript: 'hello', language_code: 'en-IN' }), {
      status: 200,
    });
  };

  const provider = new SarvamSttProvider({ apiKey: 'test-key', fetchFn: mockFetch });
  await provider.transcribe({
    audioBuffer: SAMPLE_AUDIO,
    mimeType: 'audio/ogg; codecs=opus',
    filename: 'whatsapp-voice.ogg',
  });

  assert.equal(uploadedType, 'audio/ogg');
});

test('SarvamSttProvider normalizes application/ogg to audio/ogg', async () => {
  let uploadedType = '';
  const mockFetch: typeof fetch = async (_url, init) => {
    const form = init?.body as FormData;
    const file = form.get('file') as File | null;
    uploadedType = file?.type ?? '';
    return new Response(JSON.stringify({ transcript: 'hello', language_code: 'en-IN' }), {
      status: 200,
    });
  };

  const provider = new SarvamSttProvider({ apiKey: 'test-key', fetchFn: mockFetch });
  await provider.transcribe({
    audioBuffer: SAMPLE_AUDIO,
    mimeType: 'application/ogg',
    filename: 'audio.ogg',
  });

  assert.equal(uploadedType, 'audio/ogg');
});
