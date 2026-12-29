/* Slip layout: writing lines reach the paper edge, copies are never invoices, VAT removal shows apart. */
var fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
var store = {}, ls = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function () { return null; }, length: 0 };
var ctx = { localStorage: ls, sessionStorage: ls, navigator: {}, console: console, setTimeout: function () {}, setInterval: function () {}, addEventListener: function () {}, dispatchEvent: function () {}, Event: function () {},
  document: { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {}, getContext: function () { return null; } }; }, head: { appendChild: function () {} }, body: null, readyState: 'complete', querySelector: function () { return null; }, querySelectorAll: function () { return []; } } };
ctx.window = ctx; vm.createContext(ctx);
['money', 'menu-default', 'inventory-default', 'app-data', 'version', 'problems', 'printer', 'fiscal', 'shift-lib'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'shared/js/' + f + '.js'), 'utf8'), ctx); });
var sale = { id: 'a', rno: 'P1-000001', t: Date.now(), vr: 1, iv: 1, type: 'dine', gross: 112, disc: 32, net: 80, tend: 80, change: 0, ca: 80, pay: 'cash', pays: [],
  lines: [{ name: 'Latte', price: 112, qty: 1, addons: [], disc: 32, dn: 'Senior', dk: 'id' }], discs: [{ name: 'Senior', amt: 20, item: 'Latte', kind: 'id' }, { name: 'VAT exempt', amt: 12, kind: 'vatx' }],
  ids: [{ type: 'senior', name: 'Sample', id: '1' }], vat: { pct: 12, sales: 0, amt: 0, exempt: 80 } };
function slip(mm, opts) { return ctx.MBPrinter.preview(function (p) { ctx.MBShift.saleReceipt(p, sale, opts); }, mm).split('\n'); }
var n = 0;
[[58, 32], [80, 48]].forEach(function (c) {
  var L = slip(c[0]);
  assert(L.every(function (l) { return l.length <= c[1]; }), 'fits the paper'); n++;
  var blanks = L.filter(function (l) { return /_$/.test(l); });
  assert(blanks.length === 4 && blanks.every(function (l) { return l.length === c[1]; }), 'writing lines reach the edge'); n++;
  var copy = slip(c[0], { label: 'BAR COPY' }).join('\n');
  assert(/NOT AN INVOICE/.test(copy) && !/Invoice no|TIN|Signature|VATable/.test(copy), 'a copy is not an invoice'); n++;
});
var t = slip(58).join('\n');
assert(/Less VAT +-12\.00/.test(t) && /Less discount +-20\.00/.test(t) && /Senior +-20\.00/.test(t), 'VAT removal and discount apart'); n++;
console.log('all ' + n + ' passed');
