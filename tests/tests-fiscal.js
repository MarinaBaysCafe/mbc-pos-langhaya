/* Invoice ledger, Z-reading and export. Plain node, no jsdom. */
var fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
var mem = {}, ls = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); } };
var ctx = { window: {}, localStorage: ls };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'shared/js/fiscal.js'), 'utf8'), ctx);
var F = ctx.window.MBFiscal, n = 0;
function t(name, f) { try { f(); n++; } catch (e) { console.log('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }
function sale(i, extra) { return Object.assign({ id: 's' + i, rno: 'P1-00000' + i, t: Date.now(), gross: 112, disc: 0, net: 112, vr: 1, vat: { sales: 100, amt: 12, exempt: 0 }, discs: [] }, extra); }
var senior = sale(2, { gross: 112, disc: 32, net: 80, vat: { sales: 0, amt: 0, exempt: 80 }, discs: [{ kind: 'vatx', amt: 12 }] });
t('record and grand total', function () { assert(F.record(sale(1))); assert(F.record(senior)); assert(F.record(sale(1))); assert.strictEqual(F.load().gt, 19200); });
t('a number is not reused', function () { assert.strictEqual(F.record(sale(1, { id: 'other' })), false); assert.strictEqual(F.top('P1-'), 2); });
t('test sales are left out', function () { F.record(sale(9, { test: 1 })); assert.strictEqual(F.top('P1-'), 2); });
var backup = JSON.parse(mem[F.KEY]);
t('Z totals with a void', function () {
  F.record(sale(3)); F.mark('P1-000003', 'v', 'Wrong item', 'Ana');
  var z = F.zClose('Ana');
  assert.deepStrictEqual([z.no, z.first, z.last, z.gross, z.disc, z.vadj, z.voids, z.netSales, z.vatable, z.vat, z.exempt, z.newGT],
    [1, 'P1-000001', 'P1-000003', 33600, 2000, 1200, 11200, 19200, 10000, 1200, 8000, 30400]);
});
t('a later refund lands in the next Z, grand total stays', function () {
  F.mark('P1-000001', 'r', 'Complaint'); var z = F.zClose(); assert.deepStrictEqual([z.no, z.count, z.refunds, z.netSales, z.prevGT, z.newGT], [2, 0, 11200, -11200, 30400, 30400]);
});
t('restoring an old backup lowers nothing', function () { F.merge(backup); var o = F.load(); assert.deepStrictEqual([o.gt, o.z, o.inv['P1-000003'].st, o.inv['P1-000001'].st], [30400, 2, 'v', 'r']); });
t('a new phone gets the ledger back', function () { var full = F.load(); delete mem[F.KEY]; F.merge(full); assert.deepStrictEqual([F.load().gt, F.load().z, F.top('P1-')], [30400, 2, 3]); });
t('exports, with formulas made harmless', function () {
  F.record(sale(4, { buyer: { name: '=HYPERLINK(1)' } }));
  assert(F.journalCSV().indexOf('"\'=HYPERLINK(1)"') > 0); assert(F.journalCSV().indexOf('"VOID"') > 0); assert(F.logCSV([{ t: 1, a: 'Reprint', d: 'P1-000001' }]).indexOf('Reprint') > 0);
});
t('invoice label needs every seller field', function () { assert.strictEqual(F.ready({ tin: 'x' }), false); });
t('a damaged ledger is never overwritten', function () { mem[F.KEY] = '{bad'; assert.strictEqual(F.record(sale(5)), false); assert.strictEqual(mem[F.KEY], '{bad'); });
if (!process.exitCode) console.log('all ' + n + ' passed');
