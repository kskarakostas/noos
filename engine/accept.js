/* noos round 4: the accept flow of accept.html (window.NoosAccept; module.exports in Node). Record
   docs/audits/round4_architecture.md sections 3.2 to 3.4 and 3.6 (C2, AD11, AD12, AD43, S2-2, S5, S24); brief section 9.

   The page is published in clear (tools/build_secure.py CLEAR): it holds no school content and loads only site files.
   The Supabase client is loaded by engine/auth.js only when a call needs it (the tap on «Συνέχισε», a session found on the
   device, a reset email); nothing is verified on load, so a mail scanner that opens the link consumes nothing.

   Flow (createFlow, pure of the DOM; the view below draws it):
     start      the fragment #token_hash=..&type=..&email=.. (read with URLSearchParams) goes to sessionStorage noos_link
                and leaves the address bar at once (history.replaceState); a kept noos_link (a reload before the tap,
                S24) shows the same «Συνέχισε» screen; else a session resumes; else the page says to open the email link
     tapLink    NoosAuth.verifyLink; success: noos_link removed, the draft gets link true, pw false (a link carrying another
                address than the account it signed in to: sign-out and the expired screen, W12 S6); expired or invalid:
                with a session of the link's address (or a link without one) resume (W12 F1), else the expired screen of
                the link's type (3.6); offline: the same screen with the offline line
     resume     NoosAuth.rpc('setup_info') and the draft (3.3 items 1 and 2) choose the screen: the first unfinished step
                1 password, 2 children, 3 parent PIN, 4 confirmation
     finish     step 4: rpc('accept_invite', {p_kids, p_pin}) once, then NoosAuth.family(), the draft removed, the only
                child made active (NoosStore.setActive), and the hub; a refusal follows 3.3 item 7 case by case
   The draft (localStorage noos_setup, record 5.3, plus the account's email so another account never resumes it) holds no
   password and no PIN: only the flags, the children and the PIN's hash (engine/pin.js). Nothing reaches a noos table
   before step 4; the password goes only to NoosAuth.setPassword. Nothing here logs.

   No quoted script or stylesheet name in this file (binding addition A15): accept.html loads everything by static tags. */
