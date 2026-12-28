/* noos round 4: the device writers of the admin metrics (window.NoosStats), interface I6 of
   docs/audits/round4_architecture.md (sections 6.6, 12 and 13.4; decisions AD7, AD8, AD36, AD37).

   NoosStats.attach({sync, store, rewards, auth, manifest}) is called by the hub once sync is booted (engine/hub.js
   syncLoad); only the hub calls it (AD36: only the hub knows the rows of every page). Idempotent: a second call with the
   same sync does nothing. After each sync cycle that ends saved (a sync state event with status signedIn and sync
   'saved'), and once at attach when the last cycle already ended saved, one run sends, per child of the family:

   - page stats, put_page_stats(p_kid, p_pages): for each page of the child's track (the build-time manifest's kid, else
     the device manifest's) that has a stored progress store in the child's scope, {page, started, finished, stars}:
     started = a row with answers (n, list, best, hi or total above zero), a boss record, or a _path with read, rated or
     played; finished = _boss.won === true; stars = Rewards.pageStars(progress, rows) with the rows the hub uses (the
     device manifest when the page was opened here, else the build-time manifest; engine/hub.js pageStat), so the number
     equals the one the hub shows;
   - the daily line, log_activity(p_kid, p_device, p_days): one entry per day of the last 60 (today included, the
     device's local days as the reward layer keeps them) with answers in any of the child's kid stores (days[d].n > 0)
     or rounds in noos_rounds, {day, rounds}: this device's count, 0 on a day with answers and no finished round (AD37),
     at most 500 (the server's bound, so a busy day is never skipped whole).

   What was last sent lives in the child's noos_stats ({v: 1, pages: {pageId: fingerprint}, days: {day: [rounds,
   played]}}, record 5.3): an entry whose fingerprint did not change is not sent, so an unchanged state sends nothing.
   A call that is refused or fails records nothing and the next saved cycle sends the same entries again; nothing is
   queued (the entries are computed from the stores each time). The server skips a malformed or out-of-range entry and
   writes the others (binding addition A7), so one bad entry never blocks the rest.

   Never blocks or fails a sync cycle: the run starts from the event listener without being awaited, one run at a time,
   and every error ends inside this file. Reads each child's scope through NoosStore.scope(id) (the active child does
   not change). Sends nothing in anonymous mode, on a stale page, for a removed family, without NoosAuth.rpc. */
