import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPayment, createTestDb, insertPayment } from '../db';
import { parseWithRules, resolveDateRange } from '../nlu';
import { parseWithLlm } from '../nlu/llmParser';
import { handleIncomingTextMessage } from '../whatsapp/handler';

test('resolveDateRange handles English and Hindi date phrases', () => {
  const fixedNow = new Date(2026, 10, 27); // 2026-11-27
  assert.deepEqual(resolveDateRange('today', fixedNow), {
    from: '2026-11-27',
    to: '2026-11-27',
    label: 'today',
  });
  assert.deepEqual(resolveDateRange('आज', fixedNow), {
    from: '2026-11-27',
    to: '2026-11-27',
    label: 'today',
  });
  assert.deepEqual(resolveDateRange('yesterday', fixedNow), {
    from: '2026-11-26',
    to: '2026-11-26',
    label: 'yesterday',
  });
  assert.deepEqual(resolveDateRange('last week', fixedNow), {
    from: '2026-11-20',
    to: '2026-11-27',
    label: 'last_week',
  });
  assert.deepEqual(resolveDateRange('पिछले हफ्ते', fixedNow), {
    from: '2026-11-20',
    to: '2026-11-27',
    label: 'last_week',
  });
  assert.deepEqual(resolveDateRange('इस महीने', fixedNow), {
    from: '2026-11-01',
    to: '2026-11-27',
    label: 'this_month',
  });
  assert.deepEqual(resolveDateRange('in October', fixedNow), {
    from: '2026-10-01',
    to: '2026-10-31',
    label: 'October',
  });
  assert.deepEqual(resolveDateRange('last month', fixedNow), {
    from: '2026-10-01',
    to: '2026-10-31',
    label: 'last_month',
  });
  assert.deepEqual(resolveDateRange('last 10 days', fixedNow), {
    from: '2026-11-17',
    to: '2026-11-27',
    label: 'last 10 days',
  });
});

test('parseWithRules extracts intents and slots for English and Hindi/Hinglish', () => {
  const q1 = parseWithRules('Did I pay Rahul 500?');
  assert.equal(q1.intent, 'check_payment');
  assert.equal(q1.payee, 'Rahul');
  assert.equal(q1.amount, 500);

  const q2 = parseWithRules('Have I paid my electricity bill?');
  assert.equal(q2.intent, 'check_payment');
  assert.equal(q2.payee, 'electricity bill');

  const q3 = parseWithRules('Where did my 3,000 go last week?');
  assert.equal(q3.intent, 'breakdown');
  assert.equal(q3.dateRange?.label, 'last_week');

  const q4 = parseWithRules('How much did I pay Sunita this month?');
  assert.equal(q4.intent, 'total_spent');
  assert.equal(q4.payee, 'Sunita');
  assert.equal(q4.dateRange?.label, 'this_month');

  const q5 = parseWithRules('I gave Sunita 700 rupees cash today');
  assert.equal(q5.intent, 'log_cash');
  assert.equal(q5.payee, 'Sunita');
  assert.equal(q5.amount, 700);
  assert.equal(q5.dateRange?.label, 'today');

  const q6 = parseWithRules('paanch sau Rahul ko diye');
  assert.equal(q6.amount, 500);
  assert.equal(q6.payee, 'Rahul');
});

