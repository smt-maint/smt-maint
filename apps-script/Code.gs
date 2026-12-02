/**
 * FOL Maintenance — Google Apps Script backend (v1.2.0)
 *
 * Paste this file into the Apps Script editor of the FOL Maintenance Google Sheet
 * (Extensions › Apps Script), run "setupSheets" once, then deploy as a web app.
 * Full steps: README.md › "2. Google Sheet and Apps Script".
 *
 * The browser app (GitHub Pages) sends JSON with POST, Content-Type text/plain.
 * Access list: only people listed in the "Users" tab (Login, Name, Active) can log in, read or save.
 * Every request carries the Login typed on the login screen; the script looks it up in the Users tab on
 * every request and signs records with the Name written there. A Login is not a password: anyone who
 * knows a listed Login can use it (see README › Security and access).
 *
 * Columns are found by header name, so you may reorder columns or add your own
 * columns in the sheet. Do not rename the headers listed in TABS.
 */

var BACKEND_VERSION = '1.2.0';

/* ------------------------------------------------------------------ schema */

var TABS = {
  WaferAdapters: ['Adapter ID', 'Machine', 'Prefix', 'Number', 'Size (Inch)', 'Expanding Type', 'Active',
    'Remarks', 'Added By', 'Added At', 'Updated By', 'Updated At'],
  InventoryChecks: ['Check ID', 'Check Date/Time', 'Period', 'Machine', 'Wafer Adaptor ID', 'Size (Inch)',
    'Expanding Type', 'Condition', 'Condition Check', 'Reasons', 'Note', 'Remarks', 'Checked By',
    'Recorded At', 'Re-check Of'],
  SpareParts: ['ID', 'Location', 'Rack', 'Level', 'Box', 'Compartment', 'MC Model', 'Description', 'Part No',
    'Qty', 'Unit', 'Reorder At', 'Availability', 'Remarks', 'Active', 'Source', 'Last Updated', 'Updated By'],
  VendorTracking: ['Vendor ID', 'Wafer Adaptor ID', 'Machine', 'W&T Check ID', 'Defects', 'Date Sent', 'Sent By',
    'Status', 'Date Received', 'Received By', 'Received Check ID', 'Remarks'],
  CompactorLayout: ['Rack', 'Level', 'Box', 'Compartments', 'Updated By', 'Updated At'],
  Users: ['Login', 'Name', 'Active', 'Remarks'],
  ActivityLog: ['Timestamp', 'Display Name', 'Action', 'Module', 'Record Ref', 'Outcome', 'Details'],
  AppConfig: ['Key', 'Value', 'Description']
};

// Columns kept as plain text so Sheets never turns "2026-11", "92000300104" or "C012" into dates/numbers.
var TEXT_COLS = {
  WaferAdapters: ['Adapter ID', 'Machine', 'Prefix', 'Expanding Type', 'Remarks', 'Added By', 'Updated By'],
  InventoryChecks: ['Check ID', 'Period', 'Machine', 'Wafer Adaptor ID', 'Expanding Type', 'Condition',
    'Condition Check', 'Reasons', 'Note', 'Remarks', 'Checked By', 'Re-check Of'],
  SpareParts: ['ID', 'Location', 'Level', 'Compartment', 'MC Model', 'Description', 'Part No', 'Unit',
    'Availability', 'Remarks', 'Source', 'Updated By'],
  VendorTracking: ['Vendor ID', 'Wafer Adaptor ID', 'Machine', 'W&T Check ID', 'Defects', 'Sent By', 'Status',
    'Received By', 'Received Check ID', 'Remarks'],
  CompactorLayout: ['Level', 'Compartments', 'Updated By'],
  Users: ['Login', 'Name', 'Remarks'],
  ActivityLog: ['Display Name', 'Action', 'Module', 'Record Ref', 'Outcome', 'Details'],
  AppConfig: ['Key', 'Value', 'Description']
};
var DATE_COLS = {
  WaferAdapters: ['Added At', 'Updated At'],
  InventoryChecks: ['Check Date/Time', 'Recorded At'],
  SpareParts: ['Last Updated'],
  VendorTracking: ['Date Sent', 'Date Received'],
  CompactorLayout: ['Updated At'],
  ActivityLog: ['Timestamp']
};

// Spare part field key <-> sheet header.
var SP_FIELDS = [
  ['id', 'ID'], ['location', 'Location'], ['rack', 'Rack'], ['level', 'Level'], ['box', 'Box'],
  ['comp', 'Compartment'], ['model', 'MC Model'], ['desc', 'Description'], ['pn', 'Part No'], ['qty', 'Qty'],
  ['unit', 'Unit'], ['min', 'Reorder At'], ['status', 'Availability'], ['remarks', 'Remarks'],
  ['active', 'Active'], ['src', 'Source'], ['updatedAt', 'Last Updated'], ['updatedBy', 'Updated By']
];
var SP_EDITABLE = ['rack', 'level', 'box', 'comp', 'model', 'desc', 'pn', 'qty', 'unit', 'min', 'status', 'remarks'];

// Wafer adapter condition categories (from the SMT-DA Wafer Adapter tracker format).
// "Condition Check" is the value written in the original Excel column of the same name.
var CONDITIONS = {
  'Good - In Use': { conditionCheck: 'In Use', reasons: null },
  'Wear and Tear': { conditionCheck: 'Quarantined', reasons: 'wtReasons' },
  'Under PM': { conditionCheck: 'Under PM', reasons: 'pmReasons' }
};

var CONFIG_DEFAULTS = [
  ['appName', 'FOL Maintenance', 'Name shown in the app header.'],
  ['checkPeriod', 'month', 'Wafer adapter check cycle: month or week. Coverage restarts each period; past checks stay as history.'],
  ['machines', 'MCM-12:C|DATACON Evo 2200:D|MCM MEGA-G:M', 'Wafer adapter machines and ID prefix, as Name:Prefix separated by |.'],
  ['sizes', '6|8', 'Wafer adapter sizes (inch), separated by |.'],
  ['expandingTypes', 'Screw|Clamper', 'Expanding types, separated by |. "Others" (typed in) is always offered.'],
  ['wtReasons', 'Bent inner ring|Bent outer ring|Cracked / broken ring|Worn out ring', 'Wear and Tear reasons, separated by |. "Others" is always offered.'],
  ['pmReasons', 'Missing screw|Loose screw|Missing rubber stopper|Worn rubber stopper|Missing inner ring|Missing outer ring|Dirty / needs cleaning', 'Under PM reasons, separated by |. "Others" is always offered.'],
  ['availability', 'Available|Low stock|Out of stock|On order|Not counted', 'Spare part availability options, separated by |.'],
  ['units', 'Pcs|Pack|Roll', 'Spare part units, separated by |.'],
  ['racks', '12', 'Number of compactor racks (numbered 1 to N).'],
  ['levels', 'A|B|C|D|E', 'Rack levels, separated by |.'],
  ['boxes', '1|2|3|4', 'Box numbers per level, separated by |. Box may be left blank for level-wide items.'],
  ['compartments', 'i|ii|iii|iv', 'Compartments per box, separated by |. May be left blank.'],
  ['rackOrder', 'desc', 'Compactor rack numbering on screen: desc = highest number first (12, 11, … 1), asc = 1, 2, … 12. Changed in the app under Settings.'],
  ['levelOrder', 'top', 'Compactor levels on screen: top = level A at the top, bottom = level A at the bottom. Changed in the app under Settings.'],
  ['boxOrder', 'asc', 'Boxes on a level from left to right: asc = 1, 2, 3, 4; desc = 4, 3, 2, 1. Changed in the app under Settings.'],
  ['lowStockHighlight', 'TRUE', 'TRUE = highlight a spare part when Qty is at or below its Reorder At value. FALSE = off.'],
  ['maxWritesPerMinute', '60', 'Abuse limiter: most saves accepted per minute for the whole app (per name it is the same number).']
];

// Master adapter IDs from "SMT Wafer Adapter Data (March)". Used by setupSheets() only when the
// WaferAdapters tab is empty.
var MASTER_ADAPTERS = {
  'C': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
    31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
    60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 85, 86, 87, 88, 89,
    90, 91, 93, 94, 95, 96, 98, 99, 100, 101, 102, 104, 105, 109, 111, 112],
  'D': range_(1, 30),
  'M': range_(1, 25)
};
var MASTER_SOURCE = 'Master list (SMT Wafer Adapter Data, March)';

/* ------------------------------------------------------------------ entry points */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action || p.action === 'ping') return json_(api_({ action: 'ping' }));
  return json_({ ok: false, code: 'USE_POST', error: 'Send requests with POST.' });
}

