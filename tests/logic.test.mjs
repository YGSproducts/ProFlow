// Run: node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, toNet, summary, money, today, shortDate } from '../js/logic.js';
test('amounts', () => {
  assert.equal(parseMoney(''), null); assert.equal(parseMoney('1,250.50 ₪'), 1250.5); assert.equal(parseMoney('.5'), 0.5);
  for (const bad of ['abc', '-5', '1.234', '1.2.3', '.']) assert.ok(Number.isNaN(parseMoney(bad)), bad);
});
test('VAT', () => { assert.equal(toNet(1180, 18), 1000); assert.equal(toNet(100, 18), 84.75); assert.equal(toNet(100, 0), 100); });
test('project summary', () => {
  const s = summary({ price: '86000', added: '4250', budget: '58000', received: '55000', paid: '17300', spent: '14700' });
  assert.deepEqual([s.total, s.left, s.cost, s.budgetLeft, s.balance, s.profit, s.overBudget], [90250, 35250, 32000, 26000, 23000, 58250, false]);
  const o = summary({ price: 0, added: 0, budget: 0, received: 0, paid: 5, spent: 0 });
  assert.equal(o.percent, 0); assert.equal(o.overBudget, false);
});
test('display', () => { assert.match(money(-11240), /−11,240 ₪/); assert.match(money(84.75, true), /84\.75/); assert.equal(shortDate('2026-12-05'), '5.12.26'); assert.equal(today(new Date(2026, 0, 3)), '2026-01-03'); });
