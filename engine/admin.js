/* noos round 4: the admin page (admin.html; brief D9, D10, D11, section 10.8; docs/audits/round4_architecture.md
   section 12, AD35, AD38). window.NoosAdmin.

   The server is the gate, this page only hides. Without a session it shows the one notice and asks nothing. With one it
   asks admin_overview first; a 42501 answer (not an admin, no session) shows only the notice and no other request is
   made. noos_profile.admin is never read here: it only decides, in the parent area, whether the link shows.

   Every datum comes from the database functions of record 2.4 (admin_overview, admin_activity(14), admin_invites,
   admin_families, admin_content) through NoosAuth.rpc, and the actions go through NoosAuth.invoke (noos-invite,
   noos-remove) or NoosAuth.rpc (admin_revoke_invite, admin_set_track). The page draws only the fields of brief 10.8, each
   picked by name from the answer: counts, totals, emails, notes, children's names, avatars and classes, the last 7 days
   as played or not, chapters started and finished, stars. Anything else an answer might carry is never drawn.
   Chapter titles come from the inlined catalog (window.CATALOG) and the build-time manifest (window.NOOS_MANIFEST).

   Names, emails and notes are text typed by people: every one goes through esc() (brief 11.8). Ids are drawn only when
   they are UUIDs. Every action shows its result in one Greek line in the status line at the bottom (role="status"); a
   second tap while a request is out sends nothing (one request per action and target). Dialogs (class change, remove,
   delete) are role="dialog", modal (the rest of the page is inert, Tab stays inside), Escape closes, focus returns.

   Dates: days are Europe/Athens dates (AD38); the 7 day squares and the 14 bars end today (the server's today). */