function doPost(e) {
  var body = e && e.postData ? e.postData.contents : '';
  var req;
  try {
    req = JSON.parse(body || '{}');
  } catch (err) {
    return json_({ ok: false, code: 'BAD_REQUEST', error: 'The request was not valid JSON.' });
  }
  return json_(api_(req));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

var ROUTES = {
  'ping': ping_,
  'login': login_,
  'logout': logout_,
  'wa.list': waList_,
  'wa.history': waHistory_,
  'wa.check': waCheck_,
  'wa.addAdapters': waAddAdapters_,
  'wa.setActive': waSetActive_,
  'sp.list': spList_,
  'sp.save': spSave_,
  'sp.setActive': spSetActive_,
  'sp.layoutSave': spLayoutSave_,
  'wa.updateDetails': waUpdateDetails_,
  'vendor.send': vendorSend_,
  'vendor.undoSend': vendorUndoSend_,
  'vendor.receive': vendorReceive_,
  'vendor.undoReceive': vendorUndoReceive_,
  'config.set': configSet_,
  'log.list': logList_
};

// Main dispatcher. Returns a plain object (also used by tests and demo mode).
function api_(req) {
  req = req || {};
  var action = String(req.action || '');
  var handler = ROUTES[action];
  if (!handler) return { ok: false, code: 'UNKNOWN_ACTION', error: 'Unknown action "' + action + '".' };
  try {
    return handler(req);
  } catch (err) {
    if (err && err.appCode) {
      if (err.logIt) safeLog_(req, action, 'Failed: ' + err.appCode, err.message, err.ref);
      return { ok: false, code: err.appCode, error: err.message, data: err.data || null };
    }
    safeLog_(req, action, 'Failed: SERVER_ERROR', String(err && err.message || err), '');
    return { ok: false, code: 'SERVER_ERROR', error: 'The server hit an error: ' + String(err && err.message || err) };
  }
}

/* ------------------------------------------------------------------ helpers */

function range_(a, b) { var out = []; for (var i = a; i <= b; i++) out.push(i); return out; }
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function tz_() { return ss_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Kuala_Lumpur'; }
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }
function iso_(v) { return isDate_(v) ? v.toISOString() : (v === null || v === undefined ? '' : String(v)); }
function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function bool_(v) { return v === true || /^(true|yes|1)$/i.test(str_(v)); }
function num_(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(v); return isFinite(n) ? n : null; }

function appError_(code, message, opts) {
  var e = new Error(message);
  e.appCode = code;
  opts = opts || {};
  e.logIt = opts.log !== false;
  e.data = opts.data || null;
  e.ref = opts.ref || '';
  return e;
}

// Text that starts with "=" would become a formula in Sheets. Keep it as text.
function safeText_(s) { s = str_(s); return /^[=]/.test(s) ? "'" + s : s; }

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    throw appError_('SETUP', 'The "' + name + '" tab is missing. Open the Google Sheet and run FOL Maintenance › Set up / check tabs.', { log: false });
  }
  return sh;
}

function readTable_(name) {
  var sh = sheet_(name);
  var values = sh.getDataRange().getValues();
  var head = (values[0] || []).map(function (h) { return str_(h); });
  var idx = {};
  head.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });
  var missing = TABS[name].filter(function (h) { return !(h in idx); });
  if (missing.length) {
    throw appError_('SETUP', 'The "' + name + '" tab is missing column(s): ' + missing.join(', ') +
      '. Run FOL Maintenance › Set up / check tabs in the Google Sheet.', { log: false });
  }
  var rows = values.slice(1);
  return { name: name, sh: sh, head: head, idx: idx, rows: rows };
}

function cell_(t, row, header) { var i = t.idx[header]; return i === undefined ? '' : row[i]; }
function isBlankRow_(row) { for (var i = 0; i < row.length; i++) { if (str_(row[i]) !== '') return false; } return true; }

function formatRowCells_(t, rowNum) {
  (TEXT_COLS[t.name] || []).forEach(function (h) {
    if (h in t.idx) t.sh.getRange(rowNum, t.idx[h] + 1).setNumberFormat('@');
  });
  (DATE_COLS[t.name] || []).forEach(function (h) {
    if (h in t.idx) t.sh.getRange(rowNum, t.idx[h] + 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  });
}

// Returns [rowForSheet, rowForMemory]. Text starting with "=" is written with a leading apostrophe so
// Sheets stores it as text; Sheets drops that apostrophe when the value is read back.
function buildRow_(t, obj, base) {
  var row = base ? base.slice() : t.head.map(function () { return ''; });
  while (row.length < t.head.length) row.push('');
  t.head.forEach(function (h, i) {
    if (Object.prototype.hasOwnProperty.call(obj, h)) {
      var v = obj[h];
      row[i] = typeof v === 'string' ? str_(v) : (v === null || v === undefined ? '' : v);
    }
  });
  var out = row.map(function (v) { return typeof v === 'string' ? safeText_(v) : v; });
  return [out, row];
}

function appendObj_(t, obj) {
  var r = buildRow_(t, obj);
  var rowNum = t.rows.length + 2;
  formatRowCells_(t, rowNum);
  t.sh.getRange(rowNum, 1, 1, r[0].length).setValues([r[0]]);
  t.rows.push(r[1]);
  return rowNum;
}

function updateObj_(t, rowIndex, obj) {
  var r = buildRow_(t, obj, t.rows[rowIndex]);
  var rowNum = rowIndex + 2;
  formatRowCells_(t, rowNum);
  t.sh.getRange(rowNum, 1, 1, r[0].length).setValues([r[0]]);
  t.rows[rowIndex] = r[1];
}

function deleteRow_(t, rowIndex) {
  t.sh.deleteRow(rowIndex + 2);
  t.rows.splice(rowIndex, 1);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw appError_('BUSY', 'The sheet is busy with another save. Please try again in a few seconds.', { log: false });
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ config */

function listOf_(s) { return str_(s).split('|').map(function (x) { return x.trim(); }).filter(Boolean); }

function readConfig_() {
  var raw = {};
  CONFIG_DEFAULTS.forEach(function (d) { raw[d[0]] = d[1]; });
  var sh = ss_().getSheetByName('AppConfig');
  if (sh) {
    sh.getDataRange().getValues().slice(1).forEach(function (r) {
      var k = str_(r[0]);
      if (k && Object.prototype.hasOwnProperty.call(raw, k) && str_(r[1]) !== '') raw[k] = str_(r[1]);
    });
  }
  var machines = listOf_(raw.machines).map(function (m) {
    var p = m.split(':');
    return { name: str_(p[0]), prefix: str_(p[1]).toUpperCase() };
  }).filter(function (m) { return m.name && /^[A-Z]{1,3}$/.test(m.prefix); });
  var racks = Math.max(1, Math.min(99, parseInt(raw.racks, 10) || 12));
  return {
    appName: raw.appName,
    checkPeriod: /^week$/i.test(raw.checkPeriod) ? 'week' : 'month',
    machines: machines,
    sizes: listOf_(raw.sizes),
    expandingTypes: listOf_(raw.expandingTypes),
    wtReasons: listOf_(raw.wtReasons),
    pmReasons: listOf_(raw.pmReasons),
    conditions: Object.keys(CONDITIONS).map(function (k) { return { label: k, conditionCheck: CONDITIONS[k].conditionCheck, reasons: CONDITIONS[k].reasons }; }),
    availability: listOf_(raw.availability),
    units: listOf_(raw.units),
    racks: racks,
    levels: listOf_(raw.levels),
    boxes: listOf_(raw.boxes),
    compartments: listOf_(raw.compartments),
    rackOrder: /^asc$/i.test(raw.rackOrder) ? 'asc' : 'desc',
    levelOrder: /^bottom$/i.test(raw.levelOrder) ? 'bottom' : 'top',
    boxOrder: /^desc$/i.test(raw.boxOrder) ? 'desc' : 'asc',
    lowStockHighlight: bool_(raw.lowStockHighlight),
    maxWritesPerMinute: Math.max(5, parseInt(raw.maxWritesPerMinute, 10) || 60)
  };
}

function publicConfig_(cfg) {
  var out = {};
  Object.keys(cfg).forEach(function (k) { if (k.charAt(0) !== '_') out[k] = cfg[k]; });
  return out;
}

/* ------------------------------------------------------------------ users, rate limit, log */

function cleanName_(v) { return str_(v).replace(/\s+/g, ' '); }

// A Login as typed or as stored in the sheet, made comparable: trimmed, upper case, and a number such as
// 012345 equals 12345 (Sheets may drop leading zeros if the Login column was not plain text).
function loginKey_(v) {
  var s = str_(v).replace(/\s+/g, ' ').toUpperCase();
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
}

// Users tab: Login (staff no. or username), Name (signs records), Active (blank or TRUE = may log in;
// FALSE = blocked), Remarks. Read on every request so a change in the sheet takes effect at once.
function findUser_(login) {
  var sh = ss_().getSheetByName('Users');
  if (!sh) throw appError_('SETUP', 'The "Users" tab is missing. Open the Google Sheet, run FOL Maintenance › Set up / check tabs, then add your staff no. and name to the Users tab.', { log: false });
  var t = readTable_('Users');
  var key = loginKey_(login), found = null;
  t.rows.forEach(function (row) {
    if (found || isBlankRow_(row)) return;
    if (loginKey_(cell_(t, row, 'Login')) === key) {
      var act = str_(cell_(t, row, 'Active'));
      found = { login: str_(cell_(t, row, 'Login')), name: cleanName_(cell_(t, row, 'Name')) || str_(cell_(t, row, 'Login')),
        active: act === '' || bool_(act) };
    }
  });
  return found;
}

function requireUser_(req, cfg) {
  var login = cleanName_(req.login);
  if (!login) throw appError_('NO_LOGIN', 'Log in with your staff no. or username first.', { log: false });
  if (login.length > 40 || /[<>"]/.test(login)) throw appError_('NOT_REGISTERED', 'That staff no. or username is not valid.', { log: false });
  var u = findUser_(login);
  if (!u) throw appError_('NOT_REGISTERED', '"' + login + '" is not registered for this app. Ask the app owner to add you to the Users tab of the Google Sheet.', { ref: login });
  if (!u.active) throw appError_('NOT_REGISTERED', '"' + login + '" is not active in the Users tab. Ask the app owner to set Active to TRUE.', { ref: login });
  req._name = u.name.slice(0, 60);
  return req._name;
}

function rateLimit_(name, cfg) {
  var cache = CacheService.getScriptCache();
  var bucket = Math.floor(Date.now() / 60000);
  var keys = ['w:' + bucket, 'w:' + bucket + ':' + name.toLowerCase()];
  var max = cfg.maxWritesPerMinute;
  keys.forEach(function (k) {
    var n = parseInt(cache.get(k), 10) || 0;
    if (n >= max) throw appError_('RATE_LIMIT', 'Too many saves in the last minute. Wait a minute and try again.', { log: false });
    cache.put(k, String(n + 1), 120);
  });
}

function writeLog_(name, action, module, ref, outcome, details) {
  var sh = ss_().getSheetByName('ActivityLog');
  if (!sh) return;
  var t = readTableLoose_('ActivityLog');
  appendObj_(t, {
    'Timestamp': new Date(), 'Display Name': name || '(no name)', 'Action': action, 'Module': module,
    'Record Ref': ref || '', 'Outcome': outcome, 'Details': str_(details).slice(0, 1000)
  });
}

// ActivityLog writes must not fail because of a missing optional column; only "Timestamp" is required.
function readTableLoose_(name) {
  var sh = sheet_(name);
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return str_(h); });
  var idx = {};
  head.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });
  var lastRow = sh.getLastRow();
  return { name: name, sh: sh, head: head, idx: idx, rows: new Array(Math.max(lastRow - 1, 0)) };
}

