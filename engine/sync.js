/* Cloud sync of the device stores: family lookup, pull, merge, push, offline queue and status events, per child (round 4,
   record section 6). Runs in the browser (window.Sync) and in Node (module.exports) with injected parts.
   Loaded at run time by engine/rewards-ui.js (loadSync) only when sync-config.js holds a project URL and key, after
   engine/auth.js. The account is engine/auth.js's (window.NoosAuth, interface I2): its one Supabase client per page, its
   session (both storages), its my_family read that writes noos_profile, its sign-out (whose hook stops sync). Sign-in and
   sign-out are NoosAuth.signIn and NoosAuth.signOut; this file has neither. Every store goes through the device's one
   accessor (window.NoosStore, engine/store.js): NoosStore.scope(childId) and NoosStore.familyScope(), never the routing
   and never localStorage. Nothing here ever shows on a child's screen: errors become a state for the parent area
   (engine/hub.js), never a dialog, spinner or console error.

   Identities (record 6.1): a child store is `<childId>|<key>` (progress_<pageId>, noos_kid_<track>), the family store is
   `noos_family`. Cloud rows carry kid_id (null only for noos_family). The bookkeeping lives in noos_sync2 (a root key
   outside Rewards.KEY_RE, so never synced and never in the backup code): {v: 2, user, family, kids, since, sent, at,
   resetAt, base, tried}, its maps keyed by identity. The round 2 book noos_sync is read once, at boot, when
   noos_sync2 does not exist yet and it belongs to this profile's user and family: its entries are copied under the
   identities of the legacy move (noos_migrated.to); keys not moved yet are dropped (one conflict round each, no loss). It
   is never written here.
   Never sent (wire): a kid store's daily quest, and the family store's per-device fields (launch, lastExport, sound,
   jarCelebrated).

   One cycle: my_family through NoosAuth.family() (no family: state family 'none', stop; removed: NoosAuth has already
   signed the device out, whose hook stopped sync; a profile whose child ids differ from the book's `kids` makes this
   cycle pull everything, since = null, AD45), then the stores and then the schedule.
   Pull: rows of noos.stores with updated_at newer than `since` minus OVERLAP_MS, `since` being the newest server
   updated_at seen in a pull (never a device clock). The overlap catches a row whose transaction started before `since` and
   committed after the pull that moved it. A row whose updated_at is not a server time is skipped. A row of a kid_id that
   is no child of the profile (added on another device, not yet in this profile) is not merged and the pull leaves `since`
   where it was (AD45), so the next cycle, with the profile that names that child, pulls it.
   Merge per scope (one per child, one for the family store) through Rewards.syncMerge, which gives both devices the same
   store whatever the order and settles the parent settings (unlocked, testDates, jarGoal, jarReward) three-way against
   `base`; useMerge(fn) replaces it (tests). Writes land in that scope only.
   Push: identities whose merged value differs from what the server holds as far as this device knows (`sent`, a
   fingerprint per identity). Conditional (W5b), never a blind upsert: an identity whose row this device has seen is
   updated only where the row still has the updated_at this device last pulled or received for it (`at`), zero rows back
   meaning another device wrote it since; an identity it has never seen is inserted (all such in one request), a unique
   violation meaning a row exists now. On a conflict nothing of it is written: the cycle pulls those rows again (their
   keys, then only the conflicting identities), merges and pushes them again, MAX_ROUNDS rounds at most, then fails
   ('conflict') into the usual backoff. Write ids (`_w`, `tried`) settle a write whose answer never came (see mark()).
   Reset stamps (W5): a progress store's `_reset.at` is sent as reset_at with every push; a pulled progress row stands for
   the later of its data stamp and its reset_at, each capped at the row's updated_at when more than Rewards.RESET_SKEW_MS
   ahead of it.
   A store larger than the noos.stores check (MAX_DATA bytes as jsonb text), or one that fails Rewards.storeValid, is not
   sent: the cycle ends 'failed' with 'size' or 'invalid', with no timer; a 23514 from the server counts as 'size'.

   Schedule (record 6.2 step 5), after the stores: every noos.schedule row of the family {kid_id, subject, current_unit,
   updated_at}; a row of a child of the profile that passes Rewards.scheduleKeyOk for that child's track goes to that
   child's device copy (Rewards.SCHEDULE_KEY in its scope, under its track), last write wins by the SERVER updated_at; a
   pending edit (setSchedule) is kept while the row is not newer than the edit's base (`at`). A row of an unknown child or
   of a bad format is skipped. After a class change (admin_set_track) the old row reaches the copy under the new track
   (scheduleKeyOk checks formats only) and planSubjects ignores its unit, which is no unit of that track's subject; its
   updated_at is the base of the next edit, which updates that row (C3-3). Edits are written conditionally as the stores.

   stop({flush}) (record 6.3): the hook NoosAuth.signOut runs. Unless flush is false, what waits is sent first (a cycle, for
   at most SIGNOUT_WAIT_MS); then the account generation moves on (a cycle still out stops at its next step and keeps
   nothing), the bookkeeping is reset, pending schedule marks are dropped and the state is signed out. */
