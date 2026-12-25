/* Screens, navigation and actions. */
import * as api from './api.js?v=20261225194754';
import * as view from './views.js?v=20261225194754';
import { workbook, backupSheets } from './backup.js?v=20261225194754';
import { groupDigits, parseMoney, transferState, withVat, money, today, summary } from './logic.js?v=20261225194754';

const root = document.getElementById('app');
let lastTab = 'money';                       // where the user came from, to return there
let filter = { project: null, kind: 'all' };   // which entries are shown, kept while moving inside one project
let gate = 'login';                          // what to show when nobody is signed in
let user = null, screen = null, turn = 0;

const show = (markup) => { root.innerHTML = markup.text; };
const go = (hash, replace) => {
  if (location.hash === hash) return route();
  if (replace) { history.replaceState(null, '', hash); route(); } else location.hash = hash;
};

/* ---------- Navigation ---------- */
async function route() {
  const mine = ++turn;                       // a slower, older screen must not cover a newer one
  if (!user) { screen = null; return show(gate === 'lost' ? view.lost() : view.login()); }
  const [, page = '', id, sub, key, extra] = location.hash.split('/');
  show(view.loading());
  try {
    const next = await load(page, id, sub, key, extra);
    if (mine !== turn) return;
    screen = next;
    show(next.markup);
    showGross();
    scrollTo(0, 0);
  } catch (error) {
    if (mine !== turn) return;
    console.error(error);
    show(view.failure('לא הצלחנו לטעון את הנתונים. בדקו את החיבור לאינטרנט.'));
  }
}

async function load(page, id, sub, key, extra) {
  if (page === 'new') return { markup: view.projectForm(null) };
  if (page === 'settings') return { markup: view.settingsPage({ email: user.email, noAccount: user.is_anonymous }) };
  if (page === 'p') {
    const p = await api.projects.get(id);
    if (!p) return { markup: view.failure('הפרויקט לא נמצא.') };
    if (sub === 'edit') return { p, markup: view.projectForm(p) };
    if (sub === 'entry' || sub === 't' || sub === 'a') return entryScreen(p, sub, key, extra);
    const tab = sub === 'additions' || sub === 'entries' ? sub : 'money';
    const items = tab === 'entries' ? await allEntries(p.id) : await api[tab === 'money' ? 'transactions' : 'additions'].list(p.id);
    lastTab = tab;
    if (filter.project !== p.id) filter = { project: p.id, kind: 'all' };
    return { p, items, markup: view.project({ p, tab, items, filter: filter.kind }) };
  }
  const data = { list: await api.projects.list(), done: page === 'done', query: '' };
  return { home: data, markup: view.home(data) };
}