var ACTION_INFO = {
  'login': ['LOGIN', 'App'], 'logout': ['LOGOUT', 'App'],
  'wa.check': ['CHECK_SUBMIT', 'Wafer Adapter'], 'wa.addAdapters': ['ADAPTER_ADD', 'Wafer Adapter'],
  'wa.setActive': ['ADAPTER_STATUS', 'Wafer Adapter'], 'sp.save': ['PART_SAVE', 'Spare Parts'],
  'sp.setActive': ['PART_STATUS', 'Spare Parts'], 'sp.layoutSave': ['LAYOUT_SAVE', 'Spare Parts'],
  'wa.updateDetails': ['ADAPTER_EDIT', 'Wafer Adapter'], 'vendor.send': ['VENDOR_SEND', 'Wafer Adapter'],
  'vendor.undoSend': ['VENDOR_UNDO_SEND', 'Wafer Adapter'], 'vendor.receive': ['VENDOR_RECEIVE', 'Wafer Adapter'],
  'vendor.undoReceive': ['VENDOR_UNDO_RECEIVE', 'Wafer Adapter'], 'config.set': ['CONFIG_CHANGE', 'Settings']
};

function safeLog_(req, action, outcome, details, ref) {
  try {
    var info = ACTION_INFO[action] || [action.toUpperCase(), 'App'];
    var who = req._name || (cleanName_(req.login) ? 'Login: ' + cleanName_(req.login).slice(0, 40) : '(not logged in)');
    writeLog_(who, info[0], info[1], ref || '', outcome, details);
  } catch (e) { /* logging must never break the response */ }
}

/* ------------------------------------------------------------------ ping, login */

function ping_() {
  var ss = ss_();
  var tabs = {};
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { tabs[name] = { ok: false, missing: ['(tab missing)'], rows: 0 }; return; }
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return str_(h); });
    var missing = TABS[name].filter(function (h) { return head.indexOf(h) < 0; });
    tabs[name] = { ok: missing.length === 0, missing: missing, rows: Math.max(sh.getLastRow() - 1, 0) };
  });
  var cfg = readConfig_();
  return {
    ok: true, backendVersion: BACKEND_VERSION, spreadsheet: ss.getName(), timeZone: tz_(),
    serverTime: new Date().toISOString(), tabs: tabs, config: publicConfig_(cfg)
  };
}

function login_(req) {
  var cfg = readConfig_();
  var cache = CacheService.getScriptCache();
  var key = 'lf:' + Math.floor(Date.now() / 60000);
  var fails = parseInt(cache.get(key), 10) || 0;
  if (fails >= 20) throw appError_('LOGIN_LIMIT', 'Too many failed logins in the last minute. Wait a minute and try again.', { log: false });
  var name;
  try {
    name = requireUser_(req, cfg);
  } catch (err) {
    if (err && err.appCode === 'NOT_REGISTERED') cache.put(key, String(fails + 1), 120);
    throw err;
  }
  writeLog_(name, 'LOGIN', 'App', '', 'OK', ('Login: ' + cleanName_(req.login) + ' · ' + str_(req.client)).slice(0, 160));
  return { ok: true, user: name, login: cleanName_(req.login), config: publicConfig_(cfg), backendVersion: BACKEND_VERSION };
}

function logout_(req) {
  try {
    var name = requireUser_(req, null);
    writeLog_(name, 'LOGOUT', 'App', '', 'OK', '');
  } catch (e) { /* an unknown or blocked login has nothing to log out of */ }
  return { ok: true };
}

/* ------------------------------------------------------------------ wafer adapters */

