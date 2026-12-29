/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Fiscal ledger: every invoice this device issued, the grand total, the Z counter and the Z-readings.
   It is kept apart from the sales records, so a reset, a delete or a restore never changes it. Money is in whole centavos.
   An invoice row is only ever added, or marked void/refunded. Nothing here removes an issued number. */
(function () {
  var KEY = 'marinabays_fiscal_v1';
  var NEED = [['regName', 'Registered name'], ['address', 'Registered address'], ['tin', 'TIN and branch code'], ['min', 'MIN'], ['serial', 'Serial number'],
    ['permit', 'PTU number'], ['issued', 'PTU date issued'], ['accred', 'Supplier accreditation number']];
  function blank() { return { gt: 0, z: 0, inv: {}, zs: [], ev: [] }; }
  // null = stored but unreadable: never overwrite it
  function load() {
    var t = localStorage.getItem(KEY); if (!t) return blank();
    try { var o = JSON.parse(t); return o && o.inv && o.zs ? o : null; } catch (e) { return null; }
  }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function C(n) { return Math.round((Number(n) || 0) * 100); }
  function missing(c) { return NEED.filter(function (f) { return !String((c || {})[f[0]] || '').trim(); }).map(function (f) { return f[1]; }); }
  function ready(c) { return !missing(c).length; }
  function ev(o, a, no, why, by) { o.ev.push({ t: Date.now(), a: a, no: no || '', why: why || '', by: by || '' }); }

  function record(s) {
    if (s.test) return true;
    var o = load(); if (!o) return false;
    if (o.inv[s.rno]) return o.inv[s.rno].id === s.id;      // a number is never given to a second sale
    var v = s.vat, removed = 0;
    (s.discs || []).forEach(function (d) { if (d.kind === 'vatx') removed += C(d.amt); });
    var r = { id: s.id, t: s.t, net: C(s.net), disc: C(s.disc) - removed, vadj: removed, vr: s.vr ? 1 : 0,
      vatable: v ? C(v.sales) : 0, vat: v ? C(v.amt) : 0, exempt: v ? C(v.exempt) : 0, st: '', z: 0 };
    (s.discs || []).forEach(function (d) { var k = /senior/i.test(d.name) ? 'sc' : /pwd/i.test(d.name) ? 'pwd' : ''; if (k) r[k] = (r[k] || 0) + C(d.amt); });
    r.pm = {}; if (C(s.ca)) r.pm.Cash = C(s.ca);
    (s.pays || []).forEach(function (x) { r.pm[x.name] = (r.pm[x.name] || 0) + C(x.amt); });
    if (s.buyer) r.b = s.buyer;
    o.inv[s.rno] = r; o.gt += r.net;
    return save(o);
  }
  // only for a sale that could not be saved, so its number was never issued
  function unrecord(rno, id) { var o = load(), r = o && o.inv[rno]; if (!r || r.id !== id) return; o.gt -= r.net; delete o.inv[rno]; save(o); }
  // kind 'v' = void, 'r' = refund
  function mark(rno, kind, why, by) {
    var o = load(), r = o && o.inv[rno]; if (!r || r.st) return !!o;
    r.st = kind; r.why = why || ''; r.by = by || ''; r.stT = Date.now(); r.az = 0;
    ev(o, kind === 'r' ? 'Refund' : 'Void', rno, why, by);
    return save(o);
  }
  // voids made on another phone arrive with the synced sales
  function reconcile(sales) {
    (sales || []).forEach(function (s) { if (s && s.cor && s.rno) mark(s.rno, s.rfd ? 'r' : 'v', 'Marked on another device', ''); });
  }
  function nums(o) { return Object.keys(o.inv).sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); }); }

  /* Totals of everything not yet in a Z-reading. Changes nothing. */
  function totals(o) {
    var x = { first: '', last: '', count: 0, sales: 0, gross: 0, disc: 0, vadj: 0, vatable: 0, vat: 0, exempt: 0, zero: 0, nonVat: 0, voids: 0, voidN: 0, refunds: 0, refundN: 0, sc: 0, pwd: 0, pm: {}, nos: [], adj: [] };
    nums(o).forEach(function (no) {
      var r = o.inv[no];
      if (!r.z) {
        x.nos.push(no); x.count++; x.sales += r.net; x.gross += r.net + r.disc + r.vadj;
        if (!r.st) { x.disc += r.disc; x.vadj += r.vadj; x.vatable += r.vatable; x.vat += r.vat; x.exempt += r.exempt; x.sc += r.sc || 0; x.pwd += r.pwd || 0; Object.keys(r.pm || {}).forEach(function (m) { x.pm[m] = (x.pm[m] || 0) + r.pm[m]; }); if (!r.vr) x.nonVat += r.net; }
        else { x.disc += r.disc; x.vadj += r.vadj; }
      }
      if (r.st && !r.az) { x.adj.push(no); if (r.st === 'r') { x.refunds += r.net; x.refundN++; } else { x.voids += r.net; x.voidN++; } }
    });
    x.first = x.nos[0] || ''; x.last = x.nos[x.nos.length - 1] || '';
    x.netSales = x.sales - x.voids - x.refunds;
    x.newGT = o.gt; x.prevGT = o.gt - x.sales;
    return x;
  }
  function zClose(by) {
    var o = load(); if (!o) return null;
    var x = totals(o), z = {}, k;
    o.z += 1;
    x.nos.forEach(function (no) { o.inv[no].z = o.z; });
    x.adj.forEach(function (no) { o.inv[no].az = o.z; });
    for (k in x) if (k !== 'nos' && k !== 'adj') z[k] = x[k];
    z.no = o.z; z.t = Date.now(); z.by = by || '';
    o.zs.push(z); ev(o, 'Z-reading', 'Z' + z.no, '', by);
    return save(o) ? z : null;
  }
  function top(prefix) {
    var o = load(), n = 0; if (!o) return 0;
    Object.keys(o.inv).forEach(function (no) { if (no.indexOf(prefix) === 0) n = Math.max(n, +no.slice(prefix.length) || 0); });
    return n;
  }
  // union with the ledger in a backup file: nothing here is lost or lowered
  function merge(f) {
    var o = load(); if (!o || !f || !f.inv || !f.zs) return false;
    Object.keys(f.inv).forEach(function (no) {
      var a = o.inv[no], b = f.inv[no];
      if (!a) { o.inv[no] = b; o.gt += b.net; return; }
      if (a.id !== b.id) return;
      if (!a.st && b.st) { a.st = b.st; a.why = b.why; a.by = b.by; a.stT = b.stT; a.az = b.az; }
      a.z = a.z || b.z; a.az = a.az || b.az;
    });
    o.gt = Math.max(o.gt, f.gt || 0); o.z = Math.max(o.z, f.z || 0);
    f.zs.forEach(function (z) { if (!o.zs.some(function (y) { return y.no === z.no; })) o.zs.push(z); });
    o.zs.sort(function (a, b) { return a.no - b.no; });
    var seen = {}; o.ev.forEach(function (e) { seen[e.t + e.a + e.no] = 1; });
    (f.ev || []).forEach(function (e) { if (!seen[e.t + e.a + e.no]) o.ev.push(e); });
    ev(o, 'Restore', '', 'Backup merged');
    return save(o);
  }

  function peso(c) { return (c / 100).toFixed(2); }
  function when(t) { return t ? new Date(t).toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }) : ''; }
  // text cells that start like a formula are quoted so a spreadsheet does not run them
  function cell(v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function csv(rows) { return rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n'; }
  function journalCSV() {
    var o = load(); if (!o) return '';
    return csv([['Invoice no', 'Date (PH)', 'Buyer', 'Buyer TIN', 'Buyer address', 'Gross', 'Discount', 'VAT adjustment', 'VATable', 'VAT', 'VAT exempt', 'Amount', 'Status', 'Reason', 'Status date', 'Z no']]
      .concat(nums(o).map(function (no) {
        var r = o.inv[no], b = r.b || {};
        return [no, when(r.t), b.name, b.tin, b.address, peso(r.net + r.disc + r.vadj), peso(r.disc), peso(r.vadj), peso(r.vatable), peso(r.vat), peso(r.exempt), peso(r.net),
          r.st === 'v' ? 'VOID' : r.st === 'r' ? 'REFUND' : 'ISSUED', r.why, when(r.stT), r.z || ''];
      })));
  }
  function logCSV(extra) {
    var o = load(); if (!o) return '';
    var list = o.ev.concat((extra || []).map(function (e) { return { t: e.t, a: e.a, no: e.d, why: e.why, by: e.by }; })).sort(function (a, b) { return a.t - b.t; });
    return csv([['Date (PH)', 'Action', 'Detail', 'Reason', 'By']].concat(list.map(function (e) { return [when(e.t), e.a, e.no, e.why, e.by]; })));
  }
  function zRows(z) {
    var p = function (c) { return peso(c); };
    return [['Z counter', String(z.no)], ['First invoice', z.first || 'none'], ['Last invoice', z.last || 'none'], ['Invoices', String(z.count)],
      ['Gross sales', p(z.gross)], ['Less discounts', p(z.disc)], ['Less VAT adjustment', p(z.vadj)], ['Sales for the period', p(z.sales)],
      ['Less voids (' + z.voidN + ')', p(z.voids)], ['Less refunds (' + z.refundN + ')', p(z.refunds)], ['Net sales', p(z.netSales)],
      ['VATable sales', p(z.vatable)], ['VAT', p(z.vat)], ['VAT-exempt sales', p(z.exempt)], ['Zero-rated sales', p(z.zero)], ['Non-VAT sales', p(z.nonVat)],
      ['Senior discounts', p(z.sc || 0)], ['PWD discounts', p(z.pwd || 0)]].concat(Object.keys(z.pm || {}).map(function (m) { return ['Paid: ' + m, p(z.pm[m])]; })).concat([
      ['Previous grand total', p(z.prevGT)], ['New grand total', p(z.newGT)], ['Reset counter', '0']]);
  }
  window.MBFiscal = { KEY: KEY, load: load, missing: missing, ready: ready, record: record, unrecord: unrecord, mark: mark, reconcile: reconcile,
    totals: function () { var o = load(); return o ? totals(o) : null; }, zClose: zClose, zRows: zRows, top: top, merge: merge, journalCSV: journalCSV, logCSV: logCSV };
})();
