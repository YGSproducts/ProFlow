/* The only file that talks to Supabase. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=20261225180748';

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

function childTable(table, order) {
  return {
    list: (projectId) => {
      let q = db.from(table).select('*').eq('project_id', projectId);
      for (const column of order) q = q.order(column, { ascending: false });
      return run(q);
    },
    create: (row) => run(db.from(table).insert(row).select('id').single()),
    update: (id, row) => run(db.from(table).update(row).eq('id', id).select('id').single()),
    remove: (id) => run(db.from(table).delete().eq('id', id))
  };
}

export const transactions = childTable('transactions', ['occurred_on', 'created_at']);
export const additions = childTable('additions', ['created_at']);

/* Professionals already paid before, most recent first, with their trade. */
export async function knownProfessionals() {
  const rows = await run(db.from('transactions').select('party, trade').eq('kind', 'payment')
    .order('created_at', { ascending: false }).limit(300));
  const seen = new Map();
  for (const row of rows) if (!seen.has(row.party)) seen.set(row.party, row);
  return [...seen.values()].slice(0, 8);
}