function periodKey_(d, mode, tz) {
  if (mode === 'week') {
    var s = Utilities.formatDate(d, tz, 'yyyy-MM-dd').split('-');
    var dt = new Date(Date.UTC(+s[0], +s[1] - 1, +s[2]));
    var day = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - day);
    var y = dt.getUTCFullYear();
    var w = Math.ceil(((dt - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
    return y + '-W' + (w < 10 ? '0' : '') + w;
  }
  return Utilities.formatDate(d, tz, 'yyyy-MM');
}

function adapterObj_(t, row) {
  return {
    adapterId: str_(cell_(t, row, 'Adapter ID')),
    machine: str_(cell_(t, row, 'Machine')),
    prefix: str_(cell_(t, row, 'Prefix')),
    number: num_(cell_(t, row, 'Number')),
    size: str_(cell_(t, row, 'Size (Inch)')),
    type: str_(cell_(t, row, 'Expanding Type')),
    active: bool_(cell_(t, row, 'Active')),
    remarks: str_(cell_(t, row, 'Remarks')),
    addedBy: str_(cell_(t, row, 'Added By')),
    updatedBy: str_(cell_(t, row, 'Updated By')),
    updatedAt: iso_(cell_(t, row, 'Updated At'))
  };
}

function checkObj_(t, row) {
  var reasons = str_(cell_(t, row, 'Reasons'));
  return {
    checkId: str_(cell_(t, row, 'Check ID')),
    checkedAt: iso_(cell_(t, row, 'Check Date/Time')),
    period: str_(cell_(t, row, 'Period')),
    machine: str_(cell_(t, row, 'Machine')),
    adapterId: str_(cell_(t, row, 'Wafer Adaptor ID')),
    size: str_(cell_(t, row, 'Size (Inch)')),
    type: str_(cell_(t, row, 'Expanding Type')),
    condition: str_(cell_(t, row, 'Condition')),
    conditionCheck: str_(cell_(t, row, 'Condition Check')),
    reasons: reasons ? reasons.split(/\s*;\s*/) : [],
    note: str_(cell_(t, row, 'Note')),
    remarks: str_(cell_(t, row, 'Remarks')),
    checkedBy: str_(cell_(t, row, 'Checked By')),
    recordedAt: iso_(cell_(t, row, 'Recorded At')),
    recheckOf: str_(cell_(t, row, 'Re-check Of'))
  };
}

function allChecks_(t) {
  var out = [];
  t.rows.forEach(function (row) { if (!isBlankRow_(row)) out.push(checkObj_(t, row)); });
  return out;
}

function byTimeDesc_(a, b) {
  return (b.checkedAt || '').localeCompare(a.checkedAt || '') || (b.recordedAt || '').localeCompare(a.recordedAt || '');
}

function waList_(req) {
  var cfg = readConfig_();
  requireUser_(req, cfg);
  var tz = tz_();
  var current = periodKey_(new Date(), cfg.checkPeriod, tz);
  var period = str_(req.period) || current;
  var at = readTable_('WaferAdapters');
  var ct = readTable_('InventoryChecks');
  var checks = allChecks_(ct);
  var lastBy = {};
  var periods = {};
  periods[current] = true;
  checks.slice().sort(byTimeDesc_).forEach(function (c) {
    var k = c.adapterId.toUpperCase();
    if (!lastBy[k]) lastBy[k] = c;
    if (c.period) periods[c.period] = true;
  });
  var adapters = [];
  at.rows.forEach(function (row) {
    if (isBlankRow_(row)) return;
    var a = adapterObj_(at, row);
    if (!a.adapterId) return;
    var last = lastBy[a.adapterId.toUpperCase()];
    a.last = last ? { checkId: last.checkId, checkedAt: last.checkedAt, period: last.period, condition: last.condition, checkedBy: last.checkedBy } : null;
    adapters.push(a);
  });
  var vend = vendorSummary_(checks, adapters, current, cfg, tz);
  return {
    ok: true, period: period, currentPeriod: current,
    periods: Object.keys(periods).sort().reverse(),
    adapters: adapters, vendor: vend,
    checks: checks.filter(function (c) { return c.period === period; }).sort(byTimeDesc_),
    config: publicConfig_(cfg)
  };
}

function waHistory_(req) {
  requireUser_(req, null);
  var id = str_(req.adapterId).toUpperCase();
  if (!id) throw appError_('BAD_REQUEST', 'No adapter ID given.', { log: false });
  var ct = readTable_('InventoryChecks');
  var list = allChecks_(ct).filter(function (c) { return c.adapterId.toUpperCase() === id; }).sort(byTimeDesc_);
  return { ok: true, adapterId: id, checks: list };
}

function composeRemarks_(condition, reasons, note) {
  var base;
  if (condition === 'Good - In Use') base = 'Good';
  else if (condition === 'Wear and Tear') base = 'W&T - Quarantined' + (reasons.length ? ' (' + reasons.join(', ') + ')' : '');
  else base = 'PM - ' + reasons.join(', ');
  return note ? base + ' | ' + note : base;
}

function waCheck_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var c = req.check || {};
  var errs = [];

  var machine = null;
  cfg.machines.forEach(function (m) { if (m.name === str_(c.machine)) machine = m; });
  if (!machine) errs.push('Choose the machine.');
  var number = str_(c.number);
  if (!/^\d{1,4}$/.test(number) || +number < 1) errs.push('Enter the adapter number (digits only, e.g. 12).');
  // Size and expanding type are asked once per adapter. When blank they are taken from the adapter list.
  var size = str_(c.size);
  if (size && cfg.sizes.indexOf(size) < 0) errs.push('Choose the size (' + cfg.sizes.join('" or ') + '").');
  var type = str_(c.type);
  if (type === 'Others') type = '';
  if (str_(c.typeOther)) type = str_(c.typeOther);
  if (type.length > 40) errs.push('Expanding type is too long (40 characters at most).');
  var condition = str_(c.condition);
  var cond = CONDITIONS[condition];
  if (!cond) errs.push('Choose the condition: ' + Object.keys(CONDITIONS).join(', ') + '.');
  var reasons = [];
  if (cond && cond.reasons) {
    var allowed = cfg[cond.reasons];
    (Array.isArray(c.reasons) ? c.reasons : []).forEach(function (r) {
      r = str_(r);
      if (r === 'Others') return;
      if (allowed.indexOf(r) >= 0 && reasons.indexOf(r) < 0) reasons.push(r);
    });
    var other = str_(c.reasonOther);
    if (other) {
      if (other.length > 80) errs.push('The "Others" reason is too long (80 characters at most).');
      else reasons.push(other);
    }
    if (!reasons.length) errs.push(condition === 'Wear and Tear' ? 'Tick what is wrong with the adapter.' : 'Tick what PM is needed.');
  }
  var note = str_(c.note);
  if (note.length > 300) errs.push('The note is too long (300 characters at most).');
  var when = c.checkedAt ? new Date(c.checkedAt) : new Date();
  var now = Date.now();
  if (!isDate_(when)) errs.push('The check date/time is not valid.');
  else if (when.getTime() > now + 10 * 60000) errs.push('The check date/time cannot be in the future.');
  else if (when.getTime() < now - 400 * 86400000) errs.push('The check date/time is more than 400 days ago.');

  var adapterId = machine ? machine.prefix + String(+number) : '';
  if (errs.length) throw appError_('VALIDATION', errs.join(' '), { ref: adapterId, data: { errors: errs } });

  return withLock_(function () {
    rateLimit_(user, cfg);
    var tz = tz_();
    var at = readTable_('WaferAdapters');
    var aIndex = -1;
    at.rows.forEach(function (row, i) { if (aIndex < 0 && str_(cell_(at, row, 'Adapter ID')).toUpperCase() === adapterId) aIndex = i; });
    if (aIndex < 0) {
      throw appError_('NOT_IN_LIST', adapterId + ' is not in the ' + machine.name + ' adapter list. Check the number, or add it under Adapter list first.', { ref: adapterId });
    }
    var adapter = adapterObj_(at, at.rows[aIndex]);
    if (!adapter.active) {
      throw appError_('ARCHIVED', adapterId + ' is marked inactive in the adapter list. Restore it under Adapter list before recording a check.', { ref: adapterId });
    }
    if (!size) size = adapter.size;
    if (!type) type = adapter.type;
    var miss = [];
    if (cfg.sizes.indexOf(String(size)) < 0) miss.push('Choose the size. ' + adapterId + ' has no size saved yet.');
    if (!type) miss.push('Choose the expanding type. ' + adapterId + ' has no expanding type saved yet.');
    if (miss.length) throw appError_('VALIDATION', miss.join(' '), { ref: adapterId, data: { errors: miss } });
    var away = atVendorRow_(adapterId);
    if (away) {
      throw appError_('AT_VENDOR', adapterId + ' was sent to the vendor on ' + fmtDay_(new Date(away.sentAt), tz) + ' and is not back yet. Mark it "Received back" under Send to vendor before recording a check.', { ref: adapterId });
    }
    var period = periodKey_(when, cfg.checkPeriod, tz);
    var ct = readTable_('InventoryChecks');
    var same = allChecks_(ct).filter(function (x) { return x.adapterId.toUpperCase() === adapterId && x.period === period; }).sort(byTimeDesc_);
    var recheckOf = str_(c.recheckOf);
    if (same.length && !recheckOf) {
      throw appError_('ALREADY_CHECKED', adapterId + ' was already checked in ' + period + ' by ' + same[0].checkedBy +
        '. To record it again (for example after repair), tick "Record as a re-check".', { ref: adapterId, data: { existing: same[0] }, log: false });
    }
    if (recheckOf && (!same.length || same[0].checkId !== recheckOf)) {
      throw appError_('CONFLICT', 'Someone else recorded a newer check of ' + adapterId + ' in the meantime. Reload and review it before saving again.', { ref: adapterId, data: { existing: same[0] || null } });
    }
    var checkId = 'WC-' + Utilities.formatDate(new Date(), tz, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
    var remarks = composeRemarks_(condition, reasons, note);
    var nowD = new Date();
    appendObj_(ct, {
      'Check ID': checkId, 'Check Date/Time': when, 'Period': period, 'Machine': machine.name,
      'Wafer Adaptor ID': adapterId, 'Size (Inch)': Number(size) || size, 'Expanding Type': type,
      'Condition': condition, 'Condition Check': cond.conditionCheck, 'Reasons': reasons.join('; '),
      'Note': note, 'Remarks': remarks, 'Checked By': user, 'Recorded At': nowD, 'Re-check Of': recheckOf
    });
    updateObj_(at, aIndex, { 'Size (Inch)': Number(size) || size, 'Expanding Type': type, 'Updated By': user, 'Updated At': nowD });
    writeLog_(user, 'CHECK_SUBMIT', 'Wafer Adapter', adapterId, 'OK',
      checkId + ' · ' + period + ' · ' + condition + (reasons.length ? ' (' + reasons.join(', ') + ')' : '') + (recheckOf ? ' · re-check of ' + recheckOf : ''));
    var saved = checkObj_(ct, ct.rows[ct.rows.length - 1]);
    return { ok: true, check: saved, adapter: adapterObj_(at, at.rows[aIndex]) };
  });
}

function waAddAdapters_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var machine = null;
  cfg.machines.forEach(function (m) { if (m.name === str_(req.machine)) machine = m; });
  if (!machine) throw appError_('VALIDATION', 'Choose the machine.', {});
  var nums = [];
  (Array.isArray(req.numbers) ? req.numbers : []).forEach(function (n) {
    n = parseInt(n, 10);
    if (n >= 1 && n <= 9999 && nums.indexOf(n) < 0) nums.push(n);
  });
  if (!nums.length) throw appError_('VALIDATION', 'Enter at least one adapter number, e.g. 113 or 113-120.', {});
  if (nums.length > 200) throw appError_('VALIDATION', 'Add 200 adapters at most at a time.', {});
  var remarks = str_(req.remarks).slice(0, 200);
  return withLock_(function () {
    rateLimit_(user, cfg);
    var at = readTable_('WaferAdapters');
    var have = {};
    at.rows.forEach(function (row) { have[str_(cell_(at, row, 'Adapter ID')).toUpperCase()] = true; });
    var added = [], skipped = [];
    var now = new Date();
    nums.sort(function (a, b) { return a - b; }).forEach(function (n) {
      var id = machine.prefix + n;
      if (have[id]) { skipped.push(id); return; }
      appendObj_(at, {
        'Adapter ID': id, 'Machine': machine.name, 'Prefix': machine.prefix, 'Number': n, 'Size (Inch)': '',
        'Expanding Type': '', 'Active': true, 'Remarks': remarks, 'Added By': user, 'Added At': now,
        'Updated By': user, 'Updated At': now
      });
      have[id] = true;
      added.push(id);
    });
    if (added.length) writeLog_(user, 'ADAPTER_ADD', 'Wafer Adapter', added.join(', ').slice(0, 200), 'OK', 'Added ' + added.length + ' to ' + machine.name + (skipped.length ? '; already listed: ' + skipped.join(', ') : ''));
    return { ok: true, added: added, skipped: skipped };
  });
}

function waSetActive_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var id = str_(req.adapterId).toUpperCase();
  var active = req.active === true;
  var reason = str_(req.reason).slice(0, 200);
  if (!active && !reason) throw appError_('VALIDATION', 'Give a short reason for marking the adapter inactive (e.g. scrapped).', { ref: id });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var at = readTable_('WaferAdapters');
    var i = -1;
    at.rows.forEach(function (row, k) { if (i < 0 && str_(cell_(at, row, 'Adapter ID')).toUpperCase() === id) i = k; });
    if (i < 0) throw appError_('NOT_FOUND', id + ' is not in the adapter list.', { ref: id });
    var a = adapterObj_(at, at.rows[i]);
    if (a.active === active) return { ok: true, unchanged: true, adapter: a };
    var rem = active ? a.remarks : (reason + (a.remarks ? ' | ' + a.remarks : ''));
    updateObj_(at, i, { 'Active': active, 'Remarks': rem.slice(0, 300), 'Updated By': user, 'Updated At': new Date() });
    writeLog_(user, active ? 'ADAPTER_RESTORE' : 'ADAPTER_ARCHIVE', 'Wafer Adapter', id, 'OK', active ? 'Marked active' : 'Marked inactive: ' + reason);
    return { ok: true, adapter: adapterObj_(at, at.rows[i]) };
  });
}

