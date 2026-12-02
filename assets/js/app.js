/* FOL Maintenance — app core: state, router, header, login, module choice page, shared helpers. */
(function () {
  'use strict';
  var CFG = window.FOL_CONFIG || {};
  var SESSION_KEY = 'fol-session'; // { login, name } — the name comes from the sheet's Users tab

  var FOL = window.FOL = {
    state: { user: '', login: '', cfg: null, conn: { status: 'unknown', info: null, error: null } },
    cache: {},
    routes: [],
    version: CFG.version || '1.0.0'
  };

  /* ---------------- helpers ---------------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  FOL.esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); };
  FOL.$ = function (sel, root) { return (root || document).querySelector(sel); };
  FOL.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  FOL.main = function () { return document.getElementById('main'); };
  FOL.norm = function (s) { return String(s || '').toLowerCase().replace(/[\s\-_.\/]+/g, ''); };
  FOL.plural = function (n, w, ws) { return n + ' ' + (n === 1 ? w : (ws || w + 's')); };

  FOL.fmtDT = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  FOL.fmtD = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  FOL.localInputValue = function (d) {
    d = d || new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  FOL.periodLabel = function (k) {
    if (!k) return '';
    var m = /^(\d{4})-(\d{2})$/.exec(k);
    if (m) return new Date(+m[1], +m[2] - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    var w = /^(\d{4})-W(\d{2})$/.exec(k);
    if (w) return 'Week ' + (+w[2]) + ', ' + w[1];
    return k;
  };

  var ICONS = {
    home: '<path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2"/><circle cx="12" cy="12" r="7.2"/>',
    logout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
    wafer: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3.5v3M12 17.5v3"/>',
    box: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15"/>',
    arrow: '<path d="M5 12h13M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H6M11 6l-6 6 6 6"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'
  };
  FOL.icon = function (name) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };

  FOL.toast = function (msg, kind, action) {
    var box = document.getElementById('toasts');
    var t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
    t.innerHTML = '<span></span>' + (action ? '<button type="button"></button>' : '') + '<button type="button" aria-label="Dismiss">✕</button>';
    t.querySelector('span').textContent = msg;
    var btns = t.querySelectorAll('button');
    if (action) { btns[0].textContent = action.label; btns[0].onclick = function () { t.remove(); action.run(); }; }
    btns[btns.length - 1].onclick = function () { t.remove(); };
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'bad' ? 9000 : 4500);
  };

  // Modal dialog. fields: [{name,label,help,required,multiline}] → resolves with values, or null when cancelled.
  FOL.dialog = function (opts) {
    var d = document.getElementById('dialog');
    var fields = opts.fields || [];
    d.innerHTML = '<form method="dialog" class="dlg" novalidate><h2 id="dlg-title"></h2><div class="dlg-body"></div><p class="err-text dlg-err" role="alert" hidden></p>' +
      fields.map(function (f, i) {
        return '<div class="field"><label for="dlg-f' + i + '">' + FOL.esc(f.label) + (f.required ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
          (f.multiline ? '<textarea id="dlg-f' + i + '" name="' + f.name + '" maxlength="' + (f.max || 200) + '"></textarea>' : '<input type="text" id="dlg-f' + i + '" name="' + f.name + '" maxlength="' + (f.max || 200) + '">') +
          (f.help ? '<span class="help">' + FOL.esc(f.help) + '</span>' : '') + '<span class="err-text" hidden></span></div>';
      }).join('') +
      '<div class="row"><button type="button" class="btn" value="cancel">Cancel</button><button type="submit" class="btn ' + (opts.danger ? 'danger' : 'primary') + '" value="ok"></button></div></form>';
    d.classList.remove('as-sheet');
    d.onclick = null;
    d.querySelector('h2').textContent = opts.title;
    if (opts.html) d.querySelector('.dlg-body').innerHTML = opts.html;
    else if (opts.text) { var p = document.createElement('p'); p.textContent = opts.text; d.querySelector('.dlg-body').appendChild(p); }
    d.querySelector('button[type=submit]').textContent = opts.ok || 'OK';
    return new Promise(function (resolve) {
      var form = d.querySelector('form');
      var done = function (val) { if (d.open) d.close(); resolve(val); };
      d.querySelector('button[value=cancel]').onclick = function () { done(null); };
      d.oncancel = function (e) { e.preventDefault(); done(null); };
      form.onsubmit = function (e) {
        e.preventDefault();
        var vals = {}, bad = false;
        fields.forEach(function (f, i) {
          var el = d.querySelector('#dlg-f' + i), err = el.parentNode.querySelector('.err-text');
          vals[f.name] = el.value.trim();
          var miss = f.required && !vals[f.name];
          el.setAttribute('aria-invalid', miss ? 'true' : 'false');
          err.hidden = !miss; err.textContent = miss ? 'This is required.' : '';
          if (miss && !bad) { bad = true; el.focus(); }
        });
        if (!bad && opts.read) Object.assign(vals, opts.read(d));
        if (!bad && opts.validate) {
          var msg = opts.validate(vals);
          var box = d.querySelector('.dlg-err');
          if (box) { box.hidden = !msg; box.textContent = msg || ''; }
          if (msg) return;
        }
        if (!bad) done(vals);
      };
      d.showModal();
      var first = d.querySelector('input,textarea');
      if (first) first.focus();
    });
  };

  // Bottom sheet (phone) / side panel (desktop) on the same <dialog>. opts: {title, html, footer, mount(dialogEl)}
  FOL.sheet = function (opts) {
    var d = document.getElementById('dialog');
    if (d.open) d.close();
    d.classList.add('as-sheet');
    d.innerHTML = '<div class="sheet-in"><div class="sheet-head"><div class="sheet-title">' + (opts.titleHtml || '<h2 id="dlg-title"></h2>') + '</div>' +
      '<button type="button" class="btn small" data-sheet-close aria-label="Close">✕</button></div><div class="sheet-body">' + opts.html + '</div>' +
      (opts.footer ? '<div class="sheet-foot">' + opts.footer + '</div>' : '') + '</div>';
    var h = d.querySelector('#dlg-title'); if (h && opts.title) h.textContent = opts.title;
    var close = function () { if (d.open) d.close(); d.classList.remove('as-sheet'); };
    d.querySelector('[data-sheet-close]').onclick = close;
    d.oncancel = function () { d.classList.remove('as-sheet'); };
    d.onclick = function (e) { if (e.target === d) close(); };
    d.showModal();
    if (opts.mount) opts.mount(d, close);
    return close;
  };
  window.addEventListener('hashchange', function () { var d = document.getElementById('dialog'); if (d && d.open) { d.close(); d.classList.remove('as-sheet'); } });

  FOL.csv = function (headers, rows) {
    var cell = function (v) {
      var s = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop Excel treating text as a formula
      return /[",\r\n]/.test(s) || s !== s.trim() ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '﻿' + [headers].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
  };
  FOL.download = function (filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  FOL.stamp = function () {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  };

  // True while an element is still on screen (async results for a page the user already left are dropped).
  FOL.alive = function (el) { return !!el && document.body.contains(el); };

  FOL.loading = function (msg) { return '<div class="loading" role="status"><div class="spinner"></div>' + FOL.esc(msg || 'Loading…') + '</div>'; };

  // Notice shown when data cannot be loaded. Gives setup steps instead of failing silently.
  FOL.errorPanel = function (err, retryId) {
    var code = err && err.code;
    var html = '<div class="notice ' + (code === 'NOT_CONFIGURED' ? 'info' : 'bad') + '" role="alert">';
    if (code === 'NOT_CONFIGURED') {
      html += '<h3>Not connected to the Google Sheet yet</h3><p>Nothing can be loaded or saved until the backend is set up.</p>' +
        '<ol><li>Set up the Google Sheet and Apps Script (README step 2).</li><li>Deploy it as a web app and copy the URL ending in <code>/exec</code> (step 3).</li>' +
        '<li>Paste the URL into <code>assets/js/config.js</code> as <code>webAppUrl</code> and publish (step 4).</li></ol>' +
        '<div class="row"><a class="btn" href="#/settings">Open Settings › Connection</a>' +
        (CFG.allowDemo !== false ? '<button type="button" class="btn" data-demo-on>Try demo mode (examples, nothing saved)</button>' : '') + '</div>';
    } else {
      html += '<h3>Could not load the data</h3><p>' + FOL.esc(err && err.message || err) + '</p>' +
        (code === 'SETUP' ? '<p>Open the Google Sheet and choose <b>FOL Maintenance › Set up / check tabs</b>, then try again.</p>' : '') +
        '<div class="row">' + (retryId ? '<button type="button" class="btn primary" id="' + retryId + '">' + FOL.icon('refresh') + 'Try again</button>' : '') +
        '<a class="btn" href="#/settings">Check the connection</a></div>';
    }
    return html + '</div>';
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-demo-on]');
    if (!b) return;
    FOLApi.setDemo(true);
    FOL.cache = {};
    FOL.toast('Demo mode is on. Examples only — nothing is saved to Google Sheets.', 'ok');
    FOL.route();
  });

  // Choice buttons (radio/checkbox styled as large buttons).
  FOL.choices = function (name, options, opts) {
    opts = opts || {};
    var type = opts.multi ? 'checkbox' : 'radio';
    return '<div class="choices ' + (opts.wide ? 'wide' : '') + '">' + options.map(function (o) {
      if (typeof o !== 'object') o = { value: String(o), label: String(o) };
      var val = o.value, label = o.label;
      var sel = opts.multi ? (opts.value || []).indexOf(val) >= 0 : opts.value === val;
      return '<label class="choice ' + (o.tone || '') + '"><input type="' + type + '" name="' + name + '" value="' + FOL.esc(val) + '"' + (sel ? ' checked' : '') + '>' +
        '<span><span class="choice-text"><b>' + FOL.esc(label) + '</b>' + (o.sub ? '<small>' + FOL.esc(o.sub) + '</small>' : '') + '</span></span></label>';
    }).join('') + '</div>';
  };

  FOL.errorSummary = function (errors) {
    if (!errors || !errors.length) return '';
    return '<div class="error-summary" role="alert" tabindex="-1"><h2>Please fix ' + (errors.length === 1 ? 'this' : 'these ' + errors.length + ' things') + ' before saving</h2><ul>' +
      errors.map(function (e) { return '<li>' + (e.id ? '<a href="#" data-focus="' + FOL.esc(e.id) + '">' + FOL.esc(e.text) + '</a>' : FOL.esc(e.text)) + '</li>'; }).join('') + '</ul></div>';
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-focus]');
    if (!a) return;
    e.preventDefault();
    var el = document.getElementById(a.getAttribute('data-focus'));
    if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); }
  });

  /* ---------------- session ---------------- */
  function loadSession() {
    try { var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return s && s.login ? s : null; } catch (e) { return null; }
  }
  function saveSession(s) {
    try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    try { localStorage.removeItem('fol-user'); } catch (e) { /* name-only sessions from v1.0/1.1 are not valid any more */ }
  }
  var lastLogin = '';
  function endSession() {
    FOL.state.user = ''; FOL.state.login = '';
    saveSession(null);
    FOL.cache = {};
  }

  FOL.logout = function () {
    var name = FOL.state.user;
    var go = function () {
      endSession();
      location.hash = '#/login';
      FOL.toast('Logged out' + (name ? ' (' + name + ')' : '') + '.');
    };
    if (FOLApi.mode() === 'none') { go(); return; }
    FOLApi.call('logout').catch(function () { /* the user is logged out locally regardless */ }).then(go);
  };

  // Called when the sheet no longer accepts this login (removed from the Users tab or set inactive).
  var loginNotice = '';
  FOL.forceLogout = function (msg) {
    if (!FOL.state.login) return;
    endSession();
    loginNotice = msg;
    if (location.hash === '#/login') FOL.route(); else location.hash = '#/login';
  };

  /* ---------------- chrome (header + banners) ---------------- */
  FOL.setChrome = function (title, opts) {
    opts = opts || {};
    var el = document.getElementById('chrome');
    if (opts.hidden) { el.innerHTML = ''; return; }
    var m = FOLApi.mode();
    el.innerHTML =
      '<header class="appbar"><div class="appbar-in">' +
      (opts.noHome ? '' : '<a class="bar-btn" href="#/home" aria-label="Home: module choice">' + FOL.icon('home') + '<span class="lbl">Home</span></a>') +
      '<div class="brand"><b>' + FOL.esc((FOL.state.cfg && FOL.state.cfg.appName) || CFG.appName || 'FOL Maintenance') + '</b><span>' + FOL.esc(title || CFG.subtitle || '') + '</span></div>' +
      '<a class="bar-btn" href="#/settings" aria-label="Settings">' + FOL.icon('settings') + '<span class="lbl">Settings</span></a>' +
      '<button type="button" class="bar-btn" id="bar-logout" aria-label="Log out ' + FOL.esc(FOL.state.user) + '" title="Log out or change user">' + FOL.icon('logout') + '<span class="lbl user-chip">' + FOL.esc(FOL.state.user) + ' · Log out</span></button>' +
      '</div></header>' +
      (m === 'demo' ? '<div class="banner demo" role="note"><div class="banner-in"><b>Demo mode</b><span>Examples only. Nothing is saved to Google Sheets, and the demo resets when you reload.</span><button type="button" class="btn small" id="demo-off">Leave demo mode</button></div></div>' : '') +
      (m === 'none' ? '<div class="banner offline" role="note"><div class="banner-in"><b>Not connected</b><span>No Google Sheet is set up yet, so nothing can be saved.</span><a class="btn small" href="#/settings">Setup steps</a></div></div>' : '');
    document.getElementById('bar-logout').onclick = FOL.logout;
    var off = document.getElementById('demo-off');
    if (off) off.onclick = function () { FOLApi.setDemo(false); FOL.cache = {}; FOL.toast('Demo mode is off.'); FOL.route(); };
    document.title = (title ? title + ' · ' : '') + (CFG.appName || 'FOL Maintenance');
  };

  /* ---------------- router ---------------- */
  FOL.addRoute = function (re, view) { FOL.routes.push({ re: re, view: view }); };

  FOL.route = function () {
    var hash = location.hash || '#/home';
    if (!FOL.state.user && hash !== '#/login') { location.replace('#/login'); return; }
    if (FOL.state.user && hash === '#/login') { location.replace('#/home'); return; }
    for (var i = 0; i < FOL.routes.length; i++) {
      var m = FOL.routes[i].re.exec(hash);
      if (m) {
        window.scrollTo(0, 0);
        FOL.routes[i].view.apply(null, m.slice(1).map(function (v) { return v === undefined ? undefined : decodeURIComponent(v); }));
        var main = FOL.main(), ae = document.activeElement;
        if (!(ae && ae !== main && main.contains(ae))) {
          var h1 = FOL.$('main h1');
          if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
        }
        return;
      }
    }
    location.replace('#/home');
  };

  /* ---------------- login ---------------- */
  FOL.addRoute(/^#\/login$/, function () {
    FOL.setChrome('', { hidden: true });
    var m = FOLApi.mode();
    FOL.main().innerHTML =
      '<div class="login-wrap"><div class="login-card">' +
      '<div class="mark">' + FOL.icon('wrench') + '</div>' +
      '<h1>' + FOL.esc(CFG.appName || 'FOL Maintenance') + '</h1>' +
      '<div class="ver">' + FOL.esc(CFG.subtitle || '') + ' · Version ' + FOL.esc(FOL.version) + '</div>' +
      '<form id="login-form" novalidate>' +
      '<div class="field"><label for="login-name">Staff no. or username <span class="req" aria-hidden="true">*</span></label>' +
      '<input type="text" id="login-name" name="login" autocomplete="username" autocapitalize="characters" spellcheck="false" maxlength="40" required aria-describedby="login-help login-err">' +
      '<span class="help" id="login-help">Only people listed in the Users tab of the Google Sheet can log in. Ask the app owner to add you. Your name from that list is saved with every check and change.</span>' +
      '<span class="err-text" id="login-err" role="alert" hidden></span></div>' +
      '<button type="submit" class="btn primary block" id="login-go">Continue ' + FOL.icon('arrow') + '</button>' +
      '</form>' +
      (m === 'none' ? '<p class="small muted" style="margin-top:16px">This copy of the app is not connected to a Google Sheet yet. You can still look around; Settings shows the setup steps.</p>' : '') +
      (m === 'demo' ? '<p class="small muted" style="margin-top:16px">Demo mode is on: examples only, nothing is saved. Log in with <b>DEMO</b>.</p>' : '') +
      '</div></div>';
    var form = FOL.$('#login-form'), input = FOL.$('#login-name'), err = FOL.$('#login-err'), go = FOL.$('#login-go');
    if (lastLogin) input.value = lastLogin;
    input.focus();
    var showErr = function (msg) {
      err.hidden = !msg; err.textContent = msg || '';
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
      if (msg) input.focus();
    };
    if (loginNotice) { showErr(loginNotice); loginNotice = ''; }
    form.onsubmit = function (e) {
      e.preventDefault();
      var login = input.value.replace(/\s+/g, ' ').trim();
      if (!login) { showErr('Enter your staff no. or username to continue.'); return; }
      if (login.length > 40 || /[<>"]/.test(login)) { showErr('That staff no. or username is not valid.'); return; }
      showErr('');
      lastLogin = login;
      var finish = function (name) {
        FOL.state.user = name; FOL.state.login = login;
        saveSession({ login: login, name: name });
        location.hash = '#/home';
      };
      if (FOLApi.mode() === 'none') { finish(login); return; } // nothing can be loaded or saved without the sheet anyway
      go.disabled = true; go.textContent = 'Checking…';
      FOL.state.login = login;
      FOLApi.call('login').then(function (r) {
        if (r.config) FOL.state.cfg = r.config;
        FOL.state.conn = { status: 'ok', info: null, error: null };
        finish(r.user || login);
      }, function (er) {
        FOL.state.login = '';
        go.disabled = false; go.innerHTML = 'Continue ' + FOL.icon('arrow');
        if (er.code === 'NOT_REGISTERED' || er.code === 'NO_LOGIN' || er.code === 'LOGIN_LIMIT') { showErr(er.message); return; }
        FOL.state.conn = { status: 'error', info: null, error: er };
        showErr('Could not check your login with the Google Sheet: ' + er.message);
      });
    };
  });

  /* ---------------- module choice page ---------------- */
  FOL.addRoute(/^#\/home$/, function () {
    FOL.setChrome('Choose a module', { noHome: true });
    var hour = new Date().getHours();
    var greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    FOL.main().innerHTML =
      '<div class="page-head"><div><h1>' + greet + ', ' + FOL.esc(FOL.state.user) + '</h1>' +
      '<p>' + FOL.esc(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + '</p></div></div>' +
      '<nav class="hub" aria-label="Modules">' +
      '<a class="module-card" href="#/wafer/check"><div class="icon">' + FOL.icon('wafer') + '</div><h2>Wafer Adapter Inventory Checking</h2>' +
      '<span class="go">Open ' + FOL.icon('arrow') + '</span></a>' +
      '<a class="module-card" href="#/spares"><div class="icon">' + FOL.icon('box') + '</div><h2>SMT Compactor Spare Parts Listing</h2>' +
      '<span class="go">Open ' + FOL.icon('arrow') + '</span></a>' +
      '<div class="module-card disabled" aria-disabled="true" role="group" aria-label="PM Checklist, under construction, not available yet"><div class="icon">' + FOL.icon('clipboard') + '</div>' +
      '<h2>PM Checklist <span class="chip warn">Under construction</span></h2>' +
      '<span class="go">Not available yet</span></div>' +
      '</nav>';
  });

  FOL.addRoute(/^#\/pm/, function () { location.replace('#/home'); });

  /* ---------------- boot ---------------- */
  document.addEventListener('DOMContentLoaded', function () {
    var s = loadSession();
    if (s) { FOL.state.user = s.name || s.login; FOL.state.login = s.login; lastLogin = s.login; }
    try { localStorage.removeItem('fol-user'); } catch (e) { /* ignore */ }
    window.addEventListener('hashchange', FOL.route);
    FOL.route();
  });
})();
