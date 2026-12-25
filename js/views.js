/* Turns data into markup. Every value goes through html``, which escapes it. */
import { summary, money, shortDate, groupDigits, transferState, VAT_RATE } from './logic.js?v=20261225194754';

class Safe { constructor(text) { this.text = text; } }
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = (v) => v instanceof Safe ? v.text : Array.isArray(v) ? v.map(part).join('') : v === null || v === undefined || v === false ? '' : escape(v);
export const html = (strings, ...values) => new Safe(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));

export const KINDS = {
  expense: { label: 'הוצאה', who: 'ספק או חנות' },
  payment: { label: 'תשלום לבעל מקצוע', who: 'שם בעל המקצוע' },
  receipt: { label: 'תקבול מלקוח', who: '' },
  addition: { label: 'תוספת של לקוח', who: '' }
};

const topBar = (title, sub, back, action) => html`
  <header class="top bar">
    <a class="icon" href="${back}" aria-label="חזרה"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>
    <div class="grow"><h1>${title}</h1>${sub && html`<p>${sub}</p>`}</div>${action}
  </header>`;

const trash = (action, label, id = '') => html`<button class="icon" data-do="${action}" data-id="${id}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg></button>`;

const field = (label, name, value = '', attrs = html``) => html`
  <label class="field">${label}<input name="${name}" value="${value ?? ''}" ${attrs}></label>`;
const MONEY = html`inputmode="decimal" autocomplete="off" placeholder="0" dir="ltr" data-money`;
const alertLine = html`<p class="error" role="alert"></p>`;
const plain = (n) => +n ? groupDigits(String(+n)) : '';
const meter = (percent, over = false) => html`<span class="meter ${over ? 'over' : ''}"><span style="width:${percent.toFixed(1)}%"></span></span>`;

export const loading = () => html`<p class="center" role="status">טוען…</p>`;
export const failure = (message) => html`<div class="center"><p>${message}</p><button class="dark" data-do="retry">ניסיון נוסף</button></div>`;

export const login = () => html`
  <header class="top hero"><span class="brand" dir="ltr">ProFlow</span><h1 class="big">כניסה</h1></header>
  <form data-form="login" class="form">
    ${field('מייל', 'email', '', html`type="email" autocomplete="username" dir="ltr" required`)}
    ${field('סיסמה', 'password', '', html`type="password" autocomplete="current-password" dir="ltr" required`)}
    ${alertLine}
    <button type="button" class="line" data-do="no-account">להמשיך בלי חשבון</button>
    <div class="foot"><button class="main">כניסה</button></div>
  </form>`;

/* This phone already has data without an account, but its key could not be read (usually no connection). */
export const lost = () => html`<div class="center"><p>לא הצלחנו להתחבר לנתונים ששמורים מהטלפון הזה. בדקו את החיבור לאינטרנט.</p>
  <button class="dark" data-do="reload">ניסיון נוסף</button><button class="line pad" data-do="start-over">התחלה מחדש</button></div>`;

function card(p) {
  const s = summary(p), notes = [];
  if (!p.completed_at && s.overrun > 0) notes.push(`חריגה של ${money(s.overrun)} מהתקציב`);
  if (p.open_additions > 0) notes.push(p.open_additions === 1 ? 'תוספת אחת לטיפול' : `${p.open_additions} תוספות לטיפול`);
  return html`
    <a class="card" href="#/p/${p.id}">
      <span><strong>${p.name}</strong>${p.client_name && html`<small>${p.client_name}</small>`}</span>
      <span class="row"><span class="muted">${p.completed_at ? 'רווח סופי' : 'נשאר לגבות'}</span><b class="sum">${money(p.completed_at ? s.profit : s.left)}</b></span>
      ${meter(s.percent)}
      ${notes.length > 0 && html`<span class="note">${notes.join(' · ')}</span>`}
    </a>`;
}

export function home({ list, done, query }) {
  const active = list.filter((p) => !p.completed_at);
  const left = active.reduce((sum, p) => sum + summary(p).left, 0);
  return html`
    <header class="top hero">
      <div class="row"><span class="brand" dir="ltr">ProFlow</span><a class="quiet" href="#/settings">הגדרות</a></div>
      <div><p>נשאר לגבות בפרויקטים הפעילים</p><p class="big">${money(left)}</p></div>
    </header>
    <nav class="pills" aria-label="סינון פרויקטים">
      <a href="#/" ${!done && html`aria-current="page"`}>פעילים</a>
      <a href="#/done" ${done && html`aria-current="page"`}>הסתיימו</a>
    </nav>
    <div class="body">
      <input class="search" type="search" aria-label="חיפוש פרויקט" placeholder="חיפוש לפי פרויקט או לקוח" value="${query}" data-input="search">
      <div class="stack" id="cards">${cards({ list, done, query })}</div>
    </div>
    <div class="foot"><a class="main" href="#/new">פרויקט חדש</a></div>`;
}

