/* FOL Maintenance — Settings: version, connection status, how-to, compactor layout, activity log. */
(function () {
  'use strict';
  var FOL = window.FOL, esc = FOL.esc, $ = FOL.$;
  var CFG = window.FOL_CONFIG || {};
  var LOG_HEAD = ['Timestamp', 'Display Name', 'Action', 'Module', 'Record Ref', 'Outcome', 'Details', 'Saved in'];
  var lf = { from: '', to: '', user: '', module: '', action: '', outcome: '' };

  FOL.addRoute(/^#\/settings$/, function () {
    FOL.setChrome('Settings');
    var m = FOLApi.mode();
    FOL.main().innerHTML =
      '<div class="page-head"><div><div class="crumb"><a href="#/home">Modules</a> › Settings</div><h1>Settings</h1>' +
      '<p>Signed in as ' + esc(FOL.state.user) + '</p></div><div class="row"><a class="btn" href="#/home">' + FOL.icon('back') + 'Back to modules</a>' +
      '<button type="button" class="btn danger" id="st-logout">' + FOL.icon('logout') + 'Log out</button></div></div>' +
      '<div class="grid-2" style="align-items:start">' +
      '<section class="card" aria-labelledby="st-about"><h2 id="st-about">About</h2><dl class="kv">' +
      '<dt>App</dt><dd>' + esc(CFG.appName || 'FOL Maintenance') + '</dd><dt>Version</dt><dd><b>' + esc(FOL.version) + '</b></dd>' +
      '<dt>Backend</dt><dd id="st-bver">—</dd><dt>Signed in as</dt><dd>' + esc(FOL.state.user) + ' <span class="muted">(login ' + esc(FOL.state.login) + ')</span> <button type="button" class="btn quiet small" id="st-change">Change user</button></dd></dl>' +
      '<h3 style="margin:16px 0 6px">Who can use the app</h3><p class="help" style="margin-top:0">Only logins listed in the <b>Users</b> tab of the Google Sheet can open the app, see the data and save. To add someone, add a row: <b>Login</b> (staff no. or username), <b>Name</b>, <b>Active</b> TRUE. To remove access, set Active to FALSE; it applies on their next action. A login is not a password, so keep the list to your team (README › Security and access).</p></section>' +
      '<section class="card" aria-labelledby="st-conn"><h2 id="st-conn">Connection to the Google Sheet</h2><div id="st-conn-body">' + FOL.loading('Checking the connection…') + '</div></section>' +
      '</div>' +
      '<section style="margin-top:16px" aria-labelledby="st-how"><h2 id="st-how" style="margin-bottom:12px">How to use</h2>' + howTo() + '</section>' +
      '<section class="card" style="margin-top:16px" aria-labelledby="st-lay"><h2 id="st-lay">Compactor layout</h2><p class="muted">How the racks, levels and boxes of the SMT compactor are numbered and shown.</p><div id="st-lay-body"></div></section>' +
      '<section class="card" style="margin-top:16px" aria-labelledby="st-log"><h2 id="st-log">Activity log</h2>' +
      '<p class="muted">Every login, logout, check, spare part change and failed save, newest first. Filter it, then download it as a CSV file for Excel.</p>' +
      '<form id="lg-form" class="toolbar" style="--cols:5" novalidate>' +
      '<div class="filter-row" style="grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">' +
      '<div><label for="lg-from">From date</label><input type="date" id="lg-from" value="' + esc(lf.from) + '"></div>' +
      '<div><label for="lg-to">To date</label><input type="date" id="lg-to" value="' + esc(lf.to) + '"></div>' +
      '<div><label for="lg-user">Name</label><input type="text" id="lg-user" list="lg-users" value="' + esc(lf.user) + '" placeholder="Any"><datalist id="lg-users"></datalist></div>' +
      '<div><label for="lg-module">Module</label><select id="lg-module"><option value="">All</option></select></div>' +
      '<div><label for="lg-action">Action</label><select id="lg-action"><option value="">All</option></select></div>' +
      '<div><label for="lg-outcome">Outcome</label><select id="lg-outcome"><option value="">All</option><option value="OK"' + (lf.outcome === 'OK' ? ' selected' : '') + '>OK</option><option value="Failed"' + (lf.outcome === 'Failed' ? ' selected' : '') + '>Failed</option></select></div>' +
      '</div><div class="row" style="grid-column:1/-1"><button type="submit" class="btn primary small">Show entries</button><button type="button" class="btn small" id="lg-clear">Clear filters</button>' +
      '<span class="spacer"></span><button type="button" class="btn small" id="lg-csv" disabled>' + FOL.icon('download') + 'Download shown (CSV)</button>' +
      '<button type="button" class="btn small" id="lg-csv-all">' + FOL.icon('download') + 'Download full log (CSV)</button></div></form>' +
      '<div class="result-line"><span id="lg-count" aria-live="polite"></span></div><div id="lg-body"></div></section>';

    $('#st-logout').onclick = FOL.logout;
    $('#st-change').onclick = FOL.logout;
    renderConnection(m);
    if (m !== 'none') renderLayout(); else $('#st-lay-body').innerHTML = '<p class="muted">Available once the app is connected to the Google Sheet (or in demo mode).</p>';
    initLog();
  });

  function renderConnection(m) {
    var box = $('#st-conn-body');
    var url = (CFG.webAppUrl || '').trim();
    if (m === 'demo') {
      box.innerHTML = '<div class="notice warn"><h3>Demo mode</h3><p>The app is running the real backend code in this browser on example data. Nothing is saved to Google Sheets, and everything resets when you reload.</p>' +
        '<button type="button" class="btn" id="st-demo-off">Leave demo mode</button></div>';
      $('#st-demo-off').onclick = function () { FOLApi.setDemo(false); FOL.cache = {}; FOL.route(); };
      ping();
      return;
    }
    if (m === 'none') {
      box.innerHTML = '<div class="notice info"><h3>Not connected yet</h3><p>No web app URL is set in <code>assets/js/config.js</code>, so the app cannot load or save anything.</p>' +
        '<ol><li>Upload <b>FOL_Maintenance_Database.xlsx</b> to Google Drive and open it with Google Sheets (File › Save as Google Sheets).</li>' +
        '<li>Extensions › Apps Script: paste <code>apps-script/Code.gs</code>, save, run <b>setupSheets</b> once and allow access.</li>' +
        '<li>Deploy › New deployment › Web app. Execute as <b>Me</b>, Who has access <b>Anyone</b>. Copy the URL ending in <code>/exec</code>.</li>' +
        '<li>On GitHub, edit <code>assets/js/config.js</code>: paste the URL as <code>webAppUrl</code> and commit. GitHub Pages updates in a minute or two.</li>' +
        '<li>Reload this page and come back here: it should say <b>Connected</b>.</li></ol>' +
        '<p class="small">Full steps with screenshots-level detail: README.md, steps 2 to 4.</p>' +
        (CFG.allowDemo !== false ? '<button type="button" class="btn" data-demo-on>Try demo mode (examples, nothing saved)</button>' : '') + '</div>';
      return;
    }
    box.innerHTML = '<dl class="kv"><dt>Web app URL</dt><dd class="mono small">' + esc(url) + '</dd></dl>' +
      (FOLApi.urlLooksRight(url) ? '' : '<div class="notice warn" style="margin-top:12px">This URL does not look like an Apps Script web app URL (<code>https://script.google.com/macros/s/…/exec</code>). Check it in config.js.</div>') +
      '<div id="st-ping" style="margin-top:12px">' + FOL.loading('Contacting the Google Sheet…') + '</div>';
    ping();
  }

  function ping() {
    var target = $('#st-ping') || $('#st-conn-body');
    var demo = FOLApi.mode() === 'demo';
    FOLApi.call('ping').then(function (r) {
      FOL.state.cfg = r.config;
      FOL.state.conn = { status: 'ok', info: r, error: null };
      if (!FOL.alive(target)) return;
      $('#st-bver').textContent = r.backendVersion + (r.backendVersion !== FOL.version ? ' (app is ' + FOL.version + ')' : '');
      var bad = Object.keys(r.tabs).filter(function (k) { return !r.tabs[k].ok; });
      var html = '<div class="notice ' + (bad.length ? 'warn' : 'ok') + '"><h3>' + (demo ? 'Demo backend running' : 'Connected') + (bad.length ? ', but the sheet needs setup' : '') + '</h3>' +
        '<dl class="kv"><dt>Spreadsheet</dt><dd>' + esc(r.spreadsheet) + '</dd><dt>Backend version</dt><dd>' + esc(r.backendVersion) + '</dd>' +
        '<dt>Time zone</dt><dd>' + esc(r.timeZone) + (r.timeZone !== 'Asia/Kuala_Lumpur' ? ' <span class="chip warn">check</span>' : '') + '</dd><dt>Server time</dt><dd>' + esc(FOL.fmtDT(r.serverTime)) + '</dd></dl>' +
        '<table class="rtable" style="margin-top:12px"><thead><tr><th>Tab</th><th>Rows</th><th>Status</th></tr></thead><tbody>' +
        Object.keys(r.tabs).map(function (k) {
          var t = r.tabs[k];
          return '<tr><td class="head-cell" data-label="Tab"><b>' + esc(k) + '</b></td><td data-label="Rows" class="num">' + t.rows + '</td><td data-label="Status">' +
            (t.ok ? '<span class="chip ok">OK</span>' : '<span class="chip bad">Missing: ' + esc(t.missing.join(', ')) + '</span>') + '</td></tr>';
        }).join('') + '</tbody></table>' +
        (bad.length ? '<p style="margin-top:12px">Open the Google Sheet and choose <b>FOL Maintenance › Set up / check tabs</b>. It adds what is missing without touching existing data.</p>' : '') +
        (r.backendVersion !== FOL.version ? '<p style="margin-top:12px">The backend version differs from the app. Paste the latest <code>Code.gs</code> and deploy a new version (Deploy › Manage deployments › Edit › Version: New version).</p>' : '') +
        '<div class="row" style="margin-top:12px"><button type="button" class="btn small" id="st-retest">' + FOL.icon('refresh') + 'Test again</button></div></div>';
      if ($('#st-ping')) $('#st-ping').innerHTML = html; else $('#st-conn-body').insertAdjacentHTML('beforeend', '<div style="margin-top:12px">' + html + '</div>');
      $('#st-retest').onclick = function () { FOL.route(); };
    }, function (er) {
      FOL.state.conn = { status: 'error', info: null, error: er };
      if (!FOL.alive(target)) return;
      target.innerHTML = '<div class="notice bad" role="alert"><h3>Not connected</h3><p>' + esc(er.message) + '</p>' +
        '<p><b>Things to check</b></p><ul>' +
        '<li>Deploy › Manage deployments: the web app must be <b>Execute as: Me</b> and <b>Who has access: Anyone</b>.</li>' +
        '<li>Use the URL that ends in <code>/exec</code>, not <code>/dev</code>.</li>' +
        '<li>After changing Code.gs, edit the deployment and choose <b>Version: New version</b>; the URL stays the same.</li>' +
        '<li>Open the URL in a browser tab: it should show text starting with <code>{"ok":true</code>.</li>' +
        '<li>If your company blocks Google Apps Script, ask IT, or host the app inside Google Workspace instead (README › Security and access).</li></ul>' +
        '<button type="button" class="btn small" id="st-retest">' + FOL.icon('refresh') + 'Test again</button></div>';
      $('#st-retest').onclick = function () { FOL.route(); };
    });
  }

  /* ---------- how to use ---------- */
  function howTo() {
    var card = function (title, chipHtml, steps) {
      return '<section class="card"><h3>' + esc(title) + chipHtml + '</h3><ol>' + steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol></section>';
    };
    return '<div class="howto">' +
      card('SMT Compactor Spare Parts Listing', '', [
        '<b>Racks</b>: tap a rack to open it, then tap a box to see its parts by compartment. A red dot means out of stock, amber means low stock.',
        '<b>Search</b>: type a part number, name, MC model or a location such as <span class="mono">7D-2</span>. Spaces and dashes do not matter. Tap <b>Locate</b> to see the box on the rack.',
        'Tap a part to change its quantity (− / +), availability or details, then <b>Save changes</b>. Qty 0 suggests Out of stock.',
        '<b>Add part</b>, or <b>Add part here</b> inside a box (location filled in). You are told if the part number is already stored elsewhere.',
        '<b>Archive</b> a part that is used up for good; nothing is deleted. If someone saved the same part before you, your save is refused and the latest values are shown.',
        'Rack numbering, level order and the boxes of each level are set below under <b>Compactor layout</b>.'
      ]) +
      card('Wafer Adapter Inventory Checking', '', [
        '<b>Check</b>: choose the machine and type the number on the adapter (the letter C, D or M is added), or pick one that is not yet checked.',
        'First check of an adapter only: choose its <b>size</b> and <b>expanding type</b>. They are saved and shown next time; use <b>Edit details</b> if they change.',
        'Choose the <b>condition</b>. For Wear and Tear or Under PM, tick what is wrong, add a remark if needed, then <b>Save check</b>. The date, time and your name are saved with it.',
        'An adapter already checked this month needs <b>Record as a re-check</b> (for example after repair). Both checks stay in its history.',
        '<b>Send to vendor</b>: Wear and Tear adapters wait here. Tap <b>Mark as sent to vendor</b> when they leave and <b>Received back</b> when they return; they are then recorded as Good - In Use.',
        '<b>Inventory</b>: checked / not yet checked per machine this month, filters, each adapter\'s history and CSV downloads. <b>Adapters</b>: add new adapters; mark scrapped ones inactive from their page.'
      ]) +
      card('PM Checklist', ' <span class="chip warn">Under construction</span>', [
        'The PM checklist is not available yet, so its card on the module page cannot be opened.',
        'It will be added once the checklist questions and limits are confirmed. Nothing needs to be done until then.'
      ]) + '</div>';
  }

  /* ---------- compactor layout ---------- */
  function renderLayout() {
    var body = $('#st-lay-body');
    body.innerHTML = FOL.loading('Loading the compactor layout…');
    FOL.layout.load(false).then(function (d) { if (FOL.alive(body)) drawLayout(d); }, function (er) { if (FOL.alive(body)) body.innerHTML = FOL.errorPanel(er); });
  }
  var layRack = null;
  function drawLayout(d) {
    var cfg = d.config, body = $('#st-lay-body');
    var racks = FOL.layout.racks(d);
    if (layRack === null || racks.indexOf(layRack) < 0) layRack = racks[0];
    body.innerHTML =
      '<form id="lay-order" novalidate><h3 style="margin-bottom:8px">Display order</h3>' +
      '<div class="form-grid cols-2"><fieldset><legend>Rack numbering</legend>' + FOL.choices('rackOrder', [{ value: 'desc', label: cfg.racks + ', ' + (cfg.racks - 1) + ', ' + (cfg.racks - 2) + ' … 1', sub: 'Reverse: highest number first' }, { value: 'asc', label: '1, 2, 3 … ' + cfg.racks, sub: 'Lowest number first' }], { value: cfg.rackOrder }) + '</fieldset>' +
      '<fieldset><legend>Levels</legend>' + FOL.choices('levelOrder', [{ value: 'top', label: 'Level ' + cfg.levels[0] + ' at the top' }, { value: 'bottom', label: 'Level ' + cfg.levels[0] + ' at the bottom' }], { value: cfg.levelOrder }) + '</fieldset>' +
      '<fieldset><legend>Boxes on a level, left to right</legend>' + FOL.choices('boxOrder', [{ value: 'asc', label: cfg.boxes.join(', ') }, { value: 'desc', label: cfg.boxes.slice().reverse().join(', ') }], { value: cfg.boxOrder }) + '</fieldset></div>' +
      '<button type="submit" class="btn primary small" id="lay-order-save">Save display order</button><span class="help">Applies to everyone using the app. Match it to how the real compactor is labelled.</span></form>' +
      '<h3 style="margin:24px 0 8px">Boxes and compartments</h3>' +
      '<div class="field" style="max-width:16rem"><label for="lay-rack">Rack</label><select id="lay-rack">' + racks.map(function (r) { return '<option value="' + r + '"' + (r === layRack ? ' selected' : '') + '>Rack ' + r + '</option>'; }).join('') + '</select></div>' +
      '<div id="lay-levels"></div><p class="help">Add a box when a new box is put on a shelf; remove only empty boxes. Compartments are the divisions inside a box (' + cfg.compartments.join(', ') + ').</p>';

    $('#lay-order').onsubmit = function (e) {
      e.preventDefault();
      var want = {};
      ['rackOrder', 'levelOrder', 'boxOrder'].forEach(function (k) { var el = $('#lay-order input[name="' + k + '"]:checked'); if (el && el.value !== cfg[k]) want[k] = el.value; });
      var keys = Object.keys(want);
      if (!keys.length) { FOL.toast('Nothing changed.'); return; }
      var btn = $('#lay-order-save'); btn.disabled = true;
      keys.reduce(function (p, k) { return p.then(function () { return FOLApi.call('config.set', { key: k, value: want[k] }).then(function (r) { cfg[k] = r.config[k]; }); }); }, Promise.resolve())
        .then(function () { FOL.state.cfg = cfg; FOL.toast('Display order saved.', 'ok'); drawLayout(d); }, function (er) { btn.disabled = false; FOL.toast(er.message, 'bad'); });
    };
    $('#lay-rack').onchange = function (e) { layRack = +e.target.value; drawLevels(d); };
    drawLevels(d);
  }
  function drawLevels(d) {
    var cfg = d.config, r = layRack;
    $('#lay-levels').innerHTML = FOL.layout.levels(d, r).map(function (l) {
      var boxes = d.layout.filter(function (x) { return x.rack === r && x.level === l; });
      boxes.sort(function (a, b) { return cfg.boxOrder === 'desc' ? b.box - a.box : a.box - b.box; });
      var free = cfg.boxes.filter(function (b) { return !boxes.some(function (x) { return String(x.box) === b; }); });
      return '<div class="lay-level"><span class="level-tag" style="height:40px">' + esc(l) + '</span><div class="lay-boxes">' +
        boxes.map(function (x) {
          var n = d.parts.filter(function (p) { return p.active && p.rack === r && p.level === l && p.box === x.box; }).length;
          return '<span class="lay-box"><span><b>Box ' + x.box + '</b>' + (x.comps.length ? ' · ' + esc(x.comps.join(', ')) : '') + ' · <span class="muted">' + FOL.plural(n, 'part') + '</span></span>' +
            '<button type="button" class="btn small" data-lay-edit="' + esc(l + '|' + x.box) + '" aria-label="Edit compartments of ' + r + l + '-' + x.box + '">Edit</button>' +
            '<button type="button" class="btn small danger" data-lay-rm="' + esc(l + '|' + x.box) + '"' + (n ? ' disabled title="Holds parts"' : '') + ' aria-label="Remove box ' + r + l + '-' + x.box + '">✕</button></span>';
        }).join('') +
        (free.length ? '<button type="button" class="btn small" data-lay-add="' + esc(l) + '">' + FOL.icon('plus') + 'Add box</button>' : '') +
        (!boxes.length ? '<span class="muted small" style="align-self:center">No numbered boxes</span>' : '') + '</div></div>';
    }).join('');
    var save = function (payload, msg) {
      return FOLApi.call('sp.layoutSave', payload).then(function (res) { d.layout = res.layout; FOL.toast(msg, 'ok'); drawLevels(d); }, function (er) { FOL.toast(er.message, 'bad'); });
    };
    var compPicker = function (sel) { return '<fieldset><legend>Compartments</legend>' + FOL.choices('lcomp', d.config.compartments, { multi: true, value: sel }) + '<span class="help">Leave all unticked if the box is not divided.</span></fieldset>'; };
    var readComps = function (dlg) { return { comps: FOL.$$('input[name="lcomp"]:checked', dlg).map(function (x) { return x.value; }) }; };
    FOL.$$('[data-lay-add]').forEach(function (b) {
      b.onclick = function () {
        var l = b.getAttribute('data-lay-add');
        var used = d.layout.filter(function (x) { return x.rack === r && x.level === l; }).map(function (x) { return String(x.box); });
        var free = cfg.boxes.filter(function (x) { return used.indexOf(x) < 0; });
        FOL.dialog({ title: 'Add a box to ' + r + l, ok: 'Add box',
          html: '<fieldset><legend>Box number</legend>' + FOL.choices('lbox', free, { value: free[0] }) + '</fieldset>' + compPicker([]),
          read: function (dlg) { var o = readComps(dlg); var el = dlg.querySelector('input[name="lbox"]:checked'); o.box = el ? el.value : ''; return o; },
          validate: function (v) { return v.box ? '' : 'Choose the box number.'; }
        }).then(function (v) { if (v) save({ op: 'add', rack: r, level: l, box: v.box, comps: v.comps }, 'Box ' + r + l + '-' + v.box + ' added.'); });
      };
    });
    FOL.$$('[data-lay-edit]').forEach(function (b) {
      b.onclick = function () {
        var x = b.getAttribute('data-lay-edit').split('|'), box = d.layout.filter(function (y) { return y.rack === r && y.level === x[0] && String(y.box) === x[1]; })[0];
        FOL.dialog({ title: 'Compartments of ' + r + x[0] + '-' + x[1], ok: 'Save', html: compPicker(box ? box.comps : []), read: readComps })
          .then(function (v) { if (v) save({ op: 'update', rack: r, level: x[0], box: x[1], comps: v.comps }, 'Box ' + r + x[0] + '-' + x[1] + ' saved.'); });
      };
    });
    FOL.$$('[data-lay-rm]').forEach(function (b) {
      b.onclick = function () {
        var x = b.getAttribute('data-lay-rm').split('|');
        FOL.dialog({ title: 'Remove box ' + r + x[0] + '-' + x[1] + '?', text: 'The box is empty. It is removed from the rack view. This is logged.', ok: 'Remove box', danger: true })
          .then(function (v) { if (v) save({ op: 'remove', rack: r, level: x[0], box: x[1] }, 'Box ' + r + x[0] + '-' + x[1] + ' removed.'); });
      };
    });
  }

  /* ---------- activity log ---------- */
  var shown = [];
  function initLog() {
    var f = $('#lg-form');
    f.onsubmit = function (e) { e.preventDefault(); readFilters(); fetchLog(); };
    $('#lg-clear').onclick = function () { lf = { from: '', to: '', user: '', module: '', action: '', outcome: '' }; ['lg-from', 'lg-to', 'lg-user', 'lg-module', 'lg-action', 'lg-outcome'].forEach(function (id) { $('#' + id).value = ''; }); fetchLog(); };
    $('#lg-csv').onclick = function () { FOL.download('fol-activity-log-filtered-' + FOL.stamp() + '.csv', toCsv(shown)); };
    $('#lg-csv-all').onclick = function () {
      var b = $('#lg-csv-all'); b.disabled = true;
      FOLApi.call('log.list', { limit: 10000 }).then(function (r) {
        FOL.download('fol-activity-log-full-' + FOL.stamp() + '.csv', toCsv(r.entries.concat(FOLApi.localFailures())));
        if (r.truncated) FOL.toast('The log has more than 10,000 entries; the newest 10,000 were downloaded. Use the sheet\'s ActivityLog tab for older ones.');
      }, function (er) {
        var local = FOLApi.localFailures();
        if (local.length) { FOL.download('fol-activity-log-this-device-' + FOL.stamp() + '.csv', toCsv(local)); FOL.toast('The sheet could not be reached (' + er.message + '). Downloaded the failures kept on this device only.', 'bad'); }
        else FOL.toast(er.message, 'bad');
      }).then(function () { b.disabled = false; });
    };
    fetchLog();
  }
  function readFilters() {
    lf = { from: $('#lg-from').value, to: $('#lg-to').value, user: $('#lg-user').value.trim(), module: $('#lg-module').value, action: $('#lg-action').value, outcome: $('#lg-outcome').value };
  }
  function toCsv(list) {
    return FOL.csv(LOG_HEAD, list.map(function (e) { return [FOL.fmtDT(e.at), e.user, e.action, e.module, e.ref, e.outcome, e.details, e.local ? 'This device only' : 'Google Sheet']; }));
  }
  function localMatches(e) {
    var t = Date.parse(e.at);
    if (lf.from && t < Date.parse(lf.from + 'T00:00:00')) return false;
    if (lf.to && t > Date.parse(lf.to + 'T23:59:59.999')) return false;
    if (lf.user && String(e.user).toLowerCase().indexOf(lf.user.toLowerCase()) < 0) return false;
    if (lf.module && e.module !== lf.module) return false;
    if (lf.action && e.action !== lf.action) return false;
    if (lf.outcome === 'OK') return false;
    return true;
  }
  function fillSelect(id, values, current) {
    var el = $('#' + id);
    el.innerHTML = '<option value="">All</option>' + values.map(function (v) { return '<option' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function fetchLog() {
    var body = $('#lg-body');
    body.innerHTML = FOL.loading('Loading the activity log…');
    $('#lg-csv').disabled = true;
    var q = { userFilter: lf.user, module: lf.module, actionFilter: lf.action, outcome: lf.outcome, limit: 2000 };
    if (lf.from) q.from = new Date(lf.from + 'T00:00:00').toISOString();
    if (lf.to) q.to = new Date(lf.to + 'T23:59:59.999').toISOString();
    var local = FOLApi.localFailures().filter(localMatches);
    FOLApi.call('log.list', q).then(function (r) {
      if (!FOL.alive(body)) return;
      fillSelect('lg-module', r.modules, lf.module);
      fillSelect('lg-action', r.actions, lf.action);
      $('#lg-users').innerHTML = r.users.map(function (u) { return '<option value="' + esc(u) + '">'; }).join('');
      draw(local.concat(r.entries).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }),
        (r.truncated ? 'Showing the newest ' + r.entries.length + ' of ' + r.matched + ' matching entries' : r.matched + ' of ' + r.total + ' entries') + (local.length ? ' + ' + local.length + ' failure(s) kept on this device' : ''));
    }, function (er) {
      if (!FOL.alive(body)) return;
      if (local.length) {
        draw(local, local.length + ' failure(s) kept on this device. The sheet log could not be loaded: ' + er.message);
      } else {
        body.innerHTML = FOL.errorPanel(er, 'lg-retry');
        $('#lg-count').textContent = '';
        var b = $('#lg-retry'); if (b) b.onclick = fetchLog;
      }
    });
  }
  function draw(list, countText) {
    shown = list;
    $('#lg-count').textContent = countText;
    $('#lg-csv').disabled = !list.length;
    $('#lg-body').innerHTML = list.length ? '<div class="card flush"><table class="rtable"><thead><tr><th>Time</th><th>Name</th><th>Action</th><th>Module</th><th>Record</th><th>Outcome</th><th>Details</th></tr></thead><tbody>' +
      list.slice(0, 500).map(function (e) {
        var ok = e.outcome === 'OK';
        return '<tr class="' + (ok ? '' : 'flag-bad') + '"><td class="head-cell" data-label="Time">' + esc(FOL.fmtDT(e.at)) + ' <span class="muted small m-only">' + esc(e.user) + '</span></td>' +
          '<td data-label="Name" class="empty-cell">' + esc(e.user) + '</td><td data-label="Action" class="mono small">' + esc(e.action) + '</td><td data-label="Module">' + esc(e.module) + '</td>' +
          '<td data-label="Record" class="mono small' + (e.ref ? '' : ' empty-cell') + '">' + esc(e.ref) + '</td>' +
          '<td data-label="Outcome">' + (ok ? '<span class="chip ok">OK</span>' : '<span class="chip bad">' + esc(e.outcome) + '</span>') + '</td>' +
          '<td data-label="Details" class="wrap log-details' + (e.details ? '' : ' empty-cell') + '">' + esc(e.details) + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (list.length > 500 ? '<p class="small muted" style="margin-top:8px">Showing the first 500 here. The CSV download has all ' + list.length + '.</p>' : '')
      : '<div class="empty">No log entries match these filters.</div>';
  }
})();
