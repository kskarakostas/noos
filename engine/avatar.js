/* The one avatar component (round 4 brief, section 12; architecture record, section 11, interface I4). Every place an
   avatar shows (the top bar chip and its menu, «Ποιος παίζει;», the setup steps, the parent area, the admin table) and
   the picker draw it through this file, styled by engine/avatar.css. The catalog is window.NOOS_AVATARS, generated into
   engine/avatars.js by tools/prepare_avatars.py; load engine/avatars.js before this file.

   Avatar.list()            every catalog entry, in order: {key, name, pic, unlock}
   Avatar.pickable()        the entries the picker offers: unlocked and with a picture; while no entry has a picture
                            (the art is not made yet) every unlocked entry, drawn as a placeholder (binding addition A14)
   Avatar.get(key)          the entry; an unknown or missing key gives the first entry (brief 12)
   Avatar.html(key, opts)   escaped markup: the picture in a round frame with the 2 px ink outline, or, without a
                            picture, the placeholder: the first letter of opts.name on a --cover disc
                              opts.size   a size name of SIZES (xs 36, sm 40, md 48, pick 68, lg 112; the --av-* tokens)
                                          or a number of px, 32 to 160 (default md)
                              opts.name   the child's name (free text, escaped); without it the entry's Greek name
                              opts.label  the accessible name (role="img"); without it the avatar is aria-hidden, for a
                                          button or row that names the child itself
                              opts.cls    extra classes
   Avatar.picker(host, {value, name, label, onChange})
                            replaces the content of host with a role="radiogroup" of pickable() entries, each a real
                            <button role="radio"> named by its Greek name; arrows, Home and End move and choose, Space and
                            Enter choose, one Tab stop. onChange(key) after each change made by the user. Returns
                            {value(), destroy()}; value() is the given value when it is a catalog key, else the first
                            pickable key, never null (A14). name is accepted for I4 and not used: a placeholder option
                            shows its hero's initial, since the child's initial would make every option the same.
   Avatar.unlocked(entry)   true for the rule {"type": "always"}; any other type counts as locked in round 4
   Avatar.SIZES             the size names and their px

   Pictures: engine/avatars/<key>.webp next to this script, with the ?v= of this script's own URL (the build version,
   tools/build_secure.py) when it has one. A picture that fails to load falls back to the placeholder. */