(function () {
  'use strict';

  const G = typeof window !== 'undefined' ? window : null;
  const TZ = 'Europe/Athens';
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TRACK_RE = /^[A-Za-z0-9_-]{1,32}$/, SUBJ_RE = /^[a-z][a-z0-9_-]{0,31}$/;
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;   // invites.email (record 2.2), as the Edge Function checks it
  const NOTE_MAX = 80, INV_SHOW = 5, FAM_SHOW = 8, CHART_DAYS = 14;
  const MONTHS = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'];
  const WD = ['Κ', 'Δ', 'Τ', 'Τ', 'Π', 'Π', 'Σ'];
  const WD_LONG = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];

  const TXT = {
    title: 'Διαχείριση',
    docTitle: 'Διαχείριση, noos',
    ctx: 'Μόνο για τον διαχειριστή',
    notice: 'Αυτή η σελίδα είναι μόνο για τον διαχειριστή.',
    noticeTitle: 'Μόνο για τον διαχειριστή, noos',
    wait: 'Μια στιγμή…',
    retry: 'Δοκίμασε ξανά',
    asOf: t => 'Ενημέρωση: σήμερα ' + t,
    // tiles
    tiles: 'Σύνολα',
    tInv: 'Προσκλήσεις', tFam: 'Οικογένειες', tFamLine: 'με λογαριασμό', tKids: 'Παιδιά',
    tAct7: 'Ενεργές οικογένειες, 7 ημέρες', tAct30: 'Ενεργές οικογένειες, 30 ημέρες', tActLine: 'έπαιξαν τουλάχιστον μία φορά',
    invNone: 'καμία ακόμα',
    invParts: { accepted: ['δεκτή', 'δεκτές'], sent: ['σε αναμονή', 'σε αναμονή'], expired: ['έληξε', 'έληξαν'],
      revoked: ['ανακλήθηκε', 'ανακλήθηκαν'], unsent: ['δεν στάλθηκε', 'δεν στάλθηκαν'] },
    // rounds per day
    actH: 'Γύροι ανά ημέρα', actSub: 'Όλα τα παιδιά, τελευταίες 14 ημέρες',
    actNone: 'Κανένας γύρος τις τελευταίες 14 ημέρες.',
    week: 'Αυτή την εβδομάδα:', prev: 'Προηγούμενη:', rounds: n => n + (n === 1 ? ' γύρος' : ' γύροι'),
    kidsWeek: 'Παιδιά που έπαιξαν:',
    barDay: (long, d, n) => long + ' ' + d + ': ' + n + (n === 1 ? ' γύρος' : ' γύροι'),
    chartLabel: 'Γύροι ανά ημέρα, τελευταίες 14 ημέρες',
    // invitations
    invH: 'Προσκλήσεις', invEmail: 'Email γονιού', invNote: 'Σημείωση (προαιρετικά)',
    invEmailPh: 'π.χ. maria@example.com', invNotePh: 'π.χ. Ε2, φίλος του Άρη', invSend: 'Στείλε πρόσκληση',
    invEmpty: 'Καμία πρόσκληση ακόμα. Γράψε ένα email πάνω για την πρώτη.',
    invMore: n => 'Δες και τις ' + n, invLess: 'Δείξε λιγότερες',
    state: { sent: 'Στάλθηκε', accepted: 'Έγινε δεκτή', expired: 'Έληξε', revoked: 'Ανακλήθηκε', unsent: 'Δεν στάλθηκε' },
    metaSent: (a, b) => 'Στάλθηκε ' + a + ', λήγει ' + b, metaSentExp: (a, b) => 'Στάλθηκε ' + a + ', έληξε ' + b,
    metaExp: b => 'Έληξε ' + b, metaMade: a => 'Δημιουργήθηκε ' + a, metaAcc: a => 'Δεκτή ' + a, metaSentOnly: a => 'Στάλθηκε ' + a,
    resend: 'Στείλε ξανά', revoke: 'Ανάκληση',
    resendTo: e => 'Στείλε ξανά στο ' + e, revokeOf: e => 'Ανάκληση της πρόσκλησης για ' + e,
    badEmail: 'Γράψε ένα σωστό email, π.χ. onoma@example.com.',
    badNote: 'Η σημείωση χωράει έως 80 χαρακτήρες.',
    // families
    famH: 'Οικογένειες', famSub: 'Τα τετραγωνάκια δείχνουν τις ημέρες με παιχνίδι, τελευταίες 7',
    famEmpty: 'Καμία οικογένεια ακόμα.',
    famTable: 'Οικογένειες και παιδιά',
    colFam: 'Οικογένεια', colKid: 'Παιδί', colDays: 'Τελευταίες 7 ημέρες', colCh: 'Κεφάλαια', colStars: 'Αστέρια', colTrack: 'Τάξη', colAct: 'Ενέργειες',
    lastToday: 'Τελευταία φορά: σήμερα', lastYesterday: 'Τελευταία φορά: χθες', lastAgo: n => 'Τελευταία φορά: πριν ' + n + ' ημέρες',
    lastNever: 'Δεν έχει παίξει ακόμα',
    noNote: 'Χωρίς σημείωση', noKids: 'Χωρίς παιδιά', removed: 'Αφαιρέθηκε',
    days: n => 'Έπαιξε ' + n + (n === 1 ? ' ημέρα' : ' ημέρες') + ' από τις 7 τελευταίες',
    dayOn: 'έπαιξε', dayOff: 'δεν έπαιξε',
    chapters: (s, f) => s + ' ξεκίνησε, ' + f + ' τελείωσε',
    stars: n => n + (n === 1 ? ' αστέρι' : ' αστέρια'),
    setTrack: 'Άλλαξε τάξη', setTrackOf: n => 'Άλλαξε τάξη: ' + n,
    remove: 'Αφαίρεση', removeOf: f => 'Αφαίρεση: ' + f,
    del: 'Διαγραφή δεδομένων', delOf: f => 'Διαγραφή δεδομένων: ' + f,
    famMore: n => 'Δες και τις ' + n + ' οικογένειες', famLess: 'Δείξε λιγότερες',
    // content
    cH: 'Περιεχόμενο', cStarted: 'Το ξεκίνησαν', cWon: 'Νίκησαν το τελικό τέρας',
    cNone: 'Κανένα παιδί δεν έχει ξεκινήσει ακόμα κεφάλαιο.', cEmpty: 'Κανένα κεφάλαιο στον κατάλογο.',
    ratioOf: (what, a, b) => what + ': ' + a + ' από ' + b,
    // dialogs
    cancel: 'Άκυρο',
    dTrackH: 'Άλλαξε τάξη', dTrackNow: (n, l) => n + ': τώρα ' + l + '.',
    dTrackKeep: 'Η πρόοδος του παιδιού μένει όλη. Τα κεφάλαια της παλιάς τάξης δεν θα φαίνονται πια.',
    dTrackPick: 'Νέα τάξη', dTrackOk: 'Άλλαξε',
    dRemoveH: 'Αφαίρεση οικογένειας',
    dRemoveText: f => 'Η οικογένεια «' + f + '» δεν θα μπορεί πια να μπει ούτε να συγχρονίσει. Τα δεδομένα της μένουν, μέχρι να τα διαγράψεις χωριστά.',
    dRemoveAgain: f => 'Η οικογένεια «' + f + '» είναι ήδη αποκλεισμένη και δεν έχει πρόσβαση. Η «Αφαίρεση» επαναλαμβάνει το βήμα: αποκλείει ξανά τον λογαριασμό, αν αυτό δεν έγινε την πρώτη φορά.',
    dRemoveOk: 'Αφαίρεση',
    dDelH: 'Διαγραφή δεδομένων',
    dDelText: f => 'Σβήνει για πάντα τα παιδιά, την πρόοδο, τη δραστηριότητα και τις προσκλήσεις της οικογένειας «' + f + '». Δεν αναιρείται.',
    dDelType: e => 'Για επιβεβαίωση γράψε το email της οικογένειας: ' + e,
    dDelWord: 'ΔΙΑΓΡΑΦΗ', dDelTypeWord: w => 'Για επιβεβαίωση γράψε: ' + w,
    dDelOk: 'Διαγραφή για πάντα',
    // results (one line each)
    okInvite: e => 'Η πρόσκληση στάλθηκε στο ' + e + '.',
    okResend: e => 'Η πρόσκληση στάλθηκε ξανά στο ' + e + '.',
    okRevoke: e => 'Η πρόσκληση για ' + e + ' ανακλήθηκε.',
    okTrack: (n, l) => 'Η τάξη του παιδιού ' + n + ' άλλαξε σε ' + l + '.',
    okRemove: 'Η οικογένεια αφαιρέθηκε. Τα δεδομένα της μένουν μέχρι να τα διαγράψεις.',
    okDelete: 'Τα δεδομένα της οικογένειας διαγράφηκαν.',
    // record section 12: one line per error code
    err: {
      member: 'Αυτό το email ανήκει ήδη σε οικογένεια.',
      not_pending: 'Η πρόσκληση δεν είναι πια σε αναμονή.',
      send_failed: 'Το email δεν στάλθηκε. Δοκίμασε ξανά σε ένα λεπτό.',
      ban_failed: 'Η πρόσβαση κόπηκε, αλλά ο λογαριασμός δεν αποκλείστηκε. Δοκίμασε ξανά.',
      user_left: 'Τα δεδομένα διαγράφηκαν. Ο λογαριασμός έμεινε αποκλεισμένος.',
      not_removed: 'Πρώτα κάνε «Αφαίρεση».',
      own_family: 'Δεν γίνεται για τη δική σου οικογένεια.',
      not_found: 'Δεν βρέθηκε. Ανανέωσε τη σελίδα.',
      not_admin: 'Η σύνδεση έληξε ή δεν έχεις δικαίωμα. Ανανέωσε τη σελίδα.',
      bad_input: 'Έλεγξε το email και τη σημείωση.',
      db: 'Κάτι πήγε στραβά. Δοκίμασε ξανά σε λίγο.',
    },
  };

  // ---- small helpers ----
  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';
  const arr = x => (Array.isArray(x) ? x : []);
  const n0 = x => (typeof x === 'number' && Number.isInteger(x) && x > 0 ? x : 0);   // a count: a non-negative integer
  const uuid = x => (isStr(x) && UUID_RE.test(x) ? x : null);
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  const ico = (name, size) => (G && G.Icons && typeof G.Icons.svg === 'function' ? G.Icons.svg(name, { size: size || 18 }) : '');
  const pct = (a, b) => (b > 0 ? Math.round(Math.max(0, Math.min(1, a / b)) * 100) : 0);

  // Europe/Athens calendar day ('YYYY-MM-DD') and clock time ('HH:MM') of an instant; null for a bad value.
  function parts(ts) {
    const d = isStr(ts) || typeof ts === 'number' || ts instanceof Date ? new Date(ts) : null;
    if (!d || isNaN(d)) return null;
    try {
      const p = {};
      for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)) p[x.type] = x.value;
      return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
    } catch (e) { return null; }
  }
  const athensDay = ts => { const p = parts(ts); return p ? p.day : null; };
  const dayNum = d => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) / 86400000; };
  const weekday = d => new Date(dayNum(d) * 86400000).getUTCDay();
  const dayText = d => (isStr(d) && DAY_RE.test(d) ? Number(d.slice(8)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1] : '');
  const tsText = ts => dayText(athensDay(ts));

  // ---- the catalog: tracks and chapter pages, in catalog order ----
  function catalogInfo(catalog, manifest) {
    const tracks = [], pages = [], label = {};
    for (const k of arr(catalog && catalog.kids)) {
      if (!isObj(k) || !isStr(k.key) || !TRACK_RE.test(k.key)) continue;
      const lab = isStr(k.grade) && k.grade ? k.grade : k.key;
      tracks.push({ key: k.key, label: lab });
      label[k.key] = lab;
      for (const s of arr(k.subjects)) {
        if (!isObj(s)) continue;
        for (const p of arr(s.pages)) {
          if (!isObj(p) || !isStr(p.id)) continue;
          const m = isObj(manifest) && isObj(manifest[p.id]) ? manifest[p.id] : null;
          pages.push({ id: p.id, track: k.key, trackLabel: lab, subject: isStr(s.name) ? s.name : '',
            subjectKey: isStr(s.key) && SUBJ_RE.test(s.key) ? s.key : null, ch: isStr(p.ch) ? p.ch : '',
            title: isStr(p.title) && p.title ? p.title : m && isStr(m.title) && m.title ? m.title : p.id });
        }
      }
    }
    return { tracks, pages, label: t => (Object.prototype.hasOwnProperty.call(label, t) ? label[t] : String(t || '')) };
  }

  // ---- the lines of record section 12 ----
  const CODE = { member: 'member', not_pending: 'not_pending', send_failed: 'send_failed', ban_failed: 'ban_failed',
    user_left: 'user_left', not_removed: 'not_removed', own_family: 'own_family', not_found: 'not_found',
    not_admin: 'not_admin', no_session: 'not_admin', bad_input: 'bad_input', db: 'db', config: 'db' };
  // An Edge Function answer ({ok, status, body} of NoosAuth.invoke) that is not ok: its line.
  function invokeLine(res) {
    if (!res || !res.status) return TXT.err.db;                     // network
    if (res.status === 401) return TXT.err.not_admin;
    const c = isObj(res.body) && isStr(res.body.error) ? res.body.error : '';
    return Object.prototype.hasOwnProperty.call(CODE, c) ? TXT.err[CODE[c]] : TXT.err.db;
  }
  // An rpc refusal ({code, message}, record 2.4.1): mapped by its message (P0002 arrives as HTTP 500 from PostgREST).
  function rpcCode(err) {
    const m = err && isStr(err.message) ? err.message : '', c = err && isStr(err.code) ? err.code : '';
    if (m === 'noos: not pending') return 'not_pending';
    if (m === 'noos: not found') return 'not_found';
    if (m.startsWith('noos: bad ')) return 'bad_input';
    if (m === 'noos: admin only' || m === 'noos: no session' || c === '42501') return 'not_admin';
    return 'db';
  }
  const rpcLine = err => TXT.err[rpcCode(err)];
  const refused = err => !!err && (err.code === '42501' || err.message === 'noos: admin only' || err.message === 'noos: no session');

  // ---- markup: every dynamic text through esc() ----
  function ratioHTML(a, b, what, cls, icon) {
    return '<div class="ad-ratio' + (cls ? ' ' + cls : '') + '">' + (icon ? '<span class="ad-ric" aria-hidden="true">' + ico(icon, 16) + '</span>' : '')
      + '<span class="ad-bar" role="img" aria-label="' + esc(TXT.ratioOf(what, a, b)) + '"><i style="width:' + pct(a, b) + '%"></i></span>'
      + '<b class="ad-num" aria-hidden="true">' + a + ' / ' + b + '</b></div>';
  }

  function tilesHTML(ov, cat) {
    const inv = isObj(ov.invites) ? ov.invites : {};
    const order = ['accepted', 'sent', 'expired', 'revoked', 'unsent'];
    const total = order.reduce((s, k) => s + n0(inv[k]), 0);
    const line = order.filter(k => n0(inv[k])).map(k => n0(inv[k]) + ' ' + TXT.invParts[k][n0(inv[k]) === 1 ? 0 : 1]).join(', ') || TXT.invNone;
    const fam = n0(ov.families);
    const kidsBy = {};
    for (const r of arr(ov.kids)) if (isObj(r) && isStr(r.track)) kidsBy[r.track] = (kidsBy[r.track] || 0) + n0(r.n);
    const kidsTotal = Object.keys(kidsBy).reduce((s, k) => s + kidsBy[k], 0);
    const known = cat.tracks.map(t => t.key), extra = Object.keys(kidsBy).filter(k => known.indexOf(k) < 0).sort();
    const kidsLine = known.concat(extra).filter(k => Object.prototype.hasOwnProperty.call(kidsBy, k)).map(k => cat.label(k) + ': ' + kidsBy[k]).join(', ');
    const tile = (h, body) => '<div class="ad-tile"><p class="ad-th">' + esc(h) + '</p>' + body + '</div>';
    const act = (h, a) => tile(h, '<p class="ad-stat">' + a + ' / ' + fam + '</p><span class="ad-bar" role="img" aria-label="'
      + esc(TXT.ratioOf(h, a, fam)) + '"><i style="width:' + pct(a, fam) + '%"></i></span><p class="ad-tline">' + esc(TXT.tActLine) + '</p>');
    return tile(TXT.tInv, '<p class="ad-stat">' + total + '</p><p class="ad-tline">' + esc(line) + '</p>')
      + tile(TXT.tFam, '<p class="ad-stat">' + fam + '</p><p class="ad-tline">' + esc(TXT.tFamLine) + '</p>')
      + tile(TXT.tKids, '<p class="ad-stat">' + kidsTotal + '</p><p class="ad-tline">' + esc(kidsLine) + '</p>')
      + act(TXT.tAct7, n0(ov.active7)) + act(TXT.tAct30, n0(ov.active30));
  }

  function activityHTML(a) {
    const days = arr(a.days).filter(d => isObj(d) && isStr(d.day) && DAY_RE.test(d.day)).slice(-CHART_DAYS);
    const max = Math.max(1, ...days.map(d => n0(d.rounds)));
    const any = days.some(d => n0(d.rounds) > 0);
    const week = n0(a.week), prev = n0(a.prev);
    let chart;
    if (!any) chart = '<p class="ad-empty">' + esc(TXT.actNone) + '</p>';
    else {
      chart = '<ol class="ad-chart" aria-label="' + esc(TXT.chartLabel) + '">' + days.map((d, i) => {
        const r = n0(d.rounds), wd = weekday(d.day), recent = i >= days.length - 7;
        return '<li class="ad-day' + (recent ? ' ad-now' : '') + '"><span class="ad-sr">' + esc(TXT.barDay(WD_LONG[wd], dayText(d.day), r)) + '</span>'
          + '<b class="ad-cnum" aria-hidden="true">' + r + '</b><span class="ad-col" aria-hidden="true"><i style="height:' + pct(r, max) + '%"></i></span>'
          + '<span class="ad-wd" aria-hidden="true">' + WD[wd] + '</span></li>';
      }).join('') + '</ol>';
    }
    return chart + '<div class="ad-sum">'
      + '<p><span class="ad-key ad-key-now" aria-hidden="true"></span>' + esc(TXT.week) + ' <b>' + esc(TXT.rounds(week)) + '</b></p>'
      + '<p><span class="ad-key ad-key-prev" aria-hidden="true"></span>' + esc(TXT.prev) + ' <b>' + esc(TXT.rounds(prev)) + '</b></p>'
      + '<div class="ad-sumkids"><p>' + esc(TXT.kidsWeek) + '</p>' + ratioHTML(n0(a.kids_week), n0(a.kids_total), TXT.kidsWeek.replace(/:$/, ''), 'ad-ratio-kids') + '</div>'
      + '</div>';
  }

  const PILL = { sent: ['ad-pill-sent', 'mail'], accepted: ['ad-pill-ok', 'tick'], expired: ['ad-pill-off', 'clock'],
    revoked: ['ad-pill-off', 'revoke'], unsent: ['ad-pill-bad', 'alert'] };
  function inviteMeta(r) {
    const sent = tsText(r.last_sent), exp = tsText(r.expires_at), made = tsText(r.created_at);
    switch (r.state) {
      case 'sent': return TXT.metaSent(sent, exp);
      case 'expired': return sent ? TXT.metaSentExp(sent, exp) : TXT.metaExp(exp);
      case 'accepted': return TXT.metaAcc(tsText(r.accepted_at) || made);
      case 'revoked': return sent ? TXT.metaSentOnly(sent) : TXT.metaMade(made);
      default: return TXT.metaMade(made);
    }
  }
  function invitesHTML(list, all) {
    const rows = arr(list).filter(r => isObj(r) && Object.prototype.hasOwnProperty.call(PILL, r.state));
    if (!rows.length) return '<p class="ad-empty">' + esc(TXT.invEmpty) + '</p>';
    const shown = all ? rows : rows.slice(0, INV_SHOW);
    let h = '<ul class="ad-invs">';
    for (const r of shown) {
      const id = uuid(r.id), email = isStr(r.email) ? r.email : '', p = PILL[r.state];
      const acts = [];
      if (id && (r.state === 'sent' || r.state === 'unsent' || r.state === 'expired'))
        acts.push('<button type="button" class="ad-btn" data-act="resend" data-id="' + id + '" aria-label="' + esc(TXT.resendTo(email)) + '">' + esc(TXT.resend) + '</button>');
      if (id && (r.state === 'sent' || r.state === 'unsent'))
        acts.push('<button type="button" class="ad-btn" data-act="revoke" data-id="' + id + '" aria-label="' + esc(TXT.revokeOf(email)) + '">' + esc(TXT.revoke) + '</button>');
      h += '<li class="ad-inv"><div class="ad-inv-who"><p class="ad-mail">' + esc(email) + '</p>'
        + (isStr(r.note) && r.note ? '<p class="ad-note">' + esc(r.note) + '</p>' : '')
        + '<p class="ad-meta">' + esc(inviteMeta(r)) + '</p></div>'
        + '<span class="ad-pill ' + p[0] + '">' + ico(p[1], 14) + '<span>' + esc(TXT.state[r.state]) + '</span></span>'
        + (acts.length ? '<div class="ad-acts">' + acts.join('') + '</div>' : '') + '</li>';
    }
    h += '</ul>';
    if (rows.length > INV_SHOW) h += '<button type="button" class="ad-link" data-act="more-inv" aria-expanded="' + (all ? 'true' : 'false') + '">'
      + esc(all ? TXT.invLess : TXT.invMore(rows.length)) + '</button>';
    return h;
  }

  function lastLine(last, today) {
    if (!isStr(last) || !DAY_RE.test(last) || !today) return TXT.lastNever;
    const d = Math.round(dayNum(today) - dayNum(last));
    return d <= 0 ? TXT.lastToday : d === 1 ? TXT.lastYesterday : TXT.lastAgo(d);
  }
  const famName = f => (isStr(f.note) && f.note ? f.note : isStr(f.email) && f.email ? f.email : TXT.noNote);

  function familiesHTML(list, cat, today, avatar, all) {
    const fams = arr(list).filter(isObj);
    if (!fams.length) return '<p class="ad-empty">' + esc(TXT.famEmpty) + '</p>';
    const shown = all ? fams : fams.slice(0, FAM_SHOW);
    let h = '<div class="ad-tablebox" role="region" aria-label="' + esc(TXT.famTable) + '" tabindex="0"><table class="ad-table">'
      + '<thead><tr><th scope="col">' + esc(TXT.colFam) + '</th><th scope="col">' + esc(TXT.colKid) + '</th><th scope="col">' + esc(TXT.colDays)
      + '</th><th scope="col">' + esc(TXT.colCh) + '</th><th scope="col">' + esc(TXT.colStars) + '</th><th scope="col">' + esc(TXT.colTrack)
      + '</th><th scope="col"><span class="ad-sr">' + esc(TXT.colAct) + '</span></th></tr></thead>';
    for (const f of shown) {
      const fid = uuid(f.family_id), removed = f.status === 'removed', kids = arr(f.kids).filter(isObj), span = Math.max(1, kids.length);
      const name = famName(f);
      const famCell = '<th scope="rowgroup" rowspan="' + span + '" class="ad-famcell">'
        + (isStr(f.note) && f.note ? '<p class="ad-fnote">' + esc(f.note) + '</p>' : '<p class="ad-fnote ad-mute">' + esc(TXT.noNote) + '</p>')
        + (isStr(f.email) && f.email ? '<p class="ad-mail">' + esc(f.email) + '</p>' : '')
        + '<p class="ad-meta">' + esc(lastLine(f.last_day, today)) + '</p>'
        + (removed ? '<span class="ad-pill ad-pill-off">' + ico('user-minus', 14) + '<span>' + esc(TXT.removed) + '</span></span>' : '') + '</th>';
      // a removed family keeps «Αφαίρεση» (W12 F6): a retry repeats the block and the ban (record 4.3), e.g. after ban_failed
      const actCell = '<td rowspan="' + span + '" class="ad-famact">' + (!fid ? '' : '<button type="button" class="ad-btn" data-act="remove" data-id="' + fid
        + '" aria-label="' + esc(TXT.removeOf(name)) + '">' + esc(TXT.remove) + '</button>' + (removed
        ? '<button type="button" class="ad-btn" data-act="delete" data-id="' + fid + '" aria-label="' + esc(TXT.delOf(name)) + '">' + ico('trash', 18) + '<span>' + esc(TXT.del) + '</span></button>'
        : '')) + '</td>';
      h += '<tbody class="ad-fam' + (removed ? ' ad-removed' : '') + '">';
      if (!kids.length) h += '<tr>' + famCell + '<td colspan="5" class="ad-mute">' + esc(TXT.noKids) + '</td>' + actCell + '</tr>';
      kids.forEach((k, i) => {
        const kid = uuid(k.kid_id), kname = isStr(k.name) ? k.name : '';
        const d7 = arr(k.days7).slice(-7).map(x => x === true);
        while (d7.length < 7) d7.unshift(false);
        const on = d7.filter(Boolean).length;
        const av = avatar && typeof avatar.html === 'function' ? avatar.html(isStr(k.avatar) ? k.avatar : '', { size: 'xs', name: kname }) : '';
        h += '<tr>' + (i === 0 ? famCell : '')
          + '<td><div class="ad-kid">' + av + '<div><p class="ad-kname">' + esc(kname) + '</p><p class="ad-meta">' + esc(cat.label(k.track)) + '</p></div></div></td>'
          + '<td><div class="ad-d7"><span class="ad-sqs" role="img" aria-label="' + esc(TXT.days(on)) + '">'
          + d7.map(x => '<i class="' + (x ? 'ad-on' : 'ad-off') + '"></i>').join('') + '</span><b class="ad-num" aria-hidden="true">' + on + ' / 7</b></div></td>'
          + '<td class="ad-chs">' + esc(TXT.chapters(n0(k.started), n0(k.finished))) + '</td>'
          + '<td><span class="ad-stars"><span aria-hidden="true">' + ico('star', 16) + '</span><span class="ad-sr">' + esc(TXT.stars(n0(k.stars))) + '</span><b aria-hidden="true">' + n0(k.stars) + '</b></span></td>'
          + '<td>' + (kid && !removed ? '<button type="button" class="ad-btn" data-act="track" data-id="' + kid + '" aria-label="' + esc(TXT.setTrackOf(kname)) + '">' + esc(TXT.setTrack) + '</button>' : '') + '</td>'
          + (i === 0 ? actCell : '') + '</tr>';
      });
      h += '</tbody>';
    }
    h += '</table></div>';
    if (fams.length > FAM_SHOW) h += '<button type="button" class="ad-link" data-act="more-fam" aria-expanded="' + (all ? 'true' : 'false') + '">'
      + esc(all ? TXT.famLess : TXT.famMore(fams.length)) + '</button>';
    return h;
  }

  function contentHTML(ct, cat) {
    if (!cat.pages.length) return '<p class="ad-empty">' + esc(TXT.cEmpty) + '</p>';
    const kidsOf = {}, stat = {};
    for (const t of arr(ct.tracks)) if (isObj(t) && isStr(t.track)) kidsOf[t.track] = n0(t.kids);
    for (const p of arr(ct.pages)) if (isObj(p) && isStr(p.page_id) && isStr(p.track)) stat[p.page_id + '|' + p.track] = p;
    let any = false, h = '<ul class="ad-crows">';
    for (const pg of cat.pages) {
      const s = stat[pg.id + '|' + pg.track] || {}, k = kidsOf[pg.track] || 0;
      const st = n0(s.started), fi = n0(s.finished);
      if (st || fi) any = true;
      const stripe = pg.subjectKey ? 'var(--cover-' + pg.subjectKey + ',var(--cover))' : 'var(--cover)';
      const context = [pg.trackLabel, pg.subject, pg.ch].filter(Boolean).join(', ');
      h += '<li class="ad-crow" style="--ad-stripe:' + stripe + '"><div class="ad-cname"><p class="ad-meta">' + esc(context) + '</p><p class="ad-ctitle">' + esc(pg.title) + '</p></div>'
        + ratioHTML(st, k, TXT.cStarted, 'ad-r-start', 'play') + ratioHTML(fi, k, TXT.cWon, 'ad-r-won', 'trophy') + '</li>';
    }
    h += '</ul>';
    return (any ? '' : '<p class="ad-empty">' + esc(TXT.cNone) + '</p>') + h;
  }

  // The page skeleton (once, after the first admin answer); parts are filled by id.
  function pageHTML() {
    return '<div class="ad-wrap">'
      + '<section class="ad-tiles" id="adTiles" aria-label="' + esc(TXT.tiles) + '"></section>'
      + '<div class="ad-row">'
      + '<section class="ad-panel" aria-labelledby="adActH"><div class="ad-ph"><h2 id="adActH" tabindex="-1">' + esc(TXT.actH) + '</h2><p class="ad-sub">' + esc(TXT.actSub) + '</p></div><div id="adAct"></div></section>'
      + '<section class="ad-panel" aria-labelledby="adInvH"><div class="ad-ph"><h2 id="adInvH" tabindex="-1">' + esc(TXT.invH) + '</h2></div>'
      + '<form class="ad-form" id="adInvForm" novalidate><div class="ad-fields">'
      + '<div class="ad-field"><label for="adInvEmail">' + esc(TXT.invEmail) + '</label><input id="adInvEmail" name="email" type="email" autocomplete="off" inputmode="email" maxlength="254" placeholder="' + esc(TXT.invEmailPh) + '" aria-describedby="adInvEmailErr"><p class="ad-ferr" id="adInvEmailErr" role="alert"></p></div>'
      + '<div class="ad-field"><label for="adInvNote">' + esc(TXT.invNote) + '</label><input id="adInvNote" name="note" type="text" autocomplete="off" maxlength="80" placeholder="' + esc(TXT.invNotePh) + '" aria-describedby="adInvNoteErr"><p class="ad-ferr" id="adInvNoteErr" role="alert"></p></div></div>'
      + '<button type="submit" class="ad-primary" id="adInvSend">' + ico('send', 20) + '<span>' + esc(TXT.invSend) + '</span></button>'
      + '</form><div id="adInv"></div></section>'
      + '</div>'
      + '<section class="ad-panel" aria-labelledby="adFamH"><div class="ad-ph"><h2 id="adFamH" tabindex="-1">' + esc(TXT.famH) + '</h2><p class="ad-sub">' + esc(TXT.famSub) + '</p></div><div id="adFam"></div></section>'
      + '<section class="ad-panel" aria-labelledby="adConH"><div class="ad-ph"><h2 id="adConH" tabindex="-1">' + esc(TXT.cH) + '</h2>'
      + '<p class="ad-legend"><span>' + ico('play', 16) + '<i class="ad-key ad-key-start"></i>' + esc(TXT.cStarted) + '</span><span>' + ico('trophy', 16) + '<i class="ad-key ad-key-won"></i>' + esc(TXT.cWon) + '</span></p></div>'
      + '<div id="adCon"></div></section>'
      + '</div>';
  }
  const noticeHTML = () => '<div class="ad-wrap ad-narrow"><div class="ad-notice">' + ico('shield', 32) + '<p>' + esc(TXT.notice) + '</p></div></div>';
  const errorHTML = line => '<p class="ad-err">' + ico('cross', 18) + '<span>' + esc(line) + '</span></p>';

  // Dialog markup. ctx: track {name, track, tracks: [{key, label}]}; remove and delete {name, email}, remove also removed.
  function dialogHTML(kind, ctx, labelOf) {
    const head = h => '<h2 id="adDlgH" tabindex="-1">' + esc(h) + '</h2>';
    const btns = ok => '<div class="ad-dlg-btns"><button type="button" class="ad-btn" data-dlg="cancel">'
      + esc(TXT.cancel) + '</button><button type="button" class="ad-primary" data-dlg="ok">' + esc(ok) + '</button></div>';
    let body = '';
    if (kind === 'track') {
      body = head(TXT.dTrackH) + '<p id="adDlgD">' + esc(TXT.dTrackNow(ctx.name, labelOf(ctx.track))) + '</p>'
        + '<p class="ad-keep">' + ico('info', 18) + '<span>' + esc(TXT.dTrackKeep) + '</span></p>'
        + '<fieldset class="ad-radios"><legend>' + esc(TXT.dTrackPick) + '</legend>'
        + ctx.tracks.map((t, i) => '<label class="ad-radio"><input type="radio" name="adTrack" value="' + esc(t.key) + '"' + (t.key === ctx.track ? ' checked' : '')
          + (i === 0 ? ' id="adDlgFirst"' : '') + '><span>' + esc(t.label) + '</span></label>').join('') + '</fieldset>' + btns(TXT.dTrackOk);
    } else if (kind === 'remove') {
      body = head(TXT.dRemoveH) + '<p id="adDlgD">' + esc(ctx.removed ? TXT.dRemoveAgain(ctx.name) : TXT.dRemoveText(ctx.name)) + '</p>' + btns(TXT.dRemoveOk);
    } else {
      const word = ctx.email ? ctx.email : TXT.dDelWord;
      body = head(TXT.dDelH) + '<p id="adDlgD">' + esc(TXT.dDelText(ctx.name)) + '</p>'
        + '<div class="ad-field"><label for="adDlgType">' + esc(ctx.email ? TXT.dDelType(word) : TXT.dDelTypeWord(word)) + '</label>'
        + '<input id="adDlgType" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' + btns(TXT.dDelOk);
    }
    return '<div class="ad-scrim" data-dlg="scrim"><div class="ad-dlg" role="dialog" aria-modal="true" aria-labelledby="adDlgH" aria-describedby="adDlgD">' + body + '</div></div>';
  }

  // ---- the controller ----
  // deps: {auth (NoosAuth), doc (document), catalog, manifest, avatar (window.Avatar)}. Draws into #adMain, #adAsOf,
  // #adStatus, #adDlg; returns the actions so tests can drive them without the DOM events.
  function create(deps) {
    const auth = deps.auth || null, doc = deps.doc || null, avatar = deps.avatar || null;
    const cat = catalogInfo(deps.catalog, deps.manifest);
    const el = id => (doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null);
    const st = { view: 'wait', data: { overview: null, activity: null, invites: null, families: null, content: null }, today: null,
      allInv: false, allFam: false };
    const inflight = new Map();
    const setTitle = t => { if (doc) doc.title = t; };

    function set(id, html) { const e = el(id); if (e) e.innerHTML = html; }
    function status(line, ok) {
      const e = el('adStatus');
      if (!e) return;
      e.innerHTML = line ? '<p class="' + (ok ? 'ad-ok' : 'ad-bad') + '">' + ico(ok ? 'tick' : 'cross', 20) + '<span>' + esc(line) + '</span></p>' : '';
    }
    function notice() {
      st.view = 'notice';
      for (const k of Object.keys(st.data)) st.data[k] = null;
      set('adMain', noticeHTML());
      set('adAsOf', '');
      const m = el('adMain'); if (m && m.removeAttribute) m.removeAttribute('aria-busy');
      setTitle(TXT.noticeTitle);
      return 'notice';
    }
    const call = async (name, args) => {
      try { const r = await auth.rpc(name, args); return r && (r.error || r.data !== undefined) ? r : { data: null, error: { code: '', message: 'network' } }; }
      catch (e) { return { data: null, error: { code: '', message: 'network' } }; }
    };

    function draw(part) {
      const d = st.data;
      if (part === 'overview' && d.overview) {
        set('adTiles', tilesHTML(d.overview, cat));
        const p = parts(d.overview.as_of);
        set('adAsOf', p ? esc(TXT.asOf(p.time)) : '');
      }
      if (part === 'activity') set('adAct', d.activity ? activityHTML(d.activity) : '');
      if (part === 'invites') set('adInv', d.invites ? invitesHTML(d.invites, st.allInv) : '');
      if (part === 'families') set('adFam', d.families ? familiesHTML(d.families, cat, st.today, avatar, st.allFam) : '');
      if (part === 'content') set('adCon', d.content ? contentHTML(d.content, cat) : '');
    }

    // The readers. first: the initial load (a failing part shows its line); later: a failing part keeps what it showed.
    async function readAll(first) {
      const ov = await call('admin_overview');
      if (refused(ov.error)) return notice();
      if (ov.error || !isObj(ov.data)) {
        if (first) { st.view = 'error'; set('adMain', '<div class="ad-wrap ad-narrow">' + errorHTML(rpcLine(ov.error)) + '<button type="button" class="ad-btn" data-act="retry">' + esc(TXT.retry) + '</button></div>'); }
        return st.view;
      }
      if (st.view !== 'page') {
        st.view = 'page';
        set('adMain', pageHTML());
        setTitle(TXT.docTitle);
      }
      st.data.overview = ov.data;
      st.today = athensDay(ov.data.as_of) || athensDay(Date.now());
      draw('overview');
      const [ac, iv, fm, ct] = await Promise.all([call('admin_activity', { p_days: CHART_DAYS }), call('admin_invites'), call('admin_families'), call('admin_content')]);
      if ([ac, iv, fm, ct].some(r => refused(r.error))) return notice();
      const take = (key, r, ok, box) => {
        if (!r.error && ok(r.data)) { st.data[key] = r.data; draw(key); }
        else if (first) set(box, errorHTML(rpcLine(r.error)));
      };
      take('activity', ac, isObj, 'adAct');
      take('invites', iv, Array.isArray, 'adInv');
      take('families', fm, Array.isArray, 'adFam');
      take('content', ct, isObj, 'adCon');
      const m = el('adMain'); if (m && m.removeAttribute) m.removeAttribute('aria-busy');
      return 'page';
    }
    async function load() {
      if (!auth || typeof auth.rpc !== 'function' || (typeof auth.configured === 'function' && !auth.configured())
        || (typeof auth.hasSession === 'function' && !auth.hasSession())) return notice();
      return readAll(true);
    }

    // One request per action and target: a second call while the first is out gets the same promise.
    function once(key, fn) {
      if (inflight.has(key)) return inflight.get(key);
      const p = (async () => {
        try { return await fn(); } finally { inflight.delete(key); }
      })();
      inflight.set(key, p);
      return p;
    }
    // A request was answered: refresh what the page shows, then the line (the readers never move the line).
    async function done(res) {
      if (res.request) { await readAll(false); }
      if (st.view === 'page') status(res.line, res.ok);
      return res;
    }
    const findInvite = id => arr(st.data.invites).find(r => isObj(r) && r.id === id) || null;
    const findFamily = id => arr(st.data.families).find(f => isObj(f) && f.family_id === id) || null;
    function findKid(id) {
      for (const f of arr(st.data.families)) for (const k of arr(isObj(f) ? f.kids : null)) if (isObj(k) && k.kid_id === id) return { f, k };
      return null;
    }

    function checkInvite(email, note) {
      const e = isStr(email) ? email.trim().toLowerCase() : '', n = isStr(note) ? note.trim() : '';
      if (!e || [...e].length > 254 || !EMAIL_RE.test(e)) return { ok: false, field: 'email', line: TXT.badEmail };
      if ([...n].length > NOTE_MAX) return { ok: false, field: 'note', line: TXT.badNote };
      return { ok: true, email: e, note: n };
    }
    function invite(email, note) {
      const c = checkInvite(email, note);
      if (!c.ok) return Promise.resolve(c);
      return once('invite', async () => {
        const body = { email: c.email };
        if (c.note) body.note = c.note;
        const r = await auth.invoke('noos-invite', body);
        return done(r && r.ok ? { ok: true, request: true, line: TXT.okInvite(c.email) } : { ok: false, request: true, line: invokeLine(r) });
      });
    }
    function resend(id) {
      const inv = findInvite(id);
      if (!uuid(id) || !inv || !isStr(inv.email)) return Promise.resolve(done({ ok: false, line: TXT.err.not_found }));
      return once('resend:' + id, async () => {
        const r = await auth.invoke('noos-invite', { email: inv.email });
        return done(r && r.ok ? { ok: true, request: true, line: TXT.okResend(inv.email) } : { ok: false, request: true, line: invokeLine(r) });
      });
    }
    function revoke(id) {
      const inv = findInvite(id);
      if (!uuid(id) || !inv) return Promise.resolve(done({ ok: false, line: TXT.err.not_found }));
      return once('revoke:' + id, async () => {
        const r = await call('admin_revoke_invite', { p_invite: id });
        return done(!r.error ? { ok: true, request: true, line: TXT.okRevoke(isStr(inv.email) ? inv.email : '') } : { ok: false, request: true, line: rpcLine(r.error) });
      });
    }
    function setTrack(kidId, track) {
      const fk = findKid(kidId);
      if (!uuid(kidId) || !fk) return Promise.resolve(done({ ok: false, line: TXT.err.not_found }));
      if (!isStr(track) || !TRACK_RE.test(track)) return Promise.resolve(done({ ok: false, line: TXT.err.bad_input }));
      return once('track:' + kidId, async () => {
        const r = await call('admin_set_track', { p_kid: kidId, p_track: track });
        return done(!r.error ? { ok: true, request: true, line: TXT.okTrack(isStr(fk.k.name) ? fk.k.name : '', cat.label(track)) } : { ok: false, request: true, line: rpcLine(r.error) });
      });
    }
    function famAction(familyId, action) {
      if (!uuid(familyId) || !findFamily(familyId)) return Promise.resolve(done({ ok: false, line: TXT.err.not_found }));
      return once(action + ':' + familyId, async () => {
        const r = await auth.invoke('noos-remove', { family_id: familyId, action });
        return done(r && r.ok ? { ok: true, request: true, line: action === 'block' ? TXT.okRemove : TXT.okDelete } : { ok: false, request: true, line: invokeLine(r) });
      });
    }

    const app = {
      st, load, invite, resend, revoke, setTrack,
      remove: id => famAction(id, 'block'),
      del: id => famAction(id, 'delete'),
      status, draw, findInvite, findFamily, findKid, cat, refresh: () => readAll(false),
    };
    if (doc) wire(app, doc, el);
    return app;
  }

  // ---- DOM wiring: delegated clicks, the invitation form, the dialogs ----
  function wire(app, doc, el) {
    const main = el('adMain');
    if (!main || typeof main.addEventListener !== 'function') return;
    let dlg = null;   // {kind, id, opener: {act, id}, busy}

    // After a re-render the tapped button is a new element: focus the one with the same action and id (or first the one of
    // `prefer`: after a confirmed «Αφαίρεση», «Διαγραφή δεδομένων», as before W12 F6 kept «Αφαίρεση» on a removed family),
    // else the heading.
    function refocus(act, id, fallback, prefer) {
      let t = null;
      try {
        const sel = a => '[data-act="' + a + '"]' + (id ? '[data-id="' + id + '"]' : '');
        t = (prefer ? doc.querySelector(sel(prefer)) : null) || doc.querySelector(sel(act)) || (act === 'remove' ? doc.querySelector(sel('delete')) : null);
      } catch (e) { t = null; }
      t = t || el(fallback);
      if (t && typeof t.focus === 'function') t.focus();
    }
    const busy = (b, on) => { if (b) { if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); } };

    main.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!b || b.getAttribute('aria-disabled') === 'true') return;
      const act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (act === 'retry') { app.load(); return; }
      if (act === 'more-inv') { app.st.allInv = !app.st.allInv; app.draw('invites'); refocus('more-inv', null, 'adInvH'); return; }
      if (act === 'more-fam') { app.st.allFam = !app.st.allFam; app.draw('families'); refocus('more-fam', null, 'adFamH'); return; }
      if (act === 'resend' || act === 'revoke') {
        busy(b, true);
        (act === 'resend' ? app.resend(id) : app.revoke(id)).then(() => { busy(b, false); if (!b.isConnected) refocus(act, id, 'adInvH'); });
        return;
      }
      if (act === 'track' || act === 'remove' || act === 'delete') openDialog(act, id, b);
    });
    main.addEventListener('submit', ev => {
      if (!ev.target || ev.target.id !== 'adInvForm') return;
      ev.preventDefault();
      const email = el('adInvEmail'), note = el('adInvNote'), send = el('adInvSend');
      if (!email || !note) return;
      const ferr = (input, box, line) => {
        const e = el(box);
        if (e) e.textContent = line || '';
        if (line) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      };
      ferr(email, 'adInvEmailErr', ''); ferr(note, 'adInvNoteErr', '');
      if (send && send.getAttribute('aria-disabled') === 'true') return;
      const p = app.invite(email.value, note.value);
      busy(send, true);
      p.then(r => {
        busy(send, false);
        if (r && r.field === 'email') { ferr(email, 'adInvEmailErr', r.line); email.focus(); }
        else if (r && r.field === 'note') { ferr(note, 'adInvNoteErr', r.line); note.focus(); }
        else if (r && r.ok) { email.value = ''; note.value = ''; }
      });
    });

    // ---- dialogs ----
    const host = el('adDlg');
    const others = () => ['adTop', 'adMain'].map(el).filter(Boolean);   // the status line stays readable
    function focusables(box) {
      return [...box.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
    }
    function closeDialog(refocusTo) {
      if (!dlg || !host) return;
      const o = dlg.opener;
      dlg = null;
      host.removeEventListener('input', o.sync);
      host.removeEventListener('change', o.sync);
      host.innerHTML = '';
      for (const x of others()) x.removeAttribute('inert');
      doc.title = app.st.view === 'page' ? TXT.docTitle : TXT.noticeTitle;
      if (refocusTo !== false) refocus(o.act, o.id, 'adFamH', o.prefer);
    }
    function openDialog(kind, id, opener) {
      if (!host) return;
      let ctx = null;
      if (kind === 'track') {
        const fk = app.findKid(id);
        if (!fk) return;
        ctx = { name: isStr(fk.k.name) ? fk.k.name : '', track: fk.k.track, tracks: app.cat.tracks };
      } else {
        const f = app.findFamily(id);
        if (!f) return;
        ctx = { name: famName(f), email: isStr(f.email) && f.email ? f.email : '', removed: f.status === 'removed' };
      }
      dlg = { kind, id, opener: { act: kind, id }, ctx };
      host.innerHTML = dialogHTML(kind, ctx, app.cat.label);
      for (const x of others()) x.setAttribute('inert', '');
      doc.title = (kind === 'track' ? TXT.dTrackH : kind === 'remove' ? TXT.dRemoveH : TXT.dDelH) + ', ' + TXT.title;
      const ok = host.querySelector('[data-dlg="ok"]');
      const want = () => {
        if (kind === 'track') { const r = host.querySelector('input[name="adTrack"]:checked'); return !!r && r.value !== ctx.track; }
        if (kind === 'delete') { const t = el('adDlgType'); const v = t ? t.value.trim().toLowerCase() : ''; return v === (ctx.email || TXT.dDelWord).toLowerCase(); }
        return true;
      };
      const sync = () => { if (ok) ok.disabled = !want(); };
      dlg.opener.sync = sync;   // removed again when the dialog closes
      sync();
      host.addEventListener('input', sync);
      host.addEventListener('change', sync);
      const first = kind === 'track' ? host.querySelector('input[name="adTrack"]:checked') || el('adDlgFirst')
        : kind === 'delete' ? el('adDlgType') : host.querySelector('[data-dlg="cancel"]');
      if (first) first.focus();
    }
    if (host) {
      host.addEventListener('keydown', ev => {
        if (!dlg) return;
        if (ev.key === 'Escape') { ev.preventDefault(); if (!dlg.busy) closeDialog(); return; }
        if (ev.key === 'Tab') {
          const box = host.querySelector('.ad-dlg'), f = box ? focusables(box) : [];
          if (!f.length) { ev.preventDefault(); return; }
          const i = f.indexOf(doc.activeElement);
          if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); f[f.length - 1].focus(); }
          else if (!ev.shiftKey && (i === f.length - 1 || i < 0)) { ev.preventDefault(); f[0].focus(); }
        }
      });
      host.addEventListener('click', ev => {
        if (!dlg) return;
        const t = ev.target && ev.target.closest ? ev.target.closest('[data-dlg]') : null;
        if (!t) return;
        const what = t.getAttribute('data-dlg');
        if (what === 'scrim' && ev.target !== t) return;   // a click inside the box, not on the scrim
        if (dlg.busy) return;
        if (what === 'cancel' || what === 'scrim') { closeDialog(); return; }
        if (what !== 'ok' || t.disabled) return;
        const d = dlg;
        d.busy = true;
        for (const b of host.querySelectorAll('button')) b.setAttribute('aria-disabled', 'true');
        t.setAttribute('aria-busy', 'true');
        let p;
        if (d.kind === 'track') { const r = host.querySelector('input[name="adTrack"]:checked'); p = app.setTrack(d.id, r ? r.value : ''); }
        else if (d.kind === 'remove') { d.opener.prefer = 'delete'; p = app.remove(d.id); }
        else p = app.del(d.id);
        p.then(() => { if (dlg === d) closeDialog(); });
      });
    }
  }

  const NoosAdmin = {
    TXT, esc, catalogInfo, invokeLine, rpcLine, rpcCode, refused, athensDay, dayText,
    tilesHTML, activityHTML, invitesHTML, familiesHTML, contentHTML, dialogHTML, pageHTML, noticeHTML,
    create, app: null,
  };
  if (G) {
    G.NoosAdmin = NoosAdmin;
    const doc = G.document;
    if (doc && typeof doc.getElementById === 'function' && doc.getElementById('adMain')) {
      NoosAdmin.app = create({ auth: G.NoosAuth || null, doc, catalog: G.CATALOG, manifest: G.NOOS_MANIFEST, avatar: G.Avatar || null });
      NoosAdmin.ready = NoosAdmin.app.load();
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosAdmin;
})();