test('cash confirmation flow saves only on yes and discards on no', async () => {
  const db = await createTestDb();

  const prompt = await handleIncomingTextMessage({
    userId: 'u-cash',
    text: 'I gave Sunita 700 rupees cash today',
    preferredLanguage: 'en',
    db,
  });
  assert.match(prompt.reply, /Noted: ₹700 cash to Sunita/i);
  assert.equal(checkPayment(db, { payee: 'Sunita', amount: 700 }).length, 0);

  const saved = await handleIncomingTextMessage({
    userId: 'u-cash',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });
  assert.match(saved.reply, /Saved: ₹700 cash to Sunita/i);
  assert.equal(checkPayment(db, { userId: 'u-cash', payee: 'Sunita', amount: 700 }).length, 1);

  // Test discard on "no"
  await handleIncomingTextMessage({
    userId: 'u-cash',
    text: 'I gave Rahul 300 rupees cash today',
    preferredLanguage: 'en',
    db,
  });
  const discarded = await handleIncomingTextMessage({
    userId: 'u-cash',
    text: 'no',
    preferredLanguage: 'en',
    db,
  });
  assert.match(discarded.reply, /didn't save/i);
  assert.equal(checkPayment(db, { userId: 'u-cash', payee: 'Rahul', amount: 300 }).length, 0);

  db.close();
});

test('disambiguation asks which payee when multiple match', async () => {
  const db = await createTestDb();
  const res = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'Did I pay groceries?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(res.reply, /Fresh Mart Groceries/);
  assert.match(res.reply, /Kirana Groceries/);
  db.close();
});

test('follow-up question reuses last payee from context', async () => {
  const db = await createTestDb();
  await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'How much did I pay Sunita this month?',
    preferredLanguage: 'en',
    db,
  });

  const followUp = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'How much total?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(followUp.reply, /1,500/);
  assert.match(followUp.reply, /Sunita/);
  db.close();
});

test('unknown input suggests sending text after two failures', async () => {
  const db = await createTestDb();
  const first = await handleIncomingTextMessage({
    userId: 'u-fail',
    text: 'blabla xyz',
    preferredLanguage: 'en',
    db,
  });
  assert.match(first.reply, /repeat/i);

  const second = await handleIncomingTextMessage({
    userId: 'u-fail',
    text: 'qwerty asdfg',
    preferredLanguage: 'en',
    db,
  });
  assert.match(second.reply, /as text/i);
  db.close();
});

test('parseWithLlm uses Sarvam Chat Completions when SARVAM_API_KEY is set', async () => {
  let calledUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: { model?: string } = {};
  const mockFetch: typeof fetch = async (url, init) => {
    calledUrl = String(url);
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '```json\n{"intent":"total_spent","amount":null,"payee":"Sunita","datePhrase":"this_month","targetLanguage":null}\n```',
            },
          },
        ],
      }),
      { status: 200 }
    );
  };

  const parsed = await parseWithLlm('is mahine Sunita ko kitna diya', new Date(2026, 10, 27), {
    sarvamApiKey: 'sarvam-key-123',
    fetchFn: mockFetch,
  });

  assert.equal(calledUrl, 'https://api.sarvam.ai/v1/chat/completions');
  assert.equal(capturedHeaders['api-subscription-key'], 'sarvam-key-123');
  assert.equal(capturedBody.model, 'sarvam-105b-conversations');
  assert.equal(parsed?.intent, 'total_spent');
  assert.equal(parsed?.payee, 'Sunita');
  assert.equal(parsed?.dateRange?.label, 'this_month');
});

test('Hindi Devanagari payee from LLM or rules matches English DB ledger', async () => {
  const db = await createTestDb();
  const res = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'क्या मैंने राहुल को 500 दिए?',
    preferredLanguage: 'hi',
    db,
  });
  assert.match(res.reply, /Rahul Sharma/);
  assert.match(res.reply, /500/);
  db.close();
});