(function () {
  'use strict';

  const G = typeof window !== 'undefined' ? window : globalThis;
  const LINK_KEY = 'noos_link';
  const DRAFT_KEY = 'noos_setup';
  const TYPES = ['invite', 'recovery'];
  const STEPS = 4, MIN_PW = 8, MAX_NAME = 20, MAX_KIDS = 2;
  const HUB = 'index.html';
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const AVATAR_RE = /^[a-z][a-z0-9_-]{0,31}$/;
  const TRACK_RE = /^[A-Za-z0-9_-]{1,32}$/;
  const PIN_RE = /^pbkdf2-sha256\$[0-9]{4,7}\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/;   // AD18, = families.pin check
  const CTRL_RE = /[\u0000-\u001F\u007F-\u009F]/g;   // control characters: refused by the kids.name check

  const TXT = {
    brand: 'noos',
    wait: 'Μια στιγμή…',
    stepOf: n => 'Βήμα ' + n + ' από ' + STEPS,
    titles: { 1: 'Ο κωδικός σου', 2: 'Τα παιδιά σου', 3: 'PIN γονιού', 4: 'Όλα σωστά;' },
    newPw: 'Νέος κωδικός',
    back: 'Πίσω',
    next: 'Συνέχεια',
    go: 'Συνέχισε',
    start: 'Ξεκινάμε',
    retry: 'Δοκίμασε ξανά',
    signIn: 'Έχω ήδη κωδικό',
    toSignIn: 'Στη σελίδα εισόδου',
    // the screens around the steps
    linkTitle: { invite: 'Καλώς ήρθες', recovery: 'Νέος κωδικός' },
    linkText: { invite: 'Σε τέσσερα σύντομα βήματα ορίζεις τον κωδικό σου, τα παιδιά και ένα PIN γονιού.',
      recovery: 'Πάτα «Συνέχισε» για να ορίσεις νέο κωδικό.' },
    linkFor: 'Πρόσκληση για',
    expiredTitle: 'Ο σύνδεσμος έληξε',
    expiredText: 'Ο σύνδεσμος του email δεν ισχύει πια. Γράψε το email σου και πάρε νέο με ένα πάτημα.',
    renewBtn: 'Στείλε μου νέο σύνδεσμο',
    resetBtn: 'Στείλε μου νέο email επαναφοράς',
    renewSent: 'Αν η πρόσκληση ισχύει, θα λάβεις νέο email σε λίγα λεπτά. Αν δεν έρθει σε 10 λεπτά, ξαναδοκίμασε.',
    resetSent: 'Αν υπάρχει λογαριασμός με αυτό το email, θα λάβεις οδηγίες σε λίγα λεπτά.',
    nolinkTitle: 'Πρόσκληση',
    nolink: 'Για να ξεκινήσεις, άνοιξε τον σύνδεσμο της πρόσκλησης από το email σου.',
    revokedTitle: 'Η πρόσκληση ανακλήθηκε',
    revoked: 'Η πρόσκληση ανακλήθηκε. Αν έγινε λάθος, μίλησε με τον διαχειριστή.',
    noneTitle: 'Δεν υπάρχει πρόσκληση',
    none: 'Δεν υπάρχει πρόσκληση για αυτό το email. Μίλησε με τον διαχειριστή.',
    inviteExpiredTitle: 'Η πρόσκληση έληξε',
    inviteExpired: 'Η πρόσκληση έληξε. Ζήτησε νέα από τον διαχειριστή.',
    removedTitle: 'Ο λογαριασμός δεν είναι ενεργός',
    removed: 'Ο λογαριασμός δεν είναι πια ενεργός. Μίλησε με τον διαχειριστή.',
    offTitle: 'Η είσοδος δεν είναι διαθέσιμη',
    off: 'Η είσοδος δεν είναι διαθέσιμη αυτή τη στιγμή.',
    net: 'Δεν υπάρχει σύνδεση. Δοκίμασε ξανά.',
    netTitle: 'Χωρίς σύνδεση',
    otherTitle: 'Κάτι πήγε στραβά',
    other: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.',
    nocrypto: 'Αυτό το πρόγραμμα περιήγησης δεν υποστηρίζεται. Άνοιξε τη σελίδα με https.',
    mail: 'Γράψε πρώτα το email σου, π.χ. onoma@example.com.',
    email: 'Email',
    // step 1
    pwIntro: 'Με αυτό το email και τον κωδικό μπαίνεις στο noos από κάθε συσκευή.',
    pwLabel: 'Κωδικός',
    pwHint: 'Τουλάχιστον 8 χαρακτήρες.',
    pwShow: 'Δείξε τον κωδικό',
    pwHide: 'Κρύψε τον κωδικό',
    pwEmpty: 'Γράψε έναν κωδικό με τουλάχιστον 8 χαρακτήρες.',
    pwShort: n => 'Ο κωδικός θέλει τουλάχιστον 8 χαρακτήρες. Τώρα έχει ' + n + '.',
    pwWeak: 'Ο κωδικός είναι πολύ απλός. Γράψε μεγαλύτερο, π.χ. τρεις λέξεις μαζί.',
    // step 2
    kidHead: ['Πρώτο παιδί', 'Δεύτερο παιδί'],
    nameLabel: 'Όνομα ή παρατσούκλι',
    heroLabel: 'Διάλεξε ήρωα',
    hero: 'Ήρωας',
    trackLabel: 'Τάξη',
    tracksNote: n => (n === 2 ? 'Προς το παρόν υπάρχει υλικό για αυτές τις δύο τάξεις.'
      : n === 1 ? 'Προς το παρόν υπάρχει υλικό για αυτή την τάξη.' : 'Προς το παρόν υπάρχει υλικό για αυτές τις τάξεις.'),
    addKid: 'Πρόσθεσε δεύτερο παιδί',
    removeKid: 'Αφαίρεσε',
    removeKidLabel: 'Αφαίρεσε το δεύτερο παιδί',
    nameEmpty: 'Γράψε όνομα ή παρατσούκλι, π.χ. Άρης.',
    nameLong: n => 'Το όνομα θέλει έως 20 γράμματα. Τώρα έχει ' + n + '. Γράψε π.χ. μόνο το μικρό όνομα.',
    trackPick: ex => 'Διάλεξε την τάξη του παιδιού' + (ex ? ', π.χ. ' + ex : '') + '.',
    bad: 'Κάτι δεν ταιριάζει στα στοιχεία. Έλεγξέ τα και ξαναδοκίμασε.',
    // step 3
    pinTitle: 'Με το PIN ανοίγει η περιοχή του γονιού. Διάλεξε 4 ψηφία που δεν ξέρουν τα παιδιά.',
    // step 4
    kidsHead: 'Τα παιδιά σου',
    lockNote: 'Η τάξη δεν αλλάζει μέσα στη χρονιά. Αν έγινε λάθος, διόρθωσέ το τώρα με το «Πίσω». Αργότερα την αλλάζει μόνο ο διαχειριστής.',
    account: 'Λογαριασμός',
    pinSet: 'PIN γονιού: ορίστηκε',
    adminNote: 'Ο διαχειριστής του noos βλέπει το όνομα, τον ήρωα και την τάξη κάθε παιδιού και σύνολα χρήσης (ημέρες, αστέρια, κεφάλαια). Ποτέ τις απαντήσεις των παιδιών.',
    locked: 'κλειδωμένη τάξη',
    noscript: 'Η σελίδα χρειάζεται JavaScript.',
  };

  const isObj = x => typeof x === 'object' && x !== null && !Array.isArray(x);
  const isStr = x => typeof x === 'string';
  const chars = s => Array.from(String(s)).length;
  const lower = s => (isStr(s) ? s.trim().toLowerCase() : '');
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ---- storage, every access wrapped ----
  function readJSON(s, k) { try { const v = s ? s.getItem(k) : null; return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function writeJSON(s, k, o) { try { if (!s) return false; s.setItem(k, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function drop(s, k) { try { if (s) s.removeItem(k); } catch (e) { /* nothing stored */ } }

  // ---- the link (record 3.2) ----
  function mailOf(v) {
    if (!isStr(v)) return null;
    // URLSearchParams reads "+" as a space; an address has no space, so a space can only have been a "+"
    const m = v.trim().replace(/ /g, '+').toLowerCase();
    return EMAIL_RE.test(m) && m.length <= 254 ? m : null;
  }
  // {t, type, email} from a fragment, or null when it carries no link. An error fragment (no token) gives t ''.
  function readLink(hash) {
    if (!isStr(hash) || hash.length < 2) return null;
    let p;
    try { p = new URLSearchParams(hash.replace(/^#/, '')); } catch (e) { return null; }
    const t = p.get('token_hash'), type = p.get('type') || '';
    if (t) return { t, type, email: mailOf(p.get('email')) };
    if (p.get('error_code') || p.get('error')) return { t: '', type, email: mailOf(p.get('email')) };
    return null;
  }

  // ---- the draft (record 5.3) ----
  const fresh = email => ({ v: 1, email: email || null, link: false, pw: false, kids: [], pin: null });
  function normKid(k) {
    const o = isObj(k) ? k : {};
    return { name: isStr(o.name) ? o.name.slice(0, 200) : '', avatar: isStr(o.avatar) && AVATAR_RE.test(o.avatar) ? o.avatar : null,
      track: isStr(o.track) && TRACK_RE.test(o.track) ? o.track : null };
  }
  const normKids = ks => (Array.isArray(ks) ? ks.slice(0, MAX_KIDS).map(normKid) : []);
  function normDraft(d) {
    if (!isObj(d) || d.v !== 1) return null;
    return { v: 1, email: mailOf(d.email), link: d.link === true, pw: d.pw === true, kids: normKids(d.kids),
      pin: isStr(d.pin) && PIN_RE.test(d.pin) ? d.pin : null };
  }
  const cleanName = s => String(s == null ? '' : s).replace(CTRL_RE, '').trim();
  // The errors of one child: {name, track}, each a line or ''.
  function checkKid(k, tracks) {
    const n = cleanName(k && k.name), len = chars(n), ts = Array.isArray(tracks) ? tracks : [];
    return {
      name: !len ? TXT.nameEmpty : len > MAX_NAME ? TXT.nameLong(len) : '',
      track: k && ts.some(t => t.key === k.track) ? '' : TXT.trackPick(ts.length ? ts[ts.length - 1].label : ''),
    };
  }
  const kidsValid = (ks, tracks) => Array.isArray(ks) && ks.length >= 1 && ks.length <= MAX_KIDS
    && ks.every(k => { const e = checkKid(k, tracks); return !e.name && !e.track && AVATAR_RE.test(k.avatar || ''); });
  // Record 3.3 item 2: the first unfinished step.
  function firstStep(d, tracks) {
    if (d.link === true && d.pw !== true) return 1;
    if (!kidsValid(d.kids, tracks)) return 2;
    if (!(isStr(d.pin) && PIN_RE.test(d.pin))) return 3;
    return 4;
  }
  function tracksOf(list) {
    return (Array.isArray(list) ? list : []).filter(t => isObj(t) && isStr(t.key) && TRACK_RE.test(t.key) && isStr(t.label))
      .map(t => ({ key: t.key, label: t.label }));
  }
  // Record 3.3 item 7: one path per refusal message of accept_invite.
  function refusalOf(err) {
    const m = err && isStr(err.message) ? err.message : '';
    if (m.indexOf('noos: bad ') === 0) return 'bad';
    if (m === 'noos: no invitation') return 'noinvite';
    if (m === 'noos: removed') return 'removed';
    return 'net';
  }

  // ---- the flow ----
  // env: {auth, store, pin, avatar, local, session, loc, hist, view, redirect(url)}
  function createFlow(env) {
    const A = env.auth, V = env.view;
    let link = null, info = null, draft = null, step = 0, busy = false, familyExists = false, expType = 'invite';

    const save = () => writeJSON(env.local, DRAFT_KEY, draft);
    function defaultAvatar(i) {
      try {
        const l = env.avatar && typeof env.avatar.pickable === 'function' ? env.avatar.pickable() : [];
        const k = l.length ? l[i % l.length].key : null;
        if (isStr(k) && AVATAR_RE.test(k)) return k;
      } catch (e) { /* the first key below */ }
      return 'ninja';
    }
    const blank = i => ({ name: '', avatar: defaultAvatar(i), track: null });
    const kidsNow = () => (draft.kids.length ? draft.kids.map(k => ({ name: k.name, avatar: k.avatar || defaultAvatar(0), track: k.track }))
      : [blank(0)]);
    function setBusy(v) { busy = v; if (V.busy) V.busy(v); }
    function show(kind, m) { step = 0; V.show(kind, m || {}); }
    function backOf(n) { return n === 2 ? (draft.link ? 1 : 0) : n === 3 ? 2 : n === 4 ? 3 : 0; }
    function go(n, extra) {
      step = n;
      const m = Object.assign({ n, back: familyExists ? 0 : backOf(n), only: familyExists && n === 1, email: info ? info.email : null,
        tracks: info ? info.tracks : [], kids: kidsNow() }, extra || {});
      V.show('step', m);
    }

    async function start() {
      if (!A || typeof A.configured !== 'function' || !A.configured()) return show('off');
      const h = readLink(env.loc && env.loc.hash);
      if (h) {
        try { env.hist.replaceState(null, '', env.loc.pathname + env.loc.search); } catch (e) { try { env.loc.hash = ''; } catch (e2) { /* left */ } }
        link = h;
        if (!h.t) { link = null; return expired(h); }
        writeJSON(env.session, LINK_KEY, { t: h.t, type: h.type, email: h.email });
      } else {
        const k = readJSON(env.session, LINK_KEY);
        if (isObj(k) && isStr(k.t) && k.t) link = { t: k.t, type: isStr(k.type) ? k.type : '', email: mailOf(k.email) };
      }
      if (link) return linkScreen();
      if (A.hasSession()) return resume();
      return show('nolink');
    }
    const linkType = l => (l && TYPES.indexOf(l.type) >= 0 ? l.type : 'invite');
    function linkScreen(error) { show('link', { type: linkType(link), email: link.email, error: error || '' }); }
    function expired(l) { expType = linkType(l); show('expired', { type: expType, email: l ? l.email : null }); }

    async function tapLink() {
      if (busy || !link) return;
      setBusy(true);
      const r = await A.verifyLink(link.t, link.type, { remember: true });
      setBusy(false);
      if (r && r.ok) {
        drop(env.session, LINK_KEY);
        const u = await A.user();
        const mail = u ? mailOf(u.email) : null;
        if (link.email && mail !== link.email) {   // S6: a link made out to another address signed in to someone else's account
          const l = link; link = null;
          await A.signOut();
          return expired(l);
        }
        let d = normDraft(readJSON(env.local, DRAFT_KEY));
        if (!d || (d.email && mail && d.email !== mail)) d = fresh(mail);
        d.email = mail || d.email;
        d.link = true; d.pw = false;   // a new link: the password is set (again) in step 1
        draft = d; save();
        link = null;
        return resume();
      }
      if (r && r.error === 'network') return linkScreen(TXT.net);
      drop(env.session, LINK_KEY);
      const l = link; link = null;
      // F1: a used link reopened on a device signed in to that account (or a link without an address) resumes the setup
      if (A.hasSession()) {
        const u = await A.user(), mail = u ? mailOf(u.email) : null;
        if (u && (!l.email || l.email === mail)) return resume();
      }
      return expired(l);
    }

    async function resume() {
      show('wait');
      const r = await A.rpc('setup_info');
      if (!r || r.error) {
        const e = r && r.error;
        if (e && e.message === 'noos: no session') return show('nolink');
        return show('retry', { error: e && !e.code && e.message === 'network' ? TXT.net : TXT.other });
      }
      const d = r.data;
      if (!isObj(d) || !isStr(d.invite)) return show('retry', { error: TXT.other });
      info = { email: mailOf(d.email), invite: d.invite, family: d.family === true, tracks: tracksOf(d.tracks) };
      let dr = normDraft(readJSON(env.local, DRAFT_KEY));
      if (dr && dr.email && info.email && dr.email !== info.email) { drop(env.local, DRAFT_KEY); dr = null; }   // another account's
      draft = dr || fresh(info.email);
      if (info.email) draft.email = info.email;
      if (info.family) {   // 3.3 item 1: a recovery link sets the password, everything else goes to the hub
        familyExists = true;
        if (draft.link && !draft.pw) return go(1);
        drop(env.local, DRAFT_KEY);
        return env.redirect(HUB);
      }
      if (info.invite === 'pending') return go(firstStep(draft, info.tracks));
      if (info.invite === 'expired') return show('inviteExpired');
      show(info.invite === 'revoked' ? 'revoked' : 'none');   // 'none', and an accepted invitation with no family
      await A.signOut();
    }

    async function submitPassword(pw) {
      if (busy || step !== 1) return;
      const n = isStr(pw) ? chars(pw) : 0;
      if (!n) return V.error(TXT.pwEmpty);
      if (n < MIN_PW) return V.error(TXT.pwShort(n));
      setBusy(true);
      const r = await A.setPassword(pw);
      setBusy(false);
      if (!r || !r.ok) return V.error(r && r.error === 'weak' ? TXT.pwWeak : r && r.error === 'network' ? TXT.net : TXT.other);
      draft.pw = true;
      if (familyExists) { drop(env.local, DRAFT_KEY); return env.redirect(HUB); }
      save();
      return go(firstStep(draft, info.tracks));
    }

    function updateKids(kids) { if (step !== 2) return; draft.kids = normKids(kids); save(); }
    function addKid(kids) {
      if (step !== 2 || busy) return;
      const ks = normKids(kids);
      if (!ks.length) ks.push(blank(0));
      if (ks.length >= MAX_KIDS) return;
      ks.push(blank(1));
      draft.kids = ks; save();
      go(2, { focus: 'added' });
    }
    function removeKid(kids, i) {
      if (step !== 2 || busy) return;
      const ks = normKids(kids);
      if (ks.length < 2 || !(i >= 0 && i < ks.length)) return;
      ks.splice(i, 1);
      draft.kids = ks; save();
      go(2, { focus: 'add' });
    }
    function submitKids(kids) {
      if (step !== 2 || busy) return;
      const ks = normKids(kids);
      draft.kids = ks; save();
      const errs = ks.map(k => checkKid(k, info.tracks));
      if (!ks.length || errs.some(e => e.name || e.track)) return V.kidErrors(errs);
      draft.kids = ks.map(k => ({ name: cleanName(k.name), avatar: k.avatar || defaultAvatar(0), track: k.track }));
      save();
      return go(draft.pin ? 4 : 3);
    }

    async function setPin(pin) {
      if (busy || step !== 3) return;
      setBusy(true);
      let h = null;
      try { h = env.pin && typeof env.pin.hash === 'function' ? await env.pin.hash(pin) : null; } catch (e) { h = null; }
      setBusy(false);
      if (!isStr(h) || !PIN_RE.test(h)) return go(3, { error: TXT.nocrypto });
      draft.pin = h; save();
      return go(4);
    }

    async function finish() {
      if (busy || step !== 4) return;
      if (!kidsValid(draft.kids, info.tracks)) return go(2);
      if (!draft.pin) return go(3);
      setBusy(true);
      const p_kids = draft.kids.map(k => ({ name: cleanName(k.name), avatar: k.avatar, track: k.track }));
      const r = await A.rpc('accept_invite', { p_kids, p_pin: draft.pin });
      if (r && !r.error) {
        const f = await A.family();
        drop(env.local, DRAFT_KEY);
        const ks = f && f.ok && f.family && Array.isArray(f.family.kids) ? f.family.kids : [];
        if (ks.length === 1 && env.store && typeof env.store.setActive === 'function') { try { env.store.setActive(ks[0].id); } catch (e) { /* the hub picks the only child */ } }
        return env.redirect(HUB);   // busy stays set: nothing more is sent while the page leaves
      }
      setBusy(false);
      const why = refusalOf(r && r.error);
      if (why === 'bad') return go(2, { error: TXT.bad });
      if (why === 'noinvite') return resume();
      if (why === 'removed') { show('removed'); await A.signOut(); return; }
      return V.error(TXT.net);
    }

    function back() { if (!busy && step > 1) { const b = backOf(step); if (b) go(b); } }
    function backToKids() { if (!busy && step === 4) go(2); }
    async function sendNew(email) {
      if (busy) return;
      const mail = mailOf(email);
      if (!mail) return V.error(TXT.mail);
      setBusy(true);
      if (expType === 'recovery') await A.resetPassword(mail); else await A.renew(mail);
      setBusy(false);
      V.note(expType === 'recovery' ? TXT.resetSent : TXT.renewSent);
    }
    function retry() { if (!busy) return resume(); }

    return {
      start, tapLink, resume, retry, submitPassword, updateKids, addKid, removeKid, submitKids, setPin, finish, back, backToKids, sendNew,
      state: () => ({ step, busy, draft: draft ? JSON.parse(JSON.stringify(draft)) : null, info, link }),
    };
  }

  // ---- markup (pure: strings from a model, every dynamic text escaped) ----
  function icon(name, size) { return G.Icons && typeof G.Icons.svg === 'function' ? G.Icons.svg(name, { size }) : ''; }
  function avatar(key, opts) { return G.Avatar && typeof G.Avatar.html === 'function' ? G.Avatar.html(key, opts) : ''; }
  const p = (cls, text, attrs) => '<p class="' + cls + '"' + (attrs || '') + '>' + esc(text) + '</p>';
  const primary = (id, text, attrs) => '<button type="button" class="ac-primary" id="' + id + '"' + (attrs || '') + '>' + esc(text) + '</button>';
  const errBox = (id, text) => '<p class="ac-err" id="' + (id || 'acErr') + '" role="alert">' + esc(text || '') + '</p>';
  const noteBox = text => '<p class="ac-note" id="acNote" role="status">' + esc(text || '') + '</p>';
  const signInLink = text => '<a class="ac-link" href="' + HUB + '">' + esc(text || TXT.signIn) + '</a>';
  function stepBar(n) {
    let s = '<div class="ac-steps" role="img" aria-label="' + esc(TXT.stepOf(n)) + '">';
    for (let i = 1; i <= STEPS; i++) s += '<span' + (i <= n ? ' class="ac-on"' : '') + '></span>';
    return s + '</div>';
  }
  function message(text, opts) {
    const o = opts || {};
    return '<section class="ac-card ac-msg">' + (o.icon ? '<span class="ac-msg-ic">' + icon(o.icon, 28) + '</span>' : '')
      + p('ac-text', text, o.alert ? ' role="alert"' : '') + '</section>';
  }

  // One screen: {ctx, title, docTitle, back, body, actions}. kind: off, wait, nolink, link, expired, retry, revoked, none,
  // inviteExpired, removed, step.
  function page(kind, m) {
    const o = m || {};
    const plain = (title, body, actions) => ({ ctx: TXT.brand, title, docTitle: title + ', noos', back: 0, body, actions: actions || '' });
    switch (kind) {
      case 'off': return plain(TXT.offTitle, message(TXT.off, { icon: 'offline' }));
      case 'wait': return plain(TXT.wait, '<p class="ac-wait" role="status">' + esc(TXT.wait) + '</p>');
      case 'nolink': return plain(TXT.nolinkTitle, message(TXT.nolink, { icon: 'mail' }), signInLink());
      case 'revoked': return plain(TXT.revokedTitle, message(TXT.revoked, { icon: 'revoke' }), signInLink(TXT.toSignIn));
      case 'none': return plain(TXT.noneTitle, message(TXT.none, { icon: 'alert' }), signInLink(TXT.toSignIn));
      case 'inviteExpired': return plain(TXT.inviteExpiredTitle, message(TXT.inviteExpired, { icon: 'clock' }), signInLink(TXT.toSignIn));
      case 'removed': return plain(TXT.removedTitle, message(TXT.removed, { icon: 'alert', alert: true }));
      case 'retry': return plain(o.error === TXT.other ? TXT.otherTitle : TXT.netTitle, message(o.error || TXT.net, { icon: o.error === TXT.other ? 'alert' : 'offline', alert: true }),
        primary('acGo', TXT.retry));
      case 'link': {
        const type = o.type === 'recovery' ? 'recovery' : 'invite';
        const body = '<section class="ac-card">' + p('ac-text', TXT.linkText[type])
          + (o.email ? '<p class="ac-who">' + icon('mail', 20) + '<span>' + esc(TXT.linkFor) + ': <b>' + esc(o.email) + '</b></span></p>' : '')
          + '</section>' + errBox('acErr', o.error);
        return plain(TXT.linkTitle[type], body, primary('acGo', TXT.go));
      }
      case 'expired': {
        const rec = o.type === 'recovery';
        const body = '<form class="ac-card ac-form" id="acForm" novalidate>' + p('ac-text', TXT.expiredText)
          + '<div class="ac-field"><label for="acMail">' + esc(TXT.email) + '</label><input id="acMail" type="email" autocomplete="email" '
          + 'autocapitalize="none" spellcheck="false" value="' + esc(o.email || '') + '" aria-describedby="acErr"></div>'
          + errBox('acErr') + noteBox() + '</form>';
        return plain(TXT.expiredTitle, body, '<button type="submit" form="acForm" class="ac-primary" id="acGo">'
          + esc(rec ? TXT.resetBtn : TXT.renewBtn) + '</button>' + signInLink());
      }
      case 'step': return stepPage(o);
      default: return plain(TXT.wait, '');
    }
  }

  function stepPage(m) {
    const n = m.n, title = m.only ? TXT.newPw : TXT.titles[n];
    const ctx = m.only ? TXT.brand : TXT.stepOf(n);
    const base = { ctx, title, docTitle: title + (m.only ? '' : ', ' + TXT.stepOf(n).toLowerCase()) + ', noos', back: m.back || 0 };
    const bar = m.only ? '' : stepBar(n);
    if (n === 1) {
      const body = bar + '<form class="ac-card ac-form" id="acForm" novalidate>' + p('ac-text', TXT.pwIntro)
        + '<div class="ac-field"><label for="acUser">' + esc(TXT.email) + '</label><input id="acUser" type="email" autocomplete="username" '
        + 'value="' + esc(m.email || '') + '" readonly aria-readonly="true"></div>'
        + '<div class="ac-field"><label for="acPw">' + esc(TXT.pwLabel) + '</label><div class="ac-pw"><input id="acPw" type="password" '
        + 'autocomplete="new-password" autocapitalize="none" spellcheck="false" aria-describedby="acPwHint acErr">'
        + '<button type="button" class="ac-eye" id="acEye" aria-pressed="false" aria-controls="acPw" aria-label="' + esc(TXT.pwShow) + '">'
        + icon('eye', 24) + '</button></div>' + p('ac-hint', TXT.pwHint, ' id="acPwHint"') + '</div>'
        + errBox('acErr') + '</form>';
      return Object.assign(base, { body, actions: '<button type="submit" form="acForm" class="ac-primary" id="acGo">' + esc(TXT.next) + '</button>' });
    }
    if (n === 2) {
      const kids = Array.isArray(m.kids) && m.kids.length ? m.kids : [{ name: '', avatar: null, track: null }];
      const ts = Array.isArray(m.tracks) ? m.tracks : [];
      let body = bar + errBox('acErr', m.error);
      kids.forEach((k, i) => {
        body += '<section class="ac-card ac-kid" id="acKid' + i + '" aria-labelledby="acKidH' + i + '">'
          + '<div class="ac-kid-head"><h2 id="acKidH' + i + '">' + esc(TXT.kidHead[i]) + '</h2>'
          + (i > 0 ? '<button type="button" class="ac-small" id="acDel' + i + '" aria-label="' + esc(TXT.removeKidLabel) + '">'
            + icon('user-minus', 20) + '<span>' + esc(TXT.removeKid) + '</span></button>' : '') + '</div>'
          + '<div class="ac-field"><label for="acName' + i + '">' + esc(TXT.nameLabel) + '</label><input id="acName' + i + '" type="text" '
          + 'autocomplete="off" autocapitalize="words" spellcheck="false" value="' + esc(k.name || '') + '" aria-describedby="acNameErr' + i + '">'
          + errBox('acNameErr' + i) + '</div>'
          + '<div class="ac-field"><p class="ac-lbl" id="acHeroL' + i + '">' + esc(TXT.heroLabel) + '</p><div class="ac-pick" id="acPick' + i + '"></div></div>'
          + '<div class="ac-field"><p class="ac-lbl" id="acTrackL' + i + '">' + esc(TXT.trackLabel) + '</p>'
          + '<div class="ac-seg" role="group" aria-labelledby="acTrackL' + i + '" aria-describedby="acTrackN' + i + ' acTrackErr' + i + '">'
          + ts.map(t => '<button type="button" data-track="' + esc(t.key) + '" aria-pressed="' + (k.track === t.key ? 'true' : 'false') + '">'
            + esc(t.label) + '</button>').join('') + '</div>'
          + p('ac-hint', TXT.tracksNote(ts.length), ' id="acTrackN' + i + '"') + errBox('acTrackErr' + i) + '</div></section>';
      });
      if (kids.length < MAX_KIDS) body += '<button type="button" class="ac-add" id="acAdd">' + icon('add', 20) + '<span>' + esc(TXT.addKid) + '</span></button>';
      return Object.assign(base, { body, actions: primary('acGo', TXT.next) });
    }
    if (n === 3) {
      return Object.assign(base, { body: bar + errBox('acErr', m.error) + '<div class="ac-pad" id="acPad"></div>', actions: '' });
    }
    // n === 4: the children, the class lock, the account, the admin line (D11)
    const labels = {};
    for (const t of Array.isArray(m.tracks) ? m.tracks : []) labels[t.key] = t.label;
    const rows = (Array.isArray(m.kids) ? m.kids : []).map(k => '<li class="ac-row">' + avatar(k.avatar, { size: 'md', name: k.name })
      + '<span class="ac-row-t"><span class="ac-row-n">' + esc(cleanName(k.name)) + '</span><span class="ac-row-c">'
      + icon('lock', 14) + '<span>' + esc(labels[k.track] || k.track || '') + '</span><span class="ac-sr">, ' + esc(TXT.locked) + '</span></span></span></li>').join('');
    const body = bar + '<section class="ac-card" aria-labelledby="acKidsH"><h2 id="acKidsH">' + esc(TXT.kidsHead) + '</h2><ul class="ac-rows">' + rows + '</ul></section>'
      + '<p class="ac-box">' + icon('lock', 20) + '<span>' + esc(TXT.lockNote) + '</span></p>'
      + '<section class="ac-card ac-checks"><p>' + icon('tick', 20) + '<span>' + esc(TXT.account) + ': ' + esc(m.email || '') + '</span></p>'
      + '<p>' + icon('tick', 20) + '<span>' + esc(TXT.pinSet) + '</span></p></section>'
      + '<p class="ac-box ac-info">' + icon('info', 20) + '<span>' + esc(TXT.adminNote) + '</span></p>';
    return Object.assign(base, { body, actions: errBox('acErr', m.error) + primary('acGo', TXT.start)
      + '<button type="button" class="ac-second" id="acBack2">' + esc(TXT.back) + '</button>' });
  }

  // ---- the DOM view ----
  function domView(doc) {
    let flow = null, pickers = [], pad = null, cur = null;
    const $ = id => doc.getElementById(id);
    const reduced = () => { try { return !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
    function collect() {
      const out = [];
      for (let i = 0; i < MAX_KIDS; i++) {
        const name = $('acName' + i);
        if (!name) break;
        const on = doc.querySelector('#acKid' + i + ' .ac-seg [aria-pressed="true"]');
        out.push({ name: name.value, avatar: pickers[i] ? pickers[i].value() : null, track: on ? on.getAttribute('data-track') : null });
      }
      return out;
    }
    function teardown() {
      pickers.forEach(x => { try { x.destroy(); } catch (e) { /* gone */ } });
      pickers = [];
      if (pad) { try { pad.destroy(); } catch (e) { /* gone */ } pad = null; }
    }
    function show(kind, m) {
      teardown();
      cur = { kind, m };
      const pg = page(kind, m);
      $('acCtx').textContent = pg.ctx;
      $('acTitle').textContent = pg.title;
      doc.title = pg.docTitle;
      $('acBack').hidden = !pg.back;
      $('acBody').innerHTML = pg.body;
      $('acActions').innerHTML = pg.actions;
      $('acActions').hidden = !pg.actions;
      $('acMain').scrollTop = 0;
      bind(kind, m);
      const f = m && m.focus === 'added' ? $('acName1') : m && m.focus === 'add' ? $('acAdd') : null;
      if (f) { f.focus(); if (f.scrollIntoView) f.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }
      else if (kind !== 'wait') $('acTitle').focus();
    }
    function bind(kind, m) {
      const goBtn = $('acGo');
      if (kind === 'link' && goBtn) goBtn.addEventListener('click', () => flow.tapLink());
      if (kind === 'retry' && goBtn) goBtn.addEventListener('click', () => flow.retry());
      if (kind === 'expired') $('acForm').addEventListener('submit', ev => { ev.preventDefault(); flow.sendNew($('acMail').value); });
      if (kind !== 'step') return;
      if (m.n === 1) {
        const pw = $('acPw'), eye = $('acEye');
        eye.addEventListener('click', () => {
          const show = pw.type === 'password';
          pw.type = show ? 'text' : 'password';
          eye.setAttribute('aria-pressed', show ? 'true' : 'false');
          eye.setAttribute('aria-label', show ? TXT.pwHide : TXT.pwShow);
          eye.innerHTML = icon(show ? 'eye-off' : 'eye', 24);
        });
        $('acForm').addEventListener('submit', ev => { ev.preventDefault(); flow.submitPassword(pw.value); });
      }
      if (m.n === 2) {
        const kids = Array.isArray(m.kids) ? m.kids : [];
        kids.forEach((k, i) => {
          const host = $('acPick' + i);
          if (host && G.Avatar && typeof G.Avatar.picker === 'function') {
            pickers[i] = G.Avatar.picker(host, { value: k.avatar, name: k.name, label: TXT.hero, onChange: () => flow.updateKids(collect()) });
            const grp = host.querySelector('[role="radiogroup"]');
            if (grp) { grp.removeAttribute('aria-label'); grp.setAttribute('aria-labelledby', 'acHeroL' + i); }
          }
          $('acName' + i).addEventListener('input', () => { clearErr('acName' + i, 'acNameErr' + i); flow.updateKids(collect()); });
          doc.querySelectorAll('#acKid' + i + ' .ac-seg button').forEach(b => b.addEventListener('click', () => {
            doc.querySelectorAll('#acKid' + i + ' .ac-seg button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
            clearErr(null, 'acTrackErr' + i);
            flow.updateKids(collect());
          }));
          // the class switch: arrows, Home and End move between its buttons (as the engine's .seg switches)
          const seg = doc.querySelector('#acKid' + i + ' .ac-seg');
          if (seg) seg.addEventListener('keydown', ev => {
            const bs = [...seg.querySelectorAll('button')], at = bs.indexOf(ev.target), n = bs.length, k = ev.key;
            const j = at < 0 ? null : k === 'ArrowRight' || k === 'ArrowDown' ? (at + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (at - 1 + n) % n
              : k === 'Home' ? 0 : k === 'End' ? n - 1 : null;
            if (j === null) return;
            ev.preventDefault();
            bs[j].focus();
          });
          const del = $('acDel' + i);
          if (del) del.addEventListener('click', () => flow.removeKid(collect(), i));
        });
        const add = $('acAdd');
        if (add) add.addEventListener('click', () => flow.addKid(collect()));
        goBtn.addEventListener('click', () => flow.submitKids(collect()));
      }
      if (m.n === 3 && G.NoosPin) pad = G.NoosPin.pad($('acPad'), { mode: 'set', title: TXT.pinTitle, onDone: pin => flow.setPin(pin) });
      if (m.n === 4) {
        goBtn.addEventListener('click', () => flow.finish());
        $('acBack2').addEventListener('click', () => flow.backToKids());
      }
    }
    function clearErr(inputId, errId) {
      const e = $(errId); if (e) e.textContent = '';
      const i = inputId && $(inputId); if (i) i.removeAttribute('aria-invalid');
    }
    function error(msg) {
      const e = $('acErr'); if (e) e.textContent = msg;
      const n = $('acNote'); if (n) n.textContent = '';
      const f = $('acPw') || $('acMail');
      if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); }
    }
    function note(msg) {
      const e = $('acErr'); if (e) e.textContent = '';
      const f = $('acMail'); if (f) f.removeAttribute('aria-invalid');
      const n = $('acNote'); if (n) n.textContent = msg;
    }
    function kidErrors(errs) {
      let first = null;
      errs.forEach((e, i) => {
        const ne = $('acNameErr' + i), te = $('acTrackErr' + i), inp = $('acName' + i);
        if (ne) ne.textContent = e.name || '';
        if (te) te.textContent = e.track || '';
        if (inp) { if (e.name) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); }
        if (!first && e.name) first = inp;
        if (!first && e.track) first = doc.querySelector('#acKid' + i + ' .ac-seg button');
      });
      if (first) { first.focus(); if (first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }
    }
    function busy(on) {
      const b = $('acGo');
      if (b) { if (on) { b.setAttribute('aria-busy', 'true'); b.setAttribute('aria-disabled', 'true'); } else { b.removeAttribute('aria-busy'); b.removeAttribute('aria-disabled'); } }
    }
    return { show, error, note, kidErrors, busy, bind: f => { flow = f; $('acBack').addEventListener('click', () => flow.back()); }, current: () => cur };
  }

  function boot() {
    const doc = G.document;
    if (!doc || !doc.getElementById('acBody')) return null;
    let local = null, session = null;
    try { local = G.localStorage; } catch (e) { local = null; }
    try { session = G.sessionStorage; } catch (e) { session = null; }
    const view = domView(doc);
    const flow = createFlow({ auth: G.NoosAuth, store: G.NoosStore, pin: G.NoosPin, avatar: G.Avatar, local, session,
      loc: G.location, hist: G.history, view, redirect: url => G.location.replace(url) });
    view.bind(flow);
    flow.start();
    return flow;
  }

  const NoosAccept = { TXT, LINK_KEY, DRAFT_KEY, readLink, firstStep, checkKid, kidsValid, refusalOf, normDraft, cleanName, esc, page,
    createFlow, domView, boot };
  G.NoosAccept = NoosAccept;
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosAccept;
  if (G.document && G.document.getElementById && G.document.getElementById('acBody')) boot();
})();
