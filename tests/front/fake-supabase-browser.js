/* Тестовый клиент Supabase для браузера (jsdom). Состояние лежит в window.__FAKE. */
(function () {
  const F = window.__FAKE;
  const err = (message) => ({ message });
  function builder(table) {
    const q = { f: [], op: 'select', patch: null, single: false };
    const rows = () => (F.tables[table] = F.tables[table] || []);
    const run = () => {
      F.calls.push({ table, op: q.op, patch: q.patch });
      if (F.fail && F.fail[table + '.' + q.op]) return { data: null, error: err(F.fail[table + '.' + q.op]) };
      const ok = (r) => q.f.every((fn) => fn(r));
      if (q.op === 'select') { const out = rows().filter(ok).map((r) => ({ ...r })); return { data: q.single ? out[0] ?? null : out, error: null }; }
      if (q.op === 'insert') { rows().push(...[].concat(q.patch).map((r) => ({ ...r }))); return { data: null, error: null }; }
      if (q.op === 'update') { rows().filter(ok).forEach((r) => Object.assign(r, q.patch)); return { data: null, error: null }; }
      if (q.op === 'delete') { F.tables[table] = rows().filter((r) => !ok(r)); return { data: null, error: null }; }
    };
    const api = {
      select() { return api; }, order() { return api; }, limit() { return api; }, range() { return api; },
      eq(c, v) { q.f.push((r) => r[c] === v); return api; }, in(c, v) { q.f.push((r) => v.includes(r[c])); return api; },
      is(c, v) { q.f.push((r) => (r[c] ?? null) === v); return api; }, neq(c, v) { q.f.push((r) => r[c] !== v); return api; },
      maybeSingle() { q.single = true; return Promise.resolve(run()); }, single() { q.single = true; return Promise.resolve(run()); },
      insert(p) { q.op = 'insert'; q.patch = p; return api; }, update(p) { q.op = 'update'; q.patch = p; return api; }, delete() { q.op = 'delete'; return api; },
      then(a, b) { return Promise.resolve(run()).then(a, b); },
    };
    return api;
  }
  window.supabase = {
    createClient(url, key, opts) {
      F.created = { url, key, opts };
      return {
        auth: {
          async getSession() { return { data: { session: F.session ? { user: F.session.user, access_token: 't' } : null }, error: null }; },
          async signInWithPassword({ email, password, options }) {
            F.calls.push({ rpc: 'signIn', email, options });
            const u = F.users[email];
            if (F.signInError) return { data: {}, error: err(F.signInError) };
            if (!u || u.password !== password) return { data: {}, error: err('Invalid login credentials') };
            F.session = { user: { id: u.id, email, user_metadata: u.meta || {} } };
            return { data: { user: F.session.user, session: {} }, error: null };
          },
          async signOut(o) { F.calls.push({ rpc: 'signOut', o }); F.session = null; return { error: null }; },
          async updateUser(p) { F.calls.push({ rpc: 'updateUser', p }); if (!F.session) return { error: err('Auth session missing!') }; F.passwordSet = p.password; return { data: {}, error: null }; },
          async resetPasswordForEmail(email, o) { F.calls.push({ rpc: 'reset', email, o }); return F.resetError ? { error: err(F.resetError) } : { data: {}, error: null }; },
          mfa: {
            async getAuthenticatorAssuranceLevel() { return { data: F.aal || { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }; },
            async listFactors() { return { data: { totp: F.factors || [], all: F.factors || [] }, error: null }; },
            async enroll() { return { data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;base64,AAA', secret: 'SECRET123' } }, error: null }; },
            async challengeAndVerify({ code }) { return code === '123456' ? { data: {}, error: null } : { data: null, error: err('Invalid TOTP code entered') }; },
            async unenroll() { return { error: null }; },
          },
        },
        from: builder,
        async rpc(name, args) {
          F.calls.push({ rpc: name, args });
          const h = F.rpcs && F.rpcs[name];
          return h ? h(args) : { data: null, error: null };
        },
        functions: { async invoke(name, o) { F.calls.push({ fn: name, o }); const h = F.fns && F.fns[name]; return h ? h(o) : { data: {}, error: null }; } },
        storage: { from: () => ({ async createSignedUrl() { return { data: { signedUrl: 'x' }, error: null }; } }) },
      };
    },
  };
})();
