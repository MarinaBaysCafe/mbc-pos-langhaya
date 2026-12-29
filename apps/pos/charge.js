/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   The Charge sheet of the point of sale: discounts, how it is paid, and saving the sale.
   index.html calls MBCharge.init(ctx) once; ctx gives this file the order and the sheet. */
(function () {
  window.MBCharge = { init: init };
  function init(ctx) {
    var D = window.MBData, esc = D.esc, S = window.MBShift, MM = window.MBMoney, $ = ctx.$, money = ctx.money, CFG = ctx.CFG;
    var PAY_KEY = 'marinabays_lastpay_v1';
    var pay = null, lastSale = null, charging = false, oidRec = null;      // oidRec: the order id kept for this exact order, so a retry saves the same order, never a second one
    var printed = {}, kTimer = 0;     // printed: which copies of the last sale were printed (bar, kit); kTimer: the kitchen status check
    /* Big money safety. Typed amounts are read with amt(): a number, never below 0, never above MAXAMT (so a slip of the finger like 5000000 is caught,
       not saved). Large orders and large change ask "is this right?" before the sale is saved. */
    var MAXAMT = 9999999.99, BIG_SALE = 20000, BIG_CHANGE = 5000;
    function amt(v) { var n = parseFloat(v); return isFinite(n) && n > 0 ? Math.min(MAXAMT, Math.round(n * 100) / 100) : 0; }
    function badAmt(v) { if (v === undefined || v === '' || v === null) return false; var n = parseFloat(v); return !isFinite(n) || n < 0 || n > MAXAMT; }
    function lastMethod() { try { return localStorage.getItem(PAY_KEY) || 'cash'; } catch (e) { return 'cash'; } }
    function rememberMethod(id) { try { localStorage.setItem(PAY_KEY, id); } catch (e) {} }
    // 'pwd' / 'senior' / '' : by id, or by name, because a discount added in Settings gets a random id
    function idKind(d) {
      if (d.id === 'pwd' || d.id === 'senior') return d.id;
      return /senior/i.test(d.name || '') ? 'senior' : /\bpwd\b|disab/i.test(d.name || '') ? 'pwd' : '';
    }
    // PWD / Senior given on items in the order (set with the Discount button on the item)
    function idDiscs() {
      var out = [];
      ctx.cart().forEach(function (l) { var d = l.ld; if (d && idKind(d) && !out.some(function (x) { return x.id === d.id; })) out.push({ id: d.id, name: d.name, type: idKind(d) }); });
      return out;
    }
    function payNums() {
      var cart = ctx.cart(), cfg = CFG(), gross = S.r2(ctx.cartTotal()), rate = Number(cfg.vatPct) || 12, vatC = 0, dueC = 0;
      function oneC(l) { return MM.toC(ctx.lineTotal(l) / l.qty); }
      var od = MM.orderDiscount({ lines: cart.map(function (l) { return { totalC: MM.toC(ctx.lineTotal(l)), oneC: oneC(l), ld: l.ld || null }; }) });
      // VAT-registered: PWD / Senior come off the VAT-free price of that one piece
      if (cfg.vatRegistered) od.recs.forEach(function (r) {
        if (!idKind(r)) return;
        var x = MM.exemptDiscount(oneC(cart[r.line]), { vatRegistered: true, discPct: r.pct, vatPct: rate });
        r.amtC = x.discount; od.lineC[r.line] = x.discount + x.vatRemoved; vatC += x.vatRemoved; dueC += x.due;
      });
      var dC = od.lineC.reduce(function (t, c) { return t + c; }, 0), d = MM.fromC(dC), lineDisc = od.lineC.map(MM.fromC);
      var recs = od.recs.map(function (r) { return { id: r.id, name: r.name, pct: r.pct, item: cart[r.line].name, amt: MM.fromC(r.amtC), kind: r.kind }; });
      if (vatC > 0) recs.push({ id: 'vatx', name: 'VAT exempt', pct: 0, item: '', amt: MM.fromC(vatC), kind: 'vatx' });
      var vat = null;
      if (cfg.vatRegistered) {
        var vi = MM.vatSplit(Math.max(0, MM.toC(gross) - dC - dueC), rate);
        vat = { pct: rate, sales: MM.fromC(vi.net), amt: MM.fromC(vi.vat), exempt: MM.fromC(dueC) };
      }
      var net = S.r2(gross - d), nonCash = 0, cashIn = null, amts = {};
      cfg.methods.forEach(function (m) {
        var raw = pay.amt[m.id], a = amt(raw);
        if (!pay.split) {          // one method takes the whole amount
          if (m.id === 'cash') cashIn = (pay.method === 'cash' && raw !== undefined && raw !== '') ? a : null;
          else if (m.id === pay.method) { amts[m.id] = net; nonCash += net; }
          return;
        }
        if (m.id === 'cash') cashIn = (raw === undefined || raw === '') ? null : a; else { amts[m.id] = a; nonCash += a; }
      });
      nonCash = S.r2(nonCash);
      var cashDue = S.r2(Math.max(0, net - nonCash)), tend = cashIn === null ? cashDue : cashIn;
      var bad = cfg.methods.some(function (m) { return badAmt(pay.amt[m.id]); });
      return { bad: bad, gross: gross, d: d, net: net, vat: vat, recs: recs, lineDisc: lineDisc, nonCash: nonCash, amts: amts, cashDue: cashDue, tend: tend, change: S.r2(tend - cashDue), over: nonCash > net + 0.004 };
    }
    // names of the PWD / Senior discounts that still miss the name or ID number on the ID
    function idMissing() {
      var miss = [];
      idDiscs().forEach(function (p) {
        var x = pay.ids[p.id] || {};
        if (!String(x.name || '').trim() || !String(x.id || '').trim()) miss.push(p.name);
      });
      return miss;
    }
    // the e-wallet the Owner button pays with: the one called ewallet, else the first method that is not cash
    function ownerMethod() {
      var ms = CFG().methods;
      return ms.filter(function (m) { return m.id === 'ewallet'; })[0] || ms.filter(function (m) { return m.id !== 'cash'; })[0] || null;
    }
    function toggleOwner() {
      var om = ownerMethod(); if (!om) { D.toast('Add an e-wallet in Settings first'); return; }
      if (pay.owner) {            // off: back to how it was paid before
        pay.owner = false;
        if (pay.prev) { pay.method = pay.prev.method; pay.split = pay.prev.split; pay.amt = pay.prev.amt; }
      } else {
        pay.prev = { method: pay.method, split: pay.split, amt: pay.amt };
        pay.owner = true; pay.method = om.id; pay.split = false; pay.amt = {};
      }
      renderPay();
    }
    function openCharge() {
      if (!ctx.cart().length) return;
      clearInterval(kTimer);
      if (!S.current()) { openStart(); return; }
      var cfg = CFG(), m = lastMethod();
      if (!cfg.methods.some(function (x) { return x.id === m; })) m = 'cash';
      window.MBBuyer = function (k, v) { if (pay && pay.buyer) pay.buyer[k] = v; };
      pay = { buyer: {}, amt: {}, ids: {}, ref: {}, method: m, split: false, owner: false };
      var fx = ctx.fixing(), om = ownerMethod();
      if (fx && fx.own && om) { pay.prev = { method: m, split: false, amt: {} }; pay.owner = true; pay.method = om.id; }
      ctx.setMode('pay'); renderPay(); ctx.openSheet();
    }
    function renderPay() {
      var cart = ctx.cart(), cfg = CFG(), n = payNums(), cur = S.current(), cash = pay.split || pay.method === 'cash';
      var h = '<div class="sh-head"><div class="t"><b>Charge</b><span>Shift ' + esc(cur.no) + ' · ' + ctx.cartCount() + (ctx.cartCount() === 1 ? ' item' : ' items') + ' · ' + S.typeText(ctx.orderType()) +
        '</span></div><button class="icon-btn" data-close aria-label="Close">&times;</button></div><div class="sh-body">';
      h += '<div class="totalrow"><span>Total</span><span class="num">' + money(n.gross) + '</span></div>';
      idDiscs().forEach(function (pr) {
        var ix = pay.ids[pr.id] || {};
        h += '<div class="frow"><label>' + esc(pr.name) + ' name</label><input class="field" data-idn="' + esc(pr.id) + '" type="text" maxlength="60" placeholder="Name on the ID" value="' + esc(ix.name || '') + '" autocomplete="off"></div>' +
          '<div class="frow"><label>' + esc(pr.name) + ' ID number</label><input class="field" data-idi="' + esc(pr.id) + '" type="text" maxlength="40" placeholder="ID number" value="' + esc(ix.id || '') + '" autocomplete="off"></div>';
      });
      h += '<div class="err" id="idErr" role="alert" hidden></div>';
      h += '<div class="totalrow"><span>Discount</span><span class="num" id="payDiscAmt"></span></div>';
      h += '<div class="totalrow"><span>To pay</span><span class="num" id="payNet"></span></div>';
      if (!pay.split) {
        h += '<div class="chips" role="group" aria-label="Payment method">' + cfg.methods.map(function (m) {
          return '<button class="chip' + (m.id === pay.method ? ' on' : '') + '" data-meth="' + esc(m.id) + '" aria-pressed="' + (m.id === pay.method) + '">' + esc(m.name) + '</button>'; }).join('') + '</div>';
        if (cfg.methods.length > 1) h += '<div class="pad"><button class="text-btn" data-split="1">Split payment</button></div>';
      } else {
        h += '<div class="help2">Fill in an amount for each method. Cash can be left blank to cover the rest.</div>';
      }
      cfg.methods.forEach(function (m) {
        var isCash = m.id === 'cash';
        if (pay.split || (isCash && pay.method === 'cash')) h += '<div class="frow"><label for="pm-' + esc(m.id) + '">' + esc(m.name) + (isCash ? ' received' : '') + '</label>' +
          '<input class="field num" id="pm-' + esc(m.id) + '" data-pm="' + esc(m.id) + '" type="number" inputmode="decimal" min="0" max="9999999.99" step="0.01" placeholder="' + (isCash ? (pay.split ? 'Rest' : 'Exact') : '0') + '" value="' + esc(pay.amt[m.id] === undefined ? '' : pay.amt[m.id]) + '">' +
          (isCash ? '' : '<button class="text-btn" data-rest="' + esc(m.id) + '">Rest</button>') + '</div>';
        if (!isCash) h += refRow(m);
      });
      if (pay.split) h += '<div class="pad"><button class="text-btn" data-split="0">Single payment</button></div>';
      if (cash) h += '<div class="quick"><button data-qc="exact">Exact</button><button data-qc="100">100</button><button data-qc="200">200</button><button data-qc="500">500</button><button data-qc="1000">1,000</button></div>';
      if (cash) h += '<div class="chgbox" id="chgBox"><span class="chglabel" id="chgLabel">Change</span><span class="num chgnum" id="payChange"></span></div>';
      h += '<div class="err" id="amtErr" role="alert" hidden></div>';
      if (ownerMethod()) h += '<div class="ownrow"><button type="button" class="ownbtn' + (pay.owner ? ' on' : '') + '" data-own="1" aria-pressed="' + !!pay.owner + '">' + (pay.owner ? '&#10003; ' : '') + 'Owner\'s order</button>' +
        (pay.owner ? '<span class="ownnote">Paid by ' + esc(ownerMethod().name) + '. The name on the order stays the customer name.</span>' : '') + '</div>';
      h += '<details class="ownrow"><summary>Buyer details for the invoice (optional)</summary>' + [['name', 'Name', 80], ['tin', 'TIN', 20], ['address', 'Address', 160]].map(function (f) {
        return '<input class="field full" data-buyer="' + f[0] + '" placeholder="Buyer ' + f[1] + '" aria-label="Buyer ' + f[1] + '" maxlength="' + f[2] + '" autocomplete="off" value="' + esc((pay.buyer || {})[f[0]] || '') + '">';
      }).join('') + '</details>';
      h += '</div><div class="sh-foot"><button class="text-btn" data-close>Cancel</button><button class="primary" id="payGo"></button></div>';
      $('sheet').innerHTML = h; refreshPay();
      var f = $('pm-cash') || $('sheet').querySelector('input[type=text], input[type=number]'); if (f) f.focus();
    }
    // the reference number only shows for a method that has an amount (hidden until then)
    function refRow(m) {
      return '<div class="frow" id="prw-' + esc(m.id) + '" hidden><label for="pr-' + esc(m.id) + '">' + esc(m.name) + ' reference no.</label><input class="field" id="pr-' + esc(m.id) + '" data-pr="' + esc(m.id) + '" type="text" maxlength="40" placeholder="Optional" value="' + esc(pay.ref[m.id] || '') + '" autocomplete="off"></div>';
    }
    // the method named on the Charge button: the chosen one, or "Split"
    function methodLabel() {
      if (pay.split) return 'Split';
      var m = CFG().methods.filter(function (x) { return x.id === pay.method; })[0]; return m ? m.name : 'Cash';
    }
    function refreshPay() {
      var n = payNums(), cfg = CFG();
      cfg.methods.forEach(function (m) { var r = $('prw-' + m.id); if (r) r.hidden = !(n.amts[m.id] > 0); });
      var miss = idMissing(), er = $('idErr');
      er.hidden = !miss.length; er.textContent = miss.length ? 'Enter the name and ID number for ' + miss.join(' and ') + '.' : '';
      $('payNet').textContent = money(n.net); $('payDiscAmt').textContent = n.d ? '-' + money(n.d) : '₱0.00';
      var ae = $('amtErr'); if (ae) { ae.hidden = !n.bad; ae.textContent = n.bad ? 'An amount is not allowed. Use 0 up to ' + D.pesoShort(MAXAMT) + '.' : ''; }
      $('payGo').textContent = 'Charge ' + D.pesoShort(n.net) + ' · ' + methodLabel(); $('payGo').disabled = miss.length > 0 || n.bad;
      var short = n.tend < n.cashDue, cl = $('chgLabel');
      if (cl) {
        cl.textContent = n.over ? 'Over by' : short ? 'Still needed' : 'Change';
        $('payChange').textContent = money(n.over ? n.nonCash - n.net : Math.abs(n.change));
        var cb = $('chgBox'); if (cb) cb.classList.toggle('warn', short || n.over);
      }
    }
    /* A pop-up in front of the sale. Resolves true for the main button, false for Back or the X. */
    function confirmBox(title, bodyHtml, okLabel) {
      return new Promise(function (resolve) {
        var d = document.createElement('div');
        d.className = 'mdl tgdlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title);
        d.innerHTML = '<div class="mdl-box tg-box"><div class="tg-head"><b class="mdl-t">' + esc(title) + '</b><button type="button" class="icon-btn" data-cb="0" aria-label="Back">&times;</button></div>' +
          '<div class="cb-body">' + bodyHtml + '</div>' +
          '<div class="mdl-btns"><button type="button" class="secondary" data-cb="0">Back</button><button type="button" class="primary" data-cb="1">' + esc(okLabel) + '</button></div></div>';
        function done(v) { d.removeEventListener('click', click); d.removeEventListener('keydown', key); d.remove(); resolve(v); }
        function click(e) { var b = e.target.closest('button[data-cb]'); if (b) done(b.getAttribute('data-cb') === '1'); }
        function key(e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } }
        document.body.appendChild(d);
        d.addEventListener('click', click); d.addEventListener('keydown', key);
        var f = d.querySelector('[data-cb="1"]'); if (f) f.focus();
      });
    }
    // 1. the order read back to the customer: items with options and notes, and the total
    function readBackHtml(cart, n) {
      var items = cart.map(function (l) {
        var u = Number(l.price) || 0; (l.addons || []).forEach(function (a) { u += Number(a.p) || 0; });
        var meta = []; if (l.opt) meta.push(l.opt); (l.sel || []).forEach(function (x) { if (x.v) meta.push(x.v); }); (l.addons || []).forEach(function (a) { meta.push('+ ' + a.n); });
        return '<div class="line"><div class="l1"><b>' + esc(l.qty) + ' x ' + esc(l.name) + '</b><span class="num">' + money(u * l.qty) + '</span></div>' +
          (meta.length ? '<div class="meta">' + esc(meta.join(', ')) + '</div>' : '') + (l.note ? '<div class="meta"><i>' + esc(l.note) + '</i></div>' : '') + '</div>';
      }).join('');
      var who = ctx.cust() ? '<div class="meta">Customer: ' + esc(ctx.cust()) + '</div>' : '';
      return '<div class="meta">' + esc(S.typeText(ctx.orderType()).toUpperCase()) + '</div>' + who + items +
        (n.d ? '<div class="line"><div class="l1"><span>Discount</span><span class="num">-' + money(n.d) + '</span></div></div>' : '') +
        '<div class="totalrow"><span>Total</span><span class="num">' + money(n.net) + '</span></div>';
    }
    // 2. the payment mode and the amounts, before the sale is saved
    function payHtml(n) {
      var cfg = CFG(), rows = '<div class="totalrow"><span>Paid by</span><span>' + esc(methodLabel()) + '</span></div>';
      if (pay.split) cfg.methods.forEach(function (m) { if (m.id !== 'cash' && n.amts[m.id] > 0) rows += '<div class="line"><div class="l1"><span>' + esc(m.name) + '</span><span class="num">' + money(n.amts[m.id]) + '</span></div></div>'; });
      else if (pay.method !== 'cash' && n.amts[pay.method] > 0) rows += '<div class="line"><div class="l1"><span>' + esc(methodLabel()) + '</span><span class="num">' + money(n.net) + '</span></div></div>';
      if (n.cashDue > 0) rows += '<div class="line"><div class="l1"><span>Cash received</span><span class="num">' + money(n.tend) + '</span></div></div>';
      if (n.change > 0) rows += '<div class="line"><div class="l1"><span>Change</span><span class="num">' + money(n.change) + '</span></div></div>';
      return rows + '<div class="totalrow"><span>To pay</span><span class="num">' + money(n.net) + '</span></div>';
    }
    function payText(s) {
      var parts = [];
      if (s.pays && s.pays.length) s.pays.forEach(function (x) { parts.push(x.name + ' ' + money(x.amt)); });
      else if (s.pay === 'ewallet') parts.push('E-wallet');
      var c = S.cashOf(s);
      if (c > 0 || !parts.length) parts.unshift('Cash ' + money(s.tend) + (s.change ? ' (change ' + money(s.change) + ')' : ''));
      return parts.join(' + ');
    }
    /* Beeper and table pop-up, shown after Charge is pressed and before the sale goes out. Big buttons, tap a number again to un-pick it.
       Resolves { action: 'ok' | 'skip' | 'back', bp, tb }. The X and Skip carry on without numbers; Back returns to the Charge sheet. */
    function askTags(tg, preset) {
      return new Promise(function (resolve) {
        var bp = preset && tg.beeper.indexOf(preset.bp) !== -1 ? preset.bp : 0, tb = preset && tg.table.indexOf(preset.tb) !== -1 ? preset.tb : 0;
        var d = document.createElement('div');
        d.className = 'mdl tgdlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Beeper and table number');
        function grid(kind, list, cur) {
          return list.map(function (n) { return '<button type="button" class="tgnum' + (n === cur ? ' on' : '') + '" data-tgk="' + kind + '" data-tgn="' + n + '" aria-pressed="' + (n === cur) + '">' + n + '</button>'; }).join('');
        }
        function paint() {
          d.innerHTML = '<div class="mdl-box tg-box"><div class="tg-head"><b class="mdl-t">Before it goes out</b><button type="button" class="icon-btn" data-tgskip aria-label="Close, no numbers">&times;</button></div>' +
            (tg.beeper.length ? '<div class="tg-sec">Beeper number</div><div class="tg-grid">' + grid('bp', tg.beeper, bp) + '</div>' : '') +
            (tg.table.length ? '<div class="tg-sec">Table number</div><div class="tg-grid">' + grid('tb', tg.table, tb) + '</div>' : '') +
            '<div class="mdl-btns"><button type="button" class="secondary" data-tgback>Back</button><button type="button" class="secondary" data-tgskip>Skip</button>' +
            '<button type="button" class="primary" data-tgok>' + (bp || tb ? 'Done' : 'Continue') + '</button></div></div>';
        }
        function done(a) { d.removeEventListener('click', click); d.removeEventListener('keydown', key); d.remove(); resolve({ action: a, bp: a === 'ok' ? bp : 0, tb: a === 'ok' ? tb : 0 }); }
        function click(e) {
          var b = e.target.closest('button'); if (!b) return;
          if (b.hasAttribute('data-tgn')) {
            var k = b.getAttribute('data-tgk'), n = +b.getAttribute('data-tgn');
            if (k === 'bp') bp = bp === n ? 0 : n; else tb = tb === n ? 0 : n;
            paint(); return;
          }
          if (b.hasAttribute('data-tgok')) done('ok');
          else if (b.hasAttribute('data-tgskip')) done('skip');
          else if (b.hasAttribute('data-tgback')) done('back');
        }
        function key(e) { if (e.key === 'Escape') { e.preventDefault(); done('skip'); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); done('ok'); } }
        paint(); document.body.appendChild(d);
        d.addEventListener('click', click); d.addEventListener('keydown', key);
        var f = d.querySelector('[data-tgok]'); if (f) f.focus();
      });
    }
    // one short note when the phone is getting full, at most every 30 minutes
    function storageNudge() {
      try {
        if (!window.MBStorage) return;
        var u = window.MBStorage.usage(), last = Number(sessionStorage.getItem('mb_nudge') || 0);
        if (u.pct >= 80 && Date.now() - last > 1800000) { sessionStorage.setItem('mb_nudge', String(Date.now())); D.toast('Storage is ' + u.pct + '% full. Save a backup in Data soon.'); }
      } catch (e) {}
    }
    async function completeSale() {
      if (charging) return;
      var cfg = CFG(), n = payNums(), cart = ctx.cart();
      if (idMissing().length) return;        // the error under the discounts says what is missing
      if (n.bad) { D.toast('An amount is not allowed'); return; }
      if (n.over) { D.toast('Non-cash amounts are more than the total'); return; }
      if (n.tend < n.cashDue) { D.toast('Cash received is less than the amount due'); return; }
      var ids = idDiscs().map(function (p) { var x = pay.ids[p.id] || {}; return { type: p.type, name: String(x.name || '').trim(), id: String(x.id || '').trim() }; });
      charging = true; var goBtn = $('payGo'); if (goBtn) goBtn.disabled = true;
      try {
        if (!(await confirmBox('Read the order back', readBackHtml(cart, n), 'Yes, that is right'))) return;
        if (!(await confirmBox('Confirm payment', payHtml(n), 'Charge'))) return;
        // large money: ask once more before the sale is saved
        if (n.change >= BIG_CHANGE || (n.cashDue > 0 && n.change >= 1000 && n.tend >= n.cashDue * 10)) {
          if (!(await S.ask('Cash received ' + money(n.tend) + ', amount due ' + money(n.cashDue) + ', change ' + money(n.change) + '.', 'Yes, charge', 'Large change. Is this right?'))) return;
        }
        if (n.net >= BIG_SALE) {
          if (!(await S.ask('This order is ' + money(n.net) + '.', 'Yes, charge', 'Large order. Is this right?'))) return;
        }
        // beeper and table number
        var tg = { bp: 0, tb: 0 }, tcfg = cfg.tags || {};
        if (tcfg.ask && ((tcfg.beeper || []).length || (tcfg.table || []).length)) {
          var fx0 = ctx.fixing(), got = await askTags({ beeper: tcfg.beeper || [], table: tcfg.table || [] }, fx0 ? { bp: fx0.bp, tb: fx0.tb } : null);
          if (got.action === 'back') return;
          tg = got;
        }
        var splits = cfg.methods.map(function (m) {
          var amt = n.amts[m.id] || 0;
          return { id: m.id, name: m.name, cash: m.id === 'cash', amt: m.id === 'cash' ? n.tend : amt, ref: (m.id === 'cash' || !(amt > 0)) ? '' : String(pay.ref[m.id] || '').trim() };
        });
        var fixing = ctx.fixing(), removed = ctx.removed();
        var sig = JSON.stringify(cart) + '|' + n.net + '|' + n.tend + '|' + JSON.stringify(n.amts || {});
        if (!oidRec || oidRec.sig !== sig) oidRec = { sig: sig, id: S.newId('sale') };
        var sale = S.makeSale(cart, { oid: oidRec.id, disc: n.d, discs: n.recs, lineDisc: n.lineDisc, splits: splits, type: ctx.orderType(), cust: ctx.cust(), ids: ids, vat: n.vat, bp: tg.bp, tb: tg.tb, own: pay.owner, buyer: pay.buyer, vatReg: cfg.vatRegistered });
        if (fixing) sale.fix = fixing.id;
        if (removed.length) sale.removed = removed.slice(0, 30);     // items taken out of the order before it was paid
        if (!S.addSale(sale)) { D.toast('Could not save the sale. The phone storage is full. The order is still here. Save a backup in Data and free some space.'); return; }
        oidRec = null;
        // one short warning when this order took an item down to its low limit. It never stops or slows the sale (local data only, after the order is saved).
        try { var crs = window.MBStock ? MBStock.crossings(sale) : []; if (crs.length) setTimeout(function () { D.toast('Low stock: ' + crs.slice(0, 3).map(function (c) { return MBStock.label(c.key).replace(/^[^·]*· /, ''); }).join(', ') + (crs.length > 3 ? ' and more' : '') + '. Tell a manager.'); }, 1200); } catch (e) {}
        sale.lines.forEach(function (l) { if (l.disc && !l.di) MBGuard.log('Manual discount', (sale.rno || 'Order ' + sale.n) + ' · ' + l.name + ' · -' + money(l.disc), l.dr || '', { before: { line: money(l.price * l.qty) }, after: { line: money(l.price * l.qty - l.disc) } }); });
        if (fixing && !S.markCorrected(fixing.id, true, true)) D.toast('New order saved, but the old one could not be voided. Void it in Orders.');
        var kr = window.MBKitchen ? MBKitchen.send(sale) : { ok: true };
        if (!kr.ok) D.toast('The kitchen ticket could not be saved. Storage may be full.');
        lastSale = sale; printed = {}; ctx.finishOrder(); storageNudge();
        ctx.setMode('done'); renderDone();
        var cash = S.cashOf(sale) > 0;
        // drawer printers that are not printing this receipt still open the drawer
        if (MBPrinter.hasDrawer()) MBPrinter.openDrawer({ cash: cash, skipReceiptPrinters: cfg.autoPrint }).then(function (m) { if (m) D.toast(m); }).catch(function () {});
        if (cfg.autoPrint) {
          MBPrinter.print('pos', function (p) { S.saleReceipt(p, sale); }, { sale: true, cash: cash }).then(function (m) { if (m) D.toast(m); if (window.MBPrintQ) MBPrintQ.result(sale.id, 'sale', m); }).catch(function (e) { if (window.MBPrintQ) MBPrintQ.fail(sale.id, 'sale', 'Could not print: ' + (e && e.message)); });      // the order is already saved; a receipt that did not print waits in the print queue
        }
      } finally { charging = false; var gb2 = $('payGo'); if (gb2 && gb2.isConnected) gb2.disabled = false; }
    }
    function copyLabel(k) {
      var base = k === 'bar' ? 'Print Bar Copy' : 'Print Kitchen Copy';
      return printed[lastSale.id + k] ? 'Print Again' : base;
    }
    function renderDone() {
      var s = lastSale, food = S.foodLines(s.lines).length > 0;
      var h = '<div class="sh-head"><div class="t"><b>Sale saved</b><span>Order ' + esc(s.n) + ' · Shift ' + s.shift + ' · ' + S.typeText(s.type) + '</span></div><button class="icon-btn" data-close aria-label="Close">&times;</button></div><div class="sh-body">' +
        (s.change > 0 ? '<div class="bigchg-l">Change</div><div class="bigchg num">' + money(s.change) + '</div><div class="bigsub">Total ' + money(s.net) + '</div>' : '<div class="big num">' + money(s.net) + '</div>') + (s.bp || s.tb ? '<div class="bigsub"><b>' + [s.bp ? 'Beeper ' + esc(s.bp) : '', s.tb ? 'Table ' + esc(s.tb) : ''].filter(Boolean).join(' · ') + '</b></div>' : '') + '<div class="bigsub">' + esc(payText(s)) + (s.disc ? ' · Discount ' + money(s.disc) : '') + '</div></div>' +
        '<div class="kst" id="kStat" role="status"></div>' +
        '<div class="copies"><button class="secondary" data-pr="bar">' + copyLabel('bar') + '</button>' + (food ? '<button class="secondary" data-pr="kit">' + copyLabel('kit') + '</button>' : '') + '</div>' +
        '</div><div class="sh-foot"><button class="secondary" id="printSale">Print again</button><button class="primary" data-close>New order</button></div>';
      $('sheet').innerHTML = h;
      watchKitchen(s, food);
    }
    /* Kitchen status of the sale on the done screen: it shows Sent to kitchen once the cloud has the ticket. Checked every second for up to
       10 minutes; a ticket not confirmed after the wait says so and offers Retry. */
    var KST = {
      off: ['Not sent: the kitchen screen needs the Sync page (sign in on this phone).', 1],
      signedout: ['Not sent: sign in on the Sync page, then Retry.', 1],
      sending: ['Sending to kitchen...', 0],
      sent: ['Sent to kitchen', 0],
      failed: ['Not sent yet. Check the internet and sign-in, then Retry.', 1],
      none: ['No food on this order, nothing sent to the kitchen.', 0]
    };
    function paintKitchen(st) {
      var el = $('kStat'); if (!el) return;
      var m = KST[st] || KST.failed;
      el.className = 'kst ' + st;
      el.innerHTML = '<span>' + esc(m[0]) + '</span>' + (m[1] ? ' <button class="text-btn" id="kRetry">Retry</button>' : '');
    }
    function watchKitchen(s, food) {
      clearInterval(kTimer);
      var t0 = Date.now();
      function look() {
        var st = window.MBKitchen ? MBKitchen.status(s.id) : 'off';
        if (food && st === 'none') st = 'failed';                       // food, but the ticket is not on this phone
        if (!food) st = 'none';
        if (st === 'sending' && Date.now() - t0 > MBKitchen.WAIT_MS) st = 'failed';
        paintKitchen(st);
        if (st === 'sent' || st === 'none' || Date.now() - t0 > 600000) clearInterval(kTimer);
      }
      look(); kTimer = setInterval(look, 1000);
    }
    function retryKitchen(s) {
      if (window.MBKitchen) MBKitchen.retry();
      watchKitchen(s, S.foodLines(s.lines).length > 0);
    }
    // a copy for the bar or the kitchen (backup). The label changes to Print Again once it has printed.
    async function printCopy(btn) {
      var kind = btn.getAttribute('data-pr'), s = lastSale, old = btn.textContent;
      btn.disabled = true; btn.textContent = 'Printing...';
      try {
        var m = await MBPrinter.print('pos', function (p) {
          if (kind === 'bar') S.saleReceipt(p, s, { label: 'BAR COPY' }); else S.kitchenReceipt(p, s, 'KITCHEN COPY');
        });
        if (m && /^Sent to/.test(m)) printed[s.id + kind] = 1;
        if (m) D.toast(m);
      } catch (e) { D.toast('Could not print. Check the printer.'); }
      finally { btn.disabled = false; btn.textContent = printed[s.id + kind] ? 'Print Again' : old; }
    }
    async function printSale(btn) {
      var old = btn.textContent; btn.disabled = true; btn.textContent = 'Printing...';
      // an order whose first print failed is printed as the original; one that was printed already is marked REPRINT (a copy)
      var queued = window.MBPrintQ && MBPrintQ.has(lastSale.id, 'sale'), sid = lastSale.id;
      try { var m = await MBPrinter.print('pos', function (p) { if (!queued) p.center('*** REPRINT ***'); S.saleReceipt(p, lastSale); }); if (m) D.toast(m); if (window.MBPrintQ) MBPrintQ.result(sid, 'sale', m); }
      finally { btn.disabled = false; btn.textContent = old; }
    }
    var startCounts = {};
    function openStart() {
      ctx.setMode('start');
      $('sheet').innerHTML = '<div class="sh-head"><div class="t"><b>Start a shift</b><span>Needed before a sale can be saved</span></div><button class="icon-btn" data-close aria-label="Close">&times;</button></div><div class="sh-body">' +
        '<div class="help2">Sales, cash, and expenses are totaled for each shift. Count the bills and coins of the starting cash in the drawer.</div>' +
        '<div id="stCount"></div>' +
        '<div class="frow"><label for="stBy">Opened by</label><input class="field" id="stBy" type="text" maxlength="30" placeholder="Name" value="' + esc(S.lastUser()) + '" autocomplete="off"></div>' +
        '</div><div class="sh-foot"><button class="text-btn" data-close>Cancel</button><button class="primary" id="startGo">Start shift and charge</button></div>';
      MBCount.mount($('stCount'), startCounts);
      ctx.openSheet();
    }
    async function doStart() {
      var cash = MBCount.total(startCounts);
      if (!cash && !(await S.ask('You counted no cash. Start with ₱0.00?', 'Start with 0', 'Starting cash'))) return;
      var w = S.syncWarning('start'); if (w && !(await S.ask(w, 'Start anyway', 'Start the shift?'))) return;
      S.start(cash, $('stBy').value, MBCount.clean(startCounts)); startCounts = {};
      openCharge();
    }
    $('sheet').addEventListener('click', function (e) {
      var t = e.target, mode = ctx.mode();
      if (mode === 'pay') {
        var mt = t.closest('button[data-meth]'); if (mt) { pay.method = mt.getAttribute('data-meth'); pay.amt = {}; pay.owner = false; rememberMethod(pay.method); renderPay(); return; }
        if (t.closest('button[data-own]')) { toggleOwner(); return; }
        var sp = t.closest('button[data-split]');
        if (sp) {
          pay.owner = false;
          if (sp.getAttribute('data-split') === '1') { var cur = payNums(); pay.amt = {}; if (pay.method !== 'cash') pay.amt[pay.method] = String(cur.net); pay.split = true; }
          else { pay.amt = {}; pay.split = false; }
          renderPay(); return;
        }
        var rs = t.closest('button[data-rest]');
        if (rs) { var o = 0, nn = payNums(); CFG().methods.forEach(function (m) { if (m.id !== rs.getAttribute('data-rest')) o += parseFloat(pay.amt[m.id]) || 0; }); pay.amt[rs.getAttribute('data-rest')] = String(Math.max(0, S.r2(nn.net - o))); renderPay(); return; }
        var qc = t.closest('button[data-qc]'); if (qc) { var v = qc.getAttribute('data-qc'); pay.amt.cash = v === 'exact' ? '' : v; renderPay(); return; }
        if (t.id === 'payGo') completeSale();
      } else if (mode === 'start') { if (t.id === 'startGo') doStart(); }
      else if (mode === 'done') {
        if (t.id === 'printSale') printSale(t);
        var pb = t.closest('button[data-pr]'); if (pb && !pb.disabled) printCopy(pb);
        if (t.closest('#kRetry') && lastSale) retryKitchen(lastSale);
      }
    });
    $('sheet').addEventListener('keydown', function (e) {      // Enter saves the sale or starts the shift
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
      var mode = ctx.mode();
      if (mode === 'pay') { e.preventDefault(); if (!$('payGo').disabled) completeSale(); }
      else if (mode === 'start') { e.preventDefault(); doStart(); }
    });
    $('sheet').addEventListener('input', function (e) {
      if (ctx.mode() !== 'pay') return;
      if (e.target.getAttribute('data-pm')) { pay.amt[e.target.getAttribute('data-pm')] = e.target.value; refreshPay(); }
      else if (e.target.getAttribute('data-idn') || e.target.getAttribute('data-idi')) {
        var ik = e.target.getAttribute('data-idn') || e.target.getAttribute('data-idi');
        pay.ids[ik] = pay.ids[ik] || {}; pay.ids[ik][e.target.getAttribute('data-idn') ? 'name' : 'id'] = e.target.value;
        refreshPay();
      }
      else if (e.target.getAttribute('data-pr')) pay.ref[e.target.getAttribute('data-pr')] = e.target.value;
    });
    return { open: openCharge, payText: payText };
  }
  // buyer boxes keep their text when the pay screen is redrawn
  document.addEventListener('input', function (e) { var k = e.target && e.target.getAttribute && e.target.getAttribute('data-buyer'); if (k && window.MBBuyer) window.MBBuyer(k, e.target.value); });
})();
