/* Business rules only: no page, no network. All stored amounts exclude VAT. */

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/* '' -> null (nothing typed), a valid amount -> number, anything else -> NaN */
export function parseMoney(text) {
  const clean = String(text ?? '').replace(/[\s,₪\u2066\u2069]/g, '');
  if (clean === '') return null;
  return /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(clean) ? Number(clean) : NaN;
}

/* What an amount field shows: 1234567.5 -> 1,234,567.5. Keeps a half-typed '12.' as it is. */
export function groupDigits(text) {
  const clean = String(text ?? '').replace(/[^\d.]/g, ''), dot = clean.indexOf('.');
  const whole = (dot < 0 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, '');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return dot < 0 ? grouped : `${grouped || '0'}.${clean.slice(dot + 1).replace(/\./g, '').slice(0, 2)}`;
}

/* Display only. What is saved is always the amount without VAT. */
export const VAT_RATE = 18;
export const withVat = (net) => round2(net * (100 + VAT_RATE) / 100);

/* A budget of 0 means "not set", so it is never reported as exceeded. */
const budgetLine = (budget, used) => ({ budget, used, set: budget > 0, percent: budget > 0 ? Math.min(100, used / budget * 100) : 0, left: round2(budget - used), over: budget > 0 ? round2(Math.max(0, used - budget)) : 0 });

export function summary(p) {
  const total = round2(+p.price + +p.added);
  const cost = round2(+p.paid + +p.spent);
  const received = +p.received, owed = round2(+p.paid - +p.paid_out);   // agreed with professionals, not transferred yet
  const payments = budgetLine(+p.budget_payments, +p.paid), purchases = budgetLine(+p.budget_purchases, +p.spent);
  /* Until the project ends, unspent budget still counts as a cost, so the profit is not shown too high. */
  const expectedCost = p.completed_at ? cost : round2(Math.max(payments.budget, payments.used) + Math.max(purchases.budget, purchases.used));
  return {
    expectedCost, expectedProfit: round2(total - expectedCost),
    total, cost, received, owed,
    left: round2(total - received),
    payments, purchases,
    whole: payments.set && purchases.set ? budgetLine(round2(payments.budget + purchases.budget), cost) : budgetLine(0, cost),
    overrun: round2(payments.over + purchases.over),
    balance: round2(received - +p.paid_out - +p.spent),
    profit: round2(total - cost),
    percent: total > 0 ? Math.min(100, Math.max(0, received / total * 100)) : 0
  };
}

/* A payment has an agreed amount, and the money may be transferred in parts. */
export function transferState(payment) {
  const sent = round2((payment.payouts ?? []).reduce((sum, x) => sum + +x.amount, 0)), left = round2(+payment.amount - sent);
  return { sent, left, status: sent === 0 ? 'none' : left > 0 ? 'part' : 'full' };
}

/* The isolate marks keep the minus and the shekel sign in place inside Hebrew text. */
export function money(n, exact = false) {
  const value = exact ? round2(+n) : Math.round(+n);
  const digits = Number.isInteger(value) ? 0 : 2;
  const text = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `\u2066${value < 0 ? '\u2212' : ''}${text} ₪\u2069`;
}

export function today(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}.${m}.${String(y).slice(2)}`;
}
