/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The bill and coin counts at Start shift and End shift, on the real Shift and POS pages (jsdom). */
var K = require('./jsdom-kit'), ok = K.ok, sleep = K.sleep;
(async function () {
  await K.start();
  var dom = await K.open('apps/shift/', { seed: {}, wait: 900 }), w = dom.window, d = w.document, S = w.MBShift;
  function $(s) { return d.querySelector(s); }
  function set(box, denom, n) { K.type(w, $('#' + box + ' input[data-d="' + denom + '"]'), String(n)); }
  async function yes() { if ($('#mdlOk')) { K.click(w, $('#mdlOk')); await sleep(150); } }
  set('stCount', 500, 1); set('stCount', 100, 5);
  K.click(w, $('#startBtn')); await sleep(150); await yes();
  ok(S.current() && S.current().startCash === 1000 && S.current().startCounts[100] === 5, 'start: starting cash and its bills are saved');
  S.addSale(S.makeSale([{ name: 'Latte', opt: '', price: 100, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }));
  K.click(w, $('#endBtn')); await sleep(100);
  set('enLeft', 500, 1); set('enLeft', 100, 4); set('enSales', 100, 1);
  ok(/0\.00/.test($('#enDiff').textContent), 'end: closing cash plus cash sales is compared with the expected cash');
  K.click(w, $('#enOnly')); await sleep(150);
  ok(/does not match/.test(d.body.textContent), 'end: warns when the closing cash is not worth the starting cash');
  K.click(w, $('#mdlNo')); await sleep(100);
  K.click(w, $('[data-close]')); K.click(w, $('#endBtn')); await sleep(100);
  ok($('#enLeft input[data-d="100"]').value === '4', 'end: closing the sheet keeps the count');
  set('enLeft', 100, 5); K.click(w, $('#enOnly')); await sleep(200); await yes();
  var r = S.shifts().hist[0];
  ok(r && r.actual === 1100 && r.diff === 0 && r.leftCash === 1000 && r.startCounts[500] === 1 && r.endCounts[100] === 6 && r.leftCounts[100] === 5, 'end: the report keeps the counts');
  ok(S.salesCounts(r)[100] === 1 && S.salesCounts(r)[500] === undefined, 'end: the cash sales count is kept apart from the closing cash');
  ok(/Closing cash count/.test($('#detailBody').textContent) && /Cash sales count/.test($('#detailBody').textContent), 'end: the report shows both counts');
  ok(dom.errors.length === 0, 'shift page: no errors ' + dom.errors.join('|')); w.close();

  dom = await K.open('apps/pos/', { seed: {}, wait: 1200 }); w = dom.window; d = w.document;
  ok(!!w.MBCount && dom.errors.length === 0, 'pos page: the counter is loaded, no errors'); w.close();
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
