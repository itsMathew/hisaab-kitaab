import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from '../config';
import { checkPayment, closeDb, getDb } from '../db';
import { createApp } from '../index';
import { handleIncomingTextMessage } from '../whatsapp/handler';

test('POST /api/transactions returns key not set when PAIRING_CODE is missing', async () => {
  const prev = config.pairingCode;
  config.pairingCode = '';
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const res = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whatsappNumber: '919876543210', payments: [] }),
    });
    assert.equal(res.status, 503);
    const json = (await res.json()) as { error?: string };
    assert.equal(json.error, 'key not set');
  } finally {
    config.pairingCode = prev;
    server.close();
    closeDb();
  }
});

test('POST /api/transactions rejects invalid bearer token and invalid payload', async () => {
  const prev = config.pairingCode;
  config.pairingCode = 'secret-pair-123';
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const unauth = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong' },
      body: JSON.stringify({ whatsappNumber: '919876543210', payments: [] }),
    });
    assert.equal(unauth.status, 401);

    const badNum = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-pair-123' },
      body: JSON.stringify({ whatsappNumber: '+91-abc', payments: [] }),
    });
    assert.equal(badNum.status, 400);
  } finally {
    config.pairingCode = prev;
    server.close();
    closeDb();
  }
});

test('POST /api/transactions inserts per-user payments and skips duplicates', async () => {
  const prev = config.pairingCode;
  config.pairingCode = 'secret-pair-123';
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const payload = {
      whatsappNumber: '919876543210',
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
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-pair-123' },
      body: JSON.stringify(payload),
    });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { inserted: 2, skipped: 0 });

    // Retry same payload -> idempotent skip
    const second = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-pair-123' },
      body: JSON.stringify(payload),
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { inserted: 0, skipped: 2 });

    // Verify stored under 919876543210 only
    const db = getDb();
    assert.equal(checkPayment(db, { userId: '919876543210', payee: 'MSEDCL' }).length, 1);
    assert.equal(checkPayment(db, { payee: 'MSEDCL' }).length, 0);
  } finally {
    config.pairingCode = prev;
    server.close();
    closeDb();
  }
});

test('per-user pairing code generated via "pair" routes uploads to that WhatsApp user', async () => {
  const prev = config.pairingCode;
  config.pairingCode = '';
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

    const wrongNumRes = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify({
        whatsappNumber: '919999999999',
        payments: [],
      }),
    });
    assert.equal(wrongNumRes.status, 401);

    const uploadRes = await fetch(`http://127.0.0.1:${port}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify({
        whatsappNumber: '917777888899',
        payments: [
          {
            amount: 450,
            payee: 'City Pharmacy',
            method: 'upi',
            reference: 'REF-PER-USER-1',
            timestamp: '2026-11-28T12:00:00+05:30',
          },
        ],
      }),
    });
    assert.equal(uploadRes.status, 200);
    assert.deepEqual(await uploadRes.json(), { inserted: 1, skipped: 0 });

    const db = getDb();
    assert.equal(checkPayment(db, { userId: '917777888899', payee: 'City Pharmacy' }).length, 1);
    assert.equal(checkPayment(db, { userId: '919876543210', payee: 'City Pharmacy' }).length, 0);
  } finally {
    config.pairingCode = prev;
    server.close();
    closeDb();
  }
});