/* ------------------------------------------------------------------ spare parts */

function partObj_(t, row) {
  var o = {};
  SP_FIELDS.forEach(function (f) { o[f[0]] = cell_(t, row, f[1]); });
  return {
    id: str_(o.id), location: str_(o.location), rack: num_(o.rack), level: str_(o.level), box: num_(o.box),
    comp: str_(o.comp), model: str_(o.model), desc: str_(o.desc), pn: str_(o.pn), qty: num_(o.qty),
    unit: str_(o.unit), min: num_(o.min), status: str_(o.status), remarks: str_(o.remarks),
    active: str_(o.active) === '' ? true : bool_(o.active), src: str_(o.src),
    updatedAt: iso_(o.updatedAt), updatedBy: str_(o.updatedBy)
  };
}

function locationCode_(p) {
  if (!p.rack) return '';
  var s = p.rack + (p.level || '');
  if (p.box) s += '-' + p.box;
  if (p.comp) s += ' (' + p.comp + ')';
  return s;
}

function spList_(req) {
  var cfg = readConfig_();
  requireUser_(req, cfg);
  var t = readTable_('SpareParts');
  var parts = [];
  t.rows.forEach(function (row) {
    if (isBlankRow_(row)) return;
    var p = partObj_(t, row);
    if (p.id) parts.push(p);
  });
  return { ok: true, parts: parts, layout: readLayout_(), config: publicConfig_(cfg) };
}

function validatePart_(p, cfg) {
  var errs = [];
  var out = {};
  var rack = parseInt(p.rack, 10);
  if (!(rack >= 1 && rack <= cfg.racks)) errs.push('Choose a rack from 1 to ' + cfg.racks + '.');
  out.rack = rack;
  out.level = str_(p.level).toUpperCase();
  if (cfg.levels.indexOf(out.level) < 0) errs.push('Choose the level (' + cfg.levels.join(', ') + ').');
  out.box = str_(p.box) === '' ? null : parseInt(p.box, 10);
  if (out.box !== null && cfg.boxes.indexOf(String(out.box)) < 0) errs.push('Box must be one of ' + cfg.boxes.join(', ') + ', or blank.');
  out.comp = str_(p.comp).toLowerCase();
  if (out.comp && cfg.compartments.indexOf(out.comp) < 0) errs.push('Compartment must be one of ' + cfg.compartments.join(', ') + ', or blank.');
  out.model = str_(p.model);
  if (out.model.length > 100) errs.push('MC Model is too long (100 characters at most).');
  out.desc = str_(p.desc);
  if (!out.desc) errs.push('Description is required.');
  else if (out.desc.length > 200) errs.push('Description is too long (200 characters at most).');
  out.pn = str_(p.pn);
  if (out.pn.length > 60) errs.push('Part No is too long (60 characters at most).');
  out.qty = str_(p.qty) === '' ? null : Number(p.qty);
  if (out.qty !== null && !(Number.isInteger(out.qty) && out.qty >= 0 && out.qty <= 100000)) errs.push('Qty must be a whole number from 0 to 100000, or blank if not counted.');
  out.unit = str_(p.unit);
  if (out.unit && cfg.units.indexOf(out.unit) < 0) errs.push('Unit must be one of ' + cfg.units.join(', ') + '.');
  if (out.qty !== null && !out.unit) errs.push('Choose the unit for the quantity.');
  out.min = str_(p.min) === '' ? null : Number(p.min);
  if (out.min !== null && !(Number.isInteger(out.min) && out.min >= 0 && out.min <= 100000)) errs.push('Reorder At must be a whole number of 0 or more, or blank.');
  out.status = str_(p.status);
  if (cfg.availability.indexOf(out.status) < 0) errs.push('Choose the availability.');
  out.remarks = str_(p.remarks);
  if (out.remarks.length > 500) errs.push('Remarks are too long (500 characters at most).');
  return { errs: errs, part: out };
}

function partRowValues_(p) {
  return {
    'Location': locationCode_(p), 'Rack': p.rack, 'Level': p.level, 'Box': p.box === null ? '' : p.box,
    'Compartment': p.comp, 'MC Model': p.model, 'Description': p.desc, 'Part No': p.pn,
    'Qty': p.qty === null ? '' : p.qty, 'Unit': p.unit, 'Reorder At': p.min === null ? '' : p.min,
    'Availability': p.status, 'Remarks': p.remarks
  };
}

var SP_LABEL = { rack: 'Rack', level: 'Level', box: 'Box', comp: 'Compartment', model: 'MC Model', desc: 'Description', pn: 'Part No', qty: 'Qty', unit: 'Unit', min: 'Reorder At', status: 'Availability', remarks: 'Remarks' };

function fmtVal_(v) { return v === null || v === undefined || v === '' ? '(blank)' : String(v); }

function findPart_(t, id) {
  var idx = -1;
  t.rows.forEach(function (row, i) { if (idx < 0 && str_(cell_(t, row, 'ID')).toUpperCase() === id.toUpperCase()) idx = i; });
  return idx;
}

// Spare part "Last Updated" is the edit stamp used to detect two people editing the same part.
// It is kept to whole seconds (what Sheets stores reliably) and always moves forward on each edit.
function sameTime_(a, b) {
  if (!a && !b) return true;
  var ta = Date.parse(a), tb = Date.parse(b);
  if (isFinite(ta) && isFinite(tb)) return Math.floor(ta / 1000) === Math.floor(tb / 1000);
  return String(a) === String(b);
}

function nextStamp_(prevIso) {
  var t = Math.floor(Date.now() / 1000) * 1000;
  var p = Date.parse(prevIso);
  if (isFinite(p) && t <= p) t = Math.floor(p / 1000) * 1000 + 1000;
  return new Date(t);
}

function spSave_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var input = req.part || {};
  var v = validatePart_(input, cfg);
  var id = str_(input.id);
  if (v.errs.length) throw appError_('VALIDATION', v.errs.join(' '), { ref: id || 'new part', data: { errors: v.errs } });
  var p = v.part;
  return withLock_(function () {
    rateLimit_(user, cfg);
    var t = readTable_('SpareParts');
    if (!id) {
      var now = nextStamp_('');
      var max = 0;
      t.rows.forEach(function (row) {
        var m = /^P(\d+)$/i.exec(str_(cell_(t, row, 'ID')));
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      var newId = 'P' + ('000' + (max + 1)).slice(-Math.max(4, String(max + 1).length));
      var vals = partRowValues_(p);
      vals['ID'] = newId; vals['Active'] = true; vals['Source'] = 'Added in app';
      vals['Last Updated'] = now; vals['Updated By'] = user;
      appendObj_(t, vals);
      ensureLayout_(p, user);
      writeLog_(user, 'PART_ADD', 'Spare Parts', newId, 'OK', locationCode_(p) + ' · ' + p.desc + (p.pn ? ' · ' + p.pn : '') + (p.qty !== null ? ' · Qty ' + p.qty + ' ' + p.unit : ''));
      return { ok: true, created: true, part: partObj_(t, t.rows[t.rows.length - 1]) };
    }
    var i = findPart_(t, id);
    if (i < 0) throw appError_('NOT_FOUND', 'Part ' + id + ' was not found. It may have been removed from the sheet.', { ref: id });
    var cur = partObj_(t, t.rows[i]);
    if (!sameTime_(cur.updatedAt, str_(req.expectedUpdatedAt))) {
      throw appError_('CONFLICT', id + ' was changed by ' + (cur.updatedBy || 'someone else') + ' after you opened it. Your changes were not saved. Review the latest values and try again.', { ref: id, data: { current: cur } });
    }
    if (!cur.active) throw appError_('ARCHIVED', id + ' is archived. Restore it before editing.', { ref: id });
    var changes = [];
    SP_EDITABLE.forEach(function (k) {
      var a = cur[k], b = p[k];
      if (fmtVal_(a) !== fmtVal_(b)) changes.push(SP_LABEL[k] + ': ' + fmtVal_(a) + ' → ' + fmtVal_(b));
    });
    if (!changes.length) return { ok: true, unchanged: true, part: cur };
    var vals2 = partRowValues_(p);
    vals2['Last Updated'] = nextStamp_(cur.updatedAt); vals2['Updated By'] = user;
    updateObj_(t, i, vals2);
    ensureLayout_(p, user);
    writeLog_(user, 'PART_EDIT', 'Spare Parts', id, 'OK', changes.join('; '));
    return { ok: true, part: partObj_(t, t.rows[i]), changes: changes };
  });
}

function spSetActive_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var id = str_(req.id);
  var active = req.active === true;
  var reason = str_(req.reason).slice(0, 200);
  if (!id) throw appError_('BAD_REQUEST', 'No part ID given.', { log: false });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var t = readTable_('SpareParts');
    var i = findPart_(t, id);
    if (i < 0) throw appError_('NOT_FOUND', 'Part ' + id + ' was not found.', { ref: id });
    var cur = partObj_(t, t.rows[i]);
    if (!sameTime_(cur.updatedAt, str_(req.expectedUpdatedAt))) {
      throw appError_('CONFLICT', id + ' was changed by ' + (cur.updatedBy || 'someone else') + ' after you opened it. Review it and try again.', { ref: id, data: { current: cur } });
    }
    if (cur.active === active) return { ok: true, unchanged: true, part: cur };
    var upd = { 'Active': active, 'Last Updated': nextStamp_(cur.updatedAt), 'Updated By': user };
    if (!active && reason) upd['Remarks'] = (reason + (cur.remarks ? ' | ' + cur.remarks : '')).slice(0, 500);
    updateObj_(t, i, upd);
    writeLog_(user, active ? 'PART_RESTORE' : 'PART_ARCHIVE', 'Spare Parts', id, 'OK', (active ? 'Restored' : 'Archived') + (reason ? ': ' + reason : '') + ' · ' + cur.desc);
    return { ok: true, part: partObj_(t, t.rows[i]) };
  });
}