export function cards({ list, done, query }) {
  const q = query.trim().toLowerCase();
  const rows = list.filter((p) => !!p.completed_at === done && (!q || `${p.name} ${p.client_name}`.toLowerCase().includes(q)));
  if (rows.length) return html`${rows.map(card)}`;
  return html`<p class="muted">${q ? 'לא נמצא פרויקט מתאים.' : done ? 'עוד אין פרויקטים שהסתיימו.' : 'עוד אין פרויקטים. מתחילים בכפתור "פרויקט חדש".'}</p>`;
}

export const projectForm = (p) => html`
  ${topBar(p ? 'עריכת פרויקט' : 'פרויקט חדש', p?.name, p ? `#/p/${p.id}` : '#/', p && trash('delete-project', 'מחיקת הפרויקט'))}
  <form data-form="project" class="form" novalidate>
    ${field('שם הפרויקט (חובה)', 'name', p?.name, html`maxlength="120" required placeholder="למשל: שיפוץ דירה, חיפה"`)}
    ${field('שם הלקוח', 'client_name', p?.client_name, html`maxlength="120"`)}
    <p class="muted">אפשר להשלים את השאר אחר כך. הסכומים ללא מע"מ.</p>
    ${field('סה״כ עלות הפרויקט ללקוח', 'price', plain(p?.price), MONEY)}
    ${field('תקציב לתשלומים (בעלי מקצוע)', 'budget_payments', plain(p?.budget_payments), MONEY)}
    ${field('תקציב לקניות (חומרים וציוד)', 'budget_purchases', plain(p?.budget_purchases), MONEY)}
    ${field('טלפון', 'client_phone', p?.client_phone, html`type="tel" dir="ltr"`)}
    ${alertLine}
    <div class="foot"><button class="main">${p ? 'שמירה' : 'יצירת הפרויקט'}</button></div>
  </form>`;

const line = (label, value, cls = '') => html`<div class="row"><dt>${label}</dt><dd class="${cls}">${value}</dd></div>`;

/* "Spent X out of Y", with a bar. The same shape for the whole budget and for each part of it. */
const spent = (name, b, cls = '') => html`
  <div class="spent ${cls}">
    <div class="row"><span>${name}</span><span><b>${money(b.used)}</b>${b.set && html` <span class="muted">מתוך ${money(b.budget)}</span>`}</span></div>
    ${b.set && meter(b.percent, b.over > 0)}
    <span class="small ${b.over > 0 ? 'bad' : 'muted'}">${!b.set ? 'לא הוגדר תקציב' : b.over > 0 ? `חריגה של ${money(b.over)}` : `נשארו ${money(b.left)}`}</span>
  </div>`;

function profitBox(p, s) {
  const done = !!p.completed_at, loss = s.expectedProfit < 0;
  if (!s.total) return html`<div class="profit"><span>רווח צפוי</span><small>כדי לחשב רווח צריך למלא את עלות הפרויקט ללקוח, דרך "עריכה".</small></div>`;
  const missing = [!s.payments.set && 'לתשלומים', !s.purchases.set && 'לקניות'].filter(Boolean).join(' ו');
  return html`<div class="profit">
    <div class="row"><span>${loss ? 'הפסד' : 'רווח'} ${done ? 'סופי' : 'צפוי'}</span><b class="${loss ? 'bad' : ''}">${money(Math.abs(s.expectedProfit))}</b></div>
    <small>${money(s.total)} מהלקוח, פחות ${money(s.expectedCost)} ${done ? 'שיצאו' : 'עלויות צפויות'}</small>
    ${!done && missing && html`<small class="note">לא הוגדר תקציב ${missing}, ולכן הרווח עוד יכול לרדת.</small>`}
  </div>`;
}

export function project({ p, tab, items, filter }) {
  const s = summary(p), done = !!p.completed_at;
  return html`
    <header class="top">
      <div class="bar"><a class="icon" href="${done ? '#/done' : '#/'}" aria-label="חזרה לפרויקטים"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>
        <div class="grow"><h1>${p.name}</h1>${p.client_name && html`<p>${p.client_name}</p>`}</div><a class="quiet" href="#/p/${p.id}/edit">עריכה</a></div>
      <div class="summary">
        <div class="row"><span>${done ? 'רווח סופי' : 'נשאר לגבות'}</span><b class="big">${money(done ? s.profit : s.left)}</b></div>
        ${meter(s.percent)}
        <div class="row small"><span>התקבל ${money(s.received)}</span><span>מתוך ${money(s.total)}</span></div>
      </div>
    </header>
    <nav class="tabs" aria-label="חלקי הפרויקט">
      <a href="#/p/${p.id}" ${tab === 'money' && html`aria-current="page"`}>סיכום</a>
      <a href="#/p/${p.id}/entries" ${tab === 'entries' && html`aria-current="page"`}>רישומים</a>
      <a href="#/p/${p.id}/additions" ${tab === 'additions' && html`aria-current="page"`}>תוספות${p.open_additions > 0 && ` (${p.open_additions})`}</a>
    </nav>
    <div class="body stack">${tab === 'money' ? moneyTab(p, s, items) : tab === 'entries' ? entriesTab({ p, items }, filter) : additionsTab(p, items)}</div>
    <div class="foot"><a class="main" id="new-entry" href="${newEntryHash(p, tab === 'additions' ? 'addition' : tab === 'entries' ? filter : 'all')}">${tab === 'additions' ? 'תוספת חדשה' : 'רישום חדש'}</a></div>`;
}

function moneyTab(p, s, items) {
  const byPro = new Map();
  for (const t of items) if (t.kind === 'payment') {
    const sum = byPro.get(t.party) ?? { agreed: 0, sent: 0 };
    byPro.set(t.party, { agreed: sum.agreed + +t.amount, sent: sum.sent + transferState(t).sent });
  }
  return html`
    ${profitBox(p, s)}
    <h2>כמה יצא מהתקציב</h2>
    <div class="box">
      ${spent('סה״כ', s.whole, 'whole')}
      ${spent('בעלי מקצוע', s.payments)}
      ${s.owed > 0 && html`<p class="note">מתוכם ${money(s.owed)} עוד לא הועברו.</p>`}
      ${spent('קניות', s.purchases)}
    </div>
    <h2>כמה הלקוח משלם</h2>
    <dl class="box">
      ${line('עלות הפרויקט ללקוח', money(p.price))}
      ${line('תוספות מאושרות', money(p.added), 'end')}
      ${line('סה״כ', money(s.total))}
    </dl>
    <dl class="box">${line('מה שהתקבל פחות מה שיצא', money(s.balance), s.balance < 0 ? 'bad' : '')}</dl>
    ${byPro.size > 0 && html`<h2>הועבר לבעלי מקצוע</h2><dl class="box">${[...byPro].map(([name, x]) => line(name, x.sent < x.agreed ? html`${money(x.sent)} <span class="muted">מתוך ${money(x.agreed)}</span>` : money(x.sent)))}</dl>`}
    <button class="line" data-do="toggle-done">${p.completed_at ? 'פתיחת הפרויקט מחדש' : 'סיום הפרויקט'}</button>`;
}

const FILTERS = { all: 'הכול', receipt: 'תקבולים', payment: 'תשלומים', expense: 'הוצאות', addition: 'תוספות' };

/* Every entry of the project in one list, newest first. Each row opens for editing. */
/* A new entry starts with the kind the list is showing. */
export const newEntryHash = (p, filter) => `#/p/${p.id}/entry/${KINDS[filter] ? filter : 'expense'}`;

