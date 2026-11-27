import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDevanagariDigits, parseNumberAmount } from '../nlu/numberWords';

test('normalizeDevanagariDigits converts Devanagari numerals to ASCII', () => {
  assert.equal(normalizeDevanagariDigits('३५००'), '3500');
  assert.equal(normalizeDevanagariDigits('१२३४५६७८९०'), '1234567890');
});

test('parseNumberAmount handles Devanagari digits and हजार phrases from Sarvam', () => {
  assert.equal(parseNumberAmount('३ हजार'), 3000);
  assert.equal(parseNumberAmount('राहुल को ५०० दिए'), 500);
  assert.equal(parseNumberAmount('light bill 3 hazaar'), 3000);
  assert.equal(parseNumberAmount('paanch sau Rahul ko diye'), 500);
  assert.equal(parseNumberAmount('3k'), 3000);
});
