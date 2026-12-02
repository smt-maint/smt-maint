/* In-memory stand-in for the Google services that Code.gs uses.
 * Used by demo mode (nothing is saved to Google Sheets) and by the automated tests, so both run the
 * real backend code from apps-script/Code.gs. Works in the browser and in Node. */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function parts(d, tz) {
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    var o = {};
    f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }

  function formatDate(d, tz, fmt) {
    var p = parts(d, tz);
    var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return fmt.replace(/yyyy|MMM|MM|dd|d|HH|mm|ss/g, function (t) {
      return { yyyy: p.year, MMM: MON[+p.month - 1], MM: p.month, dd: p.day, d: String(+p.day), HH: p.hour, mm: p.minute, ss: p.second }[t];
    });
  }

  function blank(v) { return v === '' || v === null || v === undefined; }

  function Sheet(name, data) {
    this.name = name;
    this.data = (data || []).map(function (r) { return r.slice(); });
    this.frozen = 0;
  }
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.getLastRow = function () {
    for (var r = this.data.length - 1; r >= 0; r--) {
      if (this.data[r].some(function (v) { return !blank(v); })) return r + 1;
    }
    return 0;
  };
  Sheet.prototype.getLastColumn = function () {
    var max = 0;
    this.data.forEach(function (r) { for (var c = r.length - 1; c >= 0; c--) { if (!blank(r[c])) { max = Math.max(max, c + 1); break; } } });
    return max;
  };
  Sheet.prototype.getMaxRows = function () { return Math.max(1000, this.data.length); };
  Sheet.prototype.getRange = function (row, col, nr, nc) { return new Range(this, row, col, nr || 1, nc || 1); };
  Sheet.prototype.getDataRange = function () { return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); };
  Sheet.prototype.deleteRow = function (n) { this.data.splice(n - 1, 1); return this; };
  Sheet.prototype.setFrozenRows = function (n) { this.frozen = n; return this; };

  function Range(sheet, row, col, nr, nc) { this.sheet = sheet; this.row = row; this.col = col; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var r = 0; r < this.nr; r++) {
      var src = this.sheet.data[this.row - 1 + r] || [];
      var line = [];
      for (var c = 0; c < this.nc; c++) {
        var v = src[this.col - 1 + c];
        line.push(blank(v) ? '' : (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]' ? new Date(v.getTime()) : v));
      }
      out.push(line);
    }
    return out;
  };
  Range.prototype.setValues = function (vals) {
    if (vals.length !== this.nr || vals.some(function (r) { return r.length !== this.nc; }, this)) throw new Error('setValues: size does not match the range');
    for (var r = 0; r < this.nr; r++) {
      var idx = this.row - 1 + r;
      while (this.sheet.data.length <= idx) this.sheet.data.push([]);
      var line = this.sheet.data[idx];
      for (var c = 0; c < this.nc; c++) {
        var v = vals[r][c];
        if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1); // Sheets keeps the text, drops the apostrophe
        while (line.length < this.col - 1 + c) line.push('');
        line[this.col - 1 + c] = v;
      }
    }
    return this;
  };
  Range.prototype.setNumberFormat = function () { return this; };
  Range.prototype.setFontWeight = function () { return this; };

  function Spreadsheet(name, tabs, tz) {
    this.name = name;
    this.tz = tz || 'Asia/Kuala_Lumpur';
    this.sheets = {};
    var self = this;
    Object.keys(tabs || {}).forEach(function (k) { self.sheets[k] = new Sheet(k, tabs[k]); });
  }
  Spreadsheet.prototype.getName = function () { return this.name; };
  Spreadsheet.prototype.getSpreadsheetTimeZone = function () { return this.tz; };
  Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets[n] || null; };
  Spreadsheet.prototype.insertSheet = function (n) { this.sheets[n] = new Sheet(n, []); return this.sheets[n]; };

  function createEnvironment(opts) {
    opts = opts || {};
    var ss = new Spreadsheet(opts.name || 'FOL Maintenance (demo)', opts.tabs || {}, opts.timeZone);
    var cache = {};
    var uuidN = 0;
    var globals = {
      SpreadsheetApp: {
        getActiveSpreadsheet: function () { return ss; },
        getUi: function () { throw new Error('No UI in this environment'); }
      },
      LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () {}, releaseLock: function () {} }; } },
      CacheService: {
        getScriptCache: function () {
          return {
            get: function (k) { var e = cache[k]; return e && e.until > Date.now() ? e.v : null; },
            put: function (k, v, s) { cache[k] = { v: String(v), until: Date.now() + (s || 600) * 1000 }; }
          };
        }
      },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: function (s) { return { content: s, setMimeType: function () { return this; }, getContent: function () { return this.content; } }; }
      },
      Utilities: {
        formatDate: formatDate,
        getUuid: function () {
          uuidN++;
          var hex = (Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2) + uuidN.toString(16)).replace(/[^0-9a-f]/g, '');
          return (hex + '00000000000000000000000000000000').slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
        }
      },
      Session: { getScriptTimeZone: function () { return ss.tz; } },
      Logger: { log: function () {} }
    };
    return { spreadsheet: ss, globals: globals, cache: cache };
  }

  // Load Code.gs source into an environment and return its entry points.
  function loadBackend(source, env) {
    var names = Object.keys(env.globals);
    var args = names.map(function (k) { return env.globals[k]; });
    /* eslint-disable no-new-func */
    var factory = new Function(names.join(','), source + '\n;return { api_: api_, doPost: doPost, doGet: doGet, setupSheets_: setupSheets_, BACKEND_VERSION: BACKEND_VERSION };');
    return factory.apply(null, args);
  }

  var api = { createEnvironment: createEnvironment, loadBackend: loadBackend, formatDate: formatDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FOLMock = api;
})(typeof window !== 'undefined' ? window : this);
