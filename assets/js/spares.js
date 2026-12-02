/* FOL Maintenance — SMT Compactor Spare Parts Listing.
 * Racks view (tap a rack → its levels and boxes → a box's parts), search with Locate, add/edit parts. */
(function () {
  'use strict';
  var FOL = window.FOL, esc = FOL.esc, $ = FOL.$, $$ = FOL.$$;
  var SCH = window.FOL_SCHEMA.spares, F = SCH.fields;
  var PAGE = 60;
  var flt = { q: '', model: '', rack: '', level: '', status: '', archived: false, shown: PAGE };
  var SHEET_HEAD = ['ID', 'Location', 'Rack', 'Level', 'Box', 'Compartment', 'MC Model', 'Description', 'Part No', 'Qty', 'Unit', 'Reorder At', 'Availability', 'Remarks', 'Active', 'Source', 'Last Updated', 'Updated By'];
  var SCLS = { 'Available': 'ok', 'Low stock': 'low', 'Out of stock': 'out', 'On order': 'order', 'Not counted': 'nc' };

  function load(force) {
    var c = FOL.cache.sp;
    if (!force && c && Date.now() - c.at < 60000) return Promise.resolve(c.data);
    return FOLApi.call('sp.list').then(function (d) {
      FOL.state.cfg = d.config;
      d.layout = d.layout || [];
      FOL.cache.sp = { data: d, at: Date.now() };
      return d;
    });
  }

  /* ---------- layout helpers (shared with Settings) ---------- */
  function loc(p) { return p.rack ? p.rack + (p.level || '') + (p.box ? '-' + p.box : '') + (p.comp ? ' (' + p.comp + ')' : '') : ''; }
  function boxKey(b) { return b ? String(b) : '0'; }
  function binCode(r, l, k) { return r + l + (k !== '0' ? '-' + k : ''); }
  function isLow(p, cfg) { return p.status === 'Low stock' || (cfg.lowStockHighlight && p.qty !== null && p.min !== null && p.qty <= p.min); }
  function chip(s) { return '<span class="chip ' + (SCH.statusStyle[s] || 'none') + '">' + esc(s) + '</span>'; }
  function tape(text, cls) { return '<span class="tape ' + (cls || '') + '">' + esc(text) + '</span>'; }
  function active(d) { return d.parts.filter(function (p) { return p.active; }); }

  var L = FOL.layout = {
    racks: function (d) {
      var set = {}, cfg = d.config;
      for (var i = 1; i <= cfg.racks; i++) set[i] = 1;
      d.parts.forEach(function (p) { if (p.rack) set[p.rack] = 1; });
      var list = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
      return cfg.rackOrder === 'asc' ? list : list.reverse();
    },
    levels: function (d, rack) {
      var cfg = d.config, set = {};
      d.layout.forEach(function (x) { if (x.rack === rack) set[x.level] = 1; });
      d.parts.forEach(function (p) { if (p.active && p.rack === rack) set[p.level] = 1; });
      var list = cfg.levels.filter(function (l) { return set[l]; });
      Object.keys(set).forEach(function (l) { if (list.indexOf(l) < 0) list.push(l); });
      if (!list.length) list = cfg.levels.slice();
      list.sort(function (a, b) { return a.localeCompare(b); });
      return cfg.levelOrder === 'bottom' ? list.reverse() : list;
    },
    boxes: function (d, rack, level) {
      var cfg = d.config, set = {};
      d.layout.forEach(function (x) { if (x.rack === rack && x.level === level) set[boxKey(x.box)] = 1; });
      d.parts.forEach(function (p) { if (p.active && p.rack === rack && p.level === level) set[boxKey(p.box)] = 1; });
      var keys = Object.keys(set).filter(function (k) { return k !== '0'; }).sort(function (a, b) { return a - b; });
      if (cfg.boxOrder === 'desc') keys.reverse();
      if (set['0']) keys.unshift('0');
      return keys;
    },
    comps: function (d, rack, level, key) {
      var set = {};
      d.layout.forEach(function (x) { if (x.rack === rack && x.level === level && boxKey(x.box) === key) x.comps.forEach(function (c) { set[c] = 1; }); });
      d.parts.forEach(function (p) { if (p.active && p.rack === rack && p.level === level && boxKey(p.box) === key && p.comp) set[p.comp] = 1; });
      return d.config.compartments.filter(function (c) { return set[c]; });
    },
    partsIn: function (d, rack, level, key) {
      return d.parts.filter(function (p) { return p.active && p.rack === rack && p.level === level && boxKey(p.box) === key; });
    },
    load: load, loc: loc
  };

  function head(tab, title) {
    FOL.setChrome('SMT Compactor Spare Parts');
    var t = function (key, href, label) { return '<a href="' + href + '"' + (tab === key ? ' aria-current="page"' : '') + '>' + label + '</a>'; };
    return '<div class="page-head"><div><div class="crumb"><a href="#/home">Modules</a> › ' + (title ? '<a href="#/spares">Spare parts</a> › ' + esc(title) : 'Spare parts') + '</div>' +
      '<h1>' + (title ? esc(title) : 'SMT Compactor Spare Parts Listing') + '</h1><p>Signed in as ' + esc(FOL.state.user) + '</p></div>' +
      '<button type="button" class="btn small" id="sp-refresh">' + FOL.icon('refresh') + 'Refresh</button></div>' +
      '<nav class="tabs" aria-label="Spare parts pages">' + t('racks', '#/spares', 'Racks') + t('search', '#/spares/search', 'Search') + t('add', '#/spares/new', 'Add part') + '</nav>';
  }

  function shell(tab, title, render) {
    FOL.main().innerHTML = head(tab, title) + '<div id="sp-body">' + FOL.loading('Loading the compactor listing…') + '</div>';
    var run = function (force) {
      var body = $('#sp-body');
      body.innerHTML = FOL.loading('Loading the compactor listing…');
      load(force).then(function (d) { if (FOL.alive(body)) render(d); }, function (err) {
        if (!FOL.alive(body)) return;
        body.innerHTML = FOL.errorPanel(err, 'sp-retry');
        var r = $('#sp-retry'); if (r) r.onclick = function () { run(true); };
      });
    };
    $('#sp-refresh').onclick = function () { run(true); };
    run(false);
  }

  /* ---------- racks overview ---------- */
  var WHEEL = '<svg class="wheel" viewBox="0 0 40 40" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="20" cy="20" r="15" stroke-width="3"/><circle cx="20" cy="20" r="3.5" fill="currentColor" stroke="none"/><path d="M20 20V5.5M20 20l12.6 7.2M20 20L7.4 27.2" stroke-width="2.4"/><circle cx="20" cy="5.5" r="2.6" fill="currentColor" stroke="none"/></svg>';

  FOL.addRoute(/^#\/spares\/?$/, function () { shell('racks', '', renderRacks); });

  function renderRacks(d) {
    var cfg = d.config, parts = active(d);
    var n = function (s) { return parts.filter(function (p) { return p.status === s; }).length; };
    var low = parts.filter(function (p) { return p.status !== 'Out of stock' && isLow(p, cfg); }).length;
    var alerts = [['out of stock', n('Out of stock'), 'out', 'Out of stock'], ['low stock', low, 'low', cfg.lowStockHighlight ? 'At or below Reorder At' : 'Low stock'], ['on order', n('On order'), 'order', 'On order']]
      .filter(function (a) { return a[1]; })
      .map(function (a) { return '<a class="alert-chip" href="#/spares/search" data-filter="' + esc(a[3]) + '"><span class="dot ' + a[2] + '"></span><b>' + a[1] + '</b> ' + esc(a[0]) + '</a>'; }).join('');
    var panels = L.racks(d).map(function (r) {
      var list = parts.filter(function (p) { return p.rack === r; });
      var anyOut = list.some(function (p) { return p.status === 'Out of stock'; });
      var anyLow = !anyOut && list.some(function (p) { return isLow(p, cfg); });
      var shelves = L.levels(d, r).map(function (l) {
        var lp = list.filter(function (p) { return p.level === l; });
        var o = lp.some(function (p) { return p.status === 'Out of stock'; });
        var lo = !o && lp.some(function (p) { return isLow(p, cfg); });
        return '<span class="shelf"><span>' + esc(l) + '</span>' + (o ? '<i class="out"></i>' : lo ? '<i class="low"></i>' : '') + '</span>';
      }).join('');
      return '<a class="endpanel" href="#/spares/rack/' + r + '" aria-label="Rack ' + r + ', ' + FOL.plural(list.length, 'part') + (anyOut ? ', has out-of-stock parts' : anyLow ? ', has low-stock parts' : '') + '">' +
        (anyOut ? '<span class="flag out"></span>' : anyLow ? '<span class="flag low"></span>' : '') +
        '<span class="plate">' + r + '</span>' + WHEEL + '<span class="shelves">' + shelves + '</span><span class="count">' + FOL.plural(list.length, 'part') + '</span></a>';
    }).join('');
    $('#sp-body').innerHTML =
      '<a class="searchbox" href="#/spares/search">' + FOL.icon('search') + '<span>Search part number, name or location (7D-2)</span></a>' +
      (alerts ? '<div class="alerts">' + alerts + '</div>' : '') +
      '<h2 class="section-title" style="margin-top:16px">Tap a rack to open it · ' + FOL.plural(parts.length, 'part') + '</h2>' +
      '<div class="racks">' + panels + '</div>' +
      '<div class="legend" style="margin-top:20px"><span><span class="dot out"></span> Has out-of-stock parts</span><span><span class="dot low"></span> Has low-stock parts</span>' +
      '<span class="muted">Rack numbering ' + (cfg.rackOrder === 'asc' ? '1 → ' + cfg.racks : cfg.racks + ' → 1') + ' · change under <a href="#/settings">Settings › Compactor layout</a></span></div>';
    $$('.alert-chip').forEach(function (a) { a.onclick = function () { flt.status = a.getAttribute('data-filter'); flt.q = ''; flt.rack = ''; flt.shown = PAGE; }; });
  }

  /* ---------- one rack: levels and boxes ---------- */
  FOL.addRoute(/^#\/spares\/rack\/(\d{1,2})(?:\/([A-Za-z])-(\d{1,2}))?(?:\/([A-Za-z0-9-]+))?$/, function (rack, hlLevel, hlBox, hlId) {
    rack = +rack;
    shell('racks', 'Rack ' + rack, function (d) { renderRack(d, rack, hlLevel ? { level: hlLevel.toUpperCase(), key: hlBox, id: hlId } : null); });
  });

  function renderRack(d, r, hl) {
    var cfg = d.config, racks = L.racks(d), i = racks.indexOf(r);
    var prev = racks[i - 1], next = racks[i + 1];
    var list = active(d).filter(function (p) { return p.rack === r; });
    var levels = L.levels(d, r);
    var rows = levels.map(function (l) {
      var keys = L.boxes(d, r, l);
      var bins = keys.map(function (k) {
        var ps = L.partsIn(d, r, l, k), comps = L.comps(d, r, l, k), models = [];
        ps.forEach(function (p) { if (p.model && models.indexOf(p.model) < 0) models.push(p.model); });
        var code = binCode(r, l, k);
        var o = ps.some(function (p) { return p.status === 'Out of stock'; }), lo = ps.some(function (p) { return p.status !== 'Out of stock' && isLow(p, cfg); }), od = ps.some(function (p) { return p.status === 'On order'; });
        if (!ps.length) return '<button type="button" class="bin empty" data-bin="' + esc(l + '|' + k) + '" aria-label="' + esc(code) + ', empty">' + tape(code, 'small') + '<span>Empty</span></button>';
        return '<button type="button" class="bin" data-bin="' + esc(l + '|' + k) + '" aria-label="' + esc(code + ', ' + FOL.plural(ps.length, 'part')) + '">' + tape(code, 'small') +
          '<span class="model">' + esc(models.slice(0, 2).join(' / ') || 'Parts') + '</span>' +
          (comps.length ? '<span class="comps">' + comps.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</span>' : '') +
          '<span class="n">' + FOL.plural(ps.length, 'part') + (o ? ' <i class="out" title="Out of stock"></i>' : '') + (lo ? ' <i class="low" title="Low stock"></i>' : '') + (od ? ' <i class="order" title="On order"></i>' : '') + '</span></button>';
      }).join('');
      return '<div class="level"><span class="level-tag" aria-label="Level ' + esc(l) + '">' + esc(l) + '</span><div class="bins' + (keys.length >= 4 ? ' n4' : '') + '">' + (bins || '<span class="muted small" style="align-self:center">No boxes set up</span>') + '</div></div>';
    }).join('');
    $('#sp-body').innerHTML =
      '<div class="rack-top"><div><b>Rack ' + r + '</b> <span class="muted">' + FOL.plural(levels.length, 'level') + ', ' + FOL.plural(list.length, 'part') + '</span></div>' +
      '<div class="row">' + (prev !== undefined ? '<a class="btn small" href="#/spares/rack/' + prev + '" aria-label="Rack ' + prev + '">‹ Rack ' + prev + '</a>' : '') +
      (next !== undefined ? '<a class="btn small" href="#/spares/rack/' + next + '" aria-label="Rack ' + next + '">Rack ' + next + ' ›</a>' : '') + '</div></div>' +
      '<div class="cabinet">' + rows + '</div>' +
      '<p class="help">Tap a box to see its parts. Level ' + esc(cfg.levels[0] || 'A') + ' is at the ' + (cfg.levelOrder === 'bottom' ? 'bottom' : 'top') + '; boxes run ' + (cfg.boxOrder === 'desc' ? 'right to left' : 'left to right') + ' (Settings › Compactor layout).</p>' +
      '<div class="row" style="margin-top:12px"><a class="btn" href="#/spares/new/' + r + '">' + FOL.icon('plus') + 'Add part to rack ' + r + '</a><a class="btn quiet" href="#/spares">All racks</a></div>';
    $$('.bin').forEach(function (b) {
      b.onclick = function () { var x = b.getAttribute('data-bin').split('|'); openBox(d, r, x[0], x[1]); };
    });
    if (hl) {
      var el = document.querySelector('.bin[data-bin="' + hl.level + '|' + (hl.key || '0') + '"]');
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('pulse');
        setTimeout(function () { if (FOL.alive(el)) openBox(d, r, hl.level, hl.key || '0', hl.id); }, 900);
      }
    }
  }

  function itemRow(p) {
    return '<a class="item" href="#/spares/part/' + esc(p.id) + '" data-pid="' + esc(p.id) + '"><span class="sbar ' + (SCLS[p.status] || 'nc') + '"></span>' +
      '<span class="item-main"><span class="desc">' + esc(p.desc) + '</span><span class="sub">' + (p.pn ? '<span class="mono">' + esc(p.pn) + '</span>' : '<span class="muted">No part no.</span>') + (p.model ? ' · ' + esc(p.model) : '') + '</span></span>' +
      '<span class="item-right"><span class="qty">' + (p.qty === null ? '<span class="muted small">Not counted</span>' : p.qty + ' <small>' + esc(p.unit) + '</small>') + '</span>' + chip(p.status) + '</span></a>';
  }

  function openBox(d, r, l, k, hlId) {
    var ps = L.partsIn(d, r, l, k), comps = L.comps(d, r, l, k), code = binCode(r, l, k), models = [];
    ps.forEach(function (p) { if (p.model && models.indexOf(p.model) < 0) models.push(p.model); });
    var groups = [];
    if (comps.length) {
      comps.forEach(function (c) { groups.push({ h: 'Compartment ' + c, list: ps.filter(function (p) { return p.comp === c; }) }); });
      var rest = ps.filter(function (p) { return !p.comp; });
      if (rest.length) groups.push({ h: 'No compartment', list: rest });
    } else groups.push({ h: null, list: ps });
    var body = groups.map(function (g) {
      return (g.h ? '<div class="group-h">' + esc(g.h) + '</div>' : '') + (g.list.length ? g.list.map(itemRow).join('') : '<div class="item empty-item muted">Nothing listed here</div>');
    }).join('');
    FOL.sheet({
      titleHtml: tape(code, 'big') + '<h2 id="dlg-title">' + esc(models.join(' / ') || 'Box ' + code) + '</h2><div class="muted small">Rack ' + r + ', level ' + esc(l) + (k !== '0' ? ', box ' + esc(k) : ', no box number') + ' · ' + FOL.plural(ps.length, 'part') + '</div>',
      html: '<div class="items">' + (ps.length || comps.length ? body : '<p class="muted" style="padding:16px">This box is empty.</p>') + '</div>',
      footer: '<a class="btn" href="#/spares/new/' + r + '/' + esc(l) + (k !== '0' ? '/' + esc(k) : '') + '">' + FOL.icon('plus') + 'Add part here</a>',
      mount: function (dlg) {
        if (!hlId) return;
        var row = dlg.querySelector('[data-pid="' + hlId + '"]');
        if (row) { row.classList.add('hl'); setTimeout(function () { row.scrollIntoView({ block: 'center' }); row.focus(); }, 50); }
      }
    });
  }
  function locateHref(p) { return '#/spares/rack/' + p.rack + '/' + p.level + '-' + (p.box || 0) + '/' + p.id; }

  /* ---------- search / listing ---------- */
  var LOC_RE = /^(\d{1,2})\s*([a-z])(?:\s*-?\s*(\d{1,2}))?(?:\s*\(?\s*(iv|i{1,3})\s*\)?)?$/i;
  FOL.addRoute(/^#\/spares\/search$/, function () { shell('search', '', renderList); });

  function sortParts(a, b, cfg) {
    var comps = cfg.compartments;
    return (a.rack || 0) - (b.rack || 0) || (a.level || '').localeCompare(b.level || '') || (a.box || 0) - (b.box || 0) ||
      comps.indexOf(a.comp) - comps.indexOf(b.comp) || (a.desc || '').localeCompare(b.desc || '');
  }

  function renderList(d) {
    var cfg = d.config;
    var models = {};
    d.parts.forEach(function (p) { if (p.model) models[p.model] = (models[p.model] || 0) + 1; });
    var statusOpts = cfg.availability.concat(cfg.lowStockHighlight ? ['At or below Reorder At'] : []);
    $('#sp-body').innerHTML =
      '<div class="toolbar" style="--cols:4"><div><label for="sp-q">Search</label><input type="search" id="sp-q" value="' + esc(flt.q) + '" placeholder="Part no., description, MC model or location (7D-2)" autocomplete="off"></div>' +
      '<div class="filter-row"><div><label for="sp-rack">Rack</label><select id="sp-rack"><option value="">All racks</option>' + L.racks(d).map(function (r) { return '<option value="' + r + '"' + (String(flt.rack) === String(r) ? ' selected' : '') + '>Rack ' + r + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="sp-level">Level</label><select id="sp-level"><option value="">All levels</option>' + cfg.levels.map(function (l) { return '<option' + (flt.level === l ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="filter-row"><div><label for="sp-model">MC Model</label><select id="sp-model"><option value="">All models</option>' +
      Object.keys(models).sort().map(function (m) { return '<option value="' + esc(m) + '"' + (flt.model === m ? ' selected' : '') + '>' + esc(m) + ' (' + models[m] + ')</option>'; }).join('') + '</select></div>' +
      '<div><label for="sp-status">Availability</label><select id="sp-status"><option value="">All</option>' + statusOpts.map(function (s) { return '<option' + (flt.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></div></div></div>' +
      '<div class="result-line"><span id="sp-count" aria-live="polite"></span><span class="row">' +
      '<label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" id="sp-arch"' + (flt.archived ? ' checked' : '') + ' style="width:20px;height:20px"> Show archived</label>' +
      '<button type="button" class="btn small" id="sp-csv">' + FOL.icon('download') + 'Download list (CSV)</button></span></div>' +
      '<div class="card flush"><table class="rtable"><thead><tr><th>Location</th><th>Description</th><th>Part No</th><th>MC Model</th><th>Qty</th><th>Availability</th></tr></thead><tbody id="sp-rows"></tbody></table></div>' +
      '<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn" id="sp-more" hidden>Show more</button></div>';

    var filtered = function () {
      var q = flt.q.trim(), nq = FOL.norm(q), lm = LOC_RE.exec(q);
      return d.parts.filter(function (p) {
        if (!flt.archived && !p.active) return false;
        if (flt.rack && String(p.rack) !== String(flt.rack)) return false;
        if (flt.level && p.level !== flt.level) return false;
        if (flt.model && p.model !== flt.model) return false;
        if (flt.status === 'At or below Reorder At') { if (!isLow(p, cfg) || p.status === 'Out of stock') return false; }
        else if (flt.status && p.status !== flt.status) return false;
        if (lm && cfg.levels.indexOf(lm[2].toUpperCase()) >= 0) {
          if (String(p.rack) !== lm[1] || p.level !== lm[2].toUpperCase()) return false;
          if (lm[3] && String(p.box) !== lm[3]) return false;
          if (lm[4] && p.comp !== lm[4].toLowerCase()) return false;
          return true;
        }
        if (nq && FOL.norm([p.pn, p.desc, p.model, p.id, p.remarks, loc(p)].join(' ')).indexOf(nq) < 0) return false;
        return true;
      }).sort(function (a, b) { return sortParts(a, b, cfg); });
    };
    var draw = function () {
      var list = filtered(), page = list.slice(0, flt.shown);
      $('#sp-count').textContent = 'Showing ' + page.length + ' of ' + list.length + (list.length !== d.parts.length ? ' matching (' + d.parts.length + ' in total)' : '');
      $('#sp-rows').innerHTML = page.length ? page.map(function (p) {
        var low = isLow(p, cfg) && p.status !== 'Out of stock';
        return '<tr class="clickable' + (p.status === 'Out of stock' ? ' flag-bad' : low ? ' flag' : '') + (p.active ? '' : ' archived') + '" data-id="' + esc(p.id) + '">' +
          '<td class="head-cell" data-label="Location"><a class="row-link" href="#/spares/part/' + esc(p.id) + '">' + tape(loc(p), 'small') + '</a> ' +
          (p.active ? '<a class="locate" href="' + locateHref(p) + '" aria-label="Locate ' + esc(p.desc) + ' on rack ' + p.rack + '">' + FOL.icon('pin') + 'Locate</a>' : '<span class="chip outline">Archived</span>') + '</td>' +
          '<td data-label="Description" class="wrap cell-main">' + esc(p.desc) + '</td>' +
          '<td data-label="Part No" class="mono' + (p.pn ? '' : ' empty-cell') + '">' + (esc(p.pn) || '<span class="muted">—</span>') + '</td>' +
          '<td data-label="MC Model" class="wrap' + (p.model ? '' : ' empty-cell') + '">' + esc(p.model) + '</td>' +
          '<td data-label="Qty" class="num">' + (p.qty === null ? '<span class="muted">Not counted</span>' : '<b>' + p.qty + '</b> ' + esc(p.unit)) + (p.min !== null ? '<br><span class="muted small">Reorder at ' + p.min + '</span>' : '') + '</td>' +
          '<td data-label="Availability">' + chip(p.status) + (low && p.status !== 'Low stock' ? ' <span class="chip warn">Restock</span>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="6"><div class="empty">No parts match. Try fewer words, another spelling, or clear the filters.</div></td></tr>';
      var more = $('#sp-more');
      more.hidden = list.length <= flt.shown;
      more.textContent = 'Show ' + Math.min(PAGE, list.length - flt.shown) + ' more';
    };
    var reset = function () { flt.shown = PAGE; draw(); };
    draw();
    $('#sp-q').oninput = function (e) { flt.q = e.target.value; reset(); };
    $('#sp-rack').onchange = function (e) { flt.rack = e.target.value; reset(); };
    $('#sp-model').onchange = function (e) { flt.model = e.target.value; reset(); };
    $('#sp-level').onchange = function (e) { flt.level = e.target.value; reset(); };
    $('#sp-status').onchange = function (e) { flt.status = e.target.value; reset(); };
    $('#sp-arch').onchange = function (e) { flt.archived = e.target.checked; reset(); };
    $('#sp-more').onclick = function () { flt.shown += PAGE; draw(); };
    $('#sp-rows').onclick = function (e) {
      if (e.target.closest('a')) return;
      var tr = e.target.closest('tr[data-id]');
      if (tr) location.hash = '#/spares/part/' + tr.getAttribute('data-id');
    };
    $('#sp-csv').onclick = function () {
      FOL.download('smt-compactor-parts-' + FOL.stamp() + '.csv', FOL.csv(SHEET_HEAD, filtered().map(function (p) {
        return [p.id, loc(p), p.rack, p.level, p.box === null ? '' : p.box, p.comp, p.model, p.desc, p.pn, p.qty === null ? '' : p.qty, p.unit,
          p.min === null ? '' : p.min, p.status, p.remarks, p.active ? 'TRUE' : 'FALSE', p.src, p.updatedAt ? FOL.fmtDT(p.updatedAt) : '', p.updatedBy];
      })));
    };
    $('#sp-q').focus({ preventScroll: true });
  }

  /* ---------- add / edit ---------- */
  FOL.addRoute(/^#\/spares\/new(?:\/(\d{1,2})(?:\/([A-Za-z]))?(?:\/(\d{1,2}))?)?$/, function (rack, level, box) {
    shell('add', 'Add a spare part', function (d) { renderForm(d, null, { rack: rack ? +rack : '', level: level ? level.toUpperCase() : '', box: box ? +box : null }); });
  });
  FOL.addRoute(/^#\/spares\/part\/([A-Za-z0-9-]+)$/, function (id) {
    shell('search', id, function (d) {
      var p = d.parts.filter(function (x) { return x.id.toUpperCase() === id.toUpperCase(); })[0];
      if (!p) { $('#sp-body').innerHTML = '<div class="notice warn"><h3>Part ' + esc(id) + ' was not found</h3><p>It may have been removed from the sheet. <a href="#/spares/search">Back to search</a></p></div>'; return; }
      var h1 = FOL.$('main h1'); if (h1) h1.textContent = loc(p) + ' · ' + p.desc;
      renderForm(d, p);
    });
  });

  function opt(list, val, blankLabel) {
    return (blankLabel !== undefined ? '<option value="">' + esc(blankLabel) + '</option>' : '') +
      list.map(function (o) { return '<option value="' + esc(o) + '"' + (String(val) === String(o) ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('');
  }
  function lbl(k, req) { return esc(F[k].label) + (req ? ' <span class="req" aria-hidden="true">*</span>' : ''); }
  function help(k, id) { return F[k].help ? '<span class="help" id="' + id + '">' + esc(F[k].help) + '</span>' : ''; }

  function renderForm(d, part, preset) {
    var cfg = d.config;
    var isNew = !part;
    preset = preset || {};
    var p = part || { rack: preset.rack || '', level: preset.level || '', box: preset.box || null, comp: '', model: '', desc: '', pn: '', qty: null, unit: '', min: null, status: 'Available', remarks: '', active: true };
    var models = {}; d.parts.forEach(function (x) { if (x.model) models[x.model] = true; });
    var locked = !isNew && !p.active;
    $('#sp-body').innerHTML =
      '<div class="grid-2" style="align-items:start"><form id="sp-form" class="card" novalidate><div id="sp-err"></div>' +
      (locked ? '<div class="notice warn" style="margin-bottom:16px"><b>This part is archived.</b> Restore it to edit. Archived parts are hidden from the racks and the listing but kept with their history.</div>' : '') +
      '<fieldset id="sp-loc"><legend>' + lbl('location', true) + ' <span class="tape small" id="sp-loc-code">—</span></legend>' +
      '<div class="form-grid cols-4">' +
      '<div class="field"><label for="sp-rackf">' + lbl('rack', true) + '</label><select id="sp-rackf">' + opt(L.racks(d).slice().sort(function (a, b) { return a - b; }), p.rack, 'Choose') + '</select></div>' +
      '<div class="field"><label for="sp-levelf">' + lbl('level', true) + '</label><select id="sp-levelf">' + opt(cfg.levels, p.level, 'Choose') + '</select></div>' +
      '<div class="field"><label for="sp-box">' + lbl('box') + '</label><select id="sp-box">' + opt(cfg.boxes, p.box === null ? '' : p.box, '—') + '</select></div>' +
      '<div class="field"><label for="sp-comp">' + lbl('comp') + '</label><select id="sp-comp">' + opt(cfg.compartments, p.comp, '—') + '</select></div></div>' +
      '<span class="help">' + esc(F.location.help) + '</span></fieldset>' +
      '<div class="field"><label for="sp-desc">' + lbl('desc', true) + '</label><input type="text" id="sp-desc" maxlength="200" value="' + esc(p.desc) + '" aria-describedby="sp-desc-h">' + help('desc', 'sp-desc-h') + '</div>' +
      '<div class="form-grid cols-2"><div class="field"><label for="sp-pn">' + lbl('pn') + '</label><input type="text" id="sp-pn" maxlength="60" autocomplete="off" value="' + esc(p.pn) + '" aria-describedby="sp-pn-h sp-dup">' + help('pn', 'sp-pn-h') + '<span id="sp-dup" aria-live="polite"></span></div>' +
      '<div class="field"><label for="sp-modelf">' + lbl('model') + '</label><input type="text" id="sp-modelf" maxlength="100" list="sp-models" value="' + esc(p.model) + '" aria-describedby="sp-model-h"><datalist id="sp-models">' +
      Object.keys(models).sort().map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' + help('model', 'sp-model-h') + '</div></div>' +
      '<div class="form-grid cols-2"><div class="field"><label for="sp-qty">' + lbl('qty') + '</label><div class="stepper"><button type="button" data-step="-1" aria-label="Decrease quantity">−</button>' +
      '<input type="text" id="sp-qty" inputmode="numeric" maxlength="6" value="' + (p.qty === null ? '' : p.qty) + '" aria-describedby="sp-qty-h"><button type="button" data-step="1" aria-label="Increase quantity">+</button></div>' + help('qty', 'sp-qty-h') + '</div>' +
      '<div class="field"><label for="sp-unit">' + lbl('unit') + '</label><select id="sp-unit">' + opt(cfg.units, p.unit, '—') + '</select>' + help('unit', 'sp-unit-h') + '</div></div>' +
      '<div class="form-grid cols-2"><div class="field"><label for="sp-statusf">' + lbl('status', true) + '</label><select id="sp-statusf">' + opt(cfg.availability, p.status) + '</select>' +
      '<span class="help" id="sp-status-note" aria-live="polite"></span></div>' +
      '<div class="field"><label for="sp-min">' + lbl('min') + '</label><input type="text" id="sp-min" inputmode="numeric" maxlength="6" value="' + (p.min === null ? '' : p.min) + '" aria-describedby="sp-min-h">' + help('min', 'sp-min-h') + '</div></div>' +
      '<div class="field"><label for="sp-rem">' + lbl('remarks') + '</label><textarea id="sp-rem" maxlength="500">' + esc(p.remarks) + '</textarea></div>' +
      '<div class="form-actions">' + (locked ? '' : '<button type="submit" class="btn primary" id="sp-save">' + (isNew ? 'Add part' : 'Save changes') + '</button>') +
      '<a class="btn" href="' + (isNew ? (preset.rack ? '#/spares/rack/' + preset.rack : '#/spares') : '#/spares/search') + '">' + (isNew ? 'Cancel' : 'Back to search') + '</a></div></form>' +
      '<aside class="stack">' + (isNew ? '<section class="card"><h2>Adding a part</h2><p class="muted">Pick the rack, level and box where the part is stored, then describe it. The app gives it the next ID (P0989, P0990…) and logs who added it.</p><p class="muted">If the part number already exists elsewhere in the compactor, you will see where before saving.</p></section>'
        : '<section class="card"><h2>Record</h2><dl class="kv"><dt>ID</dt><dd class="mono">' + esc(p.id) + '</dd><dt>Status</dt><dd>' + (p.active ? 'Active' : 'Archived') + '</dd><dt>Source</dt><dd>' + (esc(p.src) || '—') + '</dd>' +
          '<dt>Last updated</dt><dd>' + (p.updatedAt ? esc(FOL.fmtDT(p.updatedAt)) + ' · ' + esc(p.updatedBy) : 'Not changed since import') + '</dd></dl>' +
          '<div class="row" style="margin-top:16px">' + (p.active ? '<a class="btn" href="' + locateHref(p) + '">' + FOL.icon('pin') + 'Locate on rack</a><button type="button" class="btn danger" id="sp-archive">Archive part</button>' : '<button type="button" class="btn primary" id="sp-restore">Restore part</button>') + '</div>' +
          '<p class="help">Archive a part that is used up for good or was entered by mistake. Nothing is deleted.</p></section>' +
          '<section class="card"><h2>Change history</h2><div id="sp-hist">' + FOL.loading('Loading history…') + '</div></section>') + '</aside></div>';

    var f = $('#sp-form');
    if (locked) FOL.$$('input,select,textarea,.stepper button', f).forEach(function (el) { el.disabled = true; });
    var v = function () {
      return { id: p.id || '', rack: $('#sp-rackf').value, level: $('#sp-levelf').value, box: $('#sp-box').value, comp: $('#sp-comp').value,
        model: $('#sp-modelf').value.trim(), desc: $('#sp-desc').value.trim(), pn: $('#sp-pn').value.trim(), qty: $('#sp-qty').value.trim(),
        unit: $('#sp-unit').value, min: $('#sp-min').value.trim(), status: $('#sp-statusf').value, remarks: $('#sp-rem').value.trim() };
    };
    var showLoc = function () { var x = v(); $('#sp-loc-code').textContent = x.rack && x.level ? loc({ rack: x.rack, level: x.level, box: x.box, comp: x.comp }) : '—'; };
    var dupCheck = function () {
      var pn = FOL.norm($('#sp-pn').value);
      var others = pn ? d.parts.filter(function (x) { return x.id !== p.id && x.active && x.pn && FOL.norm(x.pn) === pn; }) : [];
      $('#sp-dup').innerHTML = others.length ? '<span class="help" style="color:var(--warn);font-weight:600">Already listed at ' +
        others.slice(0, 4).map(function (x) { return '<a href="' + locateHref(x) + '">' + esc(loc(x)) + '</a> (' + (x.qty === null ? 'not counted' : x.qty + ' ' + esc(x.unit)) + ')'; }).join(', ') +
        (others.length > 4 ? ' and ' + (others.length - 4) + ' more' : '') + '. You can still save it here if it is stored in two places.</span>' : '';
    };
    var qtyChanged = function () {
      var x = v(), note = '';
      if (/^\d+$/.test(x.qty)) {
        var q = +x.qty;
        if (q === 0 && ['Available', 'Low stock', 'Not counted'].indexOf(x.status) >= 0 && cfg.availability.indexOf('Out of stock') >= 0) { $('#sp-statusf').value = 'Out of stock'; note = 'Availability set to Out of stock because Qty is 0. Change it if needed.'; }
        else if (q > 0 && ['Out of stock', 'Not counted'].indexOf(x.status) >= 0 && cfg.availability.indexOf('Available') >= 0) { $('#sp-statusf').value = 'Available'; note = 'Availability set to Available because Qty is above 0. Change it if needed.'; }
        if (!x.unit && cfg.units.length) $('#sp-unit').value = cfg.units[0];
      }
      $('#sp-status-note').textContent = note;
    };
    showLoc(); dupCheck();
    f.addEventListener('change', showLoc);
    $('#sp-pn').oninput = dupCheck;
    $('#sp-qty').oninput = function (e) { e.target.value = e.target.value.replace(/\D/g, ''); qtyChanged(); };
    $('#sp-min').oninput = function (e) { e.target.value = e.target.value.replace(/\D/g, ''); };
    FOL.$$('[data-step]', f).forEach(function (b) {
      b.onclick = function () {
        var q = parseInt($('#sp-qty').value, 10);
        q = isNaN(q) ? (+b.getAttribute('data-step') > 0 ? 1 : 0) : Math.max(0, q + +b.getAttribute('data-step'));
        $('#sp-qty').value = q;
        qtyChanged();
      };
    });

    var expected = p.updatedAt || '';
    f.onsubmit = function (e) {
      e.preventDefault();
      if (locked) return;
      var x = v(), errs = [];
      if (!x.rack) errs.push({ id: 'sp-rackf', text: 'Choose the rack.' });
      if (!x.level) errs.push({ id: 'sp-levelf', text: 'Choose the level.' });
      if (!x.desc) errs.push({ id: 'sp-desc', text: 'Enter the description.' });
      if (x.qty !== '' && !/^\d{1,6}$/.test(x.qty)) errs.push({ id: 'sp-qty', text: 'Qty must be a whole number, or blank if not counted.' });
      if (x.qty !== '' && !x.unit) errs.push({ id: 'sp-unit', text: 'Choose the unit for the quantity.' });
      if (x.min !== '' && !/^\d{1,6}$/.test(x.min)) errs.push({ id: 'sp-min', text: 'Reorder At must be a whole number, or blank.' });
      if (!x.status) errs.push({ id: 'sp-statusf', text: 'Choose the availability.' });
      ['sp-rackf', 'sp-levelf', 'sp-desc', 'sp-qty', 'sp-unit', 'sp-min'].forEach(function (id) { $('#' + id).setAttribute('aria-invalid', errs.some(function (q) { return q.id === id; }) ? 'true' : 'false'); });
      $('#sp-err').innerHTML = FOL.errorSummary(errs);
      if (errs.length) { $('#sp-err .error-summary').focus(); return; }
      var btn = $('#sp-save'); btn.disabled = true; btn.textContent = 'Saving…';
      FOLApi.call('sp.save', { part: x, expectedUpdatedAt: expected }).then(function (r) {
        var idx = d.parts.map(function (q) { return q.id; }).indexOf(r.part.id);
        if (idx >= 0) d.parts[idx] = r.part; else d.parts.push(r.part);
        if (r.part.box && !d.layout.some(function (l) { return l.rack === r.part.rack && l.level === r.part.level && l.box === r.part.box; })) d.layout.push({ rack: r.part.rack, level: r.part.level, box: r.part.box, comps: r.part.comp ? [r.part.comp] : [] });
        if (r.unchanged) FOL.toast('No changes to save.');
        else if (r.created) FOL.toast('Added ' + r.part.id + ' at ' + loc(r.part) + '.', 'ok', { label: 'Add another', run: function () { location.hash = '#/spares/new/' + r.part.rack + '/' + r.part.level + (r.part.box ? '/' + r.part.box : ''); } });
        else FOL.toast('Saved ' + r.part.id + ': ' + (r.changes || []).join('; '), 'ok');
        if (r.created) location.hash = '#/spares/part/' + r.part.id;
        else FOL.route();
      }, function (er) {
        btn.disabled = false; btn.textContent = isNew ? 'Add part' : 'Save changes';
        var items = er.code === 'VALIDATION' && er.data && er.data.errors ? er.data.errors.map(function (t) { return { text: t }; }) : [{ text: er.message }];
        $('#sp-err').innerHTML = FOL.errorSummary(items) + (er.code === 'CONFLICT' && er.data && er.data.current
          ? '<div class="notice warn" style="margin-bottom:16px"><p>Latest saved values: Qty <b>' + (er.data.current.qty === null ? 'not counted' : er.data.current.qty) + '</b>, ' + esc(er.data.current.status) + ', ' + esc(loc(er.data.current)) + '.</p><button type="button" class="btn small" id="sp-latest">Load the latest values</button></div>' : '');
        $('#sp-err .error-summary').focus();
        var l = $('#sp-latest');
        if (l) l.onclick = function () {
          var idx = d.parts.map(function (q) { return q.id; }).indexOf(er.data.current.id);
          if (idx >= 0) d.parts[idx] = er.data.current;
          renderForm(d, er.data.current);
          FOL.toast('Showing the latest values. Make your change again, then save.');
        };
      });
    };

    if (!isNew) {
      var histEl = $('#sp-hist');
      FOLApi.call('log.list', { ref: p.id, module: 'Spare Parts', limit: 50 }).then(function (r) {
        if (!FOL.alive(histEl)) return;
        histEl.innerHTML = r.entries.length ? '<ul style="margin:0;padding-left:1.1em">' + r.entries.map(function (e) {
          return '<li style="margin-bottom:8px"><b>' + esc(FOL.fmtDT(e.at)) + '</b> · ' + esc(e.user) + ' · ' + esc(e.action.replace('PART_', '').toLowerCase()) +
            (e.outcome === 'OK' ? '' : ' <span class="chip bad">' + esc(e.outcome) + '</span>') + '<br><span class="log-details">' + esc(e.details) + '</span></li>';
        }).join('') + '</ul>' : '<p class="muted" style="margin:0">No changes recorded in the app yet.</p>';
      }, function (er) { if (FOL.alive(histEl)) histEl.innerHTML = '<p class="muted">' + esc(er.message) + '</p>'; });
      var act = function (activeVal) {
        var ask = activeVal ? Promise.resolve({ reason: '' }) : FOL.dialog({
          title: 'Archive ' + p.id + '?', text: loc(p) + ' · ' + p.desc + '. It will be hidden from the racks and the listing (use "Show archived" in Search to see it). Nothing is deleted.',
          fields: [{ name: 'reason', label: 'Reason', help: 'Optional, for example: used up, duplicate entry.' }], ok: 'Archive', danger: true
        });
        ask.then(function (val) {
          if (!val) return;
          FOLApi.call('sp.setActive', { id: p.id, active: activeVal, reason: val.reason, expectedUpdatedAt: expected }).then(function (r) {
            var idx = d.parts.map(function (q) { return q.id; }).indexOf(r.part.id);
            if (idx >= 0) d.parts[idx] = r.part;
            FOL.toast(p.id + (activeVal ? ' restored.' : ' archived.'), 'ok');
            FOL.route();
          }, function (er) { FOL.toast(er.message, 'bad'); });
        });
      };
      var a1 = $('#sp-archive'), a2 = $('#sp-restore');
      if (a1) a1.onclick = function () { act(false); };
      if (a2) a2.onclick = function () { act(true); };
    }
    if (isNew) $('#sp-' + (p.rack ? (p.level ? 'desc' : 'levelf') : 'rackf')).focus({ preventScroll: true });
  }
})();
