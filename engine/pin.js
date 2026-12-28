/* noos round 4: the parent PIN (window.NoosPin; module.exports in Node), interface I5 of docs/audits/round4_architecture.md
   (sections 3.11 and 3.12, AD18). Built by W6 for the set-PIN step of accept.html; W8 added the check mode (the parent area
   gate of engine/hub.js: verify, failures in noos_pin_fail, the 60 s pause, «Ξέχασα το PIN») as one more entry of MODES.

   NoosPin.hash(pin)            Promise<string or null>: 'pbkdf2-sha256$<iterations>$<salt>$<hash>' (Web Crypto PBKDF2 with
                                SHA-256, ITER iterations, a 16-byte random salt, a 32-byte result, both in standard base64);
                                null when pin is not exactly 4 digits or the browser has no Web Crypto (an http page)
   NoosPin.verify(pin, stored)  Promise<boolean>: true when pin hashes to stored with stored's own salt and iterations
   NoosPin.pad(host, opts)      replaces the content of host with the keypad of mockup 06 and returns {destroy()}, or null
                                for a mode not in MODES. opts: {mode: 'set' (W6) or 'check' (W8), title, onDone, onForgot,
                                stored (check only)}
                                  set: the title line asks for 4 digits, then the same 4 again; onDone(pin) only when both
                                  match; a mismatch says so (role="alert") and starts again
                                  check: onDone(true) once the 4 digits verify against stored (the family's hash; default
                                  NoosStore.profile().pin); a wrong PIN says how many tries are left; MAX_FAIL wrong tries
                                  pause the keys for PAUSE_MS (noos_pin_fail, so a reload keeps the count and the pause)
                                onForgot (any mode): adds the «Ξέχασα το PIN» button, which calls it
                                Digits come from the keypad buttons or a physical keyboard (0 to 9, Backspace) while the pad
                                is on the page and the focus is not in a text field. The digits live in this closure only:
                                never stored, logged or put in an attribute.
   NoosPin.paused()             ms left of the pause of the check mode (noos_pin_fail, record 5.3), 0 when none; read only
   NoosPin.clearFails()         removes noos_pin_fail (the hub calls it after the account password of «Ξέχασα το PIN»)
   NoosPin.PIN_RE, ITER, FAIL_KEY, MAX_FAIL, PAUSE_MS

   The markup uses classes of engine/pin.css only, and icons of the sprite (Icons.svg). */