/* ------------------------------------------------------------------ wafer adapter details (asked once) */

function waUpdateDetails_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var id = str_(req.adapterId).toUpperCase();
  var size = str_(req.size);
  var type = str_(req.type) === 'Others' ? '' : str_(req.type);
  if (str_(req.typeOther)) type = str_(req.typeOther);
  var errs = [];
  if (cfg.sizes.indexOf(size) < 0) errs.push('Choose the size (' + cfg.sizes.join('" or ') + '").');
  if (!type) errs.push('Choose the expanding type, or choose Others and type it in.');
  else if (type.length > 40) errs.push('Expanding type is too long (40 characters at most).');
  if (errs.length) throw appError_('VALIDATION', errs.join(' '), { ref: id, data: { errors: errs } });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var at = readTable_('WaferAdapters');
    var i = -1;
    at.rows.forEach(function (row, k) { if (i < 0 && str_(cell_(at, row, 'Adapter ID')).toUpperCase() === id) i = k; });
    if (i < 0) throw appError_('NOT_FOUND', id + ' is not in the adapter list.', { ref: id });
    var a = adapterObj_(at, at.rows[i]);
    var changes = [];
    if (a.size !== size) changes.push('Size: ' + fmtVal_(a.size) + ' → ' + size);
    if (a.type !== type) changes.push('Expanding Type: ' + fmtVal_(a.type) + ' → ' + type);
    if (!changes.length) return { ok: true, unchanged: true, adapter: a };
    updateObj_(at, i, { 'Size (Inch)': Number(size) || size, 'Expanding Type': type, 'Updated By': user, 'Updated At': new Date() });
    writeLog_(user, 'ADAPTER_EDIT', 'Wafer Adapter', id, 'OK', changes.join('; '));
    return { ok: true, adapter: adapterObj_(at, at.rows[i]), changes: changes };
  });
}

/* ------------------------------------------------------------------ send to vendor (Wear and Tear) */
// Waiting to be sent  → the latest check of an active adapter is Wear and Tear and it has no vendor row yet.
// At vendor           → a VendorTracking row with Status "At vendor".
// Received back       → Status "Received"; a Good - In Use check is added to the current period.

var VEN_SENT_RE = / - Sent to vendor \d{1,2} [A-Za-z]{3} \d{4}/g;
var VEN_BACK_RE = / - Received back \d{1,2} [A-Za-z]{3} \d{4}/g;

function fmtDay_(d, tz) { return Utilities.formatDate(d, tz || tz_(), 'd MMM yyyy'); }

function vendorObj_(t, row) {
  return {
    vendorId: str_(cell_(t, row, 'Vendor ID')), adapterId: str_(cell_(t, row, 'Wafer Adaptor ID')),
    machine: str_(cell_(t, row, 'Machine')), wtCheckId: str_(cell_(t, row, 'W&T Check ID')),
    defects: str_(cell_(t, row, 'Defects')), sentAt: iso_(cell_(t, row, 'Date Sent')),
    sentBy: str_(cell_(t, row, 'Sent By')), status: str_(cell_(t, row, 'Status')),
    receivedAt: iso_(cell_(t, row, 'Date Received')), receivedBy: str_(cell_(t, row, 'Received By')),
    receivedCheckId: str_(cell_(t, row, 'Received Check ID')), remarks: str_(cell_(t, row, 'Remarks'))
  };
}

function allVendor_(t) {
  var out = [];
  t.rows.forEach(function (row) { if (!isBlankRow_(row)) out.push(vendorObj_(t, row)); });
  return out;
}

function atVendorRow_(adapterId) {
  var sh = ss_().getSheetByName('VendorTracking');
  if (!sh) return null;
  var found = null;
  allVendor_(readTable_('VendorTracking')).forEach(function (v) {
    if (v.adapterId.toUpperCase() === adapterId && v.status === 'At vendor') found = v;
  });
  return found;
}

function vendorSummary_(checks, adapters, current, cfg, tz) {
  var out = { pending: [], atVendor: [], received: [] };
  if (!ss_().getSheetByName('VendorTracking')) { out.missing = true; return out; }
  var vendors = allVendor_(readTable_('VendorTracking'));
  var byWt = {};
  vendors.forEach(function (v) { if (v.status !== 'Cancelled') byWt[v.wtCheckId] = v; });
  var active = {};
  adapters.forEach(function (a) { if (a.active) active[a.adapterId.toUpperCase()] = true; });
  var latest = {};
  checks.slice().sort(byTimeDesc_).forEach(function (c) { var k = c.adapterId.toUpperCase(); if (!latest[k]) latest[k] = c; });
  Object.keys(latest).forEach(function (k) {
    var c = latest[k];
    if (active[k] && c.condition === 'Wear and Tear' && !byWt[c.checkId]) out.pending.push(c);
  });
  out.pending.sort(byTimeDesc_);
  vendors.forEach(function (v) {
    if (v.status === 'At vendor') out.atVendor.push(v);
    else if (v.status === 'Received' && v.receivedAt && periodKey_(new Date(v.receivedAt), cfg.checkPeriod, tz) === current) out.received.push(v);
  });
  out.atVendor.sort(function (a, b) { return b.sentAt.localeCompare(a.sentAt); });
  out.received.sort(function (a, b) { return b.receivedAt.localeCompare(a.receivedAt); });
  return out;
}

function findRowBy_(t, header, value) {
  var idx = -1;
  t.rows.forEach(function (row, i) { if (idx < 0 && str_(cell_(t, row, header)) === value) idx = i; });
  return idx;
}

function setCheckRemarks_(ct, checkId, fn) {
  var i = findRowBy_(ct, 'Check ID', checkId);
  if (i < 0) return;
  var cur = str_(cell_(ct, ct.rows[i], 'Remarks'));
  updateObj_(ct, i, { 'Remarks': fn(cur) });
}

function latestCheckOf_(ct, adapterId) {
  var list = allChecks_(ct).filter(function (x) { return x.adapterId.toUpperCase() === adapterId.toUpperCase(); }).sort(byTimeDesc_);
  return list[0] || null;
}

function vendorSend_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var checkId = str_(req.checkId);
  if (!checkId) throw appError_('BAD_REQUEST', 'No check given.', { log: false });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var tz = tz_();
    var ct = readTable_('InventoryChecks');
    var vt = readTable_('VendorTracking');
    var ci = findRowBy_(ct, 'Check ID', checkId);
    if (ci < 0) throw appError_('NOT_FOUND', 'That check was not found. Press Refresh.', { ref: checkId });
    var c = checkObj_(ct, ct.rows[ci]);
    if (c.condition !== 'Wear and Tear') throw appError_('VALIDATION', c.adapterId + ' is not marked Wear and Tear.', { ref: c.adapterId });
    var last = latestCheckOf_(ct, c.adapterId);
    if (last && last.checkId !== c.checkId) throw appError_('CONFLICT', c.adapterId + ' has a newer check (' + last.condition + ', ' + last.checkedBy + '), so it is no longer waiting to be sent. Press Refresh.', { ref: c.adapterId });
    var dup = allVendor_(vt).filter(function (v) { return v.wtCheckId === c.checkId && v.status !== 'Cancelled'; })[0];
    if (dup) throw appError_('CONFLICT', c.adapterId + ' was already marked as sent by ' + dup.sentBy + '. Press Refresh.', { ref: c.adapterId });
    var now = new Date();
    var vid = 'V-' + Utilities.formatDate(now, tz, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 4).toUpperCase();
    appendObj_(vt, {
      'Vendor ID': vid, 'Wafer Adaptor ID': c.adapterId, 'Machine': c.machine, 'W&T Check ID': c.checkId,
      'Defects': c.reasons.join(', '), 'Date Sent': now, 'Sent By': user, 'Status': 'At vendor',
      'Date Received': '', 'Received By': '', 'Received Check ID': '', 'Remarks': ''
    });
    setCheckRemarks_(ct, c.checkId, function (r) { return r.replace(VEN_SENT_RE, '') + ' - Sent to vendor ' + fmtDay_(now, tz); });
    writeLog_(user, 'VENDOR_SEND', 'Wafer Adapter', c.adapterId, 'OK', vid + ' · W&T check ' + c.checkId + (c.reasons.length ? ' · ' + c.reasons.join(', ') : ''));
    return { ok: true, vendor: vendorObj_(vt, vt.rows[vt.rows.length - 1]) };
  });
}

function vendorRowFor_(vt, vendorId, status) {
  var i = findRowBy_(vt, 'Vendor ID', vendorId);
  if (i < 0) throw appError_('NOT_FOUND', 'That vendor record was not found. Press Refresh.', { ref: vendorId });
  var v = vendorObj_(vt, vt.rows[i]);
  if (v.status !== status) throw appError_('CONFLICT', v.adapterId + ' is now "' + v.status + '" (changed by someone else). Press Refresh.', { ref: v.adapterId });
  return { i: i, v: v };
}

