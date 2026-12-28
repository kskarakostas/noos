/* noos round 4: the one storage accessor of the device (window.NoosStore; module.exports in Node), interface I1 of
   docs/audits/round4_architecture.md (sections 5 and 7a, AD19 to AD23, AD45, AD47, AD48; review rulings R3, R4, R6, A1, A2).

   Scopes (record 5.2). Without a family profile (no sign-in, sync off, an admin without a family, a self-contained copy
   with window.NOOS_SINGLE) every scope is the root: the keys of round 3, unchanged. With a valid noos_profile:
     child scope   c:<childId>:<key>   progress_*, noos_kid_*, noos_schedule, noos_rounds, noos_stats
     family scope  f:<familyId>:<key> noos_family
     root          the key itself      everything else (noos_rows_*, the sync book, the device keys)
   Store names inside a scope are those of round 3, so page ids and the reward code keep working.

   The pin (AD47, R3). Each page pins the mode and the family of its first access, and its routing child at its first
   routed access; only setActive, clearActive, repin (the hub, at each render) and pageGuard move the child. A profile whose
   mode or family differs from the pin (anonymous to family included), or that no longer holds the pinned child, makes the
   page stale: every save through any scope returns false and the onStale listeners run (engine/rewards.js draws the line).

   Routing child (record 5.4, A1, A2): a chapter page (setPageTrack called, pageGuard not) takes the active child when it is
   on the page's track, else the first child on that track (not stored), else none; once pageGuard ran on the page, the
   child it set (none on a refusal), never that first child (A1); a page with no track takes the active child, else the
   first, and never stores it (F4). The hub takes noos_active when it names a child, else the first child when noos_active
   is set (stored), else the only child (stored), else none. With no routing child, child keys load null and save false.

   Legacy keys (AD22, 7a): root progress_*, noos_kid_*, noos_schedule and noos_family are never removed and never read in
   family mode except by migrate(), which copies each into its scope when the target is empty and absorbs only what grows
   otherwise (the absorb function is Rewards.absorbLegacy), again whenever the legacy value changes.

   No member throws. No storage key outside this comment's list is written here: noos_active, noos_migrated, noos_device
   and the scoped keys. */
