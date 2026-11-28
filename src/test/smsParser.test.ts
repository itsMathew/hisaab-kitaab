import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDb, insertPayment } from '../db';
import { parseBankSms } from '../nlu/smsParser';

test('parseBankSms parses HDFC/SBI UPI debit SMS', () => {
  const sms =
    'Rs. 500.00 debited from A/c XX1234 on 25-Nov-26 to Rahul Sharma via UPI. UPI Ref No 633219845123.';
  const parsed = parseBankSms(sms);

  assert.equal(parsed.type, 'debit');
  if (parsed.type === 'debit') {
    assert.equal(parsed.amount, 500);
    assert.equal(parsed.payee, 'Rahul Sharma');
    assert.equal(parsed.method, 'upi');
    assert.equal(parsed.date, '2026-11-25');
    assert.equal(parsed.reference, '633219845123');
    assert.equal(parsed.last4, '1234');
  }
});

test('parseBankSms parses bank card/merchant debit SMS', () => {
  const sms =
    'INR 1,850 spent on Card ending 4321 at BESCOM Electricity on 24/11/2026. Ref# TXN889911.';
  const parsed = parseBankSms(sms);

  assert.equal(parsed.type, 'debit');
  if (parsed.type === 'debit') {
    assert.equal(parsed.amount, 1850);
    assert.equal(parsed.payee, 'BESCOM Electricity');
    assert.equal(parsed.method, 'bank');
    assert.equal(parsed.date, '2026-11-24');
    assert.equal(parsed.reference, 'TXN889911');
    assert.equal(parsed.last4, '4321');
  }
});

test('parseBankSms ignores credits, OTPs, and promotional SMS', () => {
  const credit = parseBankSms('Rs 2,500.00 credited to A/c XX1234 on 27-Nov-26. Ref 112233.');
  assert.deepEqual(credit, { type: 'ignored', reason: 'credit' });

  const otp = parseBankSms('Your OTP for transaction of Rs 500 is 482910. Do not share with anyone.');
  assert.deepEqual(otp, { type: 'ignored', reason: 'otp' });

  const promo = parseBankSms('Exclusive offer! Get flat 20% cashback and pre-approved loan up to Rs 5,00,000. Apply now!');
  assert.deepEqual(promo, { type: 'ignored', reason: 'promotion' });
});

test('SMS duplicate reference number is dropped by insertPayment', async () => {
  const db = await createTestDb();
  const sms =
    'Rs 620 debited from A/c XX9876 on 27-11-2026 paid to Apollo Medical via UPI. UTR 778899001122.';
  const parsed = parseBankSms(sms);
  assert.equal(parsed.type, 'debit');

  if (parsed.type === 'debit') {
    const first = insertPayment(db, {
      amount: parsed.amount,
      payee: parsed.payee,
      method: parsed.method,
      date: parsed.date,
      source: 'sms',
      reference: parsed.reference,
    });
    assert.equal(first.inserted, true);

    const second = insertPayment(db, {
      amount: parsed.amount,
      payee: parsed.payee,
      method: parsed.method,
      date: parsed.date,
      source: 'sms',
      reference: parsed.reference,
    });
    assert.equal(second.inserted, false);
    assert.equal(second.duplicate, true);
  }
  db.close();
});

test('parseBankSms parses ICICI Bank credited-payee and UPI:digits ignoring SMS BLOCK number', () => {
  const sms =
    'ICICI Bank Acct XX999 debited for Rs 1250.00 on 23-Nov-26; Rohan Verma  credited. UPI:998877665544. Call 18002662 for dispute. SMS BLOCK 999 to 9876543210.';
  const parsed = parseBankSms(sms);

  assert.equal(parsed.type, 'debit');
  if (parsed.type === 'debit') {
    assert.equal(parsed.amount, 1250);
    assert.equal(parsed.payee, 'Rohan Verma');
    assert.equal(parsed.method, 'upi');
    assert.equal(parsed.date, '2026-11-23');
    assert.equal(parsed.reference, '998877665544');
    assert.equal(parsed.last4, '999');
  }
});