async function allEntries(projectId) {
  const [money, extra] = await Promise.all([api.transactions.list(projectId), api.additions.list(projectId)]);
  return [...money.map((t) => ({ ...t, date: t.occurred_on })), ...extra.map((a) => ({ ...a, kind: 'addition', date: today(new Date(a.created_at)) }))]
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

const tabHash = (p, tab) => `#/p/${p.id}${tab === 'money' ? '' : `/${tab}`}`;
/* After saving or deleting, show the list that holds the entry. */
const listHash = ({ p, kind, row }) => tabHash(p, row && lastTab !== 'money' ? lastTab : kind === 'addition' ? 'additions' : 'entries');

async function entryScreen(p, sub, key, extra) {
  let row = null, kind = sub === 'entry' && view.KINDS[key] ? key : 'expense';
  if (sub !== 'entry') {
    row = (await api[sub === 'a' ? 'additions' : 'transactions'].list(p.id)).find((x) => x.id === key);
    if (!row) return { markup: view.failure('הרישום לא נמצא.') };
    kind = sub === 'a' ? 'addition' : row.kind;
    if (kind === 'payment' && extra === 'transfer') return { p, kind, row, markup: view.transferForm({ p, row, date: today() }) };
  }
  const people = kind === 'payment' && !row ? await api.knownProfessionals() : [];
  return { p, kind, row, markup: view.entryForm({ p, kind, row, people, date: today(), back: tabHash(p, lastTab) }) };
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
    const net = readMoney(f.amount, isAddition ? 'מחיר ליחידה' : 'סכום');
    need(isAddition || net > 0, 'צריך להזין סכום.');
    if (isAddition) {
      need(f.description.trim(), 'צריך לכתוב מה הלקוח ביקש.');
      const quantity = readMoney(f.quantity, 'כמות') ?? 1;
      need(quantity > 0, 'הכמות צריכה להיות גדולה מאפס.');
      need(net || !row?.approved_at, 'לתוספת מאושרת חייב להיות מחיר.');
      const data = { description: f.description.trim(), quantity, unit_price: net || null };
      await (row ? api.additions.update(row.id, data) : api.additions.create({ ...data, project_id: p.id }));
      return go(listHash(screen), true);
    }
    const party = (f.party ?? '').trim();
    need(kind === 'receipt' || party, `חסר: ${view.KINDS[kind].who}.`);
    need(f.occurred_on, 'צריך לבחור תאריך.');
    const data = { party, trade: (f.trade ?? '').trim(), note: f.note.trim(), amount: net, occurred_on: f.occurred_on };
    if (kind === 'payment' && row) need(net >= transferState(row).sent, `כבר הועברו ${money(transferState(row).sent, true)}. הסכום שסוכם לא יכול להיות נמוך מזה.`);
    if (kind === 'payment' && !row) {
      need(f.transferred, 'צריך לבחור אם הכסף כבר הועבר.');
      const sent = f.transferred === 'full' ? net : f.transferred === 'none' ? 0 : readMoney(f.part, 'כמה הועבר');
      need(f.transferred !== 'part' || sent > 0, 'צריך להזין כמה הועבר.');
      need(sent <= net, 'הסכום שהועבר גבוה מהסכום שסוכם.');
      await api.recordPayment(p.id, data, sent);
    } else await (row ? api.transactions.update(row.id, data) : api.transactions.create({ ...data, kind, project_id: p.id }));
    if (filter.kind !== 'all') filter.kind = kind;   // so the entry just saved is visible
    go(listHash(screen), true);
  },
  async transfer(f) {
    const { row } = screen, amount = readMoney(f.amount, 'כמה הועבר'), { left } = transferState(row);
    need(amount > 0, 'צריך להזין כמה הועבר.');
    need(amount <= left, `נשאר להעביר רק ${money(left, true)}. אם סוכם על יותר, מעדכנים קודם את הסכום שסוכם.`);
    need(f.paid_on, 'צריך לבחור תאריך.');
    await api.payouts.create({ transaction_id: row.id, amount, paid_on: f.paid_on });
    go(listHash(screen), true);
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

/* ---------- Questions before an action ---------- */
function ask(options) {
  const box = document.createElement('dialog');
  box.innerHTML = view.question(options).text;
  document.body.append(box);
  box.showModal();
  return new Promise((done) => box.addEventListener('close', () => { box.remove(); done(box.returnValue === 'yes'); }));
}

/* ---------- Buttons ---------- */
const act = {
  retry: () => route(),
  pick: (b) => { const f = root.querySelector('form'); f.party.value = b.dataset.name; f.trade.value = b.dataset.trade; },
  approve: async (b) => { await api.additions.update(b.dataset.id, { approved_at: new Date().toISOString() }); await route(); },
  unapprove: async () => { await api.additions.update(screen.row.id, { approved_at: null }); go(listHash(screen), true); },
  filter: (b) => {
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', String(x === b));
    filter.kind = b.dataset.kind;
    document.getElementById('new-entry').setAttribute('href', view.newEntryHash(screen.p, filter.kind));
    document.getElementById('entries').innerHTML = view.entryRows(screen, b.dataset.kind).text;
  },
  'toggle-done': async () => {
    const { p } = screen, s = summary(p), open = [];
    if (!p.completed_at) {
      if (s.left > 0) open.push(`נשאר לגבות ${money(s.left)}`);
      if (s.owed > 0) open.push(`נשאר להעביר לבעלי מקצוע ${money(s.owed)}`);
      if (p.open_additions > 0) open.push(`תוספות שלא אושרו: ${p.open_additions}`);
      if (!await ask({ title: 'לסיים את הפרויקט?', lines: [...open, 'אפשר לפתוח אותו מחדש בכל רגע.'], yes: 'סיום' })) return;
    }
    await api.projects.update(p.id, { completed_at: p.completed_at ? null : new Date().toISOString() });
    go(p.completed_at ? '#/' : '#/done');
  },
  'delete-project': async () => {
    const { p } = screen;
    if (!await ask({ title: 'האם אתה בטוח שאתה רוצה למחוק את הפרויקט?', lines: [`"${p.name}" יימחק עם כל הרישומים שלו. אי אפשר לשחזר.`], yes: 'מחיקה', danger: true })) return;
    await api.projects.remove(p.id); go('#/', true);
  },
  'delete-transfer': async (b) => {
    if (!await ask({ title: 'האם אתה בטוח שאתה רוצה למחוק את ההעברה?', lines: ['הסכום יחזור להופיע כסכום שעוד לא הועבר.'], yes: 'מחיקה', danger: true })) return;
    await api.payouts.remove(b.dataset.id); await route();
  },
  'delete-entry': async () => {
    if (!await ask({ title: 'האם אתה בטוח שאתה רוצה למחוק את הרישום?', lines: ['אי אפשר לשחזר.'], yes: 'מחיקה', danger: true })) return;
    const { kind, row } = screen;
    await (kind === 'addition' ? api.additions : api.transactions).remove(row.id);
    go(listHash(screen), true);
  },
  backup: async () => {
    const data = await api.everything();
    const file = new File([workbook(backupSheets(data))], `ProFlow-${today()}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    // A second tap is needed: phones allow saving a file only right after a tap
    if (!await ask({ title: 'הגיבוי מוכן', lines: [`פרויקטים: ${data.projects.length}, תנועות: ${data.transactions.length}, תוספות: ${data.additions.length}.`, 'כדאי לשמור אותו ב"קבצים" או לשלוח לעצמך.'], yes: 'שמירה' })) return;
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try { return await navigator.share({ files: [file] }); }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  },
  'sign-out': () => api.auth.signOut(),
  'to-login': async () => {
    if (await ask({ title: 'לעבור לחשבון עם מייל?', lines: ['הנתונים שנרשמו בלי חשבון לא יעברו אליו, ולא תהיה אליהם גישה.'], yes: 'מעבר', danger: true })) await api.auth.signOut();
  },
  'no-account': () => api.auth.startWithoutAccount(),
  reload: () => location.reload(),
  'start-over': async () => {
    if (await ask({ title: 'להתחיל מחדש?', lines: ['לא תהיה יותר גישה לנתונים שנרשמו מהטלפון הזה.'], yes: 'התחלה מחדש', danger: true })) await api.auth.startWithoutAccount();
  }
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
function showGross() {
  const out = document.getElementById('gross');
  if (!out) return;
  const form = root.querySelector('form'), net = parseMoney(form.amount.value);
  const quantity = form.quantity ? parseMoney(form.quantity.value) ?? 1 : 1;
  out.textContent = net && quantity ? money(withVat(net * quantity), true) : '—';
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
  if (event.target.name === 'transferred') document.getElementById('part').hidden = event.target.value !== 'part';
  if ('money' in event.target.dataset) groupField(event.target);
  showGross();
  if (event.target.dataset.input === 'search') {
    screen.home.query = event.target.value;
    document.getElementById('cards').innerHTML = view.cards(screen.home).text;
  }
});

/* ---------- Start ---------- */
addEventListener('hashchange', route);
show(view.loading());
/* Remembers how this phone was last used. Without it, a failed connection could look like
   a first visit, and a new empty account would replace the one that holds the data. */
const used = {
  get: () => { try { return localStorage.getItem('proflow_used'); } catch { return null; } },
  set: (value) => { try { localStorage.setItem('proflow_used', value); } catch { /* private mode */ } }
};

api.auth.onChange((next, event) => {
  if (next?.id === user?.id && screen !== null) return;   // token refresh, same person
  user = next;
  if (user) used.set(user.is_anonymous ? 'no-account' : 'email');
  else if (event === 'SIGNED_OUT' && screen !== null) used.set('email');   // left on purpose
  // Supabase must finish its own callback before new requests are made
  setTimeout(async () => {
    if (!user) {
      gate = used.get() === 'no-account' ? 'lost' : 'login';
      if (!used.get()) {                                    // first visit: straight in, nothing to type
        try { return void await api.auth.startWithoutAccount(); }
        catch (error) { console.error(error); }
      }
    }
    route();
  });
});
