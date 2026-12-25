// Stand-in for the Supabase library, used only by tests/ui.test.cjs.
const T = { projects: [], transactions: [], additions: [], payouts: [] };
let user = null, cb, n = 0;
const sum = (t, id, f) => T[t].filter((r) => r.project_id === id && f(r)).reduce((a, r) => a + +r.amount, 0);
const out = (id) => T.payouts.filter((x) => x.transaction_id === id);
const rows = (t) => t === 'transactions' ? T[t].map((r) => ({ ...r, payouts: out(r.id) })) : t !== 'project_totals' ? T[t] : T.projects.map((p) => ({ ...p, added: sum('additions', p.id, (r) => r.approved_at), open_additions: T.additions.filter((r) => r.project_id === p.id && !r.approved_at).length, received: sum('transactions', p.id, (r) => r.kind === 'receipt'), paid: sum('transactions', p.id, (r) => r.kind === 'payment'), paid_out: T.transactions.filter((r) => r.project_id === p.id).flatMap((r) => out(r.id)).reduce((a, r) => a + +r.amount, 0), spent: sum('transactions', p.id, (r) => r.kind === 'expense') }));
const amount = (t, r) => t === 'additions' ? { ...r, amount: r.unit_price ? r.unit_price * r.quantity : null } : r;
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.o = []; }
  select() { return this; } eq(c, v) { this.f.push([c, v]); return this; } limit() { return this; } range(a, b) { this.page = [a, b + 1]; return this; }
  order(c, o) { this.o.push([c, o.ascending ? 1 : -1]); return this; }
  single() { this.one = 1; return this; } maybeSingle() { this.one = 1; return this; }
  insert(r) { this.op = 'insert'; this.r = r; return this; } update(r) { this.op = 'update'; this.r = r; return this; }
  upsert(r) { this.op = 'upsert'; this.r = r; return this; } delete() { this.op = 'delete'; return this; }
  then(res) {
    if (window.failNext && this.op !== 'select') { window.failNext = false; return res({ data: null, error: { message: 'offline' } }); }
    const hit = (r) => this.f.every(([c, v]) => r[c] === v); let d;
    if (this.op === 'insert') { d = [amount(this.t, { id: 'id' + ++n, created_at: new Date(Date.now() + n).toISOString(), completed_at: null, approved_at: null, ...this.r })]; T[this.t].push(d[0]); }
    else if (this.op === 'upsert') { T[this.t] = [this.r]; d = [this.r]; }
    else if (this.op === 'update') { T[this.t] = T[this.t].map((r) => hit(r) ? amount(this.t, { ...r, ...this.r }) : r); d = T[this.t].filter(hit); }
    else if (this.op === 'delete') { T[this.t] = T[this.t].filter((r) => !hit(r)); d = []; }
    else d = rows(this.t).filter(hit).sort((a, b) => { for (const [c, s] of this.o) if (a[c] !== b[c]) return a[c] < b[c] ? -s : s; return 0; });
    if (this.page) d = d.slice(...this.page);
    res({ data: this.one ? d[0] ?? null : d, error: null });
  }
}
async function rpc(_name, a) {
  const { data } = await new Q('transactions').insert({ project_id: a.p_project_id, kind: 'payment', party: a.p_party, trade: a.p_trade, note: a.p_note, amount: a.p_amount, occurred_on: a.p_date }).single();
  if (a.p_transferred > 0) await new Q('payouts').insert({ transaction_id: data.id, amount: a.p_transferred, paid_on: a.p_date });
  return { data: data.id, error: null };
}
export const createClient = () => ({ rpc, from: (t) => new Q(t), auth: {
  onAuthStateChange(f) { cb = f; setTimeout(() => f('INITIAL_SESSION', null)); },
  async signInWithPassword({ email, password }) { if (password !== 'ok') return { data: null, error: { status: 400 } }; user = { id: 'u', email }; cb('SIGNED_IN', { user }); return { data: {}, error: null }; },
  async signInAnonymously() { if (window.noAnonymous) return { data: null, error: { status: 422 } }; user = { id: 'anon', email: '', is_anonymous: true }; cb('SIGNED_IN', { user }); return { data: {}, error: null }; },
  async signOut() { user = null; cb('SIGNED_OUT', null); } } });
