import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPayment, closeDb, getDb } from '../db';
import { createApp } from '../index';
import { handleIncomingTextMessage } from '../whatsapp/handler';

test('POST /api/transactions rejects missing or invalid pairing code with 401', async () => {
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const noAuth = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payments: [] }),
    });
    assert.equal(noAuth.status, 401);

    const badAuth = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer HK-INVALID' },
      body: JSON.stringify({ payments: [] }),
    });
    assert.equal(badAuth.status, 401);
  } finally {
    server.close();
    closeDb();
  }
});

test('POST /api/transactions rejects non-array payments with 400', async () => {
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const pairReply = await handleIncomingTextMessage({
      userId: '919876543210',
      text: 'pair',
      preferredLanguage: 'en',
    });
    const code = pairReply.reply.match(/HK-[A-Z0-9]{6}/)![0];

    const res = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify({ payments: 'not-an-array' }),
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
    closeDb();
  }
});

test('per-user pairing code routes uploads to that WhatsApp user and skips duplicates', async () => {
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const simPair = await handleIncomingTextMessage({
      userId: 'simulator-user',
      text: 'pair',
      preferredLanguage: 'en',
    });
    assert.match(simPair.reply, /only available on WhatsApp/i);

    const pairReply = await handleIncomingTextMessage({
      userId: '917777888899',
      text: 'pair',
      preferredLanguage: 'en',
    });
    const codeMatch = pairReply.reply.match(/HK-[A-Z0-9]{6}/);
    assert.ok(codeMatch, `Expected HK-XXXXXX code in: ${pairReply.reply}`);
    const code = codeMatch[0];

    const payload = {
      payments: [
        {
          amount: 1240.0,
          payee: 'MSEDCL',
          method: 'upi',
          reference: '432198765432',
          accountLast4: '1234',
          timestamp: '2026-11-05T10:42:00+05:30',
          senderId: 'HDFCBK',
          confidence: 0.95,
        },
        {
          amount: 350,
          payee: 'Metro Card',
          method: 'card',
          accountLast4: '5678',
          timestamp: '2026-11-06T09:15:00+05:30',
          senderId: 'ICICIB',
          confidence: 0.9,
        },
      ],
    };

    const first = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify(payload),
    });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { inserted: 2, skipped: 0 });

    const second = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify(payload),
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { inserted: 0, skipped: 2 });

    const db = getDb();
    assert.equal(checkPayment(db, { userId: '917777888899', payee: 'MSEDCL' }).length, 1);
    assert.equal(checkPayment(db, { userId: '919876543210', payee: 'MSEDCL' }).length, 0);
  } finally {
    server.close();
    closeDb();
  }
});
