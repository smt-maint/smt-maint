/* FOL Maintenance — Wafer Adapter Inventory Checking. */
(function () {
  'use strict';
  var FOL = window.FOL, esc = FOL.esc, $ = FOL.$, $$ = FOL.$$;
  var SCH = window.FOL_SCHEMA.wafer, F = SCH.fields;
  var form = { machine: '', size: '', type: '', typeOther: '', condition: '' }; // kept between saves
  var VEN_RE = / - (Sent to vendor|Received back) \d{1,2} [A-Za-z]{3} \d{4}/g;

  /* ---------- data ---------- */
  function load(period, force) {
    var c = FOL.cache.wa;
    var want = period || (c && c.data && c.data.currentPeriod) || '';
    if (!force && c && c.data && (!period || c.data.period === period) && Date.now() - c.at < 60000) return Promise.resolve(c.data);
    return FOLApi.call('wa.list', want ? { period: want } : {}).then(function (d) {
      FOL.state.cfg = d.config;
      FOL.cache.wa = { data: d, at: Date.now() };
      return d;
    });
  }
  function loadCurrent(force) {
    var c = FOL.cache.wa;
    if (c && c.data && c.data.period !== c.data.currentPeriod) return load(c.data.currentPeriod, true);
    return load(null, force);
  }

  function machineOf(cfg, name) { return cfg.machines.filter(function (m) { return m.name === name; })[0] || null; }
  function latestByAdapter(checks) {
    var out = {};
    checks.forEach(function (c) { var k = c.adapterId.toUpperCase(); if (!out[k]) out[k] = c; }); // newest first
    return out;
  }
  function awayMap(d) {
    var out = {};
    ((d.vendor && d.vendor.atVendor) || []).forEach(function (v) { out[v.adapterId.toUpperCase()] = v; });
    return out;
  }
  function statusOf(a, latest, away) {
    if (!a.active) return 'Inactive';
    var c = latest[a.adapterId.toUpperCase()];
    if (c) return c.condition;
    return away[a.adapterId.toUpperCase()] ? 'At vendor' : 'Not checked';
  }
  function chip(status) { return '<span class="chip ' + (SCH.statusStyle[status] || 'none') + '">' + esc(status) + '</span>'; }
  function composeRemarks(condition, reasons, note) {
    var base = condition === 'Good - In Use' ? 'Good' : condition === 'Wear and Tear'
      ? 'W&T - Quarantined' + (reasons.length ? ' (' + reasons.join(', ') + ')' : '') : 'PM - ' + reasons.join(', ');
    return note ? base + ' | ' + note : base;
  }
  function byNumber(a, b) { return (a.prefix || '').localeCompare(b.prefix || '') || (a.number || 0) - (b.number || 0); }
  function findAdapter(d, id) { return d.adapters.filter(function (x) { return x.adapterId.toUpperCase() === String(id).toUpperCase(); })[0] || null; }
  function hasDetails(a) { return !!(a && a.size && a.type); }
  function pendingCount() { var c = FOL.cache.wa; return c && c.data && c.data.vendor ? c.data.vendor.pending.length : 0; }

  function head(tab) {
    FOL.setChrome('Wafer Adapter Inventory Checking');
    var n = pendingCount();
    var t = function (key, href, label) { return '<a href="' + href + '"' + (tab === key ? ' aria-current="page"' : '') + '>' + label + '</a>'; };
    return '<div class="page-head"><div><div class="crumb"><a href="#/home">Modules</a> › Wafer adapters</div>' +
      '<h1>Wafer Adapter Inventory Checking</h1><p id="wa-sub">Signed in as ' + esc(FOL.state.user) + '</p></div>' +
      '<button type="button" class="btn small" id="wa-refresh">' + FOL.icon('refresh') + 'Refresh</button></div>' +
      '<nav class="tabs" aria-label="Wafer adapter pages">' + t('check', '#/wafer/check', 'Check') +
      t('vendor', '#/wafer/vendor', 'Send to vendor <span class="badge" id="wa-badge"' + (n ? '' : ' hidden') + '>' + n + '</span>') +
      t('inventory', '#/wafer/inventory', 'Inventory') + t('add', '#/wafer/add', 'Adapters') + '</nav>';
  }

  function shell(tab, render, loader) {
    FOL.main().innerHTML = head(tab) + '<div id="wa-body">' + FOL.loading('Loading wafer adapters…') + '</div>';
    var run = function (force) {
      var body = $('#wa-body');
      body.innerHTML = FOL.loading('Loading wafer adapters…');
      (loader || loadCurrent)(force).then(function (d) {
        if (!FOL.alive(body)) return;
        $('#wa-sub').innerHTML = 'Check period: <b>' + esc(FOL.periodLabel(d.currentPeriod)) + '</b> · Signed in as ' + esc(FOL.state.user);
        updateBadge();
        render(d);
      }, function (err) {
        if (!FOL.alive(body)) return;
        body.innerHTML = FOL.errorPanel(err, 'wa-retry');
        var r = $('#wa-retry'); if (r) r.onclick = function () { run(true); };
      });
    };
    $('#wa-refresh').onclick = function () { run(true); };
    run(false);
  }
  function updateBadge() {
    var b = $('#wa-badge'); if (!b) return;
    var n = pendingCount();
    b.textContent = n > 99 ? '99+' : n;
    b.hidden = !n;
    b.setAttribute('aria-label', n + ' waiting to be sent');
  }

  /* ---------- adapter details (asked once, then shown with an Edit option) ---------- */
  function detailsSummary(a) {
    return '<div class="details-box"><dl class="kv"><dt>' + esc(F.size.label) + '</dt><dd><b>' + esc(a.size) + '"</b></dd>' +
      '<dt>' + esc(F.type.label) + '</dt><dd><b>' + esc(a.type) + '</b></dd>' +
      (a.updatedAt ? '<dt>Saved</dt><dd class="muted">' + esc(FOL.fmtD(a.updatedAt)) + (a.updatedBy ? ' · ' + esc(a.updatedBy) : '') + '</dd>' : '') + '</dl>' +
      '<button type="button" class="btn small" data-edit-details>Edit details</button></div>';
  }
  function detailsFields(prefix, cfg, size, type) {
    var known = cfg.expandingTypes.indexOf(type) >= 0;
    var typeVal = type ? (known ? type : 'Others') : '';
    return '<fieldset id="' + prefix + '-size"><legend>' + esc(F.size.label) + ' <span class="req" aria-hidden="true">*</span></legend>' +
      FOL.choices(prefix + 'size', cfg.sizes.map(function (s) { return { value: s, label: s + '"' }; }), { value: size }) + '</fieldset>' +
      '<fieldset id="' + prefix + '-type"><legend>' + esc(F.type.label) + ' <span class="req" aria-hidden="true">*</span></legend>' +
      FOL.choices(prefix + 'type', cfg.expandingTypes.concat(['Others']), { value: typeVal }) +
      '<div class="field" id="' + prefix + '-other-wrap" style="margin-top:8px"' + (typeVal === 'Others' ? '' : ' hidden') + '><label for="' + prefix + '-other">Type the expanding type</label>' +
      '<input type="text" id="' + prefix + '-other" maxlength="40" value="' + esc(known ? '' : type) + '"></div>' +
      '<span class="help">' + esc(F.type.help) + '</span></fieldset>';
  }
  function readDetails(root, prefix) {
    var g = function (n) { var el = root.querySelector('input[name="' + prefix + n + '"]:checked'); return el ? el.value : ''; };
    var other = root.querySelector('#' + prefix + '-other');
    return { size: g('size'), type: g('type'), typeOther: other ? other.value.trim() : '' };
  }
  function bindOther(root, prefix) {
    root.addEventListener('change', function (e) {
      if (e.target.name === prefix + 'type') { var w = root.querySelector('#' + prefix + '-other-wrap'); if (w) w.hidden = e.target.value !== 'Others'; }
    });
  }
  // Inline editor used on the check page and the adapter page. onSaved(adapter) after a successful save.
  function openDetailsEditor(box, d, a, onSaved, onCancel) {
    var cfg = d.config;
    box.innerHTML = '<div class="details-box editing"><div id="ed-err"></div>' + detailsFields('ed', cfg, a.size, a.type) +
      '<div class="row"><button type="button" class="btn primary small" data-ed-save>Save details</button><button type="button" class="btn small" data-ed-cancel>Cancel</button></div>' +
      '<p class="help">Changes the saved details of ' + esc(a.adapterId) + ' for all future checks. The change is logged.</p></div>';
    bindOther(box, 'ed');
    box.querySelector('[data-ed-cancel]').onclick = onCancel;
    box.querySelector('[data-ed-save]').onclick = function () {
      var v = readDetails(box, 'ed'), errs = [];
      if (!v.size) errs.push({ id: 'ed-size', text: 'Choose the size.' });
      if (!v.type) errs.push({ id: 'ed-type', text: 'Choose the expanding type.' });
      else if (v.type === 'Others' && !v.typeOther) errs.push({ id: 'ed-other', text: 'Type the expanding type.' });
      box.querySelector('#ed-err').innerHTML = FOL.errorSummary(errs);
      if (errs.length) { box.querySelector('.error-summary').focus(); return; }
      var btn = box.querySelector('[data-ed-save]'); btn.disabled = true;
      FOLApi.call('wa.updateDetails', { adapterId: a.adapterId, size: v.size, type: v.type, typeOther: v.type === 'Others' ? v.typeOther : '' }).then(function (r) {
        d.adapters.forEach(function (x, i) { if (x.adapterId === r.adapter.adapterId) { r.adapter.last = x.last; d.adapters[i] = r.adapter; } });
        FOL.toast(r.unchanged ? 'No changes to save.' : a.adapterId + ' details saved: ' + r.changes.join('; '), r.unchanged ? '' : 'ok');
        onSaved(r.adapter);
      }, function (er) {
        btn.disabled = false;
        box.querySelector('#ed-err').innerHTML = FOL.errorSummary([{ text: er.message }]);
        box.querySelector('.error-summary').focus();
      });
    };
    var first = box.querySelector('input'); if (first) first.focus();
  }

  /* ---------- record a check ---------- */
  FOL.addRoute(/^#\/wafer\/?$/, function () { location.replace('#/wafer/check'); });
  FOL.addRoute(/^#\/wafer\/check(?:\/([A-Za-z]{1,3}\d+))?$/, function (preset) {
    shell('check', function (d) { renderCheck(d, preset); });
  });

  function renderCheck(d, preset) {
    var cfg = d.config;
    if (!form.machine || !machineOf(cfg, form.machine)) form.machine = cfg.machines[0] ? cfg.machines[0].name : '';
    var presetNum = '';
    if (preset) { var pa = findAdapter(d, preset); if (pa) { form.machine = pa.machine; presetNum = String(pa.number); } }
    var condOpts = cfg.conditions.map(function (c) { return { value: c.label, label: c.label, sub: SCH.conditionHelp[c.label] || '', tone: SCH.statusStyle[c.label] }; });
    $('#wa-body').innerHTML =
      '<form id="wa-form" novalidate><div id="wa-errors"></div>' +
      '<section class="card" aria-labelledby="wa-s1"><h2 class="section-title" id="wa-s1">1 · Adapter</h2>' +
      '<fieldset id="wa-machine"><legend>' + esc(F.machine.label) + ' <span class="req" aria-hidden="true">*</span></legend>' +
      FOL.choices('machine', cfg.machines.map(function (m) { return { value: m.name, label: m.name, sub: 'ID letter ' + m.prefix }; }), { value: form.machine }) + '</fieldset>' +
      '<div class="form-grid cols-2"><div class="field"><label for="wa-number">' + esc(F.number.label) + ' <span class="req" aria-hidden="true">*</span></label>' +
      '<div class="prefix-input"><span class="prefix" id="wa-prefix" aria-hidden="true"></span><input type="text" id="wa-number" inputmode="numeric" autocomplete="off" maxlength="4" aria-describedby="wa-number-help wa-id-status" value="' + esc(presetNum) + '"></div>' +
      '<span class="help" id="wa-number-help">' + esc(F.number.help) + '</span></div>' +
      '<div class="field"><label for="wa-pick">Or pick one not yet checked</label><select id="wa-pick"></select></div></div>' +
      '<div id="wa-id-status" aria-live="polite"></div>' +
      '<div id="wa-recheck-wrap" hidden style="margin-top:8px"><label class="choice warn"><input type="checkbox" id="wa-recheck"><span><span class="choice-text"><b>' + esc(F.recheck.label) + '</b><small>' + esc(F.recheck.help) + '</small></span></span></label></div></section>' +

      '<section class="card" aria-labelledby="wa-s2" style="margin-top:16px"><h2 class="section-title" id="wa-s2">2 · Adapter details</h2><div id="wa-details"></div></section>' +

      '<section class="card" aria-labelledby="wa-s3" style="margin-top:16px"><h2 class="section-title" id="wa-s3">3 · Condition</h2>' +
      '<fieldset id="wa-condition"><legend>' + esc(F.condition.label) + ' <span class="req" aria-hidden="true">*</span></legend>' +
      FOL.choices('condition', condOpts, { value: form.condition, wide: true }) + '</fieldset>' +
      '<div class="notice bad small" id="wa-wt-note" hidden style="margin-bottom:16px">Wear and Tear adapters are quarantined and listed under <b>Send to vendor</b> until they are sent and received back.</div>' +
      '<fieldset id="wa-reasons" hidden><legend>' + esc(F.reasons.label) + ' <span class="req" aria-hidden="true">*</span></legend><div id="wa-reason-list"></div>' +
      '<div class="field" id="wa-reason-other-wrap" style="margin-top:8px" hidden><label for="wa-reason-other">Describe "Others"</label><input type="text" id="wa-reason-other" maxlength="80"></div>' +
      '<span class="help">' + esc(F.reasons.help) + '</span></fieldset>' +
      '<div class="field"><label for="wa-note">' + esc(F.note.label) + '</label><textarea id="wa-note" maxlength="300"></textarea><span class="help">' + esc(F.note.help) + '</span></div>' +
      '<div class="field"><span class="label">Remark that will be saved</span><div class="preview" id="wa-preview" aria-live="polite">—</div></div></section>' +

      '<div class="form-actions"><button type="submit" class="btn primary" id="wa-save">Save check</button><button type="button" class="btn" id="wa-clear">Clear form</button></div></form>' +
      '<section class="card" style="margin-top:8px" aria-labelledby="wa-recent-h"><h2 id="wa-recent-h">Latest checks · ' + esc(FOL.periodLabel(d.currentPeriod)) + '</h2><div id="wa-recent"></div>' +
      '<p class="help" style="margin-top:12px">Each check is saved with the date, time and name of the person who saved it. Full list: <a href="#/wafer/inventory">Inventory</a>.</p></section>';

    var f = $('#wa-form');
    var cur = { adapter: null, existing: null, away: null, editing: false };
    var lastResolved = '';

    function val() {
      var g = function (n) { var el = f.querySelector('input[name="' + n + '"]:checked'); return el ? el.value : ''; };
      return {
        machine: g('machine'), number: $('#wa-number').value.trim(), condition: g('condition'),
        reasons: $$('input[name="reason"]:checked', f).map(function (x) { return x.value; }),
        reasonOther: $('#wa-reason-other').value.trim(), note: $('#wa-note').value.trim(), recheck: $('#wa-recheck').checked
      };
    }
    function refreshPick() {
      var m = machineOf(cfg, val().machine);
      $('#wa-prefix').textContent = m ? m.prefix : '?';
      var latest = latestByAdapter(d.checks), away = awayMap(d);
      var list = d.adapters.filter(function (a) { var k = a.adapterId.toUpperCase(); return a.active && a.machine === (m && m.name) && !latest[k] && !away[k]; }).sort(byNumber);
      $('#wa-pick').innerHTML = '<option value="">' + (list.length ? FOL.plural(list.length, 'adapter') + ' not yet checked…' : 'All active adapters are checked') + '</option>' +
        list.map(function (a) { return '<option value="' + a.number + '">' + esc(a.adapterId) + (a.size ? ' · ' + esc(a.size) + '"' : '') + (a.type ? ' · ' + esc(a.type) : '') + '</option>'; }).join('');
    }
    function renderDetails() {
      var box = $('#wa-details'), a = cur.adapter;
      if (!a) { box.innerHTML = '<p class="muted" style="margin:0">Enter the adapter ID first. Its size and expanding type are shown here.</p>'; return; }
      if (hasDetails(a) && !cur.editing) {
        box.innerHTML = detailsSummary(a);
        box.querySelector('[data-edit-details]').onclick = function () {
          cur.editing = true;
          openDetailsEditor(box, d, a, function (na) { cur.adapter = na; cur.editing = false; renderDetails(); refreshPick(); },
            function () { cur.editing = false; renderDetails(); });
        };
        return;
      }
      if (hasDetails(a)) return;
      box.innerHTML = '<div class="notice info small" style="margin-bottom:12px">First check of <b>' + esc(a.adapterId) + '</b>: choose its size and expanding type. They are saved with this check, so you will not be asked again.</div>' +
        detailsFields('wa', cfg, form.size, form.type === 'Others' ? form.typeOther : form.type);
      bindOther(box, 'wa');
    }
    function resolve() {
      var v = val(), m = machineOf(cfg, v.machine), box = $('#wa-id-status');
      cur.existing = null; cur.away = null;
      $('#wa-recheck-wrap').hidden = true;
      var a = null;
      if (m && /^\d{1,4}$/.test(v.number) && +v.number > 0) a = findAdapter(d, m.prefix + (+v.number));
      var id = m && v.number ? m.prefix + (+v.number) : '';
      if (!m || !/^\d{1,4}$/.test(v.number) || +v.number < 1) {
        box.innerHTML = v.number ? '<p class="err-text">Use digits only, e.g. 12.</p>' : '';
      } else if (!a) {
        box.innerHTML = '<div class="notice warn"><b>' + esc(id) + ' is not in the ' + esc(m.name) + ' adapter list.</b> Check the number on the adapter. If it is a new adapter, <a href="#/wafer/add/' + encodeURIComponent(m.prefix) + '/' + (+v.number) + '">add it to the adapter list</a> first.</div>';
      } else if (!a.active) {
        box.innerHTML = '<div class="notice bad"><b>' + esc(id) + ' is marked inactive.</b> ' + esc(a.remarks) + ' <a href="#/wafer/adapter/' + esc(id) + '">Open it</a> to restore it before recording a check.</div>';
        a = null;
      } else if (awayMap(d)[id]) {
        cur.away = awayMap(d)[id];
        box.innerHTML = '<div class="notice bad"><b>' + esc(id) + ' is at the vendor</b> (sent ' + esc(FOL.fmtD(cur.away.sentAt)) + ' by ' + esc(cur.away.sentBy) + '). When it comes back, mark it <a href="#/wafer/vendor">Received back</a>; it is then recorded as Good - In Use.</div>';
      } else {
        var c = latestByAdapter(d.checks)[id];
        if (c) {
          cur.existing = c;
          $('#wa-recheck-wrap').hidden = false;
          box.innerHTML = '<div class="notice warn"><b>' + esc(id) + ' is already checked in ' + esc(FOL.periodLabel(d.currentPeriod)) + '</b>: ' + chip(c.condition) + ' <span class="mono small">' + esc(c.remarks) + '</span><br><span class="small">' + esc(FOL.fmtDT(c.checkedAt)) + ' · ' + esc(c.checkedBy) + '</span></div>';
        } else {
          box.innerHTML = '<div class="notice ok"><b>' + esc(id) + '</b> · ' + (a.last ? 'last checked ' + esc(FOL.fmtD(a.last.checkedAt)) + ' (' + esc(a.last.condition) + ', ' + esc(a.last.checkedBy) + ')' : 'no earlier check on record') + '</div>';
        }
      }
      var key = a ? a.adapterId : '';
      if (key !== lastResolved) { lastResolved = key; cur.adapter = a; cur.editing = false; renderDetails(); }
    }
    function renderReasons() {
      var v = val();
      var c = cfg.conditions.filter(function (x) { return x.label === v.condition; })[0];
      var key = c && c.reasons;
      $('#wa-reasons').hidden = !key;
      $('#wa-wt-note').hidden = v.condition !== 'Wear and Tear';
      if (!key) { $('#wa-reason-list').innerHTML = ''; $('#wa-reason-list').removeAttribute('data-for'); return; }
      if ($('#wa-reason-list').getAttribute('data-for') === v.condition) return;
      $('#wa-reason-list').setAttribute('data-for', v.condition);
      $('#wa-reason-list').innerHTML = FOL.choices('reason', cfg[key].concat(['Others']), { multi: true, wide: true });
      $('#wa-reason-other').value = '';
    }
    function sync() {
      renderReasons();
      var v = val();
      $('#wa-reason-other-wrap').hidden = v.reasons.indexOf('Others') < 0;
      var rs = v.reasons.filter(function (r) { return r !== 'Others'; });
      if (v.reasons.indexOf('Others') >= 0 && v.reasonOther) rs.push(v.reasonOther);
      $('#wa-preview').textContent = v.condition ? composeRemarks(v.condition, rs, v.note) : '— choose a condition —';
      form.machine = v.machine; form.condition = v.condition;
      if (cur.adapter && !hasDetails(cur.adapter)) { var dv = readDetails($('#wa-details'), 'wa'); form.size = dv.size; form.type = dv.type; form.typeOther = dv.typeOther; }
    }
    function renderRecent() {
      var list = d.checks.slice(0, 6);
      $('#wa-recent').innerHTML = list.length ? '<ul class="recent">' + list.map(function (c) {
        return '<li><a class="mono" href="#/wafer/adapter/' + esc(c.adapterId) + '"><b>' + esc(c.adapterId) + '</b></a> ' + chip(c.condition) +
          '<span class="small mono">' + esc(c.remarks) + '</span><span class="small muted">' + esc(FOL.fmtDT(c.checkedAt)) + ' · ' + esc(c.checkedBy) + '</span></li>';
      }).join('') + '</ul>' : '<p class="muted" style="margin:0">No checks saved in this period yet.</p>';
    }
    f.addEventListener('change', function (e) {
      if (e.target.name === 'machine') { refreshPick(); resolve(); }
      if (e.target.id === 'wa-pick') { if (e.target.value) { $('#wa-number').value = e.target.value; resolve(); } return; }
      sync();
    });
    f.addEventListener('input', function (e) {
      if (e.target.id === 'wa-number') { e.target.value = e.target.value.replace(/\D/g, ''); resolve(); }
      else sync();
    });
    $('#wa-clear').onclick = function () { form = { machine: val().machine, size: '', type: '', typeOther: '', condition: '' }; renderCheck(d); };

    f.onsubmit = function (e) {
      e.preventDefault();
      var v = val(), errs = [];
      var m = machineOf(cfg, v.machine);
      if (!m) errs.push({ id: 'wa-machine', text: 'Choose the machine.' });
      if (!/^\d{1,4}$/.test(v.number) || +v.number < 1) errs.push({ id: 'wa-number', text: 'Enter the adapter number (digits only, e.g. 12).' });
      else if (!cur.adapter) errs.push({ id: 'wa-number', text: (m ? m.prefix : '') + (+v.number) + ' cannot be checked. See the message under the ID.' });
      else if (cur.away) errs.push({ id: 'wa-number', text: cur.adapter.adapterId + ' is at the vendor. Mark it received under Send to vendor.' });
      var det = null;
      if (cur.adapter && cur.editing) errs.push({ id: 'wa-details', text: 'Save or cancel the detail changes first.' });
      else if (cur.adapter && !hasDetails(cur.adapter)) {
        det = readDetails($('#wa-details'), 'wa');
        if (!det.size) errs.push({ id: 'wa-size', text: 'Choose the size.' });
        if (!det.type) errs.push({ id: 'wa-type', text: 'Choose the expanding type.' });
        else if (det.type === 'Others' && !det.typeOther) errs.push({ id: 'wa-other', text: 'Type the expanding type, or pick one of the listed types.' });
      }
      if (!v.condition) errs.push({ id: 'wa-condition', text: 'Choose the condition.' });
      else if (!$('#wa-reasons').hidden) {
        if (!v.reasons.length) errs.push({ id: 'wa-reasons', text: v.condition === 'Wear and Tear' ? 'Tick what is wrong with the adapter.' : 'Tick what PM is needed.' });
        else if (v.reasons.indexOf('Others') >= 0 && !v.reasonOther) errs.push({ id: 'wa-reason-other', text: 'Describe the "Others" reason.' });
      }
      if (cur.existing && !v.recheck) errs.push({ id: 'wa-recheck', text: 'This adapter is already checked in this period. Tick "Record as a re-check" to add another check.' });
      $('#wa-number').setAttribute('aria-invalid', errs.some(function (x) { return x.id === 'wa-number'; }) ? 'true' : 'false');
      $('#wa-errors').innerHTML = FOL.errorSummary(errs);
      if (errs.length) { $('#wa-errors .error-summary').focus(); return; }

      var btn = $('#wa-save');
      btn.disabled = true; btn.textContent = 'Saving…';
      var payload = { machine: v.machine, number: v.number, condition: v.condition, reasons: v.reasons,
        reasonOther: v.reasons.indexOf('Others') >= 0 ? v.reasonOther : '', note: v.note,
        recheckOf: cur.existing && v.recheck ? cur.existing.checkId : '' };
      if (det) { payload.size = det.size; payload.type = det.type; payload.typeOther = det.type === 'Others' ? det.typeOther : ''; }
      FOLApi.call('wa.check', { check: payload }).then(function (r) {
        if (r.check.period === d.period) d.checks.unshift(r.check);
        d.adapters.forEach(function (a, i) {
          if (a.adapterId === r.adapter.adapterId) {
            r.adapter.last = { checkId: r.check.checkId, checkedAt: r.check.checkedAt, period: r.check.period, condition: r.check.condition, checkedBy: r.check.checkedBy };
            d.adapters[i] = r.adapter;
          }
        });
        if (r.check.condition === 'Wear and Tear' && d.vendor) {
          d.vendor.pending = d.vendor.pending.filter(function (c) { return c.adapterId !== r.check.adapterId; });
          d.vendor.pending.unshift(r.check);
          updateBadge();
        }
        FOL.toast(r.check.adapterId + ' saved: ' + r.check.remarks, 'ok', r.check.condition === 'Wear and Tear'
          ? { label: 'Send to vendor list', run: function () { location.hash = '#/wafer/vendor'; } }
          : { label: 'View', run: function () { location.hash = '#/wafer/adapter/' + r.check.adapterId; } });
        $('#wa-number').value = '';
        $('#wa-note').value = '';
        $$('input[name="reason"]', f).forEach(function (x) { x.checked = false; });
        $('#wa-reason-other').value = '';
        $('#wa-recheck').checked = false;
        $('#wa-errors').innerHTML = '';
        refreshPick(); resolve(); sync(); renderRecent();
        $('#wa-number').focus();
      }, function (er) {
        var msg = [{ text: er.message }];
        if (er.code === 'ALREADY_CHECKED' && er.data && er.data.existing) { d.checks.unshift(er.data.existing); resolve(); msg = [{ id: 'wa-recheck', text: er.message }]; }
        else if (er.code === 'CONFLICT' || er.code === 'AT_VENDOR') { loadCurrent(true).then(function (nd) { d = nd; refreshPick(); lastResolved = '#'; resolve(); }); }
        else if (er.code === 'VALIDATION' && er.data && er.data.errors) msg = er.data.errors.map(function (t) { return { text: t }; });
        $('#wa-errors').innerHTML = FOL.errorSummary(msg);
        $('#wa-errors .error-summary').focus();
      }).then(function () { btn.disabled = false; btn.textContent = 'Save check'; });
    };

    refreshPick();
    resolve();
    sync();
    renderRecent();
    $('#wa-number').focus({ preventScroll: true });
  }

  /* ---------- send to vendor ---------- */
  FOL.addRoute(/^#\/wafer\/vendor$/, function () { shell('vendor', renderVendor); });

  function renderVendor(d) {
    var v = d.vendor || { pending: [], atVendor: [], received: [] };
    var card = function (inner, cls) { return '<li class="vcard ' + (cls || '') + '">' + inner + '</li>'; };
    var title = function (id, machine) { return '<div class="vtitle"><a class="mono" href="#/wafer/adapter/' + esc(id) + '"><b>' + esc(id) + '</b></a> <span class="muted small">' + esc(machine) + '</span></div>'; };
    var fromNote = function (period) { return period && period !== d.currentPeriod ? ' · from ' + esc(FOL.periodLabel(period)) : ''; };
    $('#wa-body').innerHTML = (v.missing ? '<div class="notice warn" style="margin-bottom:16px">The sheet has no <b>VendorTracking</b> tab yet. Open the Google Sheet and run <b>FOL Maintenance › Set up / check tabs</b>.</div>' : '') +
      '<p class="muted">Adapters checked as <b>Wear and Tear</b> are quarantined and wait here. Mark them when they go to the vendor and when they come back; coming back records them as <b>Good - In Use</b> for ' + esc(FOL.periodLabel(d.currentPeriod)) + '. Unfinished adapters carry over to the next month.</p>' +
      '<div class="vendor-grid">' +
      '<section class="card"><h2>Waiting to be sent <span class="chip bad">' + v.pending.length + '</span></h2>' +
      (v.pending.length ? '<ul class="vlist">' + v.pending.map(function (c) {
        return card(title(c.adapterId, c.machine) + '<div class="small">' + esc(c.reasons.join(', ') || String(c.remarks).replace(VEN_RE, '')) + '</div>' +
          '<div class="small muted">Quarantined ' + esc(FOL.fmtD(c.checkedAt)) + ' by ' + esc(c.checkedBy) + fromNote(c.period) + '</div>' +
          '<button type="button" class="btn primary small" data-send="' + esc(c.checkId) + '" data-id="' + esc(c.adapterId) + '">Mark as sent to vendor</button>', 'pend');
      }).join('') + '</ul>' : '<p class="empty">No adapters waiting. Adapters checked as Wear and Tear appear here.</p>') + '</section>' +
      '<section class="card"><h2>At vendor, not received yet <span class="chip warn">' + v.atVendor.length + '</span></h2>' +
      (v.atVendor.length ? '<ul class="vlist">' + v.atVendor.map(function (x) {
        return card(title(x.adapterId, x.machine) + (x.defects ? '<div class="small">' + esc(x.defects) + '</div>' : '') +
          '<div class="small muted">Sent ' + esc(FOL.fmtD(x.sentAt)) + ' by ' + esc(x.sentBy) + '</div>' +
          '<div class="row"><button type="button" class="btn primary small" data-recv="' + esc(x.vendorId) + '" data-id="' + esc(x.adapterId) + '">✓ Received back</button>' +
          '<button type="button" class="btn small" data-unsend="' + esc(x.vendorId) + '" data-id="' + esc(x.adapterId) + '">Undo send</button></div>', 'away');
      }).join('') + '</ul>' : '<p class="empty">No adapters at the vendor.</p>') + '</section>' +
      '<section class="card"><h2>Received back · ' + esc(FOL.periodLabel(d.currentPeriod)) + ' <span class="chip ok">' + v.received.length + '</span></h2>' +
      (v.received.length ? '<ul class="vlist">' + v.received.map(function (x) {
        return card(title(x.adapterId, x.machine) + '<div class="small muted">Sent ' + esc(FOL.fmtD(x.sentAt)) + ' · Received ' + esc(FOL.fmtD(x.receivedAt)) + ' by ' + esc(x.receivedBy) + '</div>' +
          '<div class="small">Recorded as ' + chip('Good - In Use') + '</div>' +
          '<button type="button" class="btn small" data-unrecv="' + esc(x.vendorId) + '" data-id="' + esc(x.adapterId) + '">Undo received</button>', 'back');
      }).join('') + '</ul>' : '<p class="empty">Nothing received back yet this period.</p>') + '</section></div>';

    var act = function (btn, action, payload, okMsg, undo) {
      btn.disabled = true;
      FOLApi.call(action, payload).then(function () {
        FOL.toast(okMsg, 'ok', undo);
        return loadCurrent(true).then(function (nd) { if (FOL.alive($('#wa-body'))) { updateBadge(); renderVendor(nd); } });
      }, function (er) {
        btn.disabled = false;
        FOL.toast(er.message, 'bad');
        if (er.code === 'CONFLICT') loadCurrent(true).then(function (nd) { if (FOL.alive($('#wa-body'))) { updateBadge(); renderVendor(nd); } });
      });
    };
    var undoTo = function (action, payload, msg) {
      return { label: 'Undo', run: function () {
        FOLApi.call(action, payload).then(function () { FOL.toast(msg); return loadCurrent(true).then(function (nd) { if (FOL.alive($('#wa-body'))) { updateBadge(); renderVendor(nd); } }); }, function (er) { FOL.toast(er.message, 'bad'); });
      } };
    };
    $$('[data-send]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id');
        FOLApi.call('vendor.send', { checkId: b.getAttribute('data-send') }).then(function (r) {
          FOL.toast(id + ' marked as sent to vendor.', 'ok', undoTo('vendor.undoSend', { vendorId: r.vendor.vendorId }, id + ' is back on the waiting list.'));
          return loadCurrent(true).then(function (nd) { if (FOL.alive($('#wa-body'))) { updateBadge(); renderVendor(nd); } });
        }, function (er) { FOL.toast(er.message, 'bad'); loadCurrent(true).then(function (nd) { if (FOL.alive($('#wa-body'))) { updateBadge(); renderVendor(nd); } }); });
        b.disabled = true;
      };
    });
    $$('[data-recv]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id'), vid = b.getAttribute('data-recv');
        act(b, 'vendor.receive', { vendorId: vid }, id + ' received back and recorded as Good - In Use.', undoTo('vendor.undoReceive', { vendorId: vid }, id + ' moved back to "at vendor".'));
      };
    });
    $$('[data-unsend]').forEach(function (b) {
      b.onclick = function () { act(b, 'vendor.undoSend', { vendorId: b.getAttribute('data-unsend') }, b.getAttribute('data-id') + ' is back on the waiting list.'); };
    });
    $$('[data-unrecv]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id');
        FOL.dialog({ title: 'Undo "received back" for ' + id + '?', text: 'The Good - In Use check that was added when it came back is removed, and ' + id + ' moves back to "at vendor". This is logged.', ok: 'Undo received' }).then(function (ok) {
          if (ok) act(b, 'vendor.undoReceive', { vendorId: b.getAttribute('data-unrecv') }, id + ' moved back to "at vendor".');
        });
      };
    });
  }

  /* ---------- inventory & coverage ---------- */
  var inv = { q: '', machine: '', status: '' };
  FOL.addRoute(/^#\/wafer\/inventory(?:\/(\d{4}-(?:\d{2}|W\d{2})))?$/, function (period) {
    shell('inventory', renderInventory, function (force) { return load(period || null, force || !!period); });
  });

  function renderInventory(d) {
    var cfg = d.config;
    var latest = latestByAdapter(d.checks), away = awayMap(d);
    var active = d.adapters.filter(function (a) { return a.active; });
    var cover = cfg.machines.map(function (m) {
      var list = active.filter(function (a) { return a.machine === m.name; });
      var counts = { 'Good - In Use': 0, 'Wear and Tear': 0, 'Under PM': 0 };
      var checked = 0, atV = 0;
      list.forEach(function (a) {
        var c = latest[a.adapterId.toUpperCase()];
        if (c) { checked++; counts[c.condition] = (counts[c.condition] || 0) + 1; } else if (away[a.adapterId.toUpperCase()]) atV++;
      });
      return { m: m, expected: list.length, checked: checked, atVendor: atV, counts: counts };
    });
    var tot = cover.reduce(function (s, c) { return { e: s.e + c.expected, k: s.k + c.checked, v: s.v + c.atVendor }; }, { e: 0, k: 0, v: 0 });
    var pct = function (a, b) { return b ? Math.round(a * 100 / b) : 0; };
    var statuses = ['Not checked', 'Good - In Use', 'Wear and Tear', 'Under PM', 'At vendor', 'Inactive'];
    var withN = function (k, n) { return '<span class="chip ' + (SCH.statusStyle[k] || 'none') + '">' + esc(k) + ' ' + n + '</span>'; };

    $('#wa-body').innerHTML =
      '<div class="row" style="margin-bottom:12px"><label for="wa-period" style="font-weight:600">Period</label>' +
      '<select id="wa-period" style="max-width:16rem">' + d.periods.map(function (p) { return '<option value="' + esc(p) + '"' + (p === d.period ? ' selected' : '') + '>' + esc(FOL.periodLabel(p)) + (p === d.currentPeriod ? ' (current)' : '') + '</option>'; }).join('') + '</select>' +
      '<span class="spacer"></span><span class="muted"><b class="num">' + tot.k + '</b> of <b class="num">' + tot.e + '</b> checked (' + pct(tot.k, tot.e) + '%) · <b class="num">' + (tot.e - tot.k - tot.v) + '</b> not yet checked' + (tot.v ? ' · <b class="num">' + tot.v + '</b> at vendor' : '') + '</span></div>' +
      '<div class="cover-grid">' + cover.map(function (c) {
        var w = function (n) { return c.expected ? (n * 100 / c.expected).toFixed(2) + '%' : '0'; };
        return '<div class="card cover"><h3><span>' + esc(c.m.name) + '</span><span class="chip outline">' + esc(c.m.prefix) + '</span></h3>' +
          '<div><span class="big">' + c.checked + '</span> <span class="muted">/ ' + c.expected + ' checked</span></div>' +
          '<div class="bar" role="img" aria-label="' + c.checked + ' of ' + c.expected + ' checked"><i class="ok" style="width:' + w(c.counts['Good - In Use']) + '"></i><i class="bad" style="width:' + w(c.counts['Wear and Tear']) + '"></i><i class="warn" style="width:' + w(c.counts['Under PM']) + '"></i></div>' +
          '<div class="legend">' + withN('Not checked', c.expected - c.checked - c.atVendor) + withN('Good - In Use', c.counts['Good - In Use']) +
          withN('Wear and Tear', c.counts['Wear and Tear']) + withN('Under PM', c.counts['Under PM']) + (c.atVendor ? withN('At vendor', c.atVendor) : '') + '</div></div>';
      }).join('') + '</div>' +
      '<p class="small muted">' + esc(SCH.coverageHelp) + '</p>' +
      '<div class="toolbar" style="--cols:2"><div><label for="wa-q">Search</label><input type="search" id="wa-q" placeholder="ID, size, type, remark or name" value="' + esc(inv.q) + '"></div>' +
      '<div class="filter-row"><div><label for="wa-fm">Machine</label><select id="wa-fm"><option value="">All machines</option>' + cfg.machines.map(function (m) { return '<option' + (inv.machine === m.name ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="wa-fs">Status this period</label><select id="wa-fs"><option value="">All</option>' + statuses.map(function (s) { return '<option' + (inv.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></div></div></div>' +
      '<div class="result-line"><span id="wa-count" aria-live="polite"></span><span class="row">' +
      '<button type="button" class="btn small" id="wa-csv">' + FOL.icon('download') + 'Download list (CSV)</button>' +
      '<button type="button" class="btn small" id="wa-csv-checks">' + FOL.icon('download') + 'Download checks (CSV)</button></span></div>' +
      '<div class="card flush"><table class="rtable"><thead><tr><th>Adapter ID</th><th>Machine</th><th>Size</th><th>Expanding Type</th><th>Status</th><th>Checked (date · by)</th><th>Remarks</th></tr></thead><tbody id="wa-rows"></tbody></table></div>';

    var rowsFor = function () {
      var q = FOL.norm(inv.q);
      return d.adapters.slice().sort(byNumber).filter(function (a) {
        var st = statusOf(a, latest, away), c = latest[a.adapterId.toUpperCase()];
        if (inv.machine && a.machine !== inv.machine) return false;
        if (inv.status === 'At vendor') { if (!away[a.adapterId.toUpperCase()]) return false; }
        else if (inv.status && st !== inv.status) return false;
        if (q) {
          var hay = FOL.norm([a.adapterId, a.machine, a.size, a.size && a.size + 'in', a.type, a.remarks, c && c.remarks, c && c.checkedBy].join(' '));
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      });
    };
    var draw = function () {
      var list = rowsFor();
      $('#wa-count').textContent = 'Showing ' + list.length + ' of ' + d.adapters.length + ' adapters';
      $('#wa-rows').innerHTML = list.length ? list.map(function (a) {
        var k = a.adapterId.toUpperCase(), st = statusOf(a, latest, away), c = latest[k];
        return '<tr class="clickable' + (st === 'Wear and Tear' ? ' flag-bad' : st === 'Under PM' ? ' flag' : '') + (a.active ? '' : ' archived') + '" data-id="' + esc(a.adapterId) + '">' +
          '<td class="head-cell" data-label="Adapter ID"><a class="row-link mono" href="#/wafer/adapter/' + esc(a.adapterId) + '">' + esc(a.adapterId) + '</a> <span class="muted small m-only">' + esc(a.machine) + '</span></td>' +
          '<td data-label="Machine" class="empty-cell">' + esc(a.machine) + '</td>' +
          '<td data-label="Size"' + (a.size ? '' : ' class="empty-cell"') + '>' + (a.size ? esc(a.size) + '"' : '<span class="muted">—</span>') + '</td>' +
          '<td data-label="Expanding Type"' + (a.type ? '' : ' class="empty-cell"') + '>' + (esc(a.type) || '<span class="muted">—</span>') + '</td>' +
          '<td data-label="Status">' + chip(st) + (c && away[k] ? ' ' + chip('At vendor') : '') + '</td>' +
          '<td data-label="Checked"' + (c ? '' : ' class="empty-cell"') + '>' + (c ? esc(FOL.fmtDT(c.checkedAt)) + '<br><span class="muted small">' + esc(c.checkedBy) + '</span>' : '<span class="muted">—</span>') + '</td>' +
          '<td data-label="Remarks" class="wrap' + (c || a.remarks ? '' : ' empty-cell') + '">' + esc(c ? c.remarks : a.remarks) + '</td></tr>';
      }).join('') : '<tr><td colspan="7"><div class="empty">No adapters match. Clear the search or filters.</div></td></tr>';
    };
    draw();
    $('#wa-q').oninput = function (e) { inv.q = e.target.value; draw(); };
    $('#wa-fm').onchange = function (e) { inv.machine = e.target.value; draw(); };
    $('#wa-fs').onchange = function (e) { inv.status = e.target.value; draw(); };
    $('#wa-period').onchange = function (e) { location.hash = '#/wafer/inventory/' + e.target.value; };
    $('#wa-rows').onclick = function (e) {
      if (e.target.closest('a')) return;
      var tr = e.target.closest('tr[data-id]');
      if (tr) location.hash = '#/wafer/adapter/' + tr.getAttribute('data-id');
    };
    $('#wa-csv').onclick = function () {
      FOL.download('wafer-adapters-' + d.period + '-' + FOL.stamp() + '.csv', FOL.csv(
        ['Period', 'Wafer Adaptor ID', 'Machine', 'Size (Inch)', 'Expanding Type', 'Status', 'Condition Check', 'Remarks', 'Check Date/Time', 'Checked By', 'At Vendor', 'Active'],
        rowsFor().map(function (a) {
          var k = a.adapterId.toUpperCase(), c = latest[k];
          return [d.period, a.adapterId, a.machine, a.size, a.type, statusOf(a, latest, away), c ? c.conditionCheck : '', c ? c.remarks : a.remarks, c ? FOL.fmtDT(c.checkedAt) : '', c ? c.checkedBy : '', away[k] ? 'Yes' : 'No', a.active ? 'Yes' : 'No'];
        })));
    };
    $('#wa-csv-checks').onclick = function () {
      FOL.download('wafer-adapter-checks-' + d.period + '-' + FOL.stamp() + '.csv', FOL.csv(
        ['Check ID', 'Check Date/Time', 'Period', 'Machine', 'Wafer Adaptor ID', 'Size (Inch)', 'Expanding Type', 'Condition', 'Condition Check', 'Reasons', 'Note', 'Remarks', 'Checked By', 'Re-check Of'],
        d.checks.map(function (c) { return [c.checkId, FOL.fmtDT(c.checkedAt), c.period, c.machine, c.adapterId, c.size, c.type, c.condition, c.conditionCheck, c.reasons.join('; '), c.note, c.remarks, c.checkedBy, c.recheckOf]; })));
    };
  }

  /* ---------- adapter page ---------- */
  FOL.addRoute(/^#\/wafer\/adapter\/([A-Za-z]{1,3}\d+)$/, function (id) {
    id = id.toUpperCase();
    shell('inventory', function (d) { renderAdapter(d, id); });
  });

  function renderAdapter(d, id) {
    var a = findAdapter(d, id);
    if (!a) { $('#wa-body').innerHTML = '<div class="notice warn"><h3>' + esc(id) + ' is not in the adapter list</h3><p><a href="#/wafer/inventory">Back to the inventory</a></p></div>'; return; }
    var away = awayMap(d)[id];
    var pend = d.vendor && d.vendor.pending.some(function (c) { return c.adapterId.toUpperCase() === id; });
    $('#wa-body').innerHTML =
      '<div class="crumb"><a href="#/wafer/inventory">Inventory</a> › ' + esc(a.adapterId) + '</div>' +
      '<div class="grid-2" style="align-items:start"><section class="card"><h2><span class="mono">' + esc(a.adapterId) + '</span> ' + (a.active ? '<span class="chip ok">Active</span>' : chip('Inactive')) +
      (away ? ' ' + chip('At vendor') : pend ? ' <span class="chip bad">Waiting to be sent</span>' : '') + '</h2>' +
      '<dl class="kv" style="margin-bottom:12px"><dt>Machine</dt><dd>' + esc(a.machine) + '</dd><dt>Remarks</dt><dd>' + (esc(a.remarks) || '—') + '</dd><dt>Added by</dt><dd>' + (esc(a.addedBy) || '—') + '</dd></dl>' +
      '<h3 class="section-title">Adapter details</h3><div id="wa-adp-details"></div>' +
      (away ? '<div class="notice warn" style="margin-top:12px">Sent to vendor ' + esc(FOL.fmtD(away.sentAt)) + ' by ' + esc(away.sentBy) + '. <a href="#/wafer/vendor">Mark it received</a> when it comes back.</div>' : '') +
      '<div class="row" style="margin-top:16px">' + (a.active ? (away ? '' : '<a class="btn primary" href="#/wafer/check/' + esc(a.adapterId) + '">Record a check</a>') + '<button type="button" class="btn danger" id="wa-arch">Mark inactive</button>'
        : '<button type="button" class="btn primary" id="wa-rest">Restore (mark active)</button>') + '</div>' +
      '<p class="help">Mark an adapter inactive when it is scrapped or lost; its history is kept.</p></section>' +
      '<section class="card"><h2>Check history</h2><div id="wa-hist">' + FOL.loading('Loading history…') + '</div></section></div>';
    var box = $('#wa-adp-details');
    var showDetails = function () {
      if (hasDetails(a)) {
        box.innerHTML = detailsSummary(a);
        box.querySelector('[data-edit-details]').onclick = function () { openDetailsEditor(box, d, a, function (na) { na.last = a.last; a = na; showDetails(); }, showDetails); };
      } else {
        box.innerHTML = '<p class="muted">Not saved yet. They are asked at the first check' + (a.active ? ', or <button type="button" class="btn quiet small" data-edit-details>enter them now</button>' : '') + '.</p>';
        var b = box.querySelector('[data-edit-details]');
        if (b) b.onclick = function () { openDetailsEditor(box, d, a, function (na) { na.last = a.last; a = na; showDetails(); }, showDetails); };
      }
    };
    showDetails();
    var histEl = $('#wa-hist');
    FOLApi.call('wa.history', { adapterId: a.adapterId }).then(function (h) {
      if (!FOL.alive(histEl)) return;
      histEl.innerHTML = h.checks.length ? '<table class="rtable"><thead><tr><th>Checked</th><th>Condition</th><th>Remarks</th><th>By</th></tr></thead><tbody>' +
        h.checks.map(function (c) {
          return '<tr><td class="head-cell" data-label="Checked">' + esc(FOL.fmtDT(c.checkedAt)) + ' <span class="muted small">' + esc(FOL.periodLabel(c.period)) + '</span></td>' +
            '<td data-label="Condition">' + chip(c.condition) + (c.recheckOf ? ' <span class="chip outline">Re-check</span>' : '') + '</td>' +
            '<td data-label="Remarks" class="wrap mono small">' + esc(c.remarks) + '<br><span class="muted">' + esc(c.size ? c.size + '" · ' : '') + esc(c.type) + '</span></td>' +
            '<td data-label="By">' + esc(c.checkedBy) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">No checks recorded for this adapter yet.</div>';
    }, function (er) { if (FOL.alive(histEl)) histEl.innerHTML = FOL.errorPanel(er); });
    var setActive = function (active) {
      var ask = active ? Promise.resolve({ reason: '' }) : FOL.dialog({
        title: 'Mark ' + a.adapterId + ' inactive?', text: 'It will no longer count as expected in coverage, and new checks are blocked until it is restored. Its history is kept.',
        fields: [{ name: 'reason', label: 'Reason', required: true, help: 'For example: scrapped, lost, returned to vendor for good.' }], ok: 'Mark inactive', danger: true
      });
      ask.then(function (v) {
        if (!v) return;
        FOLApi.call('wa.setActive', { adapterId: a.adapterId, active: active, reason: v.reason }).then(function (r) {
          d.adapters.forEach(function (x, i) { if (x.adapterId === a.adapterId) { r.adapter.last = x.last; d.adapters[i] = r.adapter; } });
          FOL.toast(a.adapterId + (active ? ' restored.' : ' marked inactive.'), 'ok');
          FOL.route();
        }, function (er) { FOL.toast(er.message, 'bad'); });
      });
    };
    var b1 = $('#wa-arch'), b2 = $('#wa-rest');
    if (b1) b1.onclick = function () { setActive(false); };
    if (b2) b2.onclick = function () { setActive(true); };
  }

  /* ---------- adapter list (add new adapters) ---------- */
  function parseNumbers(text) {
    var out = [], bad = [];
    String(text).replace(/\s*-\s*/g, '-').split(/[\s,;]+/).forEach(function (t) {
      if (!t) return;
      var m = /^[A-Za-z]{0,3}(\d+)-[A-Za-z]{0,3}(\d+)$/.exec(t);
      if (m) {
        var a = +m[1], b = +m[2]; if (a > b) { var x = a; a = b; b = x; }
        if (b - a > 200) { bad.push(t); return; }
        for (var i = a; i <= b; i++) if (out.indexOf(i) < 0) out.push(i);
        return;
      }
      m = /^[A-Za-z]{0,3}(\d+)$/.exec(t);
      if (m && +m[1] > 0) { if (out.indexOf(+m[1]) < 0) out.push(+m[1]); } else bad.push(t);
    });
    return { nums: out, bad: bad };
  }

  FOL.addRoute(/^#\/wafer\/add(?:\/([A-Z]{1,3})\/(\d+))?$/, function (prefix, num) {
    shell('add', function (d) {
      var cfg = d.config;
      var pm = prefix ? cfg.machines.filter(function (m) { return m.prefix === prefix; })[0] : null;
      var sel = (pm || cfg.machines[0] || {}).name;
      $('#wa-body').innerHTML =
        '<div class="grid-2" style="align-items:start"><section class="card"><h2>Add new adapters</h2>' +
        '<form id="wa-add" novalidate><div id="wa-add-err"></div>' +
        '<fieldset id="wa-add-m"><legend>Machine <span class="req" aria-hidden="true">*</span></legend>' + FOL.choices('amachine', cfg.machines.map(function (m) { return { value: m.name, label: m.name, sub: 'ID letter ' + m.prefix }; }), { value: sel }) + '</fieldset>' +
        '<div class="field"><label for="wa-add-n">Adapter numbers <span class="req" aria-hidden="true">*</span></label><input type="text" id="wa-add-n" inputmode="numeric" value="' + esc(num || '') + '" placeholder="e.g. 113, 115-118">' +
        '<span class="help">Numbers only; separate with commas, use a dash for a range. Adapters already listed are skipped. Size and expanding type are asked at the first check.</span></div>' +
        '<div class="field"><label for="wa-add-r">Remarks</label><input type="text" id="wa-add-r" maxlength="200" placeholder="e.g. New PO 4500123, received 28 Nov"><span class="help">Optional. Saved on each new adapter.</span></div>' +
        '<button type="submit" class="btn primary" id="wa-add-go">' + FOL.icon('plus') + 'Add to adapter list</button></form>' +
        '<p class="help" style="margin-top:12px">To retire an adapter, open it from the inventory and choose <b>Mark inactive</b>. Adapters are never deleted, so their history stays.</p></section>' +
        '<section class="card"><h2>Current adapter list</h2><div id="wa-idlist"></div></section></div>';
      var drawList = function () {
        $('#wa-idlist').innerHTML = cfg.machines.map(function (m) {
          var list = d.adapters.filter(function (a) { return a.machine === m.name; }).sort(byNumber);
          var act = list.filter(function (a) { return a.active; }).length;
          return '<h3 style="margin:12px 0 8px">' + esc(m.name) + ' <span class="muted small">' + act + ' active' + (list.length > act ? ', ' + (list.length - act) + ' inactive' : '') + '</span></h3>' +
            '<div class="id-chips">' + list.map(function (a) { return '<a href="#/wafer/adapter/' + esc(a.adapterId) + '" class="chip ' + (a.active ? 'info' : 'outline') + '"' + (a.active ? '' : ' style="text-decoration:line-through"') + '>' + esc(a.adapterId) + '</a>'; }).join('') + '</div>';
        }).join('');
      };
      drawList();
      $('#wa-add').onsubmit = function (e) {
        e.preventDefault();
        var mEl = $('#wa-add input[name="amachine"]:checked');
        var p = parseNumbers($('#wa-add-n').value);
        var errs = [];
        if (!mEl) errs.push({ id: 'wa-add-m', text: 'Choose the machine.' });
        if (p.bad.length) errs.push({ id: 'wa-add-n', text: 'Could not read: ' + p.bad.join(', ') + '. Use numbers like 113 or 113-120.' });
        else if (!p.nums.length) errs.push({ id: 'wa-add-n', text: 'Enter at least one adapter number.' });
        $('#wa-add-n').setAttribute('aria-invalid', errs.some(function (x) { return x.id === 'wa-add-n'; }) ? 'true' : 'false');
        $('#wa-add-err').innerHTML = FOL.errorSummary(errs);
        if (errs.length) { $('#wa-add-err .error-summary').focus(); return; }
        var btn = $('#wa-add-go'); btn.disabled = true;
        FOLApi.call('wa.addAdapters', { machine: mEl.value, numbers: p.nums, remarks: $('#wa-add-r').value.trim() }).then(function (r) {
          FOL.toast((r.added.length ? 'Added ' + r.added.join(', ') + '.' : 'Nothing new to add.') + (r.skipped.length ? ' Already listed: ' + r.skipped.join(', ') + '.' : ''), r.added.length ? 'ok' : '');
          $('#wa-add-n').value = '';
          return loadCurrent(true).then(function (nd) { d.adapters = nd.adapters; drawList(); });
        }, function (er) {
          $('#wa-add-err').innerHTML = FOL.errorSummary([{ text: er.message }]);
          $('#wa-add-err .error-summary').focus();
        }).then(function () { btn.disabled = false; });
      };
    });
  });
})();
