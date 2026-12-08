// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Data access layer. Production = Supabase (cloud PostgreSQL + Auth + Realtime).
// Test mode = the local test server (tests/dev_server.py) which runs the same SQL schema.
// The browser never stores operational data locally: every read and write goes to the database.

const CFG = window.APP_CONFIG || {};
const PAGE = 1000;

class ApiError extends Error {
  constructor(msg, code) { super(cleanMessage(msg)); this.code = code; }
}
function cleanMessage(m) {
  if (!m) return 'Unexpected error';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Cannot reach the database. Check your internet connection and try again.';
  if (/JWT expired/i.test(m)) return 'Your session has expired. Please sign in again.';
  return String(m).replace(/^.*?ERROR:\s*/, '');
}

// ------------------------------------------------------------------ Supabase backend
function supabaseBackend() {
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || /YOUR-/.test(CFG.supabaseUrl + CFG.supabaseAnonKey)) {
    throw new ApiError('The application is not configured yet. Copy js/config.example.js to js/config.js and enter your Supabase URL and anon key (see docs/DEPLOYMENT_GUIDE.md).');
  }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const unwrap = ({ data, error }) => { if (error) throw new ApiError(error.message, error.code); return data; };
  return {
    mode: 'supabase',
    photosEnabled: !!CFG.photosEnabled,
    async getUser() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
    async signIn(email, password) { return unwrap(await sb.auth.signInWithPassword({ email, password })).user; },
    async signUp(email, password, name) {
      return unwrap(await sb.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: location.origin + location.pathname } })).user;
    },
    async resetPassword(email) { unwrap(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    async updatePassword(password) { unwrap(await sb.auth.updateUser({ password })); },
    async signOut() { await sb.auth.signOut(); },
    onAuth(cb) { sb.auth.onAuthStateChange((event, session) => cb(event, session ? session.user : null)); },
    async select(table, o = {}) {
      const out = [];
      const limit = o.limit || Infinity;
      for (let from = 0; out.length < limit; from += PAGE) {
        let q = sb.from(table).select(o.columns || '*');
        for (const [k, v] of Object.entries(o.eq || {})) q = q.eq(k, v);
        for (const [k, v] of Object.entries(o.neq || {})) q = q.neq(k, v);
        for (const [k, v] of Object.entries(o.gte || {})) q = q.gte(k, v);
        for (const [k, v] of Object.entries(o.lte || {})) q = q.lte(k, v);
        q = q.order(o.order || 'id', { ascending: o.ascending !== false });
        // stable paging: tie-break on the primary key (system_settings has "key", not "id")
        const pk = o.pk || 'id';
        if (o.order && o.order !== pk) q = q.order(pk, { ascending: true });
        q = q.range(from, Math.min(from + PAGE, limit) - 1);
        const rows = unwrap(await q);
        out.push(...rows);
        if (rows.length < PAGE) break;
      }
      return out;
    },
    async rpc(fn, args = {}) { return unwrap(await sb.rpc(fn, args)); },
    subscribe(onChange) {
      const ch = sb.channel('idcs-live').on('postgres_changes', { event: '*', schema: 'public' }, () => onChange()).subscribe();
      return () => sb.removeChannel(ch);
    },
    async uploadPhoto(path, file) { unwrap(await sb.storage.from('discrepancy-photos').upload(path, file, { upsert: false })); return path; },
    async photoUrl(path) { return unwrap(await sb.storage.from('discrepancy-photos').createSignedUrl(path, 3600)).signedUrl; },
  };
}

// ------------------------------------------------------------------ Local test backend
function testBackend() {
  const KEY = 'idcs_test_session'; // holds only the test login id (like Supabase's own session token), never data
  let user = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  const listeners = [];
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Id': user ? user.id : '' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: 'Bad response from test server' }));
    if (!r.ok || j.error) throw new ApiError(j.error || r.statusText, j.code);
    return j;
  }
  return {
    mode: 'test',
    photosEnabled: false,
    async getUser() { return user; },
    async signIn(email, password) {
      user = (await post('/__test/login', { email, password })).user;
      sessionStorage.setItem(KEY, JSON.stringify(user));
      listeners.forEach((cb) => cb('SIGNED_IN', user));
      return user;
    },
    async signUp(email, password, name) { return (await post('/__test/signup', { email, password, name })).user; },
    async resetPassword() { throw new ApiError('Password reset e-mails are only available with Supabase.'); },
    async updatePassword() { throw new ApiError('Not available in test mode.'); },
    async signOut() { user = null; sessionStorage.removeItem(KEY); listeners.forEach((cb) => cb('SIGNED_OUT', null)); },
    onAuth(cb) { listeners.push(cb); },
    async select(table, o = {}) { return (await post('/__test/select', { table, ...o })).data; },
    async rpc(fn, args = {}) { return (await post('/__test/rpc', { fn, args })).data; },
    subscribe(onChange) {
      // multi-device simulation: poll the server's change counter
      let last = null;
      const t = setInterval(async () => {
        try {
          const v = (await (await fetch('/__test/version')).json()).version;
          if (last !== null && v !== last) onChange();
          last = v;
        } catch { /* server stopped */ }
      }, 2500);
      return () => clearInterval(t);
    },
    async uploadPhoto() { throw new ApiError('Photos need Supabase Storage.'); },
    async photoUrl() { return ''; },
  };
}

let backend;
export function getApi() {
  if (!backend) backend = CFG.mode === 'test' ? testBackend() : supabaseBackend();
  return backend;
}
export { ApiError };