const entriesTab = (data, filter) => html`
  <div class="chips" role="group" aria-label="סינון רישומים">${Object.entries(FILTERS).map(([key, label]) =>
    html`<button data-do="filter" data-kind="${key}" aria-pressed="${String(key === filter)}">${label}</button>`)}</div>
  <div class="stack" id="entries">${entryRows(data, filter)}</div>`;

const TRANSFER = { none: 'עוד לא הועבר', part: 'הועבר חלק', full: 'הועבר במלואו' };

function paymentRow(p, x) {
  const t = transferState(x), page = `#/p/${p.id}/t/${x.id}`;
  return html`
    <div class="box pad">
      <a class="row plain" href="${page}"><span>${x.party}<small class="block">${[KINDS.payment.label, x.trade, shortDate(x.date), x.note].filter(Boolean).join(' · ')}</small></span><span class="side"><b>${money(-x.amount, true)}</b><span class="edit">עריכה</span></span></a>
      ${t.status === 'full' ? html`<span class="good small">${TRANSFER.full}</span>` : html`<div class="row"><span class="note">${TRANSFER[t.status]}${t.status === 'part' && html`<br>${money(t.sent, true)}, נשאר ${money(t.left, true)}`}</span><a class="dark" href="${page}/transfer">רישום העברה</a></div>`}
    </div>`;
}