test('asking about pani bill after gas bill does not reuse gas bill', async () => {
  const db = await createTestDb();
  const r1 = await handleIncomingTextMessage({
    userId: 'u-bills',
    text: 'gas bill?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(r1.reply, /gas bill/i);

  const r2 = await handleIncomingTextMessage({
    userId: 'u-bills',
    text: 'pani bill?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(r2.reply, /water bill|pani bill/i);
  assert.ok(!/gas bill/i.test(r2.reply));
  db.close();
});

test('logging water bill 2k can be queried as pani bill', async () => {
  const db = await createTestDb();
  await handleIncomingTextMessage({
    userId: 'u-water',
    text: 'I paid water bill 2k cash today',
    preferredLanguage: 'en',
    db,
  });
  await handleIncomingTextMessage({
    userId: 'u-water',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });

  const res = await handleIncomingTextMessage({
    userId: 'u-water',
    text: 'pani bill?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(res.reply, /2,000/);
  assert.match(res.reply, /water bill/i);
  db.close();
});

test('specific month duration query filters payments to that month', async () => {
  const db = await createTestDb();
  const octRes = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'How much did I pay Rahul in October?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(octRes.reply, /don't see a payment/i);

  const novRes = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'How much did I pay Rahul in November?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(novRes.reply, /500/);
  db.close();
});

test('Marathi and Malayalam language switching and replies work end-to-end', async () => {
  const db = await createTestDb();

  // Switch to Marathi
  const mrSwitch = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'मराठी',
    db,
  });
  assert.equal(mrSwitch.language, 'mr');
  assert.match(mrSwitch.reply, /मराठी/);

  // Devanagari query now replies in Marathi (using saved preference)
  const mrQuery = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'मी राहुल ला 500 दिले का?',
    db,
  });
  assert.equal(mrQuery.language, 'mr');
  assert.match(mrQuery.reply, /होय/);
  assert.match(mrQuery.reply, /Rahul Sharma/);

  // Malayalam script is unambiguous and replies in Malayalam
  const mlQuery = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'രാഹുൽ 500 കൊടുത്തോ?',
    db,
  });
  assert.equal(mlQuery.language, 'ml');
  assert.match(mlQuery.reply, /അതെ/);
  assert.match(mlQuery.reply, /Rahul Sharma/);

  db.close();
});

test('greeting "Hi" in English replies with greeting in English, not Hindi switch', async () => {
  const db = await createTestDb();
  const res = await handleIncomingTextMessage({
    userId: 'u-hi-greet',
    text: 'Hi',
    preferredLanguage: 'en',
    db,
  });
  assert.equal(res.language, 'en');
  assert.match(res.reply, /Namaste/i);
  db.close();
});

test('phonetic/fuzzy payee matching finds Mathew when queried as Matthew', async () => {
  const db = await createTestDb();
  await handleIncomingTextMessage({
    userId: 'u-mat',
    text: 'paid mathew 100 cash today',
    preferredLanguage: 'en',
    db,
  });
  await handleIncomingTextMessage({
    userId: 'u-mat',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });

  const res = await handleIncomingTextMessage({
    userId: 'u-mat',
    text: 'Did I pay Matthew?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(res.reply, /100/);
  assert.match(res.reply, /mathew/i);
  db.close();
});

test('rohan ko kitna does not falsely match Kirana Groceries (rashan)', async () => {
  const db = await createTestDb();
  const res = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'rohan ko kitna',
    preferredLanguage: 'hi',
    db,
  });
  assert.ok(!/Kirana Groceries/i.test(res.reply), `Unexpected match: ${res.reply}`);
  assert.match(res.reply, /Rohan/i);
  db.close();
});

test('disambiguation follow-up "Sunita Devi" resolves cleanly instead of looping', async () => {
  const db = await createTestDb();
  insertPayment(db, {
    userId: 'simulator-user',
    amount: 300,
    payee: 'Sunita',
    method: 'cash',
    date: '2026-11-30',
    source: 'voice',
  });

  const ask = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'when did I pay Sunita',
    preferredLanguage: 'en',
    db,
  });
  assert.match(ask.reply, /Sunita/);
  assert.match(ask.reply, /Sunita Devi/);

  const followUp = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'Sunita Devi',
    preferredLanguage: 'en',
    db,
  });
  assert.match(followUp.reply, /1,500/);
  assert.match(followUp.reply, /Sunita Devi/);
  assert.ok(!/Which one/i.test(followUp.reply));
  db.close();
});

