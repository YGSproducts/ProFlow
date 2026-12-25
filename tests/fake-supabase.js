// Stand-in for the Supabase library, used only by tests/ui.test.cjs.
const T = { projects: [], transactions: [], additions: [], settings: [] };
let user = null, cb, n = 0;
const sum = (t, id, f) => T[t].filter((r) => r.project_id === id && f(r)).reduce((a, r) => a + +r.amount, 0);
const rows = (t) => t !== 'project_totals' ? T[t] : T.projects.map((p) => ({ ...p, added: sum('additions', p.id, (r) => r.approved_at), open_additions: T.additions.filter((r) => r.project_id === p.id && !r.approved_at).length, received: sum('transactions', p.id, (r) => r.kind === 'receipt'), paid: sum('transactions', p.id, (r) => r.kind === 'payment'), spent: sum('transactions', p.id, (r) => r.kind === 'expense') }));
const amount = (t, r) => t === 'additions' ? { ...r, amount: r.unit_price ? r.unit_price * r.quantity : null } : r;
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.o = []; }
  select() { return this; } eq(c, v) { this.f.push([c, v]); return this; } limit() { return this; }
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
    res({ data: this.one ? d[0] ?? null : d, error: null });
  }
}
export const createClient = () => ({ from: (t) => new Q(t), auth: {
  onAuthStateChange(f) { cb = f; setTimeout(() => f('INITIAL_SESSION', null)); },
  async signInWithPassword({ email, password }) { if (password !== 'ok') return { data: null, error: { status: 400 } }; user = { id: 'u', email }; cb('SIGNED_IN', { user }); return { data: {}, error: null }; },
  async signInAnonymously() { if (window.noAnonymous) return { data: null, error: { status: 422 } }; user = { id: 'anon', email: '', is_anonymous: true }; cb('SIGNED_IN', { user }); return { data: {}, error: null }; },
  async signOut() { user = null; cb('SIGNED_OUT', null); } } });
