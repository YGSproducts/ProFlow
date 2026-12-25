/* Screens, navigation and actions. */
import * as api from './api.js?v=20261225165138';
import * as view from './views.js?v=20261225165138';
import { groupDigits, parseMoney, toNet, money, today, summary } from './logic.js?v=20261225165138';

const root = document.getElementById('app');
let user = null, vatRate = 18, screen = null, turn = 0;

const show = (markup) => { root.innerHTML = markup.text; };
const go = (hash, replace) => {
  if (location.hash === hash) return route();
  if (replace) { history.replaceState(null, '', hash); route(); } else location.hash = hash;
};

/* ---------- Navigation ---------- */
async function route() {
  const mine = ++turn;                       // a slower, older screen must not cover a newer one
  if (!user) { screen = null; return show(view.login()); }
  const [, page = '', id, sub, key] = location.hash.split('/');
  show(view.loading());
  try {
    const next = await load(page, id, sub, key);
    if (mine !== turn) return;
    screen = next;
    show(next.markup);
    scrollTo(0, 0);
    showNet();
  } catch (error) {
    if (mine !== turn) return;
    console.error(error);
    show(view.failure('לא הצלחנו לטעון את הנתונים. בדקו את החיבור לאינטרנט.'));
  }
}

async function load(page, id, sub, key) {
  if (page === 'new') return { markup: view.projectForm(null) };
  if (page === 'settings') return { markup: view.settingsPage({ vatRate, email: user.email }) };
  if (page === 'p') {
    const p = await api.projects.get(id);
    if (!p) return { markup: view.failure('הפרויקט לא נמצא.') };
    if (sub === 'edit') return { p, markup: view.projectForm(p) };
    if (sub === 'entry' || sub === 't' || sub === 'a') return entryScreen(p, sub, key);
    const tab = sub === 'additions' ? 'additions' : 'money';
    const items = await api[tab === 'money' ? 'transactions' : 'additions'].list(p.id);
    return { p, items, markup: view.project({ p, tab, items }) };
  }
  const data = { list: await api.projects.list(), done: page === 'done', query: '' };
  return { home: data, markup: view.home(data) };
}

async function entryScreen(p, sub, key) {
  let row = null, kind = sub === 'entry' && view.KINDS[key] ? key : 'expense';
  if (sub !== 'entry') {
    row = (await api[sub === 'a' ? 'additions' : 'transactions'].list(p.id)).find((x) => x.id === key);
    if (!row) return { markup: view.failure('הרישום לא נמצא.') };
    kind = sub === 'a' ? 'addition' : row.kind;
  }
  const people = kind === 'payment' && !row ? await api.knownProfessionals() : [];
  return { p, kind, row, markup: view.entryForm({ p, kind, row, people, vatRate, date: today() }) };
}

/* ---------- Forms ---------- */
class Invalid extends Error {}
const need = (ok, message) => { if (!ok) throw new Invalid(message); };
function readMoney(value, label) {
  const n = parseMoney(value);
  need(!Number.isNaN(n), `${label}: צריך להזין מספר, עד שתי ספרות אחרי הנקודה.`);
  need(n === null || n < 1e9, `${label}: הסכום גדול מדי.`);
  return n;
}

const submit = {
  async login(f) {
    try { await api.auth.signIn(f.email.trim(), f.password); }
    catch (error) { throw new Invalid(error.status === 400 ? 'המייל או הסיסמה לא נכונים.' : 'הכניסה נכשלה. בדקו את החיבור ונסו שוב.'); }
  },
  async project(f) {
    need(f.name.trim(), 'צריך למלא שם פרויקט.');
    const row = {
      name: f.name.trim(), client_name: f.client_name.trim(), client_phone: f.client_phone.trim(),
      price: readMoney(f.price, 'עלות הפרויקט ללקוח') ?? 0,
      budget_payments: readMoney(f.budget_payments, 'תקציב לתשלומים') ?? 0, budget_purchases: readMoney(f.budget_purchases, 'תקציב לקניות') ?? 0
    };
    const { id } = screen.p ? await api.projects.update(screen.p.id, row) : await api.projects.create(row);
    go(`#/p/${id}`, true);
  },
  async entry(f) {
    const { p, kind, row } = screen, isAddition = kind === 'addition';
    const typed = readMoney(f.amount, isAddition ? 'מחיר ליחידה' : 'סכום');
    const net = typed === null ? null : f.with_vat ? toNet(typed, vatRate) : typed;
    need(isAddition || net > 0, 'צריך להזין סכום.');
    if (isAddition) {
      need(f.description.trim(), 'צריך לכתוב מה הלקוח ביקש.');
      const quantity = readMoney(f.quantity, 'כמות') ?? 1;
      need(quantity > 0, 'הכמות צריכה להיות גדולה מאפס.');
      need(net || !row?.approved_at, 'לתוספת מאושרת חייב להיות מחיר.');
      const data = { description: f.description.trim(), quantity, unit_price: net || null };
      await (row ? api.additions.update(row.id, data) : api.additions.create({ ...data, project_id: p.id }));
      return go(`#/p/${p.id}/additions`, true);
    }
    const party = (f.party ?? '').trim();
    need(kind === 'receipt' || party, `חסר: ${view.KINDS[kind].who}.`);
    need(f.occurred_on, 'צריך לבחור תאריך.');
    const data = { party, trade: (f.trade ?? '').trim(), note: f.note.trim(), amount: net, vat_rate: f.with_vat ? vatRate : null, occurred_on: f.occurred_on };
    await (row ? api.transactions.update(row.id, data) : api.transactions.create({ ...data, kind, project_id: p.id }));
    go(`#/p/${p.id}`, true);
  },
  async settings(f) {
    const rate = parseMoney(f.vat_rate);
    need(rate !== null && rate >= 0 && rate <= 100, 'צריך להזין מספר בין 0 ל-100.');
    await api.settings.saveVatRate(rate, user.id);
    vatRate = rate;
    go('#/', true);
  }
};

