/* The only file that talks to Supabase. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=20261225194754';

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

async function run(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export const auth = {
  onChange: (fn) => db.auth.onAuthStateChange((event, session) => fn(session?.user ?? null, event)),
  signIn: (email, password) => run(db.auth.signInWithPassword({ email, password })),
  startWithoutAccount: () => run(db.auth.signInAnonymously()),
  signOut: () => db.auth.signOut({ scope: 'local' })
};

export const projects = {
  list: () => run(db.from('project_totals').select('*').order('created_at', { ascending: false })),
  get: (id) => run(db.from('project_totals').select('*').eq('id', id).maybeSingle()),
  create: (row) => run(db.from('projects').insert(row).select('id').single()),
  update: (id, row) => run(db.from('projects').update(row).eq('id', id).select('id').single()),
  remove: (id) => run(db.from('projects').delete().eq('id', id))
};

function childTable(table, order, columns = '*') {
  return {
    list: (projectId) => {
      let q = db.from(table).select(columns).eq('project_id', projectId);
      for (const column of order) q = q.order(column, { ascending: false });
      return run(q);
    },
    create: (row) => run(db.from(table).insert(row).select('id').single()),
    update: (id, row) => run(db.from(table).update(row).eq('id', id).select('id').single()),
    remove: (id) => run(db.from(table).delete().eq('id', id))
  };
}

export const transactions = childTable('transactions', ['occurred_on', 'created_at'], '*, payouts(id, amount, paid_on, created_at)');

/* The payment and what was already transferred are saved together or not at all. */
export const recordPayment = (projectId, row, transferred) => run(db.rpc('record_payment', {
  p_project_id: projectId, p_party: row.party, p_trade: row.trade, p_note: row.note, p_amount: row.amount, p_date: row.occurred_on, p_transferred: transferred
}));
export const payouts = {
  create: (row) => run(db.from('payouts').insert(row).select('id').single()),
  remove: (id) => run(db.from('payouts').delete().eq('id', id))
};
export const additions = childTable('additions', ['created_at']);

/* Professionals already paid before, most recent first, with their trade. */
export async function knownProfessionals() {
  const rows = await run(db.from('transactions').select('party, trade').eq('kind', 'payment')
    .order('created_at', { ascending: false }).limit(300));
  const seen = new Map();
  for (const row of rows) if (!seen.has(row.party)) seen.set(row.party, row);
  return [...seen.values()].slice(0, 8);
}

/* Every row the user has, read in pages because the server returns up to 1,000 at a time. */
export async function everything() {
  const all = async (table) => {
    const rows = [];
    for (;;) {
      const page = await run(db.from(table).select('*').order('created_at', { ascending: true }).order('id', { ascending: true }).range(rows.length, rows.length + 999));
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  };
  const [projects, transactions, payouts, additions] = await Promise.all(['projects', 'transactions', 'payouts', 'additions'].map(all));
  return { projects, transactions, payouts, additions };
}
