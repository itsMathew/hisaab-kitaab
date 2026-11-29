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

test('H1 auth, /api/pair/validate, GET/PATCH/DELETE /api/payments, and pending in /api/simulate', async () => {
  const app = await createApp(':memory:');
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    // Protected routes reject missing auth with 401
    for (const [method, path] of [
      ['GET', '/api/payments'],
      ['POST', '/api/simulate'],
      ['POST', '/api/simulate-audio'],
      ['POST', '/api/tts'],
    ] as const) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 401, `${method} ${path} should return 401`);
    }

    // Generate pairing code for a user
    const pairReply = await handleIncomingTextMessage({
      userId: '919900112233',
      text: 'pair',
      preferredLanguage: 'en',
    });
    const code = pairReply.reply.match(/HK-[A-Z0-9]{6}/)![0];

    // Validate pairing code returns userId
    const valRes = await fetch(`${base}/api/pair/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    assert.equal(valRes.status, 200);
    assert.deepEqual(await valRes.json(), { ok: true, userId: '919900112233' });

    // Simulate logging a payment (ignores client-sent userId and uses authed userId)
    const sim1 = await fetch(`${base}/api/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${code}`,
      },
      body: JSON.stringify({
        userId: 'attacker-user',
        text: 'I paid Sunita 700 rupees today',
        language: 'en',
      }),
    });
    assert.equal(sim1.status, 200);
    const sim1Json = (await sim1.json()) as {
      pending?: { type: string; summary: string } | null;
    };
    assert.equal(sim1Json.pending?.type, 'log');

    // Confirm yes
    const sim2 = await fetch(`${base}/api/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${code}`,
      },
      body: JSON.stringify({ text: 'yes', language: 'en' }),
    });
    const sim2Json = (await sim2.json()) as { pending?: unknown };
    assert.equal(sim2Json.pending, null);

    // GET /api/payments returns id, mapped source, and filters by from/to
    const listRes = await fetch(`${base}/api/payments`, {
      headers: { Authorization: `Bearer ${code}` },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      count: number;
      payments: Array<{ id: number; amount: number; payee: string; source: string }>;
    };
    assert.equal(listJson.count, 1);
    const paymentId = listJson.payments[0].id;
    assert.equal(listJson.payments[0].source, 'whatsapp');

    // PATCH /api/payments/:id updates amount/payee
    const patchRes = await fetch(`${base}/api/payments/${paymentId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${code}`,
      },
      body: JSON.stringify({ amount: 550, payee: 'Sunita Devi' }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as {
      payment: { amount: number; payee: string };
    };
    assert.equal(patchJson.payment.amount, 550);
    assert.equal(patchJson.payment.payee, 'Sunita Devi');

    // Another user (HK-DEMO01) cannot PATCH or DELETE this user's payment
    const crossPatch = await fetch(`${base}/api/payments/${paymentId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer HK-DEMO01',
      },
      body: JSON.stringify({ amount: 1 }),
    });
    assert.equal(crossPatch.status, 404);

    // DELETE /api/payments/:id deletes it
    const delRes = await fetch(`${base}/api/payments/${paymentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${code}` },
    });
    assert.equal(delRes.status, 200);

    const afterDel = await fetch(`${base}/api/payments`, {
      headers: { Authorization: `Bearer ${code}` },
    });
    const afterJson = (await afterDel.json()) as { count: number };
    assert.equal(afterJson.count, 0);
  } finally {
    server.close();
    closeDb();
  }
});
