/* noos round 4: the account layer (window.NoosAuth), interface I2 of docs/audits/round4_architecture.md, section 13.4.

   One Supabase client per page, created on first use from the project in window.NOOS_SYNC (the sync-config file) with the
   vendored library, which is loaded only when a call needs the client: a sign-in, a session found on the device, or a
   later account action. The page shell (tools/build_secure.py) loads this file only when it has no usable content key.

   Storage (record 3.8, «Να με θυμάσαι»): the client's session lives under SESSION_KEY in localStorage when remembered and
   in sessionStorage (this tab only) when not. The mode is set at sign-in or at a link check and is otherwise read from
   where the session lives. The content key (KEY_KEY, record 8.4) follows the session's storage.

   Keys written here and nowhere else (record 5.3, AD23): noos_profile, noos_ck and the session (through the client).
   noos_active is only removed, at a password sign-in. Passwords, the content key and tokens are never logged or put in a
   URL. Every async member resolves; none rejects. */
(function () {
  'use strict';

  const SESSION_KEY = 'noos_sync_auth';
  const KEY_KEY = 'noos_ck';
  const PROFILE_KEY = 'noos_profile';
  const ACTIVE_KEY = 'noos_active';
  const ACCEPT_URL = 'https://kskarakostas.github.io/noos/accept.html';
  const VENDOR = 'engine/vendor/supabase.js?v=2efc7b7b62';
  const HOOK_MS = 4000;   // each sign-out hook, and the server sign-out, wait at most this long
  const URL_RE = /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/;   // as engine/sync.js
  const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;                          // 32 bytes in standard base64 (noos.content_key check)
  const PIN_RE = /^pbkdf2-sha256\$[0-9]{4,7}\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/;   // AD18, = families.pin check
  const OTP_TYPES = ['invite', 'recovery'];
  // the client's own keys next to the session (a user copy, a PKCE verifier); removed with it
  const SESSION_KEYS = [SESSION_KEY, SESSION_KEY + '-user', SESSION_KEY + '-code-verifier'];

  const G = typeof window !== 'undefined' ? window : null;
  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';

  // ---- storage ----
  function local() { try { return G && G.localStorage ? G.localStorage : null; } catch (e) { return null; } }
  function session() { try { return G && G.sessionStorage ? G.sessionStorage : null; } catch (e) { return null; } }
  function get(s, k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function put(s, k, v) { try { if (!s) return false; s.setItem(k, v); return true; } catch (e) { return false; } }
  function drop(s, k) { try { if (s) s.removeItem(k); } catch (e) { /* nothing to remove */ } }
  function readJSON(s, k) { const v = get(s, k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } }

  let mode = null;   // true: remembered, false: this tab only, null: read from where the session lives
  function remembered() { return mode !== null ? mode : !get(session(), SESSION_KEY); }
  // The client's auth.storage (record 3.8): read this tab first, then the device; write where the mode says.
  const adapter = {
    getItem: k => { const v = get(session(), k); return v !== null ? v : get(local(), k); },
    setItem: (k, v) => {
      if (remembered()) { put(local(), k, v); drop(session(), k); } else { put(session(), k, v); drop(local(), k); }
    },
    removeItem: k => { drop(session(), k); drop(local(), k); },
  };

  function config() { return G && isObj(G.NOOS_SYNC) ? G.NOOS_SYNC : null; }
  // The same rule as Sync.configured: an https project URL (host only) and a non-empty key.
  function configured() {
    const c = config();
    return !!c && isStr(c.url) && URL_RE.test(c.url.trim()) && isStr(c.key) && c.key.trim() !== '';
  }
  function hasSession() { return !!(get(session(), SESSION_KEY) || get(local(), SESSION_KEY)); }

  // ---- the client ----
  function addScript(src) {
    return new Promise((res, rej) => {
      if (!G || !G.document || typeof G.document.createElement !== 'function') { rej(new Error('no document')); return; }
      const s = G.document.createElement('script');
      s.src = src;
      s.onload = () => res();
      s.onerror = () => rej(new Error('script failed'));
      (G.document.head || G.document.documentElement).appendChild(s);
    });
  }
  const hasLib = () => !!(G && G.supabase && typeof G.supabase.createClient === 'function');
  async function library() {
    if (!hasLib()) await addScript(VENDOR);
    if (!hasLib()) throw new Error('no client');
    return G.supabase;
  }
  function clientOpts() {
    return { db: { schema: 'noos' },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: SESSION_KEY, storage: adapter } };
  }
  let clientP = null;
  // One client per page; null when sync is not configured or the library cannot be loaded (offline). A failed load is
  // tried again on the next call.
  function client() {
    if (!configured()) return Promise.resolve(null);
    if (!clientP) {
      const c = config();
      const p = library().then(lib => lib.createClient(c.url.trim(), c.key.trim(), clientOpts())).catch(() => null);
      clientP = p;
      p.then(x => { if (!x && clientP === p) clientP = null; });
    }
    return clientP;
  }

  // ---- errors ----
  // Auth: a failed fetch (or a 502 to 504 the library retries) has no status or is an AuthRetryableFetchError.
  const authNet = e => !!e && (e.name === 'AuthRetryableFetchError' || !e.status);
  // Data API: a failed fetch comes back with status 0 and an error without a code.
  const dataNet = r => !r || r.status === 0 || !!(r.error && !r.error.code);
  const code = e => (e && isStr(e.code) ? e.code : '');

  async function sessionOf(c) {
    try {
      const r = await c.auth.getSession();
      const s = r && r.data ? r.data.session : null;
      return { session: s && s.user && isStr(s.user.id) ? s : null, error: r ? r.error || null : null };
    } catch (e) { return { session: null, error: e || new Error('failed') }; }
  }
  async function user() {
    const c = await client();
    if (!c) return null;
    const { session: s } = await sessionOf(c);
    return s ? { id: s.user.id, email: isStr(s.user.email) ? s.user.email : null } : null;
  }

  // ---- sign-out hooks ----
  const hooks = new Set();
  function onSignOut(fn) {
    if (typeof fn !== 'function') return () => {};
    hooks.add(fn);
    return () => { hooks.delete(fn); };
  }
  // Runs fn() for at most HOOK_MS; a throw, a rejection or a hang all end here.
  function capped(fn) {
    return new Promise(res => {
      let done = false;
      const end = () => { if (!done) { done = true; res(); } };
      const t = setTimeout(end, HOOK_MS);
      Promise.resolve().then(fn).catch(() => null).then(() => { clearTimeout(t); end(); });
    });
  }

  // Record 3.14: the hooks with the reason, then the client's local sign-out, then the session and the key leave this
  // device. Children's data, the profile and the active child stay (5.6). Never reloads the page.
  async function signOut(opts) {
    const reason = opts && opts.reason === 'removed' ? 'removed' : 'user';
    try {
      await Promise.all([...hooks].map(fn => capped(() => fn({ reason }))));
      if (clientP || hasSession()) {
        const c = await client();
        if (c) await capped(() => c.auth.signOut({ scope: 'local' }));
      }
    } catch (e) { /* the device is signed out below whatever happened above */ }
    for (const k of SESSION_KEYS) adapter.removeItem(k);
    dropKey();
    mode = null;
  }

  // ---- the profile (record 5.3) ----
  function validFamily(f) {
    if (!isObj(f) || !isStr(f.id) || (f.status !== 'active' && f.status !== 'removed')) return false;
    if (!Array.isArray(f.kids) || !Array.isArray(f.tracks)) return false;
    if (!f.kids.every(k => isObj(k) && isStr(k.id) && isStr(k.name) && isStr(k.avatar) && isStr(k.track))) return false;
    return f.tracks.every(t => isObj(t) && isStr(t.key) && isStr(t.label));
  }
  function writeProfile(userId, admin, fam) {
    const prev = readJSON(local(), PROFILE_KEY);
    const p = { v: 1, user: userId, admin, family: null, status: null, legacy: false, pin: null, kids: [], tracks: {},
      at: new Date().toISOString() };
    if (fam) {
      p.family = fam.id; p.status = fam.status;
      if (fam.status === 'removed') {   // the previous kids and labels stay, the PIN goes (record 3.15)
        const same = isObj(prev) && prev.family === fam.id;
        p.kids = same && Array.isArray(prev.kids) ? prev.kids : [];
        p.tracks = same && isObj(prev.tracks) ? prev.tracks : {};
      } else {
        p.legacy = fam.legacy === true;
        p.pin = isStr(fam.pin) ? fam.pin : null;
        p.kids = fam.kids.map(k => ({ id: k.id, name: k.name, avatar: k.avatar, track: k.track }));
        for (const t of fam.tracks) p.tracks[t.key] = t.label;
      }
    }
    return put(local(), PROFILE_KEY, JSON.stringify(p));
  }

  // my_family (record 2.4): writes noos_profile; a removed family is signed out before this resolves.
  async function family() {
    const c = await client();
    if (!c) return { ok: false, error: configured() ? 'network' : 'other' };
    const s = await sessionOf(c);
    if (!s.session) return { ok: false, error: s.error && authNet(s.error) ? 'network' : 'other' };
    let r;
    try { r = await c.rpc('my_family'); } catch (e) { return { ok: false, error: 'network' }; }
    if (!r || r.error) return { ok: false, error: dataNet(r) ? 'network' : 'other' };
    const d = r.data;
    if (!isObj(d) || typeof d.admin !== 'boolean' || !(d.family === null || validFamily(d.family))) return { ok: false, error: 'other' };
    if (!writeProfile(s.session.user.id, d.admin, d.family)) return { ok: false, error: 'other' };
    if (d.family && d.family.status === 'removed') await signOut({ reason: 'removed' });
    return { ok: true, admin: d.admin, family: d.family };
  }

  // ---- sign-in (record 3.5, binding addition A3) ----
  async function signIn(email, password, opts) {
    const mail = isStr(email) ? email.trim() : '';
    if (!mail || !isStr(password) || !password) return { ok: false, error: 'empty' };
    const c = await client();
    if (!c) return { ok: false, error: configured() ? 'network' : 'other' };
    mode = !(opts && opts.remember === false);
    let r;
    try { r = await c.auth.signInWithPassword({ email: mail, password }); } catch (e) { return { ok: false, error: 'network' }; }
    const err = r && r.error;
    if (err) {
      if (code(err) === 'user_banned') return { ok: false, error: 'removed' };
      if (authNet(err)) return { ok: false, error: 'network' };
      if (code(err) === 'invalid_credentials' || err.status === 400) return { ok: false, error: 'credentials' };
      return { ok: false, error: 'other' };
    }
    drop(local(), ACTIVE_KEY);   // with two children the hub asks «Ποιος παίζει;» again (brief 10.4)
    const f = await family();
    if (!f.ok) return { ok: false, error: f.error };   // the session stays; the next page open asks my_family again
    if (f.family && f.family.status === 'removed') return { ok: false, error: 'removed' };
    return { ok: true };
  }

  // ---- the content key (record 8.4) ----
  async function contentKey(version) {
    if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'missing' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    let r;
    try { r = await c.from('content_key').select('version,key').eq('version', version); } catch (e) { return { ok: false, error: 'network' }; }
    // any error (offline, an expired token) is answered as offline: the shell offers a retry, never a sign-out
    if (!r || r.error) return { ok: false, error: 'network' };
    const row = Array.isArray(r.data) ? r.data.find(x => isObj(x) && x.version === version && isStr(x.key) && KEY_RE.test(x.key)) : null;
    return row ? { ok: true, key: row.key } : { ok: false, error: 'missing' };
  }
  function keepKey(o) {
    if (!isObj(o) || !Number.isInteger(o.v) || o.v < 1 || !isStr(o.k) || !KEY_RE.test(o.k)) return false;
    const v = JSON.stringify({ v: o.v, k: o.k });
    if (remembered()) { drop(session(), KEY_KEY); return put(local(), KEY_KEY, v); }
    drop(local(), KEY_KEY);
    return put(session(), KEY_KEY, v);
  }
  function keptKey() {
    for (const s of [session(), local()]) {
      const o = readJSON(s, KEY_KEY);
      if (isObj(o) && Number.isInteger(o.v) && isStr(o.k) && KEY_RE.test(o.k)) return { v: o.v, k: o.k };
    }
    return null;
  }
  function dropKey() { drop(session(), KEY_KEY); drop(local(), KEY_KEY); }

  // ---- email links and passwords ----
  async function verifyLink(tokenHash, type, opts) {
    if (!isStr(tokenHash) || !tokenHash || OTP_TYPES.indexOf(type) < 0) return { ok: false, error: 'invalid' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    mode = !(opts && opts.remember === false);
    let r;
    try { r = await c.auth.verifyOtp({ token_hash: tokenHash, type }); } catch (e) { return { ok: false, error: 'network' }; }
    const err = r && r.error;
    if (!err) return { ok: true };
    if (code(err) === 'otp_expired') return { ok: false, error: 'expired' };
    return { ok: false, error: authNet(err) ? 'network' : 'invalid' };
  }
  // An answer same_password (the password already set, retyped) is success: the account has that password (record 3.3).
  async function setPassword(password) {
    if (!isStr(password) || !password) return { ok: false, error: 'weak' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    let r;
    try { r = await c.auth.updateUser({ password }); } catch (e) { return { ok: false, error: 'network' }; }
    const err = r && r.error;
    if (!err || code(err) === 'same_password') return { ok: true };
    if (code(err) === 'weak_password') return { ok: false, error: 'weak' };
    return { ok: false, error: authNet(err) ? 'network' : 'other' };
  }
  async function changePassword(current, next) {
    if (!isStr(current) || !current) return { ok: false, error: 'credentials' };
    if (!isStr(next) || !next) return { ok: false, error: 'weak' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    let r;
    try { r = await c.auth.updateUser({ password: next, current_password: current }); } catch (e) { return { ok: false, error: 'network' }; }
    const err = r && r.error;
    if (!err || code(err) === 'same_password') return { ok: true };
    if (['current_password_invalid', 'current_password_required', 'invalid_credentials'].indexOf(code(err)) >= 0) return { ok: false, error: 'credentials' };
    if (code(err) === 'weak_password') return { ok: false, error: 'weak' };
    return { ok: false, error: authNet(err) ? 'network' : 'other' };
  }
  // Record 3.13, AD17: the password is checked on a second client that keeps no session, so the device's own session is
  // untouched whatever the answer.
  async function checkPassword(password) {
    if (!isStr(password) || !password) return { ok: false, error: 'credentials' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    const u = await user();
    if (!u || !u.email) return { ok: false, error: 'other' };
    let other, r;
    try {
      const cfg = config();
      other = G.supabase.createClient(cfg.url.trim(), cfg.key.trim(), { auth: { persistSession: false, autoRefreshToken: false,
        detectSessionInUrl: false, storageKey: 'noos_pin_check' } });
      r = await other.auth.signInWithPassword({ email: u.email, password });
    } catch (e) { return { ok: false, error: 'network' }; }
    const err = r && r.error;
    if (!err) {
      try { await other.auth.signOut({ scope: 'local' }); } catch (e) { /* that client keeps nothing anyway */ }
      return { ok: true };
    }
    if (authNet(err)) return { ok: false, error: 'network' };
    if (code(err) === 'invalid_credentials' || err.status === 400) return { ok: false, error: 'credentials' };
    return { ok: false, error: 'other' };
  }
  // Record 3.11: the hash goes to the family row, then the profile is read again (on a failed read the kept profile takes
  // the new hash, so the PIN check on this device follows at once).
  async function setPin(hash) {
    const prof = readJSON(local(), PROFILE_KEY);
    if (!isStr(hash) || !PIN_RE.test(hash) || !isObj(prof) || !isStr(prof.family)) return { ok: false, error: 'other' };
    const c = await client();
    if (!c) return { ok: false, error: 'network' };
    let r;
    try { r = await c.from('families').update({ pin: hash }).eq('id', prof.family).select('id'); } catch (e) { return { ok: false, error: 'network' }; }
    if (!r || r.error) return { ok: false, error: dataNet(r) ? 'network' : 'other' };
    if (!Array.isArray(r.data) || !r.data.length) return { ok: false, error: 'other' };   // no row: not this family's, or removed
    const f = await family();
    if (!f.ok) { prof.pin = hash; put(local(), PROFILE_KEY, JSON.stringify(prof)); }
    return { ok: true };
  }
  // The screen says the same whatever happened (record 3.9), so this always resolves {ok: true}.
  async function resetPassword(email) {
    const mail = isStr(email) ? email.trim() : '';
    if (mail) {
      const c = await client();
      if (c) { try { await c.auth.resetPasswordForEmail(mail, { redirectTo: ACCEPT_URL }); } catch (e) { /* same answer */ } }
    }
    return { ok: true };
  }
  // The public renew function (record 3.4, 4.2): no session, no library; the answer is always the same.
  async function renew(email) {
    const mail = isStr(email) ? email.trim() : '';
    if (mail && configured() && G && typeof G.fetch === 'function') {
      const cfg = config();
      try {
        await G.fetch(cfg.url.trim().replace(/\/$/, '') + '/functions/v1/noos-renew', { method: 'POST',
          headers: { 'content-type': 'application/json', apikey: cfg.key.trim() }, body: JSON.stringify({ email: mail }) });
      } catch (e) { /* same answer */ }
    }
    return { ok: true };
  }

  // ---- database functions and Edge Functions ----
  const NET = () => ({ code: '', message: 'network' });
  async function rpc(name, args) {
    const c = await client();
    if (!c) return { data: null, error: NET() };
    let r;
    try { r = await c.rpc(name, args); } catch (e) { return { data: null, error: NET() }; }
    if (!r) return { data: null, error: NET() };
    if (r.error) return { data: null, error: { code: String(r.error.code || ''), message: String(r.error.message || '') } };
    return { data: r.data === undefined ? null : r.data, error: null };
  }
  async function bodyOf(res) {
    try { const t = await res.text(); return t ? JSON.parse(t) : null; } catch (e) { return null; }
  }
  // functions.invoke resolves an HTTP error as an error whose context is the Response: its JSON body carries the code of
  // record section 4 (S2-3). A failed fetch has no Response: status 0.
  async function invoke(fn, body) {
    const c = await client();
    if (!c || !c.functions) return { ok: false, status: 0, body: null };
    let r;
    try { r = await c.functions.invoke(fn, { body }); } catch (e) { return { ok: false, status: 0, body: null }; }
    if (!r) return { ok: false, status: 0, body: null };
    if (r.error) {
      const ctx = r.error.context;
      if (ctx && typeof ctx.status === 'number' && ctx.status > 0 && typeof ctx.text === 'function') {
        const b = await bodyOf(ctx);
        return { ok: false, status: ctx.status, body: isObj(b) ? b : null };
      }
      return { ok: false, status: 0, body: null };
    }
    let data = r.data;
    if (isStr(data)) { try { data = JSON.parse(data); } catch (e) { data = null; } }
    const status = r.response && typeof r.response.status === 'number' ? r.response.status : 200;
    return { ok: true, status, body: isObj(data) || Array.isArray(data) ? data : null };
  }

  const NoosAuth = {
    SESSION_KEY, KEY_KEY, ACCEPT_URL,
    configured, hasSession, client, user, signIn, signOut, onSignOut, family, contentKey, keepKey, keptKey, dropKey,
    verifyLink, setPassword, changePassword, checkPassword, setPin, resetPassword, renew, rpc, invoke,
  };
  if (G) G.NoosAuth = NoosAuth;
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosAuth;
})();