(function () {
  'use strict';

  const G = typeof window !== 'undefined' ? window : globalThis;
  const ITER = 100000;
  const LEN = 4;
  const PIN_RE = /^pbkdf2-sha256\$([0-9]{4,7})\$([A-Za-z0-9+/]{22}==)\$([A-Za-z0-9+/]{43}=)$/;   // AD18, = families.pin check
  const DIGITS_RE = /^[0-9]{4}$/;
  const FAIL_KEY = 'noos_pin_fail';
  const NEXT_MS = 150;   // the fourth dot shows filled this long before the pad moves on (0 with reduced motion)

  const MAX_FAIL = 5;          // wrong tries before the pause (record 3.12)
  const PAUSE_MS = 60000;      // the pause
  const TICK_MS = 1000;        // the visible countdown of the pause
  const TXT = {
    first: 'Διάλεξε 4 ψηφία.',
    again: 'Γράψε ξανά τα ίδια 4 ψηφία.',
    mismatch: 'Τα δύο PIN δεν ήταν ίδια. Διάλεξε πάλι 4 ψηφία.',
    count: n => n + ' από ' + LEN + ' ψηφία',
    del: 'Σβήσε',
    keys: 'Πληκτρολόγιο PIN',
    forgot: 'Ξέχασα το PIN (θα ζητηθεί ο κωδικός του λογαριασμού)',
    // check mode (W8)
    check: 'Τα 4 ψηφία που όρισες στη ρύθμιση.',
    wrong: n => 'Λάθος PIN. ' + (n === 1 ? 'Μένει 1 προσπάθεια πριν από μια παύση 1 λεπτού.' : 'Μένουν ' + n + ' προσπάθειες.'),
    paused: 'Πολλές λάθος προσπάθειες. Το πληκτρολόγιο ξανανοίγει σε 1 λεπτό.',
    wait: s => 'Ξανά σε ' + s + (s === 1 ? ' δευτερόλεπτο' : ' δευτερόλεπτα') + '.',
  };

  // ---- hashing (AD18) ----
  function subtle() { try { return G.crypto && G.crypto.subtle ? G.crypto.subtle : null; } catch (e) { return null; } }
  function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return G.btoa(s); }
  function unb64(s) { const b = G.atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  async function derive(pin, salt, iter) {
    const s = subtle();
    const key = await s.importKey('raw', new TextEncoder().encode(pin), { name: 'PBKDF2' }, false, ['deriveBits']);
    return new Uint8Array(await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
  }
  async function hash(pin) {
    if (typeof pin !== 'string' || !DIGITS_RE.test(pin) || !subtle()) return null;
    try {
      const salt = new Uint8Array(16);
      G.crypto.getRandomValues(salt);
      return 'pbkdf2-sha256$' + ITER + '$' + b64(salt) + '$' + b64(await derive(pin, salt, ITER));
    } catch (e) { return null; }
  }
  async function verify(pin, stored) {
    const m = typeof stored === 'string' ? PIN_RE.exec(stored) : null;
    if (!m || typeof pin !== 'string' || !DIGITS_RE.test(pin) || !subtle()) return false;
    try {
      const got = b64(await derive(pin, unb64(m[2]), +m[1]));
      let diff = got.length ^ m[3].length;
      for (let i = 0; i < got.length && i < m[3].length; i++) diff |= got.charCodeAt(i) ^ m[3].charCodeAt(i);
      return diff === 0;
    } catch (e) { return false; }
  }

  // ---- the check mode's failures and pause (noos_pin_fail, record 5.3: {n, until}) ----
  // n: wrong tries since the last right PIN or the last pause; until: the end of the pause (epoch ms), 0 when none. Both
  // live on the device, so a reload neither forgets a try nor ends a pause.
  function readFail() {
    try {
      const o = JSON.parse(G.localStorage.getItem(FAIL_KEY));
      return { n: o && Number.isInteger(o.n) && o.n > 0 ? o.n : 0, until: o && typeof o.until === 'number' ? o.until : 0 };
    } catch (e) { return { n: 0, until: 0 }; }
  }
  function writeFail(o) { try { G.localStorage.setItem(FAIL_KEY, JSON.stringify(o)); } catch (e) { /* blocked storage: this page counts in memory only */ } }
  function paused() {
    const left = readFail().until - Date.now();
    return left > 0 ? left : 0;
  }
  // One more wrong try; the fifth starts the pause (and the count starts again after it). Returns {n, until}.
  function addFail() {
    const f = readFail(), n = f.n + 1;
    const o = n >= MAX_FAIL ? { n: 0, until: Date.now() + PAUSE_MS } : { n, until: 0 };
    writeFail(o);
    return o;
  }
  // A right PIN, or the account password of «Ξέχασα το PIN» (record 3.13): no count, no pause.
  function clearFails() { try { G.localStorage.removeItem(FAIL_KEY); } catch (e) { /* nothing stored */ } }

  // ---- the keypad (mockup 06) ----
  function reduced() { try { return !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function icon(name, size) { return G.Icons && typeof G.Icons.svg === 'function' ? G.Icons.svg(name, { size }) : ''; }
  function el(doc, tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Draws the shared parts and returns the controls a mode drives: the prompt line, the dots, the error line, the
  // digits typed so far (in this closure) and a lock that stops input while a mode works.
  function keypad(host, opts, onFull) {
    const doc = host.ownerDocument || G.document;
    let digits = '', locked = false, live = true, off = false;
    host.textContent = '';
    const root = el(doc, 'div', 'pin');
    const badge = el(doc, 'div', 'pin-badge');
    badge.innerHTML = icon('lock', 32);
    const prompt = el(doc, 'p', 'pin-prompt');
    prompt.setAttribute('aria-live', 'polite');
    const dots = el(doc, 'div', 'pin-dots');
    dots.setAttribute('aria-hidden', 'true');
    const dotEls = [];
    for (let i = 0; i < LEN; i++) { const d = el(doc, 'span', 'pin-dot'); dotEls.push(d); dots.appendChild(d); }
    const count = el(doc, 'p', 'pin-sr');
    count.setAttribute('aria-live', 'polite');
    const err = el(doc, 'p', 'pin-err');
    err.setAttribute('role', 'alert');
    const wait = el(doc, 'p', 'pin-wait');   // the pause's countdown: shown, not read out each second (the alert says it once)
    wait.setAttribute('aria-hidden', 'true');
    const grid = el(doc, 'div', 'pin-keys');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', TXT.keys);
    const offs = [], keyEls = [];
    const on = (e, type, f) => { e.addEventListener(type, f); offs.push(() => e.removeEventListener(type, f)); };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].forEach(k => {
      if (!k) { grid.appendChild(el(doc, 'span', 'pin-gap')); return; }
      const b = el(doc, 'button', 'pin-key');
      b.type = 'button';
      if (k === 'del') { b.setAttribute('aria-label', TXT.del); b.className = 'pin-key pin-del'; b.innerHTML = icon('backspace', 28); on(b, 'click', () => press('del')); }
      else { b.textContent = k; on(b, 'click', () => press(k)); }
      keyEls.push(b);
      grid.appendChild(b);
    });
    // a physical keyboard: digits and Backspace, unless the focus is in a text field or a modifier is held
    on(doc, 'keydown', ev => {
      if (!live || !ev || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target, tag = t && t.tagName ? String(t.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      const k = ev.key;
      if (typeof k === 'string' && /^[0-9]$/.test(k)) { if (ev.preventDefault) ev.preventDefault(); press(k); }
      else if (k === 'Backspace') { if (ev.preventDefault) ev.preventDefault(); press('del'); }
    });
    root.appendChild(badge); root.appendChild(prompt); root.appendChild(dots); root.appendChild(count); root.appendChild(err); root.appendChild(wait); root.appendChild(grid);
    if (typeof opts.onForgot === 'function') {
      const f = el(doc, 'button', 'pin-forgot', TXT.forgot);
      f.type = 'button';
      on(f, 'click', () => { if (live) opts.onForgot(); });
      root.appendChild(f);
    }
    host.appendChild(root);

    function draw() {
      dotEls.forEach((d, i) => { d.className = i < digits.length ? 'pin-dot pin-on' : 'pin-dot'; });
      count.textContent = digits.length ? TXT.count(digits.length) : '';
    }
    function press(k) {
      if (!live || locked || off) return;
      if (k === 'del') { digits = digits.slice(0, -1); draw(); return; }
      if (digits.length >= LEN) return;
      digits += k;
      if (digits.length === 1) err.textContent = '';
      draw();
      if (digits.length === LEN) {
        const pin = digits;
        locked = true;
        setTimeout(() => { if (!live) return; digits = ''; draw(); locked = false; onFull(pin); }, reduced() ? 0 : NEXT_MS);
      }
    }
    draw();
    return {
      prompt: t => { prompt.textContent = t; },
      error: t => { err.textContent = t || ''; },
      lock: v => { locked = !!v; },
      // the pause: every key answers nothing and says so (aria-disabled keeps it focusable, so the focus is never lost)
      off: v => {
        off = !!v;
        if (off) { digits = ''; draw(); }
        root.className = off ? 'pin pin-paused' : 'pin';
        keyEls.forEach(b => { if (off) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); });
      },
      wait: t => { wait.textContent = t || ''; },
      live: () => live,
      destroy: () => { live = false; digits = ''; offs.forEach(f => f()); if (root.parentNode) root.parentNode.removeChild(root); },
    };
  }

  // check: the parent area's gate (record 3.12). The PIN typed is checked on the device against opts.stored (the family's
  // hash, noos_profile.pin; NoosStore's profile when not given); nothing goes to a server. A right PIN clears the failures
  // and calls onDone(true) once; a wrong one counts in noos_pin_fail and says how many tries are left; the fifth pauses the
  // keypad for PAUSE_MS, also after a reload, with a visible countdown. «Ξέχασα το PIN» (onForgot) stays usable in a pause.
  function checkMode(host, opts) {
    const stored = typeof opts.stored === 'string' ? opts.stored
      : (G.NoosStore && typeof G.NoosStore.profile === 'function' && G.NoosStore.profile() ? G.NoosStore.profile().pin : null);
    let timer = null;
    const stop = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
    const k = keypad(host, opts, pin => {
      if (paused()) { pause(); return; }
      k.lock(true);
      verify(pin, stored).then(ok => {
        if (!k.live()) return;
        if (ok) { clearFails(); if (typeof opts.onDone === 'function') opts.onDone(true); return; }
        const f = addFail();
        if (f.until) { pause(); k.lock(false); return; }
        k.error(TXT.wrong(MAX_FAIL - f.n));
        k.lock(false);
      });
    });
    // the pause: keys off, the alert once, the countdown each second until paused() is 0, then the keys back
    function pause() {
      stop();
      k.off(true);
      k.error(TXT.paused);
      const tick = () => {
        timer = null;
        if (!k.live()) return;
        const left = paused();
        if (!left) { k.off(false); k.error(''); k.wait(''); return; }
        k.wait(TXT.wait(Math.ceil(left / TICK_MS)));
        timer = setTimeout(tick, Math.min(TICK_MS, left));
      };
      tick();
    }
    k.prompt(opts.title || TXT.check);
    if (paused()) pause();
    return { destroy: () => { stop(); k.destroy(); } };
  }

  // set: two entries that must match (record 3.11; the set-PIN step of accept.html, «Άλλαξε PIN» of W8)
  function setMode(host, opts) {
    let first = null;
    const k = keypad(host, opts, pin => {
      if (first === null) { first = pin; k.prompt(TXT.again); return; }
      const ok = pin === first;
      first = null;
      if (!ok) { k.prompt(opts.title || TXT.first); k.error(TXT.mismatch); return; }
      k.lock(true);
      if (typeof opts.onDone === 'function') opts.onDone(pin);
    });
    k.prompt(opts.title || TXT.first);
    return { destroy: () => { first = null; k.destroy(); } };
  }

  const MODES = { set: setMode, check: checkMode };

  function pad(host, opts) {
    const o = opts || {};
    const m = Object.prototype.hasOwnProperty.call(MODES, o.mode) ? MODES[o.mode] : null;
    if (!m || !host) return null;
    return m(host, o);
  }

  const NoosPin = { hash, verify, pad, paused, clearFails, PIN_RE, ITER, FAIL_KEY, MAX_FAIL, PAUSE_MS, TXT };
  G.NoosPin = NoosPin;
  if (typeof module !== 'undefined' && module.exports) module.exports = NoosPin;
})();
