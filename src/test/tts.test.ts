import assert from 'node:assert/strict';
import test from 'node:test';
import { closeDb, getDb, initDb, insertPayment } from '../db';
import { SarvamTtsProvider } from '../tts/sarvam';
import { processWebhookPayload } from '../whatsapp/webhook';

test('SarvamTtsProvider synthesizes speech using bulbul:v3 and mp3 codec', async () => {
  let calledUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  const fakeMp3 = Buffer.from('ID3-fake-mp3-data').toString('base64');
  const mockFetch: typeof fetch = async (url, init) => {
    calledUrl = String(url);
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ audios: [fakeMp3] }), { status: 200 });
  };

  const tts = new SarvamTtsProvider({
    apiKey: 'sarvam-tts-key',
    fetchFn: mockFetch,
  });

  const res = await tts.synthesize({
    text: 'नमस्ते! सब ठीक है।',
    language: 'hi',
  });

  assert.equal(calledUrl, 'https://api.sarvam.ai/text-to-speech');
  assert.equal(capturedHeaders['api-subscription-key'], 'sarvam-tts-key');
  assert.equal(capturedBody.target_language_code, 'hi-IN');
  assert.equal(capturedBody.output_audio_codec, 'mp3');
  assert.equal(res.mimeType, 'audio/mpeg');
  assert.equal(res.audioBase64, fakeMp3);
});

test('processWebhookPayload sends both text transcript and voice reply for WhatsApp audio messages', async () => {
  await initDb(':memory:');
  insertPayment(getDb(), {
    userId: '919876543210',
    amount: 500,
    payee: 'Rahul Sharma',
    method: 'upi',
    date: '2026-11-28',
    source: 'sms',
  });

  const sentTexts: Array<{ to: string; text: string }> = [];
  const sentAudios: Array<{ to: string; mediaId: string }> = [];

  const replies = await processWebhookPayload(
    {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '919876543210',
                    type: 'audio',
                    audio: { id: 'media-in-1', mime_type: 'audio/ogg' },
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      downloadMedia: async () => ({
        buffer: Buffer.from('fake-audio'),
        mimeType: 'audio/ogg',
      }),
      sendText: async (to, text) => {
        sentTexts.push({ to, text });
        return true;
      },
      synthesizeTts: async () => ({
        audioBuffer: Buffer.from('fake-mp3'),
        mimeType: 'audio/mpeg',
      }),
      uploadMedia: async () => 'media-out-99',
      sendAudio: async (to, mediaId) => {
        sentAudios.push({ to, mediaId });
        return true;
      },
    }
  );

  assert.equal(replies.length, 1);
  assert.equal(sentTexts.length, 1);
  assert.equal(sentAudios.length, 1);
  assert.equal(sentAudios[0].mediaId, 'media-out-99');
  assert.equal(replies[0].voiceSent, true);

  closeDb();
});
