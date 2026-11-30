import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { config } from '../config';
import { closeDb, createTestDb, getDb, initDb, insertPayment } from '../db';
import { createApp } from '../index';
import { sendWhatsappTypingIndicator, verifyWebhookSignature } from '../whatsapp/cloudApi';
import { processWebhookPayload } from '../whatsapp/webhook';

test('verifyWebhookSignature validates HMAC-SHA256 X-Hub-Signature-256', () => {
  const secret = 'my-app-secret';
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyWebhookSignature(body, sig, secret), true);
  assert.equal(verifyWebhookSignature(body, 'sha256=deadbeef', secret), false);
  assert.equal(verifyWebhookSignature(body, undefined, secret), false);
});

test('processWebhookPayload handles text messages per-user and sends reply', async () => {
  await initDb(':memory:');
  insertPayment(getDb(), {
    userId: '919876543210',
    amount: 500,
    payee: 'Rahul Sharma',
    method: 'upi',
    date: '2026-11-28',
    source: 'sms',
  });
  const sent: Array<{ to: string; text: string }> = [];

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
                    type: 'text',
                    text: { body: 'Did I pay Rahul 500?' },
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      sendText: async (to, text) => {
        sent.push({ to, text });
        return true;
      },
    }
  );

  assert.equal(replies.length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, '919876543210');
  assert.match(sent[0].text, /Rahul Sharma/);
  closeDb();
});

test('GET /webhook verifies token and challenge', async () => {
  const prevToken = config.verifyToken;
  config.verifyToken = 'hisaab-verify-123';
  const app = await createApp(':memory:');

  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const okRes = await fetch(
      `http://127.0.0.1:${port}/webhook?hub.mode=subscribe&hub.verify_token=hisaab-verify-123&hub.challenge=CHALLENGE_99`
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), 'CHALLENGE_99');

    const badRes = await fetch(
      `http://127.0.0.1:${port}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_99`
    );
    assert.equal(badRes.status, 403);
  } finally {
    config.verifyToken = prevToken;
    server.close();
    closeDb();
  }
});

test('createTestDb still works independently', async () => {
  const db = await createTestDb();
  db.close();
});

test('sendWhatsappTypingIndicator sends read + typing_indicator payload and webhook triggers it', async () => {
  let capturedBody: Record<string, unknown> = {};
  const ok = await sendWhatsappTypingIndicator('wamid.12345', {
    token: 'test-token',
    phoneNumberId: '100200300',
    fetchFn: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    },
  });

  assert.equal(ok, true);
  assert.equal(capturedBody.messaging_product, 'whatsapp');
  assert.equal(capturedBody.status, 'read');
  assert.equal(capturedBody.message_id, 'wamid.12345');
  assert.deepEqual(capturedBody.typing_indicator, { type: 'text' });

  await initDb(':memory:');
  const typedIds: string[] = [];
  await processWebhookPayload(
    {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: 'wamid.abc',
                    from: '919876543210',
                    type: 'text',
                    text: { body: 'Hi' },
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      sendTyping: async (id) => {
        typedIds.push(id);
        return true;
      },
      sendText: async () => true,
    }
  );
  assert.deepEqual(typedIds, ['wamid.abc']);
  closeDb();
});