(function () {
  'use strict';

  const STATS_KEY = 'noos_stats';
  const ROUNDS_KEY = 'noos_rounds';
  const PATH_KEY = '_path';
  const BOSS_KEY = '_boss';
  const MAX_PAGES = 200;    // put_page_stats reads at most 200 entries per call
  const DAYS = 60;          // log_activity reads at most 60 entries, days from today - 60 (Athens)
  const MAX_ROUNDS = 500;   // log_activity's bound on one entry
  const ROW_TYPES = ['hit', 'list', 'boss'];
  const ROW_KEY_RE = /^[\w-]{1,64}$/, TRACK_RE = /^[\w-]{1,32}$/, PAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, DEVICE_RE = /^[a-z0-9]{16}$/;

  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';
  const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
  const num = x => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
  const rowOk = r => Array.isArray(r) && r.length === 3 && r.every(isStr) && ROW_KEY_RE.test(r[0]) && ROW_TYPES.includes(r[2]);

  // ---- what a child's stores say ----

  // engine/hub.js generated(): a build-time entry's rows, all of them valid, else none.
  function builtRows(manifest, id) {
    const v = own(manifest, id) ? manifest[id] : null;
    return isObj(v) && Array.isArray(v.rows) && v.rows.every(rowOk) ? v.rows : [];
  }
  // engine/hub.js context().man and pageStat: the device manifest when the page was opened here, else the build-time one;
  // a manifest without rows gives no rows (0 stars), as on the hub.
  function rowsOf(devMs, manifest, id) {
    const rows = own(devMs, id) ? (isObj(devMs[id]) && Array.isArray(devMs[id].rows) ? devMs[id].rows : []) : builtRows(manifest, id);
    return rows.length ? rows : null;
  }
  function trackOf(devMs, manifest, id) {
    const b = own(manifest, id) && isObj(manifest[id]) ? manifest[id].kid : null;
    if (isStr(b) && TRACK_RE.test(b)) return b;
    const d = own(devMs, id) && isObj(devMs[id]) ? devMs[id].kid : null;
    return isStr(d) && TRACK_RE.test(d) ? d : null;
  }
  function started(p) {
    for (const k of Object.keys(p)) {
      const r = p[k];
      if (!isObj(r)) continue;
      if (k === PATH_KEY) {
        if (r.read === true || (Array.isArray(r.rated) && r.rated.length) || (Array.isArray(r.played) && r.played.length)) return true;
        continue;
      }
      if (k === BOSS_KEY) return true;   // a boss round was played to its end
      if (k.charAt(0) === '_') continue;
      if (num(r.n) || num(r.best) || num(r.hi) || num(r.total) || (Array.isArray(r.list) && r.list.length)) return true;
    }
    return false;
  }
  function pageEntry(R, devMs, manifest, id, prog) {
    const rows = rowsOf(devMs, manifest, id);
    let stars = 0;
    try { stars = rows ? R.pageStars(prog, rows) : 0; } catch (e) { stars = 0; }
    stars = Number.isInteger(stars) && stars > 0 ? stars : 0;
    return { page: id, started: started(prog), finished: isObj(prog[BOSS_KEY]) && prog[BOSS_KEY].won === true, stars };
  }
  const pageFp = e => (e.started ? 1 : 0) + ':' + (e.finished ? 1 : 0) + ':' + e.stars;

  // The child's days from `from` to `today`: {day: [rounds, played]} for days with answers or rounds.
  function daysOf(sc, from, today) {
    const out = {};
    const keep = d => isStr(d) && DAY_RE.test(d) && d >= from && d <= today;
    const kids = sc.data(/^noos_kid_/);
    for (const k of Object.keys(kids)) {
      const days = isObj(kids[k]) && isObj(kids[k].days) ? kids[k].days : {};
      for (const d of Object.keys(days)) if (keep(d) && isObj(days[d]) && num(days[d].n)) out[d] = [0, 1];
    }
    const r = sc.load(ROUNDS_KEY), rd = isObj(r) && r.v === 1 && isObj(r.days) ? r.days : {};
    for (const d of Object.keys(rd)) {
      const n = Number.isInteger(rd[d]) && rd[d] > 0 ? Math.min(rd[d], MAX_ROUNDS) : 0;
      if (!keep(d) || !n) continue;
      out[d] = [n, own(out, d) ? 1 : 0];
    }
    return out;
  }

  function readBook(sc) {
    const b = sc.load(STATS_KEY);
    const pages = {}, days = {};
    if (isObj(b) && b.v === 1) {
      if (isObj(b.pages)) for (const k of Object.keys(b.pages)) if (PAGE_RE.test(k) && isStr(b.pages[k])) pages[k] = b.pages[k];
      if (isObj(b.days)) for (const k of Object.keys(b.days)) if (DAY_RE.test(k) && Array.isArray(b.days[k])) days[k] = b.days[k];
    }
    return { v: 1, pages, days };
  }
  const samePair = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 2 && a[0] === b[0] && a[1] === b[1];

  // ---- one run ----
  const OK = r => !!r && !r.error;

  // Everything one run would send now for one child, without sending: {pages: [...], days: [...]}. Also used by tests.
  function pending(a, child, now) {
    const { store: NS, rewards: R } = a;
    const sc = NS.scope(child.id), book = readBook(sc);
    let devMs = {};
    try { devMs = R.manifests() || {}; } catch (e) { devMs = {}; }
    const pages = [];
    for (const k of sc.keys().sort()) {
      if (!k.startsWith('progress_')) continue;
      const id = k.slice('progress_'.length);
      if (!PAGE_RE.test(id) || trackOf(devMs, a.manifest, id) !== child.track) continue;
      const prog = sc.load(k);
      if (!isObj(prog)) continue;
      const e = pageEntry(R, devMs, a.manifest, id, prog);
      if (book.pages[id] !== pageFp(e)) pages.push(e);
    }
    const today = R.dayKey(now), from = R.addDays(today, -(DAYS - 1)), have = daysOf(sc, from, today);
    const days = Object.keys(have).sort().filter(d => !samePair(book.days[d], have[d])).map(d => ({ day: d, rounds: have[d][0] }));
    return { pages, days, have, from };
  }

  // The family this run may send for, or null: family mode, page not stale, the profile's family active.
  function liveFamily(NS) {
    try {
      if (NS.mode() !== 'family' || NS.stale()) return null;
      const p = NS.profile();
      return p && p.status === 'active' && isStr(p.family) ? p.family : null;
    } catch (e) { return null; }
  }

  async function run(a) {
    const NS = a.store, R = a.rewards, auth = a.auth;
    if (!NS || !R || !auth || typeof auth.rpc !== 'function' || typeof NS.scope !== 'function') return;
    const fam = liveFamily(NS);
    if (!fam) return;
    const live = () => liveFamily(NS) === fam;
    const now = a.now ? a.now() : new Date();
    const dev = NS.deviceId();
    for (const child of NS.children()) {
      if (!live()) return;
      const sc = NS.scope(child.id);
      const p = pending(a, child, now);
      // page stats, in calls of at most MAX_PAGES entries; each answered call records its own entries
      for (let i = 0; i < p.pages.length; i += MAX_PAGES) {
        const part = p.pages.slice(i, i + MAX_PAGES);
        if (!live()) return;
        let r;
        try { r = await auth.rpc('put_page_stats', { p_kid: child.id, p_pages: part }); } catch (e) { r = null; }
        if (!OK(r) || !live()) break;
        const book = readBook(sc);
        for (const e of part) book.pages[e.page] = pageFp(e);
        sc.save(STATS_KEY, book);
      }
      // the daily line: one call per child (at most DAYS entries by construction)
      if (p.days.length && isStr(dev) && DEVICE_RE.test(dev) && live()) {
        let r;
        try { r = await auth.rpc('log_activity', { p_kid: child.id, p_device: dev, p_days: p.days }); } catch (e) { r = null; }
        if (OK(r) && live()) {
          const book = readBook(sc), days = {};
          for (const d of Object.keys(book.days)) if (d >= p.from) days[d] = book.days[d];   // older days leave the book
          for (const e of p.days) days[e.day] = p.have[e.day];
          book.days = days;
          sc.save(STATS_KEY, book);
        }
      }
    }
  }

  // ---- attach ----
  let att = null;
  const savedState = s => isObj(s) && s.status === 'signedIn' && s.sync === 'saved';
  function kick(a) {
    if (a.busy) { a.again = true; return a.busy; }
    const p = (async () => {
      do { a.again = false; await run(a); } while (a.again && att === a);
    })().catch(() => null).then(() => { if (a.busy === p) a.busy = null; });
    a.busy = p;
    return p;
  }

  const NoosStats = {
    STATS_KEY,
    // opts = {sync, store, rewards, auth, manifest}: window.Sync, window.NoosStore, window.Rewards, window.NoosAuth and the
    // build-time manifest (window.NOOS_MANIFEST). Idempotent for the same sync; returns nothing.
    attach(opts) {
      try {
        if (!isObj(opts) || !opts.sync || typeof opts.sync.on !== 'function') return;
        if (att && att.sync === opts.sync) return;
        if (att && typeof att.off === 'function') { try { att.off(); } catch (e) { /* gone */ } }
        const a = { sync: opts.sync, store: opts.store || null, rewards: opts.rewards || null, auth: opts.auth || null,
          manifest: isObj(opts.manifest) ? opts.manifest : {}, now: typeof opts.now === 'function' ? opts.now : null,
          busy: null, again: false, off: null };
        a.off = opts.sync.on(ev => { try { if (isObj(ev) && ev.type === 'state' && savedState(ev.state)) kick(a); } catch (e) { /* never into sync */ } });
        att = a;
        let s = null;
        try { s = typeof opts.sync.state === 'function' ? opts.sync.state() : null; } catch (e) { s = null; }
        if (savedState(s)) kick(a);
      } catch (e) { /* the metrics never break the hub */ }
    },
    // Tests: the run in progress (or a resolved promise), and the entries a child would send now.
    idle() { return att && att.busy ? att.busy : Promise.resolve(null); },
    pending(child, now) { return att ? pending(att, child, now || new Date()) : null; },
    detach() { if (att && typeof att.off === 'function') { try { att.off(); } catch (e) { /* gone */ } } att = null; },
  };
  if (typeof window !== 'undefined') window.NoosStats = NoosStats;
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosStats;
})();