test('open-ended payee queries ("anyone", "who all", "kisi ko") list payments and ignore last_payee', async () => {
  const db = await createTestDb();

  // Log two cash payments today for a dedicated user
  await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'I gave Rahul 500 cash today',
    preferredLanguage: 'en',
    db,
  });
  await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });

  await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'I gave Sunita 300 cash today',
    preferredLanguage: 'en',
    db,
  });
  await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });

  // Set last_payee to Rahul first
  await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'Did I pay Rahul?',
    preferredLanguage: 'en',
    db,
  });

  // Broad query must NOT leak last_payee (Rahul) and should return both Rahul and Sunita
  const anyoneRes = await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'did i send money to anyone today?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(anyoneRes.reply, /2 payments/i);
  assert.match(anyoneRes.reply, /800/);
  assert.match(anyoneRes.reply, /Rahul/i);
  assert.match(anyoneRes.reply, /Sunita/i);

  const whoAllRes = await handleIncomingTextMessage({
    userId: 'u-broad',
    text: 'who all did i send money to today?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(whoAllRes.reply, /2 payments/i);
  assert.match(whoAllRes.reply, /Rahul/i);
  assert.match(whoAllRes.reply, /Sunita/i);

  // Hinglish open-ended query
  const hiParsed = parseWithRules('kya maine aaj kisi ko paise bheje?');
  assert.equal(hiParsed.intent, 'list_payments');
  assert.equal(hiParsed.payee, null);
  assert.equal(hiParsed.isOpenEndedPayee, true);

  db.close();
});

test('"I paid Sunita 700 rupees today" logs payment after confirmation, and edit/delete work with confirmation', async () => {
  const db = await createTestDb();

  // 1. Log without saying "cash"
  const logPrompt = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'I paid Sunita 700 rupees today',
    preferredLanguage: 'en',
    db,
  });
  assert.match(logPrompt.reply, /Noted: ₹700 cash to Sunita/i);

  const logConfirm = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });
  assert.match(logConfirm.reply, /Saved: ₹700 cash to Sunita/i);
  assert.equal(checkPayment(db, { userId: 'u-edit', payee: 'Sunita', amount: 700 }).length, 1);

  // 2. Edit / correction: 700 -> 500
  const editPrompt = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'i want to make a correction i paid sunita 500 not 700',
    preferredLanguage: 'en',
    db,
  });
  assert.match(editPrompt.reply, /Update Sunita.*₹700.*₹500/i);

  const editConfirm = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });
  assert.match(editConfirm.reply, /Updated: Sunita changed from ₹700 to ₹500/i);
  assert.equal(checkPayment(db, { userId: 'u-edit', payee: 'Sunita', amount: 700 }).length, 0);
  assert.equal(checkPayment(db, { userId: 'u-edit', payee: 'Sunita', amount: 500 }).length, 1);

  // 3. Delete last payment
  const delPrompt = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'delete my last payment',
    preferredLanguage: 'en',
    db,
  });
  assert.match(delPrompt.reply, /Delete the ₹500 payment to Sunita/i);

  const delConfirm = await handleIncomingTextMessage({
    userId: 'u-edit',
    text: 'yes',
    preferredLanguage: 'en',
    db,
  });
  assert.match(delConfirm.reply, /Deleted: ₹500 payment to Sunita/i);
  assert.equal(checkPayment(db, { userId: 'u-edit', payee: 'Sunita' }).length, 0);

  // 4. Generic "i want to remove a payment" and "delete <payee>" parsing
  const remParsed = parseWithRules('i want to remove a payment');
  assert.equal(remParsed.intent, 'delete_payment');
  assert.equal(remParsed.payee, null);

  const delPayeeParsed = parseWithRules('delete Rahul 500');
  assert.equal(delPayeeParsed.intent, 'delete_payment');
  assert.equal(delPayeeParsed.payee, 'Rahul');
  assert.equal(delPayeeParsed.amount, 500);

  db.close();
});

test('asking "Did I pay anyone 500 last week?" does not reuse previous payee', async () => {
  const db = await createTestDb();
  await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'Did I pay Sunita?',
    preferredLanguage: 'en',
    db,
  });

  const anyoneRes = await handleIncomingTextMessage({
    userId: 'simulator-user',
    text: 'Did I pay anyone 500 last week?',
    preferredLanguage: 'en',
    db,
  });
  assert.match(anyoneRes.reply, /Rahul Sharma/);
  assert.match(anyoneRes.reply, /500/);
  assert.ok(!/Sunita/i.test(anyoneRes.reply));
  db.close();
});
