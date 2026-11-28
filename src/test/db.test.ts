import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkPayment,
  clearPendingCash,
  createTestDb,
  findMatchingPayees,
  getBreakdown,
  getPendingCash,
  getTotalSpent,
  getUserState,
  insertPayment,
  listPayments,
  setPendingCash,
  setUserLanguage,
  updateUserContext,
} from '../db';

test('createTestDb seeds realistic demo payments', async () => {
  const db = await createTestDb();
  const rows = listPayments(db);
  assert.ok(rows.length >= 5);
  assert.ok(rows.some((r) => r.payee.includes('Rahul')));
  assert.ok(rows.some((r) => r.payee.includes('Electricity')));
  assert.ok(rows.some((r) => r.payee.includes('Sunita')));
  db.close();
});

test('checkPayment and getTotalSpent filter by payee and amount', async () => {
  const db = await createTestDb();
  const rahul = checkPayment(db, { payee: 'Rahul', amount: 500 });
  assert.equal(rahul.length, 1);
  assert.equal(rahul[0].amount, 500);

  const sunitaTotal = getTotalSpent(db, { payee: 'Sunita' });
  assert.equal(sunitaTotal.total, 1500);
  assert.equal(sunitaTotal.count, 1);
  db.close();
});

test('findMatchingPayees detects multiple matching payees (e.g. groceries)', async () => {
  const db = await createTestDb();
  const matches = findMatchingPayees(db, 'groceries');
  assert.equal(matches.length, 2);
  db.close();
});

test('getBreakdown groups payments by payee descending', async () => {
  const db = await createTestDb();
  const { items, grandTotal } = getBreakdown(db, {});
  assert.ok(items.length >= 5);
  assert.ok(grandTotal > 0);
  assert.ok(items[0].total >= items[1].total);
  db.close();
});

test('insertPayment drops duplicate reference numbers', async () => {
  const db = await createTestDb();
  const first = insertPayment(db, {
    amount: 700,
    payee: 'Sunita',
    method: 'cash',
    date: '2026-11-27',
    source: 'voice',
    reference: 'REF-999',
  });
  assert.equal(first.inserted, true);

  const second = insertPayment(db, {
    amount: 700,
    payee: 'Sunita',
    method: 'cash',
    date: '2026-11-27',
    source: 'sms',
    reference: 'REF-999',
  });
  assert.equal(second.inserted, false);
  assert.equal(second.duplicate, true);
  db.close();
});

test('user state and pending cash persist per user', async () => {
  const db = await createTestDb();
  const initial = getUserState(db, 'user-1');
  assert.equal(initial.preferred_language, 'hi');

  setUserLanguage(db, 'user-1', 'en');
  updateUserContext(db, 'user-1', { lastPayee: 'Sunita', lastDateFrom: '2026-11-01', lastDateTo: '2026-11-30' });
  const updated = getUserState(db, 'user-1');
  assert.equal(updated.preferred_language, 'en');
  assert.equal(updated.last_payee, 'Sunita');

  setPendingCash(db, 'user-1', { amount: 700, payee: 'Sunita', date: '2026-11-27' });
  const pending = getPendingCash(db, 'user-1');
  assert.equal(pending?.amount, 700);
  assert.equal(pending?.payee, 'Sunita');

  clearPendingCash(db, 'user-1');
  assert.equal(getPendingCash(db, 'user-1'), null);
  db.close();
});

test('payments are isolated per userId while simulator-user keeps global seeded store', async () => {
  const db = await createTestDb();
  insertPayment(db, {
    userId: '918369934399',
    amount: 250,
    payee: 'Chaiwala',
    method: 'cash',
    date: '2026-11-28',
    source: 'voice',
  });

  assert.equal(checkPayment(db, { userId: '918369934399', payee: 'Rahul' }).length, 0);
  assert.equal(checkPayment(db, { userId: '918369934399', payee: 'Chaiwala' }).length, 1);
  assert.equal(checkPayment(db, { userId: '919999999999', payee: 'Chaiwala' }).length, 0);
  assert.equal(checkPayment(db, { payee: 'Rahul' }).length, 1); // simulator-user global store
  db.close();
});
