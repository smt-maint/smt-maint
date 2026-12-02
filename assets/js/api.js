/* FOL Maintenance — connection to the Google Sheet backend (Apps Script web app).
 * Modes:
 *   remote — FOL_CONFIG.webAppUrl is set: every call is a POST to the web app.
 *   demo   — the user chose demo mode: the real Code.gs runs in this browser on example data.
 *   none   — no URL yet: calls fail with setup guidance.
 */
(function () {
  'use strict';
  var CFG = window.FOL_CONFIG || {};
  var DEMO_KEY = 'fol-demo';
  var FAIL_KEY = 'fol-local-failures';
  var demo = null;
  var demoMem = window.__FOL_FORCE_DEMO__ ? true : null; // used when browser storage is blocked

  function ApiError(code, message, data) {
    this.name = 'ApiError';
    this.code = code;
    this.message = message;
    this.data = data || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  function urlLooksRight(u) { return /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(u); }

  function mode() {
    var demoOn = demoMem;
    if (demoOn === null) { try { demoOn = sessionStorage.getItem(DEMO_KEY) === '1'; } catch (e) { demoOn = false; } }
    if (demoOn && CFG.allowDemo !== false) return 'demo';
    return (CFG.webAppUrl || '').trim() ? 'remote' : 'none';
  }

  function setDemo(on) {
    demoMem = !!on;
    try { if (on) sessionStorage.setItem(DEMO_KEY, '1'); else sessionStorage.removeItem(DEMO_KEY); } catch (e) { /* ignore */ }
    if (!on) demo = null;
  }

  function loadDemo() {
    if (demo) return demo;
    demo = (window.__FOL_CODE_GS__ ? Promise.resolve(window.__FOL_CODE_GS__)
      : fetch('apps-script/Code.gs', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })).then(function (src) {
      var env = window.FOLMock.createEnvironment({ name: 'Demo data (not a real sheet)' });
      var backend = window.FOLMock.loadBackend(src, env);
      backend.setupSheets_();
      // Demo access list: DEMO, plus whoever is already logged in when demo mode is switched on.
      var users = env.spreadsheet.getSheetByName('Users');
      users.data.push(['DEMO', 'Demo user', true, 'Demo mode only']);
      if (window.FOL && FOL.state.login && FOL.state.login.toUpperCase() !== 'DEMO') users.data.push([FOL.state.login, FOL.state.user || FOL.state.login, true, 'Demo mode only']);
      var sh = env.spreadsheet.getSheetByName('SpareParts');
      var head = sh.data[0];
      (window.FOL_SCHEMA.demoParts || []).forEach(function (p, i) {
        var loc = p.rack + p.level + (p.box ? '-' + p.box : '') + (p.comp ? ' (' + p.comp + ')' : '');
        var row = { 'ID': 'P' + ('000' + (i + 1)).slice(-4), 'Location': loc, 'Rack': p.rack, 'Level': p.level, 'Box': p.box,
          'Compartment': p.comp, 'MC Model': p.model, 'Description': p.desc, 'Part No': p.pn, 'Qty': p.qty, 'Unit': p.unit,
          'Reorder At': p.min, 'Availability': p.status, 'Remarks': 'Example row for demo mode', 'Active': true, 'Source': 'Demo example' };
        sh.data.push(head.map(function (h) { return row[h] === undefined ? '' : row[h]; }));
      });
      return backend;
    }).catch(function (err) {
      demo = null;
      throw new ApiError('DEMO_UNAVAILABLE', 'Demo mode could not start (' + err.message + '). Open the app from its web address, not as a file.');
    });
    return demo;
  }

  function recordLocalFailure(entry) {
    try {
      var list = JSON.parse(localStorage.getItem(FAIL_KEY) || '[]');
      list.unshift(entry);
      localStorage.setItem(FAIL_KEY, JSON.stringify(list.slice(0, 200)));
    } catch (e) { /* storage full or blocked */ }
  }
  function localFailures() {
    try { return JSON.parse(localStorage.getItem(FAIL_KEY) || '[]'); } catch (e) { return []; }
  }
  function clearLocalFailures() { try { localStorage.removeItem(FAIL_KEY); } catch (e) { /* ignore */ } }

  var MODULE_OF = { 'login': 'App', 'logout': 'App', 'wa.check': 'Wafer Adapter', 'wa.addAdapters': 'Wafer Adapter', 'wa.setActive': 'Wafer Adapter', 'sp.save': 'Spare Parts', 'sp.setActive': 'Spare Parts' };

  function remoteCall(body) {
    var url = (CFG.webAppUrl || '').trim();
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, (CFG.requestTimeoutSeconds || 30) * 1000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) {
          throw new ApiError('NOT_JSON', 'The Google web app answered with a web page instead of data (HTTP ' + res.status + '). ' +
            'Usually the deployment\'s "Who has access" is not "Anyone", or the URL is not the one ending in /exec.');
        }
        return data;
      });
    }, function (err) {
      if (err && err.name === 'AbortError') throw new ApiError('TIMEOUT', 'The Google Sheet did not answer within ' + (CFG.requestTimeoutSeconds || 30) + ' seconds. Check the network and try again.');
      throw new ApiError('NETWORK', 'Could not reach the Google Sheet backend. Check the Wi-Fi or network. If it keeps failing, check the web app URL in Settings › Connection.');
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /**
   * call('wa.list', {period:'2026-11'}) → Promise of the result object (ok:true).
   * Rejects with ApiError {code, message, data} for any failure, including ok:false answers.
   */
  function call(action, payload) {
    var body = Object.assign({ action: action, login: (window.FOL && FOL.state && FOL.state.login) || '', client: 'web ' + (CFG.version || '') }, payload || {});
    var m = mode();
    var p;
    if (m === 'none') {
      p = Promise.reject(new ApiError('NOT_CONFIGURED', 'The app is not connected to a Google Sheet yet. Open Settings › Connection for the setup steps.'));
    } else if (m === 'demo') {
      p = loadDemo().then(function (backend) {
        return new Promise(function (resolve) { setTimeout(function () { resolve(JSON.parse(JSON.stringify(backend.api_(body)))); }, 120); });
      });
    } else {
      p = remoteCall(body);
    }
    return p.then(function (data) {
      if (!data || data.ok !== true) {
        throw new ApiError((data && data.code) || 'ERROR', (data && data.error) || 'The request failed.', data && data.data);
      }
      return data;
    }).catch(function (err) {
      var e = err instanceof ApiError ? err : new ApiError('ERROR', String(err && err.message || err));
      if (action !== 'login' && action !== 'logout' && (e.code === 'NOT_REGISTERED' || e.code === 'NO_LOGIN') && window.FOL && FOL.forceLogout) {
        FOL.forceLogout(e.message);
      }
      if (MODULE_OF[action] && (e.code === 'NETWORK' || e.code === 'TIMEOUT' || e.code === 'NOT_JSON')) {
        recordLocalFailure({ at: new Date().toISOString(), user: (window.FOL && FOL.state.user) || body.login, action: action, module: MODULE_OF[action],
          ref: (payload && (payload.adapterId || payload.id || (payload.part && payload.part.id) || (payload.check && payload.check.machine + ' ' + payload.check.number))) || '',
          outcome: 'Failed: ' + e.code + ' (this device only)', details: e.message, local: true });
      }
      throw e;
    });
  }

  window.FOLApi = {
    call: call, mode: mode, setDemo: setDemo, ApiError: ApiError, urlLooksRight: urlLooksRight,
    localFailures: localFailures, clearLocalFailures: clearLocalFailures
  };
})();