function vendorUndoSend_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  return withLock_(function () {
    rateLimit_(user, cfg);
    var tz = tz_();
    var vt = readTable_('VendorTracking');
    var r = vendorRowFor_(vt, str_(req.vendorId), 'At vendor');
    updateObj_(vt, r.i, { 'Status': 'Cancelled', 'Remarks': ('Send undone by ' + user + ' ' + fmtDay_(new Date(), tz) + (r.v.remarks ? ' | ' + r.v.remarks : '')).slice(0, 300) });
    var ct = readTable_('InventoryChecks');
    setCheckRemarks_(ct, r.v.wtCheckId, function (x) { return x.replace(VEN_SENT_RE, ''); });
    writeLog_(user, 'VENDOR_UNDO_SEND', 'Wafer Adapter', r.v.adapterId, 'OK', r.v.vendorId + ' cancelled; back to waiting to be sent');
    return { ok: true };
  });
}

function vendorReceive_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  return withLock_(function () {
    rateLimit_(user, cfg);
    var tz = tz_();
    var vt = readTable_('VendorTracking');
    var r = vendorRowFor_(vt, str_(req.vendorId), 'At vendor');
    var at = readTable_('WaferAdapters');
    var ai = -1;
    at.rows.forEach(function (row, k) { if (ai < 0 && str_(cell_(at, row, 'Adapter ID')).toUpperCase() === r.v.adapterId.toUpperCase()) ai = k; });
    var a = ai >= 0 ? adapterObj_(at, at.rows[ai]) : { size: '', type: '' };
    var ct = readTable_('InventoryChecks');
    var now = new Date();
    var period = periodKey_(now, cfg.checkPeriod, tz);
    var samePeriod = allChecks_(ct).filter(function (x) { return x.adapterId.toUpperCase() === r.v.adapterId.toUpperCase() && x.period === period; }).sort(byTimeDesc_);
    var checkId = 'WC-' + Utilities.formatDate(now, tz, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
    var remarks = 'Good - Received from vendor ' + fmtDay_(now, tz) + (r.v.defects ? ' (was W&T: ' + r.v.defects + ')' : '');
    appendObj_(ct, {
      'Check ID': checkId, 'Check Date/Time': now, 'Period': period, 'Machine': r.v.machine,
      'Wafer Adaptor ID': r.v.adapterId, 'Size (Inch)': Number(a.size) || a.size, 'Expanding Type': a.type,
      'Condition': 'Good - In Use', 'Condition Check': CONDITIONS['Good - In Use'].conditionCheck, 'Reasons': '',
      'Note': '', 'Remarks': remarks, 'Checked By': user, 'Recorded At': now,
      'Re-check Of': samePeriod.length ? samePeriod[0].checkId : ''
    });
    setCheckRemarks_(ct, r.v.wtCheckId, function (x) { return x.replace(VEN_BACK_RE, '') + ' - Received back ' + fmtDay_(now, tz); });
    updateObj_(vt, r.i, { 'Status': 'Received', 'Date Received': now, 'Received By': user, 'Received Check ID': checkId });
    writeLog_(user, 'VENDOR_RECEIVE', 'Wafer Adapter', r.v.adapterId, 'OK', r.v.vendorId + ' · recorded as Good - In Use (' + checkId + ')');
    return { ok: true, vendor: vendorObj_(vt, vt.rows[r.i]), check: checkObj_(ct, ct.rows[ct.rows.length - 1]) };
  });
}

function vendorUndoReceive_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  return withLock_(function () {
    rateLimit_(user, cfg);
    var vt = readTable_('VendorTracking');
    var r = vendorRowFor_(vt, str_(req.vendorId), 'Received');
    var ct = readTable_('InventoryChecks');
    var last = latestCheckOf_(ct, r.v.adapterId);
    if (!last || last.checkId !== r.v.receivedCheckId) {
      throw appError_('CONFLICT', r.v.adapterId + ' has been checked again since it came back, so "received" cannot be undone. Record a new check instead.', { ref: r.v.adapterId });
    }
    var gi = findRowBy_(ct, 'Check ID', r.v.receivedCheckId);
    if (gi >= 0) deleteRow_(ct, gi); // only the Good row this app added on receipt; the removal is logged below
    setCheckRemarks_(ct, r.v.wtCheckId, function (x) { return x.replace(VEN_BACK_RE, ''); });
    updateObj_(vt, r.i, { 'Status': 'At vendor', 'Date Received': '', 'Received By': '', 'Received Check ID': '' });
    writeLog_(user, 'VENDOR_UNDO_RECEIVE', 'Wafer Adapter', r.v.adapterId, 'OK', r.v.vendorId + ' back to "at vendor"; removed the automatic Good check ' + r.v.receivedCheckId);
    return { ok: true };
  });
}

/* ------------------------------------------------------------------ compactor layout + display order */

function layoutObj_(t, row) {
  var comps = str_(cell_(t, row, 'Compartments')).toLowerCase().split(/[\s,;|]+/).filter(Boolean);
  return { rack: num_(cell_(t, row, 'Rack')), level: str_(cell_(t, row, 'Level')).toUpperCase(), box: num_(cell_(t, row, 'Box')), comps: comps };
}

function readLayout_() {
  if (!ss_().getSheetByName('CompactorLayout')) return [];
  var t = readTable_('CompactorLayout');
  var out = [];
  t.rows.forEach(function (row) { if (!isBlankRow_(row)) { var l = layoutObj_(t, row); if (l.rack && l.level && l.box) out.push(l); } });
  return out;
}

function layoutIndex_(t, rack, level, box) {
  var idx = -1;
  t.rows.forEach(function (row, i) {
    if (idx >= 0 || isBlankRow_(row)) return;
    var l = layoutObj_(t, row);
    if (l.rack === rack && l.level === level && l.box === box) idx = i;
  });
  return idx;
}

function compSort_(list, cfg) { return list.slice().sort(function (a, b) { return cfg.compartments.indexOf(a) - cfg.compartments.indexOf(b); }); }

// Called after a part is saved: makes sure its box (and compartment) exists in the layout.
function ensureLayout_(p, user) {
  if (!p.box || !ss_().getSheetByName('CompactorLayout')) return;
  var cfg = readConfig_();
  var t = readTable_('CompactorLayout');
  var i = layoutIndex_(t, p.rack, p.level, p.box);
  if (i < 0) {
    appendObj_(t, { 'Rack': p.rack, 'Level': p.level, 'Box': p.box, 'Compartments': p.comp || '', 'Updated By': user, 'Updated At': new Date() });
    return;
  }
  var l = layoutObj_(t, t.rows[i]);
  if (p.comp && l.comps.indexOf(p.comp) < 0) {
    updateObj_(t, i, { 'Compartments': compSort_(l.comps.concat([p.comp]), cfg).join(', '), 'Updated By': user, 'Updated At': new Date() });
  }
}

function spLayoutSave_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var op = str_(req.op);
  var rack = parseInt(req.rack, 10), level = str_(req.level).toUpperCase(), box = parseInt(req.box, 10);
  var errs = [];
  if (['add', 'update', 'remove'].indexOf(op) < 0) errs.push('Unknown layout change.');
  if (!(rack >= 1 && rack <= cfg.racks)) errs.push('Choose a rack from 1 to ' + cfg.racks + '.');
  if (cfg.levels.indexOf(level) < 0) errs.push('Choose the level.');
  if (cfg.boxes.indexOf(String(box)) < 0) errs.push('Box must be one of ' + cfg.boxes.join(', ') + '.');
  var comps = [];
  (Array.isArray(req.comps) ? req.comps : []).forEach(function (c) { c = str_(c).toLowerCase(); if (cfg.compartments.indexOf(c) >= 0 && comps.indexOf(c) < 0) comps.push(c); });
  comps = compSort_(comps, cfg);
  var code = rack + level + '-' + box;
  if (errs.length) throw appError_('VALIDATION', errs.join(' '), { ref: code, data: { errors: errs } });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var t = readTable_('CompactorLayout');
    var i = layoutIndex_(t, rack, level, box);
    var parts = readTable_('SpareParts');
    var inBox = [];
    parts.rows.forEach(function (row) {
      if (isBlankRow_(row)) return;
      var p = partObj_(parts, row);
      if (p.active && p.rack === rack && p.level === level && p.box === box) inBox.push(p);
    });
    var now = new Date();
    if (op === 'add') {
      if (i >= 0) throw appError_('EXISTS', 'Box ' + code + ' already exists.', { ref: code, log: false });
      appendObj_(t, { 'Rack': rack, 'Level': level, 'Box': box, 'Compartments': comps.join(', '), 'Updated By': user, 'Updated At': now });
      writeLog_(user, 'LAYOUT_ADD', 'Spare Parts', code, 'OK', 'Added box ' + code + (comps.length ? ' with compartments ' + comps.join(', ') : ''));
      return { ok: true, layout: readLayout_() };
    }
    if (i < 0) throw appError_('NOT_FOUND', 'Box ' + code + ' is not in the layout.', { ref: code });
    var before = layoutObj_(t, t.rows[i]);
    if (op === 'remove') {
      if (inBox.length) throw appError_('IN_USE', 'Box ' + code + ' still holds ' + inBox.length + ' active part(s). Move or archive them first.', { ref: code });
      deleteRow_(t, i);
      writeLog_(user, 'LAYOUT_REMOVE', 'Spare Parts', code, 'OK', 'Removed empty box ' + code);
      return { ok: true, layout: readLayout_() };
    }
    var dropped = before.comps.filter(function (c) { return comps.indexOf(c) < 0; });
    var used = inBox.filter(function (p) { return p.comp && dropped.indexOf(p.comp) >= 0; });
    if (used.length) throw appError_('IN_USE', 'Compartment ' + used[0].comp + ' of box ' + code + ' still holds ' + used.length + ' part(s). Move them first.', { ref: code });
    updateObj_(t, i, { 'Compartments': comps.join(', '), 'Updated By': user, 'Updated At': now });
    writeLog_(user, 'LAYOUT_EDIT', 'Spare Parts', code, 'OK', 'Compartments: ' + fmtVal_(before.comps.join(', ')) + ' → ' + fmtVal_(comps.join(', ')));
    return { ok: true, layout: readLayout_() };
  });
}

