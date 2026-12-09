// Крошечный Supabase-клиент в памяти: хватает, чтобы гонять настоящие обработчики Edge Functions.
export const S = (globalThis.__SB ??= {});
export function reset() {
  Object.assign(S, {
    tables: { profiles: [], audit_log: [], documents: [], document_versions: [], document_chunks: [] },
    tokens: {},            // token -> user
    authUsers: [],         // для admin.listUsers
    files: {},             // storage path -> Uint8Array
    calls: [],             // журнал вызовов admin/storage
    failNext: {},          // имя операции -> ошибка
  });
}
reset();
const err = (m) => ({ message: m });

function builder(table) {
  const q = { filters: [], op: 'select', patch: null, single: false, sel: '*', returning: false };
  const rows = () => (S.tables[table] ??= []);
  const run = () => {
    const f = (r) => q.filters.every((fn) => fn(r));
    if (S.failNext[table + '.' + q.op]) { const e = S.failNext[table + '.' + q.op]; delete S.failNext[table + '.' + q.op]; return { data: null, error: err(e) }; }
    if (q.op === 'select') {
      let out = rows().filter(f).map((r) => ({ ...r }));
      if (/documents!/.test(q.sel)) out = out.map((r) => ({ ...r, documents: S.tables.documents.find((d) => d.id === r.document_id) ?? null }));
      return { data: q.single ? (out[0] ?? null) : out, error: null };
    }
    if (q.op === 'update') { const hit = rows().filter(f); hit.forEach((r) => Object.assign(r, q.patch)); S.calls.push(['update', table, q.patch, hit.length]); return { data: q.returning ? hit.map((r) => ({ ...r })) : null, error: null, count: hit.length }; }
    if (q.op === 'insert') { rows().push(...[].concat(q.patch).map((r) => ({ ...r }))); return { data: null, error: null }; }
    if (q.op === 'upsert') {
      const p = q.patch; const ex = rows().find((r) => r.id === p.id);
      if (S.upsertGuard) { const e = S.upsertGuard(ex, p); if (e) return { data: null, error: err(e) }; }
      if (ex) Object.assign(ex, p); else rows().push({ ...p });
      return { data: null, error: null };
    }
    if (q.op === 'delete') { S.tables[table] = rows().filter((r) => !f(r)); return { data: null, error: null }; }
  };
  const api = {
    select(c = '*') { q.sel = c; q.returning = true; return api; },
    eq(c, v) { q.filters.push((r) => r[c] === v); return api; },
    neq(c, v) { q.filters.push((r) => r[c] !== v); return api; },
    in(c, v) { q.filters.push((r) => v.includes(r[c])); return api; },
    not(c, _op, v) { q.filters.push((r) => (v === null ? r[c] != null : r[c] !== v)); return api; },
    lt(c, v) { q.filters.push((r) => r[c] < v); return api; },
    order() { return api; }, limit() { return api; },
    maybeSingle() { q.single = true; return Promise.resolve(run()); },
    update(p) { q.op = 'update'; q.patch = p; return api; },
    insert(p) { q.op = 'insert'; q.patch = p; return api; },
    upsert(p) { q.op = 'upsert'; q.patch = p; return api; },
    delete() { q.op = 'delete'; return api; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return api;
}

export function createClient(_url, key) {
  const maybeFail = (k) => { if (S.failNext[k]) { const e = S.failNext[k]; delete S.failNext[k]; return { data: null, error: err(e) }; } };
  return {
    auth: {
      getUser: async (t) => (S.tokens[t] ? { data: { user: S.tokens[t] }, error: null } : { data: { user: null }, error: err('bad jwt') }),
      resetPasswordForEmail: async (email, o) => { S.calls.push(['resetPasswordForEmail', email, o]); return maybeFail('resetPassword') ?? { data: {}, error: null }; },
      admin: {
        inviteUserByEmail: async (email, o) => { S.calls.push(['invite', email, o]); return maybeFail('invite') ?? (S.authUsers.find((u) => u.email === email) ? { data: {}, error: err('User already registered') } : (S.authUsers.push({ id: 'new-' + email, email }), { data: { user: { id: 'new-' + email } }, error: null })); },
        createUser: async (o) => { S.calls.push(['createUser', o]); return maybeFail('createUser') ?? (S.authUsers.find((u) => u.email === o.email) ? { data: {}, error: err('A user with this email address has already been registered') } : (S.authUsers.push({ id: 'new-' + o.email, email: o.email }), { data: { user: { id: 'new-' + o.email } }, error: null })); },
        listUsers: async () => ({ data: { users: S.authUsers }, error: null }),
        updateUserById: async (id, o) => { S.calls.push(['updateUserById', id, o]); return maybeFail('updateUserById') ?? { data: {}, error: null }; },
        mfa: {
          listFactors: async ({ userId }) => ({ data: { factors: (S.factors?.[userId] ?? []) }, error: null }),
          deleteFactor: async (o) => { S.calls.push(['deleteFactor', o]); return { error: null }; },
        },
      },
    },
    from: builder,
    storage: {
      from: () => ({
        createSignedUrl: async (path, ttl, opts) => { S.calls.push(['signed', path, ttl, opts]); return maybeFail('signed') ?? { data: { signedUrl: 'https://s/' + path }, error: null }; },
        download: async (path) => (S.files[path] ? { data: { size: S.files[path].length, arrayBuffer: async () => S.files[path].buffer.slice(S.files[path].byteOffset, S.files[path].byteOffset + S.files[path].length) }, error: null } : { data: null, error: err('not found') }),
        remove: async (paths) => { S.calls.push(['remove', paths]); return maybeFail('remove') ?? (paths.forEach((p) => delete S.files[p]), { error: null }); },
      }),
    },
  };
}