(function (root) {
  'use strict';
  var SIZES = { xs: 36, sm: 40, md: 48, pick: 68, lg: 112 };
  var MIN = 32, MAX = 160;
  var FALLBACK = { key: '', name: '', pic: false, unlock: { type: 'always' } };
  var doc0 = root.document;
  var me = doc0 && doc0.currentScript && doc0.currentScript.src || '';
  var BASE = me ? me.replace(/[?#].*$/, '').replace(/[^\/]*$/, '') : 'engine/';
  var VER = (/[?&]v=([\w.-]+)/.exec(me) || [])[1] || '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function catalog() { var c = root.NOOS_AVATARS; return c && Array.isArray(c.list) ? c.list : []; }
  function list() { return catalog().slice(); }
  function find(key) {
    var l = catalog();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].key === key) return l[i];
    return null;
  }
  function get(key) { return find(key) || catalog()[0] || FALLBACK; }
  function unlocked(e) { return !!(e && e.unlock && e.unlock.type === 'always'); }
  function hasArt() { return catalog().some(function (e) { return e && e.pic === true; }); }
  function pickable() {
    var art = hasArt();
    return catalog().filter(function (e) { return unlocked(e) && (!art || e.pic === true); });
  }
  function initial(s) {
    var t = String(s == null ? '' : s).trim();
    return t ? Array.from(t)[0].toUpperCase() : '';
  }
  function size(v) {
    if (typeof v === 'string' && Object.prototype.hasOwnProperty.call(SIZES, v)) return 'var(--av-' + v + ')';
    var n = Math.round(+v);
    return n > 0 ? Math.min(MAX, Math.max(MIN, n)) + 'px' : 'var(--av-md)';
  }
  function picUrl(key) { return BASE + 'avatars/' + key + '.webp' + (VER ? '?v=' + VER : ''); }

  function html(key, opts) {
    var o = opts || {}, e = get(key);
    var letter = initial(o.name) || initial(e.name) || '?';
    var a11y = o.label ? ' role="img" aria-label="' + esc(o.label) + '"' : ' aria-hidden="true"';
    var pic = e.pic === true && e.key
      ? '<img class="av-img" src="' + esc(picUrl(e.key)) + '" alt="" decoding="async" draggable="false">' : '';
    return '<span class="av' + (pic ? '' : ' av-ph') + (o.cls ? ' ' + esc(o.cls) : '') + '" data-av="' + esc(e.key)
      + '" style="--av:' + size(o.size) + '"' + a11y + '><span class="av-ini" aria-hidden="true">' + esc(letter)
      + '</span>' + pic + '</span>';
  }

  function picker(host, opts) {
    var o = opts || {}, doc = host.ownerDocument || root.document;
    var items = pickable();
    var current = find(o.value) ? o.value : (items[0] || catalog()[0] || FALLBACK).key;
    var placeholder = !hasArt();
    var group = doc.createElement('div'), now = null, buttons = [], live = true;
    host.textContent = '';
    if (!items.length) {   // nothing to offer: the avatar the child has, no choice
      group.className = 'av-pick av-pick-none';
      group.innerHTML = html(current, { size: 'pick', name: o.name });
      host.appendChild(group);
      return { value: function () { return current; }, destroy: function () { if (group.parentNode) group.parentNode.removeChild(group); } };
    }
    group.className = 'av-pick' + (placeholder ? ' av-pick-ph' : '');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', o.label || 'Ήρωας');
    function sync() {
      var at = -1;
      buttons.forEach(function (b, i) {
        var on = b.getAttribute('data-av') === current;
        if (on) at = i;
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.setAttribute('tabindex', '-1');
      });
      buttons[at < 0 ? 0 : at].setAttribute('tabindex', '0');
      if (now) now.textContent = 'Ήρωας: ' + get(current).name;
    }
    function choose(i) {
      var key = buttons[i].getAttribute('data-av');
      if (!live || key === current) return;
      current = key;
      sync();
      if (typeof o.onChange === 'function') o.onChange(key);
    }
    function onKey(ev) {
      var i = buttons.indexOf(ev.target), n = buttons.length, j = null, k = ev.key;
      if (i < 0) return;
      if (k === 'ArrowRight' || k === 'ArrowDown') j = (i + 1) % n;
      else if (k === 'ArrowLeft' || k === 'ArrowUp') j = (i - 1 + n) % n;
      else if (k === 'Home') j = 0;
      else if (k === 'End') j = n - 1;
      if (j === null) return;
      if (ev.preventDefault) ev.preventDefault();
      choose(j);
      buttons[j].focus();
    }
    var clicks = items.map(function (e, i) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'av-opt';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', e.name);
      b.setAttribute('data-av', e.key);
      b.innerHTML = html(e.key, { size: 'pick', name: e.name });
      var f = function () { choose(i); };
      b.addEventListener('click', f);
      buttons.push(b);
      group.appendChild(b);
      return f;
    });
    group.addEventListener('keydown', onKey);
    host.appendChild(group);
    if (placeholder) {   // the options are letters until the art exists: say which hero is chosen in words too
      now = doc.createElement('p');
      now.className = 'av-pick-now';
      now.setAttribute('aria-hidden', 'true');
      host.appendChild(now);
    }
    sync();
    return {
      value: function () { return current; },
      destroy: function () {
        live = false;
        group.removeEventListener('keydown', onKey);
        buttons.forEach(function (b, i) { b.removeEventListener('click', clicks[i]); });
        [group, now].forEach(function (el) { if (el && el.parentNode) el.parentNode.removeChild(el); });
      }
    };
  }

  // a picture that does not load (a missing file, offline) shows the placeholder instead
  if (doc0 && doc0.addEventListener) doc0.addEventListener('error', function (ev) {
    var t = ev.target, f = t && t.parentNode;
    if (t && t.classList && t.classList.contains('av-img') && f) { f.classList.add('av-ph'); f.removeChild(t); }
  }, true);

  var api = { list: list, pickable: pickable, get: get, html: html, picker: picker, unlocked: unlocked, SIZES: SIZES };
  root.Avatar = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