var SETTABLE = { rackOrder: ['desc', 'asc'], levelOrder: ['top', 'bottom'], boxOrder: ['asc', 'desc'] };

function configSet_(req) {
  var cfg = readConfig_();
  var user = requireUser_(req, cfg);
  var key = str_(req.key), value = str_(req.value);
  if (!SETTABLE[key] || SETTABLE[key].indexOf(value) < 0) throw appError_('VALIDATION', 'That setting cannot be changed from the app.', { ref: key });
  return withLock_(function () {
    rateLimit_(user, cfg);
    var t = readTable_('AppConfig');
    var i = findRowBy_(t, 'Key', key);
    var before = i >= 0 ? str_(cell_(t, t.rows[i], 'Value')) : '';
    if (before === value) return { ok: true, unchanged: true, config: publicConfig_(readConfig_()) };
    var desc = CONFIG_DEFAULTS.filter(function (d) { return d[0] === key; })[0][2];
    if (i >= 0) updateObj_(t, i, { 'Value': value });
    else appendObj_(t, { 'Key': key, 'Value': value, 'Description': desc });
    writeLog_(user, 'CONFIG_CHANGE', 'Settings', key, 'OK', key + ': ' + fmtVal_(before) + ' → ' + value);
    return { ok: true, config: publicConfig_(readConfig_()) };
  });
}

/* ------------------------------------------------------------------ activity log */

function logList_(req) {
  requireUser_(req, null);
  var t = readTable_('ActivityLog');
  var from = str_(req.from) ? Date.parse(req.from) : null;
  var to = str_(req.to) ? Date.parse(req.to) : null;
  var user = str_(req.userFilter).toLowerCase();
  var module = str_(req.module);
  var action = str_(req.actionFilter);
  var outcome = str_(req.outcome);
  var ref = str_(req.ref).toUpperCase();
  var limit = Math.min(Math.max(parseInt(req.limit, 10) || 2000, 1), 10000);
  var users = {}, actions = {}, modules = {};
  var all = [];
  t.rows.forEach(function (row) {
    if (isBlankRow_(row)) return;
    var e = {
      at: iso_(cell_(t, row, 'Timestamp')), user: str_(cell_(t, row, 'Display Name')),
      action: str_(cell_(t, row, 'Action')), module: str_(cell_(t, row, 'Module')),
      ref: str_(cell_(t, row, 'Record Ref')), outcome: str_(cell_(t, row, 'Outcome')),
      details: str_(cell_(t, row, 'Details'))
    };
    users[e.user] = true; actions[e.action] = true; modules[e.module] = true;
    all.push(e);
  });
  var list = all.filter(function (e) {
    var ts = Date.parse(e.at);
    if (from !== null && isFinite(from) && !(ts >= from)) return false;
    if (to !== null && isFinite(to) && !(ts <= to)) return false;
    if (user && e.user.toLowerCase().indexOf(user) < 0) return false;
    if (module && e.module !== module) return false;
    if (action && e.action !== action) return false;
    if (ref && e.ref.toUpperCase().split(/,\s*/).indexOf(ref) < 0) return false;
    if (outcome === 'OK' && e.outcome !== 'OK') return false;
    if (outcome === 'Failed' && e.outcome.indexOf('Failed') !== 0) return false;
    return true;
  }).sort(function (a, b) { return b.at.localeCompare(a.at); });
  return {
    ok: true, total: all.length, matched: list.length, truncated: list.length > limit,
    entries: list.slice(0, limit),
    users: Object.keys(users).filter(Boolean).sort(), actions: Object.keys(actions).filter(Boolean).sort(),
    modules: Object.keys(modules).filter(Boolean).sort()
  };
}

/* ------------------------------------------------------------------ sheet setup (run from the editor or the menu) */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('FOL Maintenance')
    .addItem('Set up / check tabs', 'setupSheets')
    .addItem('Show connection help', 'showHelp')
    .addToUi();
}

/**
 * Creates any missing tab or column, freezes the header rows, sets text formats and fills in missing
 * AppConfig keys. Safe to run again: it never deletes or overwrites data.
 */
function setupSheets() {
  var report = setupSheets_();
  try { SpreadsheetApp.getUi().alert('FOL Maintenance setup', report.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(report.join('\n')); }
  return report;
}

function setupSheets_() {
  var ss = ss_();
  var report = [];
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { sh = ss.insertSheet(name); report.push('Created tab ' + name + '.'); }
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var head = sh.getLastRow() ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return str_(h); }) : [];
    while (head.length && head[head.length - 1] === '') head.pop();
    var missing = TABS[name].filter(function (h) { return head.indexOf(h) < 0; });
    if (missing.length) {
      sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
      head = head.concat(missing);
      report.push(name + ': added column(s) ' + missing.join(', ') + '.');
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
    var maxRows = Math.max(sh.getMaxRows() - 1, 1);
    (TEXT_COLS[name] || []).forEach(function (h) { var i = head.indexOf(h); if (i >= 0) sh.getRange(2, i + 1, maxRows, 1).setNumberFormat('@'); });
    (DATE_COLS[name] || []).forEach(function (h) { var i = head.indexOf(h); if (i >= 0) sh.getRange(2, i + 1, maxRows, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss'); });
  });

  var cfgSh = ss.getSheetByName('AppConfig');
  var keys = cfgSh.getDataRange().getValues().slice(1).map(function (r) { return str_(r[0]); });
  var addRows = CONFIG_DEFAULTS.filter(function (d) { return keys.indexOf(d[0]) < 0; });
  if (addRows.length) {
    cfgSh.getRange(cfgSh.getLastRow() + 1, 1, addRows.length, 3).setValues(addRows);
    report.push('AppConfig: added ' + addRows.length + ' setting(s).');
  }

  var at = readTable_('WaferAdapters');
  var hasAdapters = at.rows.some(function (r) { return !isBlankRow_(r); });
  if (!hasAdapters) {
    var cfg = readConfig_();
    var n = 0;
    cfg.machines.forEach(function (m) {
      (MASTER_ADAPTERS[m.prefix] || []).forEach(function (num) {
        appendObj_(at, { 'Adapter ID': m.prefix + num, 'Machine': m.name, 'Prefix': m.prefix, 'Number': num, 'Active': true, 'Added By': MASTER_SOURCE });
        n++;
      });
    });
    report.push('WaferAdapters: filled in the master list (' + n + ' adapters).');
  }
  var lt = readTable_('CompactorLayout');
  if (!lt.rows.some(function (r) { return !isBlankRow_(r); })) {
    var pt = readTable_('SpareParts');
    var seen = {}, cfg2 = readConfig_(), added = 0;
    pt.rows.forEach(function (row) {
      if (isBlankRow_(row)) return;
      var p = partObj_(pt, row);
      if (!p.rack || !p.level || !p.box) return;
      var k = p.rack + p.level + '-' + p.box;
      seen[k] = seen[k] || { rack: p.rack, level: p.level, box: p.box, comps: [] };
      if (p.comp && seen[k].comps.indexOf(p.comp) < 0) seen[k].comps.push(p.comp);
    });
    Object.keys(seen).forEach(function (k) {
      var l = seen[k];
      appendObj_(lt, { 'Rack': l.rack, 'Level': l.level, 'Box': l.box, 'Compartments': compSort_(l.comps, cfg2).join(', '), 'Updated By': 'setup' });
      added++;
    });
    if (added) report.push('CompactorLayout: filled in ' + added + ' boxes from the spare parts listing.');
  }
  var ut = readTable_('Users');
  var nUsers = ut.rows.filter(function (r) { return !isBlankRow_(r) && str_(cell_(ut, r, 'Login')); }).length;
  report.push(nUsers ? 'Users: ' + nUsers + ' login(s) listed.' : 'Users: nobody is listed yet, so nobody can log in. Add a row for yourself: Login (staff no. or username), Name, Active TRUE.');
  var spRows = Math.max(ss.getSheetByName('SpareParts').getLastRow() - 1, 0);
  if (!spRows) report.push('SpareParts is empty. Import the SMT Compactor listing (see README, step 2).');
  report.push('Time zone: ' + ss.getSpreadsheetTimeZone() + (ss.getSpreadsheetTimeZone() === 'Asia/Kuala_Lumpur' ? '' : ' (set File › Settings › Time zone to (GMT+08:00) Kuala Lumpur if that is wrong).'));
  report.push('Done. Backend version ' + BACKEND_VERSION + '.');
  return report;
}

function showHelp() {
  SpreadsheetApp.getUi().alert('FOL Maintenance',
    '1. Deploy › New deployment › Web app.\n' +
    '2. Execute as: Me. Who has access: see README step 3.\n' +
    '3. Copy the Web app URL (ends with /exec) into assets/js/config.js on GitHub.\n\n' +
    'Every change made through the app is listed in the ActivityLog tab.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}