(function () {
  'use strict';

  const G = typeof window !== 'undefined' ? window : null;
  const KEYS = Object.freeze({ ACTIVE: 'noos_active', PROFILE: 'noos_profile', MIGRATED: 'noos_migrated', DEVICE: 'noos_device' });
  const BOOK_V1 = 'noos_sync';   // the round 2 sync book: read here only for the ownership rule (AD48)
  const FAMILY_KEY = 'noos_family';
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const TRACK_RE = /^[A-Za-z0-9_-]{1,32}$/;
  const ANON_RE = /^anon-([A-Za-z0-9_-]{1,32})$/;
  const DEVICE_RE = /^[a-z0-9]{16}$/;
  const LEGACY_RE = /^(progress_[A-Za-z0-9_-]{1,64}|noos_kid_[A-Za-z0-9_-]{1,32}|noos_schedule|noos_family)$/;
  const CHILD_FIXED = ['noos_schedule', 'noos_rounds', 'noos_stats'];
  const BAD = ['__proto__', 'constructor', 'prototype'];

  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const prefixed = k => /^[cf]:/.test(k);
  const isChildKey = k => isStr(k) && (k.startsWith('progress_') || k.startsWith('noos_kid_') || CHILD_FIXED.indexOf(k) >= 0);
  const parse = raw => { if (!isStr(raw)) return null; try { const v = JSON.parse(raw); return isObj(v) ? v : null; } catch (e) { return null; } };

  // ---- storage: every access wrapped; a write that fails is kept in memory for this page (as engine/rewards.js did) ----
  let local = null, session = null;
  try { local = G && G.localStorage ? G.localStorage : null; } catch (e) { local = null; }
  try { session = G && G.sessionStorage ? G.sessionStorage : null; } catch (e) { session = null; }
  const memory = new Map();
  function rawGet(k) {
    if (memory.has(k)) return memory.get(k);
    try { return local ? local.getItem(k) : null; } catch (e) { return null; }
  }
  function rawSet(k, v) {
    if (local) { try { local.setItem(k, v); memory.delete(k); return true; } catch (e) { /* kept in memory below */ } }
    memory.set(k, v);
    return false;
  }
  function rawDel(k) { memory.delete(k); try { if (local) local.removeItem(k); } catch (e) { /* nothing stored */ } }
  function rawKeys() {
    const out = new Set(memory.keys());
    if (local) { try { for (let i = 0; i < local.length; i++) { const k = local.key(i); if (isStr(k)) out.add(k); } } catch (e) { /* keep what was listed */ } }
    return [...out];
  }

  // ---- the profile (record 5.1 W3-12, 5.3) ----
  const single = () => !!G && G.NOOS_SINGLE === true;
  let profRaw, profVal = null;
  function validProfile(p) {
    if (!isObj(p) || p.v !== 1 || !isStr(p.family) || !UUID_RE.test(p.family)) return false;
    if (p.status !== 'active' && p.status !== 'removed') return false;
    if (!Array.isArray(p.kids) || p.kids.length < 1 || p.kids.length > 2 || !isObj(p.tracks)) return false;
    const ids = new Set();
    // a name is 1 to 20 characters (code points), as the accept flow, the hub sheet and kids.name count it (W12 F4)
    for (const k of p.kids) {
      if (!isObj(k) || !isStr(k.id) || !UUID_RE.test(k.id) || ids.has(k.id)) return false;
      if (!isStr(k.name) || k.name.length < 1 || Array.from(k.name).length > 20 || !isStr(k.avatar) || !isStr(k.track) || !TRACK_RE.test(k.track)) return false;
      ids.add(k.id);
    }
    return true;
  }
  // The valid profile, or null (also in a self-contained copy, which is always one anonymous profile: R4).
  function profile() {
    if (single()) return null;
    const raw = rawGet(KEYS.PROFILE);
    if (raw !== profRaw) { profRaw = raw; const p = parse(raw); profVal = validProfile(p) ? p : null; }
    return profVal;
  }
  const mode = () => (profile() ? 'family' : 'anon');
  const kidOf = (p, id) => (p && isStr(id) ? p.kids.find(k => k.id === id) || null : null);
  const childView = k => ({ id: k.id, name: k.name, avatar: k.avatar, track: k.track });

  // ---- the pin (AD47) ----
  let pin = null;            // {mode, family, child: undefined (not resolved yet) | null | childId, guard}
  let pageTrack = null;      // the chapter page's track (setPageTrack, pageGuard); null on the hub
  let isPage = false;        // setPageTrack was called: a chapter page (or a page with no track), never the hub
  let over = null;           // withChild: {id}
  const staleFns = new Set();
  function base() {
    if (!pin) { const p = profile(); pin = { mode: p ? 'family' : 'anon', family: p ? p.family : null, child: undefined, guard: false }; }
    return pin;
  }
  function stale() {
    if (!pin) return false;
    const p = profile();
    if ((p ? 'family' : 'anon') !== pin.mode) return true;
    if (!p) return false;
    return p.family !== pin.family || (isStr(pin.child) && !kidOf(p, pin.child));
  }
  // Why the page is stale (F1): 'appeared' when a family profile appeared under a page pinned anonymous (the page reloads
  // itself, engine/rewards.js), 'changed' for every other case (another family, the pinned child gone, back to anonymous:
  // the page shows its line); null when not stale.
  function staleReason() { if (!stale()) return null; return pin.mode === 'anon' && profile() ? 'appeared' : 'changed'; }
  function staleNow() { if (!stale()) return false; for (const f of [...staleFns]) { try { f(staleReason()); } catch (e) { /* a listener never breaks a save */ } } return true; }
  function onStale(fn) { if (typeof fn !== 'function') return () => {}; staleFns.add(fn); return () => { staleFns.delete(fn); }; }

  // The routing child by the rules of the header comment; writes noos_active only in the hub's rules 2 and 3.
  function resolve() {
    const p = profile();
    if (!p || p.family !== pin.family) return null;
    const act = rawGet(KEYS.ACTIVE), byId = kidOf(p, act);
    if (isPage) {   // a chapter page never writes noos_active here
      if (pageTrack === null) return byId ? byId.id : p.kids[0].id;   // a page with no track (F4), before or after pageGuard
      if (byId && byId.track === pageTrack) return byId.id;
      if (pin.guard) return null;   // A1: once pageGuard ran on this page, R6 never applies (the guard set the child itself)
      const first = p.kids.find(k => k.track === pageTrack);   // R6, before pageGuard (A2)
      return first ? first.id : null;
    }
    if (byId) return byId.id;
    if (act !== null || p.kids.length === 1) { rawSet(KEYS.ACTIVE, p.kids[0].id); return p.kids[0].id; }
    return null;
  }
  // The child that routed child keys go to now (null: none), in family mode.
  function current() {
    const b = base();
    if (b.mode !== 'family') return null;
    if (over) { const p = profile(); return p && p.family === b.family && kidOf(p, over.id) ? over.id : null; }
    if (b.child === undefined) b.child = resolve();
    return b.child;
  }

  // ---- routing ----
  function physical(key) {
    if (!isStr(key) || prefixed(key)) return null;
    const b = base();
    if (b.mode !== 'family') return key;
    if (isChildKey(key)) { const c = current(); return c ? 'c:' + c + ':' + key : null; }
    if (key === FAMILY_KEY) return 'f:' + b.family + ':' + key;
    return key;
  }
  const loadRaw = ph => (ph ? parse(rawGet(ph)) : null);
  function saveRaw(ph, obj) {
    if (!ph || staleNow()) return false;
    let raw;
    try { raw = JSON.stringify(obj); } catch (e) { return false; }
    if (!isStr(raw)) return false;
    return rawSet(ph, raw);
  }
  const load = key => loadRaw(physical(key));
  const save = (key, obj) => saveRaw(physical(key), obj);
  const raw = key => physical(key);
  function keys() {
    const b = base(), all = rawKeys();
    if (b.mode !== 'family') return all.filter(k => !prefixed(k));
    const out = [], c = current(), cp = c ? 'c:' + c + ':' : null, fk = 'f:' + b.family + ':' + FAMILY_KEY;
    for (const k of all) {
      if (cp && k.startsWith(cp) && isChildKey(k.slice(cp.length))) out.push(k.slice(cp.length));
      else if (k === fk) out.push(FAMILY_KEY);
      else if (!prefixed(k) && !isChildKey(k) && k !== FAMILY_KEY) out.push(k);
    }
    return out;
  }
  function dataOf(list, get, re) {
    const out = {};
    for (const k of list) { if (re instanceof RegExp && !re.test(k)) continue; if (BAD.indexOf(k) >= 0) continue; const v = get(k); if (v) out[k] = v; }
    return out;
  }
  const data = re => dataOf(keys(), load, re);

  // A view of one child's scope (sync, the hub's per-child reads): child keys only.
  function scope(childId) {
    const b = base(), p = profile();
    const ok = b.mode === 'family' && !!p && p.family === b.family && !!kidOf(p, childId);
    const ph = k => (!isChildKey(k) || prefixed(k) ? null : b.mode !== 'family' ? k : ok ? 'c:' + childId + ':' + k : null);
    const ks = () => {
      if (b.mode !== 'family') return rawKeys().filter(k => !prefixed(k) && isChildKey(k));
      if (!ok) return [];
      const pre = 'c:' + childId + ':';
      return rawKeys().filter(k => k.startsWith(pre) && isChildKey(k.slice(pre.length))).map(k => k.slice(pre.length));
    };
    return {
      id: childId,
      load: k => loadRaw(ph(k)),
      save: (k, obj) => saveRaw(ph(k), obj),
      keys: ks,
      data: re => dataOf(ks(), k => loadRaw(ph(k)), re),
      raw: k => ph(k),
    };
  }
  function familyScope() {
    const b = base();
    const ph = k => (k !== FAMILY_KEY ? null : b.mode === 'family' ? 'f:' + b.family + ':' + k : k);
    const ks = () => (rawGet(ph(FAMILY_KEY)) !== null ? [FAMILY_KEY] : []);
    return { id: 'family', load: k => loadRaw(ph(k)), save: (k, obj) => saveRaw(ph(k), obj), keys: ks,
      data: re => dataOf(ks(), k => loadRaw(ph(k)), re), raw: k => ph(k) };
  }

  // ---- the active child ----
  function active() {
    const b = base();
    if (b.mode !== 'family') {
      if (pageTrack !== null) return { id: 'anon-' + pageTrack, name: '', avatar: null, track: pageTrack };
      const m = ANON_RE.exec(rawGet(KEYS.ACTIVE) || ''), kids = anonChildren(G && G.CATALOG);
      const k = (m && kids.find(x => x.track === m[1])) || kids[0];
      return k || null;
    }
    if (stale()) return null;
    if (b.child === undefined) b.child = resolve();   // the pin, not a withChild override
    const k = b.child ? kidOf(profile(), b.child) : null;
    return k ? childView(k) : null;
  }
  function setActive(id) {
    const b = base();
    if (stale()) return false;
    if (b.mode !== 'family') { if (!isStr(id) || !ANON_RE.test(id)) return false; rawSet(KEYS.ACTIVE, id); return true; }
    if (!kidOf(profile(), id)) return false;
    rawSet(KEYS.ACTIVE, id);
    b.child = id;
    return true;
  }
  function clearActive() { base(); rawDel(KEYS.ACTIVE); if (pin.mode === 'family') pin.child = undefined; }
  function repin() { const b = base(); if (b.mode === 'family' && !stale()) b.child = undefined; return active(); }
  function withChild(id, fn) {
    if (typeof fn !== 'function') return undefined;
    const was = over;
    over = { id };
    try { return fn(); } finally { over = was; }
  }
  function setPageTrack(track) { isPage = true; pageTrack = isStr(track) && TRACK_RE.test(track) ? track : null; }

  const children = () => { const p = profile(); return p ? p.kids.map(childView) : []; };
  const familyId = () => { const p = profile(); return p ? p.family : null; };
  function trackLabel(track) { const p = profile(); return p && isStr(track) && own(p.tracks, track) && isStr(p.tracks[track]) ? p.tracks[track] : null; }
  function anonChildren(catalog) {
    const ks = isObj(catalog) && Array.isArray(catalog.kids) ? catalog.kids : [], out = [];
    for (const k of ks) {
      if (!isObj(k) || !isStr(k.key) || !TRACK_RE.test(k.key) || out.some(x => x.track === k.key)) continue;
      out.push({ id: 'anon-' + k.key, name: isStr(k.grade) && k.grade ? k.grade : k.key, avatar: null, track: k.key });
    }
    return out;
  }

  // Record 10.5: deterministic; its only write is setActive in the one-child case.
  function pageGuard(track) {
    setPageTrack(track);
    const b = base();
    b.guard = true;
    const p = profile();
    if (b.mode !== 'family' || pageTrack === null) return { ok: true };
    if (stale() || !p) return { ok: false, reason: 'track', kids: [], label: trackLabel(pageTrack) };
    const act = rawGet(KEYS.ACTIVE), byId = kidOf(p, act);
    const routing = byId || (p.kids.length === 1 ? p.kids[0] : act !== null ? p.kids[0] : null);
    const on = p.kids.filter(k => k.track === pageTrack), label = trackLabel(pageTrack);
    const list = on.map(k => ({ id: k.id, name: k.name }));
    if (routing && routing.track === pageTrack) { b.child = routing.id; return { ok: true }; }
    b.child = null;
    if (!routing && on.length === 1) { setActive(on[0].id); return { ok: true }; }
    if (!routing && on.length > 1) return { ok: false, reason: 'choose', kids: list, label };
    return { ok: false, reason: 'track', kids: list, label };
  }

  // ---- device id ----
  let devMem = null;
  function deviceId() {
    const v = rawGet(KEYS.DEVICE);
    if (isStr(v) && DEVICE_RE.test(v)) return v;
    if (devMem) return devMem;
    const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    try {
      const c = G && G.crypto && typeof G.crypto.getRandomValues === 'function' ? G.crypto : (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
      if (c) { const a = new Uint8Array(16); c.getRandomValues(a); for (const x of a) out += abc[x % 36]; }
    } catch (e) { out = ''; }
    if (out.length !== 16) { out = ''; for (let i = 0; i < 16; i++) out += abc[Math.floor(Math.random() * 36)]; }
    devMem = out;
    rawSet(KEYS.DEVICE, out);
    return out;
  }

  // ---- watch: another tab (or a synthetic event of the sync layer) wrote this key under the current routing ----
  function watch(key, fn) {
    if (!G || typeof G.addEventListener !== 'function' || typeof fn !== 'function') return () => {};
    const h = e => { if (e && e.key !== null && e.key === physical(key)) { try { fn(e); } catch (err) { /* a watcher never breaks the others */ } } };
    G.addEventListener('storage', h);
    return () => { try { G.removeEventListener('storage', h); } catch (e) { /* gone */ } };
  }
  // A profile written in another tab that makes this page stale: the listeners run at once (the page shows its line).
  if (G && typeof G.addEventListener === 'function') {
    // Another tab wrote a key: this page's memory copy of it (kept after a failed write) is no longer the newer one (F3).
    try {
      G.addEventListener('storage', e => {
        if (!e) return;
        if (e.key === null) memory.clear(); else if (isStr(e.key)) memory.delete(e.key);
        if (e.key === KEYS.PROFILE || e.key === null) staleNow();
      });
    } catch (e) { /* no events */ }
  }

  // ---- the legacy move (record 7a) ----
  // Canonical JSON (sorted keys) hashed to 53 bits, as engine/sync.js fingerprints a store.
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function fp(v) {
    const s = canon(v);
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const strMap = (m, ok) => { const out = {}; if (isObj(m)) for (const k of Object.keys(m)) if (BAD.indexOf(k) < 0 && ok(m[k])) out[k] = m[k]; return out; };

  // opts = {absorb(key, target, legacy) -> value, trackOf(pageId) -> track or null}. Returns {ran, moved, orphans}.
  function migrate(opts) {
    const out = { ran: false, moved: [], orphans: [] };
    try {
      const o = isObj(opts) ? opts : {}, absorb = o.absorb, trackOf = typeof o.trackOf === 'function' ? o.trackOf : () => null;
      if (typeof absorb !== 'function') return out;
      const b = base(), p = profile();
      // 1. ownership (AD48): family mode, the pin's family, legacy set, a round 2 book naming no other family
      if (b.mode !== 'family' || !p || p.family !== b.family || stale() || p.legacy !== true) return out;
      const book = parse(rawGet(BOOK_V1));
      if (book && isStr(book.family) && book.family !== p.family) return out;
      // 2. a marker of another family
      const mRaw = rawGet(KEYS.MIGRATED), m = parse(mRaw);
      if (m && isStr(m.family) && m.family !== p.family) return out;
      out.ran = true;
      const first = mRaw === null;
      const fps = strMap(m && m.fp, isStr), to = strMap(m && m.to, x => Array.isArray(x) && x.every(isStr));
      // The children's tracks as the first move found them (F2): a class change made later never re-routes legacy data.
      // A marker without them (written before they were recorded) takes the profile's tracks now: an admin class change
      // made before that run cannot be seen here (TO CONFIRM, K. S. Karakostas). A child added later has no recorded track,
      // so it never receives legacy data; a key with no child on its recorded track stays an orphan.
      const rec = m && isObj(m.tracks) ? strMap(m.tracks, x => isStr(x) && TRACK_RE.test(x)) : Object.fromEntries(p.kids.map(k => [k.id, k.track]));
      const kidOn = t => p.kids.find(k => own(rec, k.id) && rec[k.id] === t) || null;
      const inProfile = id => id === 'family' || !!kidOf(p, id);
      const orphans = [];
      // 3, 4. the legacy root keys and their targets
      for (const key of rawKeys().filter(k => LEGACY_RE.test(k)).sort()) {
        const rawL = rawGet(key), legacy = parse(rawL);
        if (!legacy) continue;
        let targets = [];   // [{id: childId or 'family', value}]
        const was = key !== 'noos_schedule' && own(to, key) && to[key].length ? to[key] : null;
        if (was) {   // moved before: the same children while the profile holds them all, else an orphan (never a guess)
          if (was.every(inProfile)) targets = was.map(id => ({ id, value: legacy }));
        } else if (key === FAMILY_KEY) targets = [{ id: 'family', value: legacy }];
        else if (key.startsWith('noos_kid_')) { const k = kidOn(key.slice(9)); if (k) targets = [{ id: k.id, value: legacy }]; }
        else if (key.startsWith('progress_')) {
          let t = null;
          try { t = trackOf(key.slice(9)); } catch (e) { t = null; }
          const k = isStr(t) ? kidOn(t) : null;
          if (k) targets = [{ id: k.id, value: legacy }];
        } else {   // noos_schedule: each child gets the entry of its track only
          const kids = isObj(legacy.kids) ? legacy.kids : {};
          for (const t of Object.keys(kids)) {
            const k = kidOn(t);
            if (k && isObj(kids[t]) && !targets.some(x => x.id === k.id)) targets.push({ id: k.id, value: { v: 1, kids: { [t]: kids[t] } } });
          }
        }
        if (!targets.length) { orphans.push(key); continue; }
        // 5. moved again only when the legacy value changed since the last move; recorded only when every save landed
        const f = fp(legacy);
        if (fps[key] === f) continue;
        let all = true;
        for (const x of targets) {
          const ph = x.id === 'family' ? 'f:' + p.family + ':' + FAMILY_KEY : 'c:' + x.id + ':' + key;
          const cur = loadRaw(ph);
          let ok;
          if (cur === null && x.value === legacy) ok = rawGet(ph) === null ? saveRawCopy(ph, rawL) : saveRaw(ph, absorb(key, null, legacy));   // a copy: byte for byte
          else {
            let v;
            try { v = absorb(key, cur, x.value); } catch (e) { v = null; }
            // a target already equal to the result counts as moved only when it is in storage (not this page's memory, D8)
            ok = isObj(v) ? (cur !== null && canon(cur) === canon(v) && stored(ph) ? true : saveRaw(ph, v)) : false;
          }
          if (!ok) all = false;
        }
        if (all) { fps[key] = f; to[key] = targets.map(x => x.id); out.moved.push(key); }
      }
      out.orphans = orphans;
      // 6. the marker, on every run that passed step 1 (written when it changes)
      const mark = { v: 1, family: p.family, at: m && isStr(m.at) ? m.at : new Date().toISOString(), fp: fps, to, orphans, tracks: rec };
      const marked = mRaw !== null && canon(m) === canon(mark) ? true : saveRaw(KEYS.MIGRATED, mark);
      // 7. the first migration on this device only: noos_who (a track) chooses the active child when none is set
      if (first && marked && rawGet(KEYS.ACTIVE) === null) {
        const who = rawGet('noos_who'), k = isStr(who) ? kidOn(who) : null;
        if (k) rawSet(KEYS.ACTIVE, k.id);
      }
      // 8. nothing is removed
    } catch (e) { /* the move is tried again on the next load */ }
    return out;
  }
  // The child a round 3 store `key` of `track` belongs to (the move's rule, F2; a v1 backup code uses it too): the child it
  // was moved to when it was, else the child whose track the first move recorded (the profile's tracks before any move);
  // null when no such child is in the profile (never a guess).
  function legacyChild(key, track) {
    const p = profile();
    if (!p) return null;
    const m = parse(rawGet(KEYS.MIGRATED)), mine = m && m.family === p.family;
    const to = mine && isObj(m.to) && Array.isArray(m.to[key]) ? m.to[key] : null;
    if (to && to.length) { const k = to.length === 1 ? kidOf(p, to[0]) : null; return k ? childView(k) : null; }
    const rec = mine && isObj(m.tracks) ? m.tracks : null;
    const k = p.kids.find(x => (rec ? own(rec, x.id) && rec[x.id] === track : x.track === track));
    return k ? childView(k) : null;
  }
  function stored(ph) { if (memory.has(ph)) return false; try { return !!local && local.getItem(ph) !== null; } catch (e) { return false; } }
  function saveRawCopy(ph, rawL) { if (staleNow()) return false; return rawSet(ph, rawL); }

  // ---- tests ----
  function useStorage(l, s) {
    local = l || null; session = s === undefined ? null : s || null;
    memory.clear(); pin = null; over = null; pageTrack = null; isPage = false; profRaw = undefined; profVal = null; devMem = null;
  }
  function setProfileForTests(p) { rawSet(KEYS.PROFILE, JSON.stringify(p)); pin = null; over = null; profRaw = undefined; }

  const NoosStore = {
    KEYS, UUID_RE,
    useStorage, mode, profile, children, trackLabel, anonChildren, active, stale, staleReason, checkStale: staleNow, onStale, setActive, clearActive, repin,
    familyId, isChildKey, load, save, keys, data, raw, scope, familyScope, withChild, watch, deviceId, pageGuard,
    setPageTrack, migrate, legacyChild, setProfileForTests,
  };
  if (G) G.NoosStore = NoosStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosStore;
})();
