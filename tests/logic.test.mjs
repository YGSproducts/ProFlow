// Run: node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupDigits, parseMoney, withVat, transferState, summary, money, today, shortDate } from '../js/logic.js';
test('amounts', () => {
  assert.equal(parseMoney(''), null); assert.equal(parseMoney('1,250.50 ₪'), 1250.5); assert.equal(parseMoney('.5'), 0.5);
  for (const bad of ['abc', '-5', '1.234', '1.2.3', '.']) assert.ok(Number.isNaN(parseMoney(bad)), bad);
});
test('commas', () => {
  for (const [a, b] of [['1000', '1,000'], ['999', '999'], ['1234567.5', '1,234,567.5'], ['12.', '12.'], ['.5', '0.5'], ['1000.999', '1,000.99'], ['1,0000', '10,000'], ['', ''], ['0', '0'], ['007', '7']]) assert.equal(groupDigits(a), b);
});
test('VAT display', () => { assert.equal(withVat(100), 118); assert.equal(withVat(84.75), 100.01); assert.equal(withVat(0), 0); });
test('project summary', () => {
  const s = summary({ price: '86000', added: '4250', budget_payments: '20000', budget_purchases: '10000', received: '55000', paid: '17300', paid_out: '17300', spent: '14700' });
  assert.deepEqual([s.total, s.left, s.cost, s.payments.left, s.purchases.over, s.whole.over, s.overrun, s.balance, s.profit], [90250, 35250, 32000, 2700, 4700, 2000, 4700, 23000, 58250]);
  const o = summary({ price: 0, added: 0, budget_payments: 0, budget_purchases: 0, received: 0, paid: 5, paid_out: 0, spent: 0 });
  assert.equal(o.percent, 0); assert.equal(o.overrun, 0); assert.equal(o.whole.set, false);
});
test('expected profit', () => {
  const p = { price: 50000, added: 0, budget_payments: 10000, budget_purchases: 4000, received: 0, paid: 0, paid_out: 0, spent: 9000, completed_at: null };
  assert.equal(summary(p).expectedProfit, 31000); assert.equal(summary({ ...p, completed_at: 'x' }).expectedProfit, 41000);
  assert.equal(summary({ ...p, spent: 0 }).expectedProfit, 36000);
});
test('transfers in parts', () => {
  const pay = (...sums) => transferState({ amount: 1000, payouts: sums.map((amount) => ({ amount })) });
  assert.deepEqual(pay(), { sent: 0, left: 1000, status: 'none' }); assert.deepEqual(pay(300.1, 99.9), { sent: 400, left: 600, status: 'part' }); assert.equal(pay(400, 600).status, 'full');
  const s = summary({ price: 5000, added: 0, budget_payments: 0, budget_purchases: 0, received: 2000, paid: 1000, paid_out: 400, spent: 100 });
  assert.equal(s.owed, 600); assert.equal(s.balance, 1500); assert.equal(s.cost, 1100);
});
test('display', () => { assert.match(money(-11240), /−11,240 ₪/); assert.match(money(84.75, true), /84\.75/); assert.equal(shortDate('2026-12-05'), '5.12.26'); assert.equal(today(new Date(2026, 0, 3)), '2026-01-03'); });