(function () {
  'use strict';

  const AUTH_KEY = 'noos_sync_auth';   // = NoosAuth.SESSION_KEY; engine/rewards-ui.js SYNC_AUTH holds the same name
  const BOOK_KEY = 'noos_sync2';
  const OLD_BOOK_KEY = 'noos_sync';
  const SYNC_RE = /^(progress_[A-Za-z0-9_-]{1,64}|noos_kid_[A-Za-z0-9_-]{1,32}|noos_family)$/;   // = noos.stores key check
  const CHILD_RE = /^(progress_[A-Za-z0-9_-]{1,64}|noos_kid_[A-Za-z0-9_-]{1,32})$/;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const URL_RE = /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/;
  const FAMILY = 'noos_family';
  const DEBOUNCE_MS = 3000;
  const BACKOFF_MS = [5000, 15000, 60000, 300000];   // then every 5 minutes while the page is open
  const OVERLAP_MS = 2 * 60 * 1000;   // pull window before `since`: longer than any write transaction lasts (statement timeout)
  const MAX_DATA = 262144;            // = the noos.stores check octet_length(data::text) <= 262144
  const MAX_ROUNDS = 3;               // pull, merge, push rounds per cycle while pushes meet newer rows; then the backoff
  const DEVICE_FIELDS = ['launch', 'lastExport', 'sound', 'jarCelebrated'];   // of noos_family: per device, never sent
  const CLIENT_OPTS = Object.freeze({   // the options of an injected createClient (tests); NoosAuth.client() builds its own
    db: { schema: 'noos' },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY },
  });

  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';
  const synced = k => isStr(k) && SYNC_RE.test(k);

  // Pure: sync is on only with an https project URL (host only) and a non-empty key.
  function configured(c) {
    return isObj(c) && isStr(c.url) && URL_RE.test(c.url.trim()) && isStr(c.key) && c.key.trim() !== '';
  }

  // ---- identities ----
  const ident = (kid, key) => (kid === null ? key : kid + '|' + key);
  // {kid: childId or null, key} of an identity, or null for anything else
  function split(id) {
    if (id === FAMILY) return { kid: null, key: FAMILY };
    if (!isStr(id)) return null;
    const i = id.indexOf('|');
    if (i < 0) return null;
    const kid = id.slice(0, i), key = id.slice(i + 1);
    return UUID_RE.test(kid) && CHILD_RE.test(key) ? { kid, key } : null;
  }
  const identOk = id => split(id) !== null;

  // ---- fingerprints: canonical JSON (sorted keys) hashed to 53 bits (cyrb53) ----
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function fp(v) {
    const s = canon(v);
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  // The value as sent: a kid store without its daily quest, the family store without its per-device fields.
  function wire(key, v) {
    if (key.startsWith('noos_kid_') && own(v, 'quest')) { const out = { ...v }; delete out.quest; return out; }
    if (key === FAMILY && DEVICE_FIELDS.some(f => own(v, f))) { const out = { ...v }; for (const f of DEVICE_FIELDS) delete out[f]; return out; }
    return v;
  }

  // Bytes of `v` as Postgres prints jsonb (the noos.stores size check): JSON with a space after each ':' and ','.
  // shortcut: strings and numbers are counted as JSON.stringify prints them, which jsonb matches for the values noos stores
  // (plain numbers, short strings); the 23514 path in once() still covers a miss. Make it exact if a store nears the limit.
  const utf8 = s => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : unescape(encodeURIComponent(s)).length);
  function jsonbBytes(v) {
    if (Array.isArray(v)) return v.length ? 2 * v.length + v.reduce((a, x) => a + jsonbBytes(x), 0) : 2;
    if (isObj(v)) { const ks = Object.keys(v); return ks.length ? 4 * ks.length + ks.reduce((a, k) => a + utf8(JSON.stringify(k)) + jsonbBytes(v[k]), 0) : 2; }
    return utf8(JSON.stringify(v === undefined ? null : v));
  }

  // Server timestamps compared as instants with microseconds (PostgREST gives e.g. 2026-11-18T09:00:00.123456+00:00).
  const TS_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6})\d*)?(Z|[+-]\d{2}(?::?\d{2})?)$/;
  function tsVal(s) {
    const m = isStr(s) ? TS_RE.exec(s) : null;
    if (!m) return NaN;
    let off = m[4] === 'Z' ? 'Z' : m[4].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    if (/^[+-]\d{2}$/.test(off)) off += ':00';
    const ms = Date.parse(m[1] + 'T' + m[2] + off);
    return isNaN(ms) ? NaN : ms * 1000 + Number((m[3] || '').padEnd(6, '0'));
  }

  // ---- module state (reset by boot) ----
  let R = null, NS = null, A = null, cfg = null, factory = null, T = null;
  let clientP = null, authSub = null, hookOff = null;
  let user = null;            // {id, email} once the session is confirmed by the client
  let st = null;              // the public state, see state()
  let book = null;            // bookkeeping, see BOOK_KEY
  let mergeFn = null;
  let debounce = null, retry = null, attempts = 0, running = null, again = false, stopping = false;
  // The account generation: boot and stop move it on. A cycle remembers the one it started in and checks it after every
  // await (live()); from another generation it stops there, writes nothing on the device and sends no further request.
  let gen = 0;
  const SIGNOUT_WAIT_MS = 4000;   // stop first sends what waits, for at most this long
  const listeners = new Set();

  const fresh = id => ({ v: 2, user: id || null, family: null, kids: [], since: null, sent: {}, at: {}, resetAt: {}, base: {}, tried: {} });
  // A store of identity `id` as far as the bookkeeping keeps one: a partial store of its key (the settled fields)
  const baseOk = (id, v) => { const s = split(id); return !!s && R.storeValid(s.key, v); };
  function readBook(b) {
    const out = fresh(isStr(b.user) ? b.user : null);
    if (isStr(b.family)) out.family = b.family;
    if (Array.isArray(b.kids)) out.kids = b.kids.filter(x => isStr(x) && UUID_RE.test(x)).sort();
    if (isStr(b.since) && !isNaN(tsVal(b.since))) out.since = b.since;
    for (const f of ['sent', 'at', 'resetAt']) if (isObj(b[f])) for (const k of Object.keys(b[f])) if (identOk(k) && (isStr(b[f][k]) || b[f][k] === null)) out[f][k] = b[f][k];
    if (isObj(b.base)) for (const k of Object.keys(b.base)) if (baseOk(k, b.base[k])) out.base[k] = b.base[k];
    if (isObj(b.tried)) for (const k of Object.keys(b.tried)) { const t = b.tried[k]; if (isObj(t) && isStr(t.id) && baseOk(k, t.fields)) out.tried[k] = t; }
    return out;
  }
  // The book: noos_sync2, else (once) the round 2 book of this profile's user and family under the identities of the
  // legacy move (record 6.1, AD49), else a fresh one.
  function loadBook() {
    const b = R.load(BOOK_KEY);
    if (isObj(b) && b.v === 2) return readBook(b);
    const p = NS.profile(), old = R.load(OLD_BOOK_KEY), m = R.load('noos_migrated');
    if (!p || !isObj(old) || old.v !== 1 || old.user !== p.user || (old.family !== null && old.family !== undefined && old.family !== p.family)) return fresh(null);
    const to = isObj(m) && m.family === p.family && isObj(m.to) ? m.to : {};
    const conv = { v: 2, user: old.user, family: p.family, kids: p.kids.map(k => k.id).sort(), since: old.since };
    for (const f of ['sent', 'at', 'resetAt', 'base', 'tried']) {
      conv[f] = {};
      if (!isObj(old[f])) continue;
      for (const k of Object.keys(old[f])) {
        if (!synced(k)) continue;
        if (k === FAMILY) { conv[f][FAMILY] = old[f][k]; continue; }
        for (const kid of Array.isArray(to[k]) ? to[k] : []) if (UUID_RE.test(kid)) conv[f][ident(kid, k)] = old[f][k];
      }
    }
    const out = readBook(conv);
    R.save(BOOK_KEY, out);
    return out;
  }
  const saveBook = () => R.save(BOOK_KEY, book);

  // ---- the device side of each identity ----
  const kidIds = () => NS.children().map(k => k.id);
  const viewOf = kid => (kid === null ? NS.familyScope() : NS.scope(kid));
  function loadId(id) { const s = split(id); return s ? viewOf(s.kid).load(s.key) : null; }
  function saveId(id, v) { const s = split(id); return s ? viewOf(s.kid).save(s.key, v) : false; }
  // Every synced store this device holds, {identity: object}: each child's scope and the family scope.
  function localSynced() {
    const out = {};
    if (!NS || NS.mode() !== 'family') return out;
    for (const kid of kidIds()) { const d = NS.scope(kid).data(CHILD_RE); for (const k of Object.keys(d)) if (isObj(d[k])) out[ident(kid, k)] = d[k]; }
    const f = NS.familyScope().load(FAMILY);
    if (isObj(f)) out[FAMILY] = f;
    return out;
  }

  // Records what the server holds for identity `id` as far as this device knows: its fingerprint, and its settled fields.
  function known(id, data) {
    const key = split(id).key, w = wire(key, data), b = R.syncBase(key, w);
    book.sent[id] = fp(w);
    if (b) book.base[id] = b; else delete book.base[id];
    delete book.tried[id];
  }
  // Write ids (kid and family stores): a push that changes the settled fields puts a new id first in the store's `_w` list
  // (the last CHAIN ids, newest first); any other push keeps the row's list (W5c). `tried` {identity: {id, fields}} is set
  // just before a write request and cleared when its answer comes (or the next pull of it is merged): a mark that stays
  // is a write whose answer never came. At the next pull, its id in the row's list means it committed, so its settled
  // fields are the base of that merge; its id missing means it never committed, and the base stays.
  const CHAIN = 16;
  const chainOf = v => (isObj(v) && Array.isArray(v._w) ? v._w.filter(isStr) : []);
  const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  function mark(xs) {
    for (const x of xs) {
      if (!x.wid) continue;
      book.tried[x.id] = { id: x.wid, fields: R.syncBase(x.key, x.data) };
      const cur = loadId(x.id);   // the device copy carries the same list, so it equals the row once written
      if (isObj(cur)) saveId(x.id, { ...cur, _w: x.data._w });
    }
    saveBook();   // before the request: a page closed meanwhile keeps the mark
  }

  // The reset stamp a pulled progress row stands for (a string, or null).
  function rowStamp(r) {
    const u = tsVal(r.updated_at), skew = R.RESET_SKEW_MS * 1000;
    const cap = s => { const v = R.stampVal(s); return isNaN(v) ? null : !isNaN(R.stampVal(r.updated_at)) && v > u + skew ? { s: r.updated_at, v: u } : { s, v }; };
    const d = cap(isObj(r.data[R.RESET]) ? r.data[R.RESET].at : null), c = cap(r.reset_at);
    return (d && c ? (c.v > d.v ? c : d) : d || c || { s: null }).s;
  }
  const stampIn = (k, w) => (k.startsWith('progress_') && isObj(w[R.RESET]) && !isNaN(tsVal(w[R.RESET].at)) ? w[R.RESET].at : null);

  function emit(ev) {
    for (const f of [...listeners]) { try { f(ev); } catch (e) { /* a listener never breaks sync */ } }
  }
  function set(patch) {
    Object.assign(st, patch);
    emit({ type: 'state', state: state() });
  }
  function state() {
    return { status: st.status, expired: st.expired, email: st.email, family: st.family, sync: st.sync, error: st.error, pending: st.status === 'signedIn' ? pending().length + schedPending().length : 0 };
  }

  // ---- schedule ----
  const SCHED_COLS = 'kid_id,subject,current_unit,updated_at';
  const trackOf = kid => { const k = NS.children().find(x => x.id === kid); return k ? k.track : null; };
  // A child's device copy, read and written in its scope (Rewards.scheduleCache reads the routed storage).
  const cacheOf = kid => NS.withChild(kid, () => R.scheduleCache());
  const saveCache = (kid, c) => NS.withChild(kid, () => R.save(R.SCHEDULE_KEY, c));
  // A pulled row as {kid, track, subject, unit, at}, or null for a row of no child of the profile or with a bad id, subject,
  // unit or time.
  function schedRow(r) {
    if (!isObj(r) || !isStr(r.kid_id) || !UUID_RE.test(r.kid_id) || isNaN(tsVal(r.updated_at))) return null;
    const track = trackOf(r.kid_id);
    if (!track || !R.scheduleKeyOk(track, r.subject, r.current_unit)) return null;
    return { kid: r.kid_id, track, subject: r.subject, unit: r.current_unit, at: r.updated_at };
  }
  const entry = (c, track, subject) => (own(c.kids, track) && own(c.kids[track], subject) ? c.kids[track][subject] : null);
  const put = (c, track, subject, e) => { (own(c.kids, track) ? c.kids[track] : (c.kids[track] = {}))[subject] = e; };
  // The pending edits of every child's copy: [{kid: childId, subject, unit}].
  function schedPending() {
    if (!R || !NS || typeof R.scheduleCache !== 'function' || NS.mode() !== 'family') return [];
    const out = [];
    for (const k of NS.children()) {
      const c = cacheOf(k.id), m = own(c.kids, k.track) ? c.kids[k.track] : {};
      for (const subject of Object.keys(m)) if (m[subject].pending) out.push({ kid: k.id, subject, unit: m[subject].unit });
    }
    return out;
  }
  const waiting = () => pending().length + schedPending().length;

  async function schedSync(c, fid, live) {
    for (let round = 1; ; round++) {
      if (!(await schedRound(c, fid, live))) return;
      if (round >= MAX_ROUNDS) throw new SyncError('conflict');
    }
  }
  // One round; true when a push met a newer row. Each read-modify-write of a copy runs with no await inside, so an edit
  // made while a request is out is never overwritten.
  async function schedRound(c, fid, live) {
    const { data, error } = await c.from('schedule').select(SCHED_COLS).eq('family_id', fid);
    live();
    if (error) throw error;
    if (!Array.isArray(data)) throw new SyncError('server');
    const caches = {}, was = {}, moved = new Set(), rows = new Set();
    const cacheFor = kid => { if (!caches[kid]) { caches[kid] = cacheOf(kid); was[kid] = JSON.stringify(caches[kid]); } return caches[kid]; };
    for (const raw of data) {
      const r = schedRow(raw);
      if (!r) continue;
      rows.add(r.kid + '|' + r.subject);
      const cache = cacheFor(r.kid), e = entry(cache, r.track, r.subject), base = e ? tsVal(e.at) : NaN;
      // a newer row carrying the unit this device sent in a write whose answer never came (`sent`) is that write
      if (e && e.pending && e.sent === r.unit && !(tsVal(r.at) <= base)) {
        put(cache, r.track, r.subject, e.unit === r.unit ? { unit: r.unit, at: r.at, pending: false } : { unit: e.unit, at: r.at, pending: true });
        continue;
      }
      if (e && e.pending && !isNaN(base) && !(tsVal(r.at) > base)) {   // the edit is based on this row or a newer one
        if (r.at !== e.at) put(cache, r.track, r.subject, { ...e, at: r.at });
        continue;
      }
      if (e && !e.pending && e.unit === r.unit && e.at === r.at) continue;
      if (!e || e.unit !== r.unit) moved.add(r.kid);
      put(cache, r.track, r.subject, { unit: r.unit, at: r.at, pending: false });
    }
    for (const k of NS.children()) {
      const cache = cacheFor(k.id), m = own(cache.kids, k.track) ? cache.kids[k.track] : {};
      // a pending edit based on a row the server no longer has: inserted
      for (const subject of Object.keys(m)) if (m[subject].pending && m[subject].at && !rows.has(k.id + '|' + subject)) m[subject].at = null;
      if (JSON.stringify(cache) !== was[k.id]) saveCache(k.id, cache);
    }
    if (moved.size) emit({ type: 'pulled', changed: [...moved].map(kid => ident(kid, R.SCHEDULE_KEY)), state: state() });
    let conflict = false;
    // `sent` on the entry: the unit of the write about to go, until its answer comes (see the pull above)
    const markSent = (x, unit) => { const m = cacheOf(x.kid), me = entry(m, x.track, x.subject); if (!me) return; if (unit) me.sent = unit; else delete me.sent; saveCache(x.kid, m); };
    for (const p of schedPending()) {
      live();
      const x = { ...p, track: trackOf(p.kid) };
      if (!x.track) continue;
      const e = entry(cacheOf(x.kid), x.track, x.subject), base = e ? e.at : null;
      markSent(x, x.unit);
      const res = base
        ? await c.from('schedule').update({ current_unit: x.unit }).eq('family_id', fid).eq('kid_id', x.kid).eq('subject', x.subject).eq('updated_at', base).select(SCHED_COLS)
        : await c.from('schedule').insert([{ family_id: fid, kid_id: x.kid, subject: x.subject, current_unit: x.unit }]).select(SCHED_COLS);
      live();
      if (res.error && !base && res.error.code === '23505') { markSent(x, null); conflict = true; continue; }   // answered: not written
      if (res.error) throw res.error;
      const r = (Array.isArray(res.data) ? res.data : []).map(schedRow).find(y => y && y.kid === x.kid && y.subject === x.subject);
      if (!r) { markSent(x, null); conflict = true; continue; }
      const now = cacheOf(x.kid), cur = entry(now, x.track, x.subject);
      // the server holds r.unit as of r.at; an edit made while the request was out stays pending, now based on r.at
      if (cur) { put(now, x.track, x.subject, { unit: cur.unit, at: r.at, pending: cur.pending && cur.unit !== r.unit }); saveCache(x.kid, now); }
    }
    return conflict;
  }

  // The hub's schedule editor: child `kid` (an id of the profile) is now on unit `unit` of subject `subject`. Written to
  // that child's device copy at once as a pending edit and sent by a cycle started now. Only while signed in; false for a
  // value that is not a child id of the profile, keys that fail the table's checks for its track, and a unit the copy holds.
  function setSchedule(kid, subject, unit) {
    if (!cfg || !st || st.status !== 'signedIn' || !isStr(kid) || !UUID_RE.test(kid)) return false;
    const track = trackOf(kid);
    if (!track || !R.scheduleKeyOk(track, subject, unit)) return false;
    const cache = cacheOf(kid), e = entry(cache, track, subject);
    if (e && e.unit === unit) return false;
    put(cache, track, subject, { unit, at: e ? e.at : null, pending: true, ...(e && e.pending && e.sent ? { sent: e.sent } : {}) });   // a lost write's mark stays
    if (!saveCache(kid, cache)) return false;
    set({ sync: st.sync === 'failed' ? 'failed' : 'pending' });
    cycle();
    return true;
  }

  // Identities whose device value differs from what the server holds as far as this device knows: the offline queue.
  function pending() {
    if (!R || !book || !NS) return [];
    const loc = localSynced();
    return Object.keys(loc).filter(id => book.sent[id] !== fp(wire(split(id).key, loc[id])));
  }

  // ---- client ----
  function client() {
    if (!cfg) return Promise.reject(new Error('sync off'));
    if (!clientP) {
      clientP = Promise.resolve()
        .then(() => (factory ? factory(cfg.url.trim(), cfg.key.trim(), CLIENT_OPTS) : A && typeof A.client === 'function' ? A.client() : null))
        .then(c => {
          if (!c) throw new Error('no client');
          try {
            const r = c.auth.onAuthStateChange((event, session) => {
              // no client call inside the callback; the state change is enough
              if (event === 'SIGNED_OUT' && !stopping && st.status === 'signedIn') expire();
              else if (session && session.user && user && session.user.id === user.id && isStr(session.user.email)) st.email = session.user.email;
            });
            authSub = r && r.data && r.data.subscription ? r.data.subscription : null;
          } catch (e) { authSub = null; }
          return c;
        });
      clientP.catch(() => { clientP = null; });   // a failed load (offline) is tried again next time
    }
    return clientP;
  }
  const hasSession = () => { try { return !!(A && typeof A.hasSession === 'function' ? A.hasSession() : R.load(AUTH_KEY)); } catch (e) { return false; } };

  // ---- errors ----
  class SyncError extends Error {
    constructor(kind, cause) { super(kind); this.kind = kind; this.cause = cause; }
  }
  const isAuthErr = e => !!e && (e.status === 401 || /^PGRST30[1-3]$/.test(String(e.code || '')));
  const kindOf = e => (e instanceof SyncError ? e.kind : isAuthErr(e) ? 'auth' : !e || !e.status ? 'network' : 'server');

  function expire() {
    clearTimers();
    user = null;
    set({ status: 'signedOut', expired: true, email: null, family: null, sync: 'idle', error: null });
  }
  function clearTimers() {
    if (debounce) { T.clearTimeout(debounce); debounce = null; }
    if (retry) { T.clearTimeout(retry); retry = null; }
  }
  function scheduleRetry() {
    if (retry) T.clearTimeout(retry);
    const ms = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];
    attempts++;
    retry = T.setTimeout(() => { retry = null; cycle(); }, ms);
  }

  // ---- one sync cycle: session, family, pull, merge, write, push ----
  async function ensureUser(c, live) {
    if (user) return user;
    let res;
    try { res = await c.auth.getSession(); } catch (e) { throw new SyncError('network', e); }
    live();
    const s = res && res.data ? res.data.session : null;
    if (!s || !s.user || !isStr(s.user.id)) {
      if (res && res.error && hasSession()) throw new SyncError('network', res.error);   // could not check: keep the session
      throw new SyncError('expired');
    }
    user = { id: s.user.id, email: isStr(s.user.email) ? s.user.email : null };
    if (book.user !== user.id) { book = fresh(user.id); saveBook(); }
    if (user.email && st.email !== user.email) st.email = user.email;
    return user;
  }

  // my_family (record 6.2 step 1): the family id, null for none; throws for a failed read or a page that went stale.
  async function ensureFamily(live) {
    if (!A || typeof A.family !== 'function') throw new SyncError('other');
    // A page already stale asks nothing and writes no profile (F4). The check after my_family stays: my_family itself
    // writes the profile, which is what makes a page pinned anonymous stale (F1). checkStale tells the page at once
    // (engine/rewards.js reloads it when a profile appeared, or shows its line).
    const staleNow = () => (typeof NS.checkStale === 'function' ? NS.checkStale() : NS.stale());
    if (staleNow()) throw new SyncError('stale');
    const f = await A.family();
    // removed: NoosAuth has signed the device out already (its hook stopped sync, so live() would throw here)
    if (f && f.ok && f.family && f.family.status === 'removed') { emit({ type: 'removed' }); throw new SyncError('removed'); }
    live();
    // a refused read (an expired token answers 'other'): the session is checked as for a 401
    if (!f || !f.ok) throw new SyncError(f && f.error === 'network' ? 'network' : 'auth');
    if (!f.family) return null;
    if (staleNow() || NS.familyId() !== f.family.id) throw new SyncError('stale');   // another account or mode took this device
    if (book.family !== f.family.id) { book.family = f.family.id; saveBook(); }
    return f.family.id;
  }

  // One round of the stores: pull (rows newer than `since` minus OVERLAP_MS; with `ids`, the rows of those identities,
  // whatever their time; with `full`, every row), merge and write per scope, then push. Returns the identities whose push
  // met a newer row: nothing of those was written, and the caller runs a round for them again.
  async function storesRound(c, fid, ids, full, acc, live) {
    let q = c.from('stores').select('kid_id,key,data,updated_at,reset_at').eq('family_id', fid);
    if (ids) q = q.in('key', [...new Set(ids.map(id => split(id).key))]);
    else if (book.since && !full) q = q.gt('updated_at', new Date(Math.floor(tsVal(book.since) / 1000) - OVERLAP_MS).toISOString());
    const { data: rows, error } = await q;
    live();
    if (error) throw error;
    if (!Array.isArray(rows)) throw new SyncError('server');
    const kids = new Set(kidIds()), want = ids ? new Set(ids) : null;
    const remote = {}, raw = {}, seen = {}, resetAt = {}, local = localSynced(), fixed = [];
    let since = book.since, sinceV = full ? -Infinity : tsVal(book.since), unknown = false;
    for (const r of rows) {
      if (!isObj(r) || !synced(r.key)) continue;
      const v = tsVal(r.updated_at);
      if (isNaN(v)) continue;   // not a server time: never merged, never the cursor, never the base of a write
      let id;
      if (r.kid_id === null || r.kid_id === undefined) { if (r.key !== FAMILY) continue; id = FAMILY; }
      else {
        if (!isStr(r.kid_id) || !UUID_RE.test(r.kid_id) || r.key === FAMILY) continue;
        if (!kids.has(r.kid_id)) { unknown = true; continue; }   // a child this profile does not know yet (AD45)
        id = ident(r.kid_id, r.key);
      }
      if (want && !want.has(id)) continue;
      if (!ids && !(v <= sinceV)) { since = r.updated_at; sinceV = v; }
      seen[id] = r.updated_at;   // a row that fails the checks is seen too, so a valid device value can replace it
      if (!R.storeValid(r.key, r.data)) continue;   // never merged
      raw[id] = remote[id] = r.data;
      resetAt[id] = isStr(r.reset_at) ? r.reset_at : null;
      if (!r.key.startsWith('progress_')) continue;
      const s = rowStamp(r);
      if (s !== null && !(isObj(r.data[R.RESET]) && r.data[R.RESET].at === s)) remote[id] = { ...r.data, [R.RESET]: { at: s } };
      // this device's own stamp from a clock far ahead whose push answer was lost: the row still carrying it gives the
      // capped value every device computes; a row rewritten since carries that value already (or a later reset)
      const L = local[id] ? stampIn(r.key, local[id]) : null;
      if (L === null || !(tsVal(L) > v + R.RESET_SKEW_MS * 1000)) continue;
      const mine = [isObj(r.data[R.RESET]) ? r.data[R.RESET].at : null, r.reset_at].some(x => R.stampVal(x) === tsVal(L));
      const to = mine ? s : s !== null && R.stampVal(s) > tsVal(book.at[id]) ? s : null;
      if (to !== null && to !== L) { local[id] = { ...local[id], [R.RESET]: { ...local[id][R.RESET], at: to } }; fixed.push(id); }
    }

    // merge per scope and write on the device (nothing was written before this point)
    const scopes = new Map();   // kid (or null) -> {local, remote, resetAt, base} keyed by logical key
    const scopeOf = kid => { if (!scopes.has(kid)) scopes.set(kid, { local: {}, remote: {}, resetAt: {}, base: {} }); return scopes.get(kid); };
    for (const id of Object.keys(local)) { const s = split(id); scopeOf(s.kid).local[s.key] = local[id]; }
    for (const id of Object.keys(remote)) {
      const s = split(id), sc = scopeOf(s.kid);
      sc.remote[s.key] = remote[id]; sc.resetAt[s.key] = resetAt[id];
      const t = book.tried[id];
      if (t && chainOf(raw[id]).includes(t.id)) sc.base[s.key] = t.fields;   // that write committed
      else if (own(book.base, id)) sc.base[s.key] = book.base[id];
    }
    for (const id of Object.keys(book.base)) { const s = split(id); if (s && scopes.has(s.kid) && !own(scopes.get(s.kid).base, s.key)) scopes.get(s.kid).base[s.key] = book.base[id]; }
    const changed = [], mergedAll = {};
    for (const [kid, sc] of scopes) {
      const merged = mergeFn(sc.local, sc.remote, { resetAt: sc.resetAt, base: sc.base });
      if (!merged || !isObj(merged.data) || !Array.isArray(merged.changed)) throw new SyncError('merge');
      for (const k of Object.keys(merged.data)) if (isObj(merged.data[k]) && (kid === null ? k === FAMILY : CHILD_RE.test(k))) mergedAll[ident(kid, k)] = merged.data[k];
      for (const k of merged.changed) if (isObj(merged.data[k]) && (kid === null ? k === FAMILY : CHILD_RE.test(k))) changed.push(ident(kid, k));
    }
    for (const id of fixed) if (!changed.includes(id) && isObj(mergedAll[id])) changed.push(id);
    for (const id of changed) saveId(id, mergedAll[id]);
    for (const id of Object.keys(seen)) book.at[id] = seen[id];
    for (const id of Object.keys(remote)) { known(id, raw[id]); book.resetAt[id] = resetAt[id]; }
    if (ids) { for (const id of ids) if (!own(seen, id)) { delete book.at[id]; delete book.sent[id]; delete book.base[id]; } }   // gone: inserted next
    else if (!unknown) book.since = since;   // AD45: a pull that met an unknown child keeps `since` as it was
    saveBook();
    acc.pulled.push(...Object.keys(remote)); acc.changed.push(...changed);
    if (unknown) acc.unknown = true;
    if (changed.length) emit({ type: 'pulled', changed: changed.slice(), state: state() });

    // push: an identity this device has seen on the server is updated only where the row still has the updated_at this
    // device last pulled or received for it (zero rows back: a conflict); one it has never seen is inserted (a unique
    // violation: a conflict). The server time is sent back as the server gave it.
    const ins = [], upd = [], conflicts = [], capped = [];
    for (const id of Object.keys(mergedAll)) {
      const s = split(id), w = wire(s.key, mergedAll[id]), f = fp(w);
      if (book.sent[id] === f) continue;
      if (!R.storeValid(s.key, w)) { acc.bad.add(id); continue; }   // every other device would drop the row, every time
      if (jsonbBytes(w) > MAX_DATA) { acc.big.add(id); continue; }   // the server would refuse it, every time
      const x = { id, kid: s.kid, key: s.key, data: w, reset_at: stampIn(s.key, w), wid: null };
      // a new write id only for a push that changes the settled fields from what the server holds as far as this device
      // knows; any other push keeps the row's list as it is
      const sb = R.syncBase(s.key, w);
      if (sb && fp(sb) !== fp(own(book.base, id) ? book.base[id] : null)) { x.wid = newId(); x.data = { ...w, _w: [x.wid, ...chainOf(w)].slice(0, CHAIN) }; }
      (isStr(book.at[id]) ? upd : ins).push(x);
    }
    const rowId = r => (isObj(r) && synced(r.key) ? (r.kid_id === null || r.kid_id === undefined ? (r.key === FAMILY ? FAMILY : null) : ident(r.kid_id, r.key)) : null);
    const wrote = (x, r) => {
      known(x.id, x.data); book.resetAt[x.id] = x.reset_at; acc.pushed.push(x.id);
      if (!isObj(r) || !isStr(r.updated_at)) { delete book.at[x.id]; return; }   // no server time back: the next write conflicts and pulls
      book.at[x.id] = r.updated_at;
      // a stamp sent from a clock far ahead: this device's copy takes the row's updated_at, as every puller does
      const u = tsVal(r.updated_at);
      if (x.reset_at === null || isNaN(u) || !(tsVal(x.reset_at) > u + R.RESET_SKEW_MS * 1000)) return;
      const cur = loadId(x.id);   // read now: the device may have changed it while the request was out
      if (isObj(cur) && isObj(cur[R.RESET]) && cur[R.RESET].at === x.reset_at) { saveId(x.id, { ...cur, [R.RESET]: { ...cur[R.RESET], at: r.updated_at } }); capped.push(x.id); }
    };
    const failed = xs => { for (const x of xs) { delete book.tried[x.id]; conflicts.push(x.id); } };   // answered: not written
    if (ins.length) {
      mark(ins);
      const res = await c.from('stores').insert(ins.map(x => ({ family_id: fid, kid_id: x.kid, key: x.key, data: x.data, reset_at: x.reset_at }))).select('kid_id,key,updated_at');
      live();
      if (res.error && res.error.code === '23505') failed(ins);   // a row of one of them exists now
      else if (res.error) throw res.error;
      else for (const x of ins) wrote(x, (Array.isArray(res.data) ? res.data : []).find(r => rowId(r) === x.id));
      saveBook();
    }
    for (const x of upd) {
      mark([x]);
      let u = c.from('stores').update({ data: x.data, reset_at: x.reset_at }).eq('family_id', fid);
      u = x.kid === null ? u.is('kid_id', null) : u.eq('kid_id', x.kid);
      const res = await u.eq('key', x.key).eq('updated_at', book.at[x.id]).select('kid_id,key,updated_at');
      live();
      if (res.error) throw res.error;
      const r = Array.isArray(res.data) ? res.data.find(y => rowId(y) === x.id) : null;
      if (r) wrote(x, r); else failed([x]);
      saveBook();
    }
    if (capped.length) { again = true; emit({ type: 'pulled', changed: capped, state: state() }); }   // sent in a next cycle
    return conflicts;
  }

  async function once() {
    if (st.status !== 'signedIn') return { ok: false, error: 'signedOut' };
    const g = gen, live = () => { if (g !== gen) throw new SyncError('stale'); };
    set({ sync: 'syncing' });
    let c;
    try {
      c = await client();
      live();
      await ensureUser(c, live);
      const fid = await ensureFamily(live);
      if (!fid) { attempts = 0; set({ family: 'none', sync: 'idle', error: null }); return { ok: false, error: 'nofamily' }; }
      if (st.family !== 'ok') st.family = 'ok';
      const ks = kidIds().sort(), full = ks.join(',') !== book.kids.join(',');   // AD45: a child added or gone: pull everything

      // pull, merge, push; a push that meets a newer row (another device wrote after this device's pull) writes nothing of
      // that identity, and the round runs again for those only, at most MAX_ROUNDS rounds per cycle
      const acc = { pulled: [], changed: [], pushed: [], big: new Set(), bad: new Set(), unknown: false };
      for (let round = 1, ids = null; ; round++) {
        const conflicts = await storesRound(c, fid, ids, full && round === 1, acc, live);
        if (round === 1 && full && !acc.unknown) { book.kids = ks; saveBook(); }
        if (!conflicts.length) break;
        if (round >= MAX_ROUNDS) throw new SyncError('conflict');   // then the usual backoff
        ids = conflicts;
      }
      await schedSync(c, fid, live);
      attempts = 0;
      const big = [...acc.big], bad = [...acc.bad];
      set(big.length || bad.length ? { sync: 'failed', error: big.length ? 'size' : 'invalid' } : { sync: waiting() ? 'pending' : 'saved', error: null });
      return { ok: true, pulled: acc.pulled, changed: acc.changed, pushed: acc.pushed, big, bad };
    } catch (e) {
      if (e instanceof SyncError && e.kind === 'removed') {   // nothing is flushed: the server refuses this family now
        if (g === gen && st.status === 'signedIn') await stop({ flush: false });
        return { ok: false, error: 'removed' };
      }
      if (g !== gen) return { ok: false, error: 'stale' };   // stopped (or booted) meanwhile: nothing of it is kept
      if (e instanceof SyncError && e.kind === 'stale') { clearTimers(); set({ sync: 'failed', error: 'stale' }); return { ok: false, error: 'stale' }; }
      if (e && e.code === '23514' && st.status === 'signedIn') { set({ sync: 'failed', error: 'size' }); return { ok: false, error: 'size' }; }   // check violation: retrying cannot help
      const kind = kindOf(e);
      if (kind === 'expired') { expire(); return { ok: false, error: 'expired' }; }
      if (kind === 'auth' && c) {
        let s = null;
        try { const r = await c.auth.getSession(); s = r && r.data ? r.data.session : null; } catch (err) { s = 'unknown'; }
        if (!s) { expire(); return { ok: false, error: 'expired' }; }
      }
      if (st.status !== 'signedIn') return { ok: false, error: kind };
      set({ sync: 'failed', error: kind });
      scheduleRetry();
      return { ok: false, error: kind };
    }
  }

  // One cycle at a time; a trigger during a cycle runs one more after it.
  function cycle() {
    if (!st || st.status !== 'signedIn') return Promise.resolve({ ok: false, error: 'signedOut' });
    if (debounce) { T.clearTimeout(debounce); debounce = null; }
    if (running) { again = true; return running; }
    if (retry) { T.clearTimeout(retry); retry = null; }
    const p = (async () => {
      let res;
      do { again = false; res = await once(); } while (again && res.ok);
      return res;
    })().finally(() => { if (running === p) running = null; });   // a cycle dropped by stop never clears the next one
    running = p;
    return p;
  }

  // ---- public API ----
  // opts: config (window.NOOS_SYNC), rewards (default window.Rewards), store (default window.NoosStore), auth (default
  // window.NoosAuth), createClient(url, key, options) (tests: used instead of auth.client()), timers {setTimeout,
  // clearTimeout}, events (pagehide and online; default window), doc (visibilitychange; default document). Never throws;
  // returns state(). Sync runs only in family mode (a valid noos_profile): without one the state is 'off'.
  function boot(opts) {
    const o = isObj(opts) ? opts : {};
    if (T) clearTimers();
    if (authSub) { try { authSub.unsubscribe(); } catch (e) { /* gone */ } }
    if (hookOff) { try { hookOff(); } catch (e) { /* gone */ } hookOff = null; }
    const W = typeof window !== 'undefined' ? window : {};
    R = o.rewards || W.Rewards || null;
    NS = o.store || W.NoosStore || null;
    A = o.auth || W.NoosAuth || null;
    T = isObj(o.timers) ? o.timers : { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
    factory = typeof o.createClient === 'function' ? o.createClient : null;
    clientP = null; authSub = null; user = null; running = null; again = false; attempts = 0; stopping = false; gen++;
    mergeFn = (l, r, m) => R.syncMerge(l, r, m);
    listeners.clear();
    cfg = configured(o.config) && R && NS && (A || factory) ? o.config : null;
    st = { status: 'off', expired: false, email: null, family: null, sync: 'idle', error: null };
    if (!cfg) { book = null; return state(); }
    book = NS.mode() === 'family' ? loadBook() : fresh(null);
    if (A && typeof A.onSignOut === 'function') hookOff = A.onSignOut(r => stop({ flush: !(r && r.reason === 'removed') }));
    if (hasSession()) {
      st.status = 'signedIn';
      cycle();   // pull on load; the session is confirmed (or found expired) by the client inside the cycle
    } else st.status = 'signedOut';
    const ev = o.events || (typeof window !== 'undefined' ? window : null);
    const doc = o.doc || (typeof document !== 'undefined' ? document : null);
    try {
      if (ev) {
        ev.addEventListener('pagehide', () => flush());
        ev.addEventListener('online', () => { if (st.status === 'signedIn' && (retry || st.sync === 'failed')) { attempts = 0; cycle(); } });
      }
      if (doc) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') flush(); });
    } catch (e) { /* no events: the debounce and the next page load still sync */ }
    return state();
  }

  // NoosAuth.signOut's hook (record 6.3): what waits is sent first unless flush is false (a removed family: nothing can be
  // sent any more, and the cycle that found it is waiting on this), then this device's sync stops: the generation moves
  // on, the bookkeeping is reset (the next account pulls everything), pending schedule marks are dropped (an edit that
  // could not be sent is not carried into whatever account signs in next).
  async function stop(opts) {
    if (!cfg || !st) return;
    const flushFirst = !(isObj(opts) && opts.flush === false);
    if (flushFirst && st.status === 'signedIn' && waiting()) {
      let tid = null;
      await Promise.race([cycle().catch(() => null), new Promise(r => { tid = T.setTimeout(r, SIGNOUT_WAIT_MS); })]);
      if (tid !== null) T.clearTimeout(tid);
    }
    gen++; running = null; again = false;   // a cycle still out is dropped at its next step
    clearTimers();
    stopping = true;
    user = null;
    book = fresh(null);
    saveBook();
    if (NS && NS.mode() === 'family') {
      for (const k of NS.children()) {
        const c = cacheOf(k.id), m = own(c.kids, k.track) ? c.kids[k.track] : {};
        let dropped = false;
        for (const s of Object.keys(m)) if (m[s].pending) { m[s].pending = false; delete m[s].sent; dropped = true; }
        if (dropped) saveCache(k.id, c);
      }
    }
    set({ status: 'signedOut', expired: false, email: null, family: null, sync: 'idle', error: null });
    stopping = false;
  }

  // After an answer or a parent's change: a cycle a few seconds later, only when something waits to be sent then. During a
  // cycle the timer is armed too (a change after the cycle read the device must not be lost); it does nothing when that
  // cycle already sent everything.
  function touch() {
    if (!st || st.status !== 'signedIn') return;
    if (!running && !waiting()) return;
    if (debounce) T.clearTimeout(debounce);
    debounce = T.setTimeout(() => { debounce = null; if (waiting()) cycle(); }, DEBOUNCE_MS);
    if (!running && st.sync !== 'pending' && st.sync !== 'failed') set({ sync: 'pending' });
  }

  // Page hidden or left: send now what waits (a cut-off cycle is finished by the next page load).
  function flush() {
    if (!st || st.status !== 'signedIn') return Promise.resolve(null);
    if (!debounce && !waiting()) return Promise.resolve(null);
    return cycle();
  }

  function on(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  const Sync = {
    AUTH_KEY, BOOK_KEY, OLD_BOOK_KEY, DEBOUNCE_MS, BACKOFF_MS, CLIENT_OPTS, OVERLAP_MS, MAX_DATA, SIGNOUT_WAIT_MS,
    configured, synced, fp, wire, tsVal, jsonbBytes, ident, split,
    boot, stop, state, on, touch, flush,
    sync: () => cycle(),
    pending: () => pending(),
    idle: () => (running ? running.then(() => undefined) : Promise.resolve()),
    client: () => client(),
    familyId: () => (NS && NS.familyId()) || (book && book.family) || null,
    setSchedule,
    schedulePending: () => schedPending(),
    // fn(local, remote, {resetAt, base}) -> {data, changed}; null restores Rewards.syncMerge
    useMerge: fn => { mergeFn = typeof fn === 'function' ? fn : (l, r, m) => R.syncMerge(l, r, m); },
  };
  if (typeof window !== 'undefined') window.Sync = Sync;
  if (typeof module !== 'undefined' && module.exports) module.exports = Sync;
})();