root.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target, button = form.querySelector('.main'), error = form.querySelector('.error');
  if (button.disabled) return;
  button.disabled = true; error.textContent = '';
  try { await submit[form.dataset.form](Object.fromEntries(new FormData(form))); }
  catch (e) {
    if (!(e instanceof Invalid)) console.error(e);
    error.textContent = e instanceof Invalid ? e.message : 'השמירה נכשלה. הפרטים נשארו כאן, אפשר לנסות שוב.';
    error.scrollIntoView({ block: 'center' });
  } finally { button.disabled = false; }
});

/* ---------- Buttons ---------- */
const act = {
  retry: () => route(),
  pick: (b) => { const f = root.querySelector('form'); f.party.value = b.dataset.name; f.trade.value = b.dataset.trade; },
  approve: async (b) => { await api.additions.update(b.dataset.id, { approved_at: new Date().toISOString() }); await route(); },
  unapprove: async () => { await api.additions.update(screen.row.id, { approved_at: null }); go(`#/p/${screen.p.id}/additions`, true); },
  'toggle-done': async () => {
    const { p } = screen, s = summary(p), open = [];
    if (!p.completed_at) {
      if (s.left > 0) open.push(`נשאר לגבות ${money(s.left)}`);
      if (p.open_additions > 0) open.push(`תוספות שלא אושרו: ${p.open_additions}`);
      if (!confirm(['לסיים את הפרויקט?', ...open, 'אפשר לפתוח אותו מחדש בכל רגע.'].join('\n'))) return;
    }
    await api.projects.update(p.id, { completed_at: p.completed_at ? null : new Date().toISOString() });
    go(p.completed_at ? '#/' : '#/done');
  },
  'delete-project': async () => {
    if (!confirm(`למחוק את "${screen.p.name}" עם כל הרישומים שלו?\nאי אפשר לשחזר.`)) return;
    await api.projects.remove(screen.p.id); go('#/', true);
  },
  'delete-entry': async () => {
    if (!confirm('למחוק את הרישום? אי אפשר לשחזר.')) return;
    const { p, kind, row } = screen, isAddition = kind === 'addition';
    await (isAddition ? api.additions : api.transactions).remove(row.id);
    go(`#/p/${p.id}${isAddition ? '/additions' : ''}`, true);
  },
  'sign-out': () => api.auth.signOut()
};

root.addEventListener('click', async (event) => {
  const swap = event.target.closest('a[data-replace]');
  if (swap) { event.preventDefault(); return go(swap.getAttribute('href'), true); }
  const button = event.target.closest('button[data-do]');
  if (!button || button.disabled) return;
  button.disabled = true;
  try { await act[button.dataset.do](button); }
  catch (error) { console.error(error); alert('הפעולה נכשלה. בדקו את החיבור ונסו שוב.'); }
  finally { button.disabled = false; }
});

/* ---------- Typing ---------- */
function showNet() {
  const out = document.getElementById('net');
  if (!out) return;
  const f = out.closest('form'), typed = parseMoney(f.amount.value);
  out.textContent = f.with_vat.checked && typed ? `לפני מע"מ: ${money(toNet(typed, vatRate), true)}` : '';
}
/* Adds the thousands commas while typing and keeps the cursor after the same digit. */
function groupField(input) {
  const grouped = groupDigits(input.value);
  if (grouped === input.value) return;
  let before = input.value.slice(0, input.selectionStart).replace(/[^\d.]/g, '').length, at = 0;
  while (before > 0 && at < grouped.length) if (grouped[at++] !== ',') before--;
  input.value = grouped;
  input.setSelectionRange(at, at);
}
root.addEventListener('input', (event) => {
  if ('money' in event.target.dataset) groupField(event.target);
  if (event.target.dataset.input === 'amount') showNet();
  if (event.target.dataset.input === 'search') {
    screen.home.query = event.target.value;
    document.getElementById('cards').innerHTML = view.cards(screen.home).text;
  }
});

/* ---------- Start ---------- */
addEventListener('hashchange', route);
show(view.loading());
api.auth.onChange((next) => {
  if (next?.id === user?.id && screen !== null) return;   // token refresh, same person
  user = next;
  // Supabase must finish its own callback before new requests are made
  setTimeout(async () => {
    if (user) { try { vatRate = await api.settings.vatRate(); } catch (error) { console.error(error); } }
    route();
  });
});