/* Shown above the form when editing a payment. */
function transfers(p, row) {
  const t = transferState(row), list = [...row.payouts].sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at));
  return html`
    <section class="transfers">
      <div class="row"><h2>${TRANSFER[t.status]}</h2><span><b>${money(t.sent, true)}</b> <span class="muted">מתוך ${money(row.amount, true)}</span></span></div>
      ${meter(t.sent / row.amount * 100)}
      ${list.map((x) => html`<div class="row"><span>${shortDate(x.paid_on)}</span><span class="row"><b>${money(x.amount, true)}</b>${trash('delete-transfer', `מחיקת ההעברה מ-${shortDate(x.paid_on)}`, x.id)}</span></div>`)}
      ${t.left > 0 && html`<a class="dark" href="#/p/${p.id}/t/${row.id}/transfer">רישום העברה, נשאר ${money(t.left, true)}</a>`}
    </section>`;
}

export function transferForm({ p, row, date }) {
  const t = transferState(row);
  return html`
    ${topBar('רישום העברה', `${row.party} · ${p.name}`, `#/p/${p.id}/t/${row.id}`)}
    <form data-form="transfer" class="form" novalidate>
      <p>סוכם על ${money(row.amount, true)}, הועבר ${money(t.sent, true)}, <b>נשאר ${money(t.left, true)}</b>.</p>
      <label class="field">כמה הועבר עכשיו? (ללא מע"מ)<input class="amount" name="amount" value="${plain(t.left)}" ${MONEY}></label>
      <p class="muted">מופיע כל מה שנשאר. אם הועבר רק חלק, משנים את הסכום.</p>
      ${field('תאריך ההעברה', 'paid_on', date, html`type="date"`)}
      ${alertLine}
      <div class="foot"><button class="main">שמירה</button></div>
    </form>`;
}

export function entryRows({ p, items }, filter) {
  const rows = items.filter((x) => filter === 'all' || x.kind === filter);
  if (!rows.length) return html`<p class="muted">${items.length ? 'אין רישומים מהסוג הזה.' : 'עוד אין רישומים בפרויקט.'}</p>`;
  const sum = rows.reduce((total, x) => total + +(x.amount ?? 0), 0);
  const sent = rows.reduce((total, x) => total + transferState(x).sent, 0);
  return html`
    <p class="row muted"><span>${rows.length === 1 ? 'רישום אחד' : `${rows.length} רישומים`}</span>${filter !== 'all' && html`<span>סה״כ ${money(sum, true)}</span>`}</p>
    ${filter === 'payment' && html`<p class="row small"><span>הועבר ${money(sent, true)}</span><span class="${sum > sent ? 'note' : 'muted'}">נשאר להעביר ${money(sum - sent, true)}</span></p>`}
    ${rows.map((x) => {
      if (x.kind === 'payment') return paymentRow(p, x);
      const isAddition = x.kind === 'addition';
      const title = isAddition ? x.description : x.party || 'תשלום מהלקוח';
      const status = isAddition && (x.approved_at ? 'מאושרת' : x.amount === null ? 'חסר מחיר' : 'ממתינה לאישור');
      return html`
      <a class="item" href="#/p/${p.id}/${isAddition ? 'a' : 't'}/${x.id}">
        <span><span>${title}</span><small>${[KINDS[x.kind].label, status, x.trade, shortDate(x.date), x.note].filter(Boolean).join(' · ')}</small></span>
        <span class="side"><b class="${x.kind === 'receipt' ? 'good' : ''}">${x.amount === null ? '—' : money(x.kind === 'receipt' || isAddition ? x.amount : -x.amount, true)}</b><span class="edit">עריכה</span></span>
      </a>`;
    })}`;
}

function additionsTab(p, items) {
  if (!items.length) return html`<p class="muted">אין תוספות. כשהלקוח מבקש משהו נוסף, רושמים אותו כאן מיד.</p>`;
  return html`${items.map((a) => html`
    <div class="box pad">
      <a class="row plain" href="#/p/${p.id}/a/${a.id}"><span>${a.description}${+a.quantity !== 1 && ` × ${+a.quantity}`}</span><b>${a.amount === null ? 'חסר מחיר' : money(a.amount, true)}</b></a>
      ${a.approved_at ? html`<span class="good small">אושרה ונוספה למחיר</span>`
        : a.amount === null ? html`<div class="row"><span class="note">לא נכללת בחישוב</span><a class="dark" href="#/p/${p.id}/a/${a.id}">הוספת מחיר</a></div>`
        : html`<div class="row"><span class="note">ממתינה לאישור הלקוח</span><button class="dark" data-do="approve" data-id="${a.id}">הלקוח אישר</button></div>`}
    </div>`)}`;
}

/* One form for the four kinds. `row` is set when editing an existing entry. */
export function entryForm({ p, kind, row, people, date, back }) {
  const isAddition = kind === 'addition';
  return html`
    ${topBar(row ? 'עריכת רישום' : 'רישום חדש', p.name, back, row && trash('delete-entry', 'מחיקת הרישום'))}
    ${kind === 'payment' && row && transfers(p, row)}
    <form data-form="entry" class="form" novalidate>
      ${row ? html`<p class="kind">${KINDS[kind].label}</p>` : html`<div class="kinds" role="group" aria-label="סוג הרישום">
        ${Object.entries(KINDS).map(([key, k]) => html`<a href="#/p/${p.id}/entry/${key}" data-replace ${key === kind && html`aria-current="true"`}>${k.label}</a>`)}</div>`}
      ${isAddition && html`<label class="field">מה הלקוח ביקש?<input name="description" maxlength="300" value="${row?.description ?? ''}"></label>`}
      <label class="field">${isAddition ? 'מחיר ליחידה ללא מע"מ (אפשר להשאיר ריק)' : kind === 'payment' ? 'כמה סוכם לשלם? (ללא מע"מ)' : 'סכום ללא מע"מ'}<input class="amount" name="amount" value="${plain(isAddition ? row?.unit_price : row?.amount)}" ${MONEY}></label>
      ${kind === 'payment' && !row && html`<fieldset class="choice"><legend>הכסף כבר הועבר?</legend>
        ${[['none', 'עוד לא'], ['part', 'חלק'], ['full', 'הכול']].map(([value, label]) => html`<label><input type="radio" name="transferred" value="${value}"><span>${label}</span></label>`)}
      </fieldset>
      <label class="field" id="part" hidden>כמה הועבר עד עכשיו?<input name="part" ${MONEY}></label>`}
      ${isAddition && field('כמות', 'quantity', row ? String(+row.quantity) : '1', html`inputmode="decimal"`)}
      ${(isAddition || kind === 'receipt') && html`<div class="field"><span id="gross-label">${isAddition ? 'סה״כ' : 'סכום'} כולל מע"מ (${VAT_RATE}%), לתצוגה בלבד</span><output class="readonly" id="gross" aria-labelledby="gross-label"></output></div>`}
      ${KINDS[kind].who && field(KINDS[kind].who, 'party', row?.party, html`maxlength="120"`)}
      ${kind === 'payment' && !row && people.length > 0 && html`<div class="chips">${people.map((x) => html`<button type="button" data-do="pick" data-name="${x.party}" data-trade="${x.trade}">${x.party}</button>`)}</div>`}
      ${kind === 'payment' && field('תחום (למשל: חשמל)', 'trade', row?.trade)}
      ${!isAddition && field('תאריך', 'occurred_on', row?.occurred_on ?? date, html`type="date"`)}
      ${!isAddition && field('הערה (לא חובה)', 'note', row?.note)}
      ${alertLine}
      ${row?.approved_at && html`<button type="button" class="line" data-do="unapprove">ביטול אישור הלקוח</button>`}
      <div class="foot"><button class="main">שמירה</button></div>
    </form>`;
}

export const settingsPage = ({ email, noAccount }) => html`
  ${topBar('הגדרות', email, '#/')}
  <div class="form"><h2>גיבוי</h2><p class="muted">קובץ אקסל עם כל הפרויקטים והרישומים שלך.</p><button class="dark" data-do="backup">הורדת גיבוי</button>
  <h2>חשבון</h2>${noAccount
    ? html`<p>המערכת פתוחה בלי חשבון. הנתונים זמינים רק מהטלפון הזה, ומחיקת נתוני הדפדפן תמחק את הגישה אליהם.</p><button class="line" data-do="to-login">כניסה עם מייל</button>`
    : html`<button class="line" data-do="sign-out">יציאה מהחשבון</button>`}</div>`;

export const question = ({ title, lines, yes, danger }) => html`
  <h2>${title}</h2>${lines.map((x) => html`<p>${x}</p>`)}
  <form method="dialog" class="answers"><button value="no" autofocus>ביטול</button><button value="yes" class="${danger ? 'delete' : 'dark'}">${yes}</button></form>`;
