/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The bill and coin counter used when a shift starts and ends (same bills and coins as the Money counter app).
   MBCount.mount(box, counts) draws it in box and keeps the numbers in the counts object you give, so they survive a redraw. */
(function () {
  var DENOMS = [1000, 500, 200, 100, 50, 20, 10, 5, 1];
  var css = '.cc-row{display:flex;align-items:center;gap:10px;padding:6px 16px;border-bottom:1px solid var(--line)}' +
    '.cc-d{width:64px;font-weight:650}.cc-ctl{display:flex;align-items:center;gap:4px}' +
    '.cc-ctl button{width:44px;height:44px;border-radius:6px;font:inherit;font-size:22px;cursor:pointer;border:1.5px solid #c9c1b5;background:#fff;color:var(--ink)}' +
    '.cc-ctl button[data-s="1"]{background:var(--teal);border-color:var(--teal);color:#fff}' +
    '.cc-ctl input{width:52px;height:44px;text-align:center;font:inherit;font-size:17px;border:0;border-bottom:1.5px solid #c9c1b5;border-radius:0;background:none;color:var(--ink);-moz-appearance:textfield}.cc-ctl input::-webkit-inner-spin-button,.cc-ctl input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}' +
    '.cc-sub{margin-left:auto;text-align:right;font-size:14px}.cc-total{display:flex;justify-content:space-between;padding:12px 16px;font-weight:700;background:var(--soft)}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  function peso(n) { return '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function total(c) { return DENOMS.reduce(function (t, d) { return t + d * ((c && c[d]) || 0); }, 0); }
  // only the bills and coins that were counted
  function clean(c) { var o = {}; DENOMS.forEach(function (d) { if (c && c[d] > 0) o[d] = Math.floor(c[d]); }); return o; }
  // [{ d, qty, amt }] from the biggest to the smallest
  function list(c) { return DENOMS.filter(function (d) { return c && c[d] > 0; }).map(function (d) { return { d: d, qty: c[d], amt: d * c[d] }; }); }
  // the bills and coins of two piles put together (sign 1), or of one pile taken out of another (sign -1)
  function combine(a, b, sign) { var o = {}; DENOMS.forEach(function (d) { var n = ((a && a[d]) || 0) + sign * ((b && b[d]) || 0); if (n > 0) o[d] = n; }); return o; }
  function mount(box, counts, onChange) {
    box.innerHTML = DENOMS.map(function (d) {
      return '<div class="cc-row"><span class="cc-d num">₱' + d.toLocaleString('en-PH') + '</span><span class="cc-ctl">' +
        '<button type="button" data-d="' + d + '" data-s="-1" aria-label="Remove one ' + d + '">&minus;</button>' +
        '<input class="qty num" type="number" inputmode="numeric" min="0" step="1" autocomplete="off" data-d="' + d + '" value="' + (counts[d] || '') + '" placeholder="0" aria-label="How many ' + d + '">' +
        '<button type="button" data-d="' + d + '" data-s="1" aria-label="Add one ' + d + '">+</button></span><span class="cc-sub num" data-sub="' + d + '"></span></div>';
    }).join('') + '<div class="cc-total"><span>Total counted</span><span class="num" data-total></span></div>';
    function paint() {
      DENOMS.forEach(function (d) { box.querySelector('[data-sub="' + d + '"]').textContent = peso(d * (counts[d] || 0)); });
      box.querySelector('[data-total]').textContent = peso(total(counts));
      if (onChange) onChange(total(counts));
    }
    box.onclick = function (e) {
      var b = e.target.closest('button[data-s]'); if (!b) return;
      var d = b.getAttribute('data-d');
      counts[d] = Math.max(0, (counts[d] || 0) + (+b.getAttribute('data-s')));
      box.querySelector('input[data-d="' + d + '"]').value = counts[d] || ''; paint();
    };
    box.oninput = function (e) { var d = e.target.getAttribute('data-d'); if (!d) return; counts[d] = Math.max(0, Math.floor(+e.target.value) || 0); paint(); };
    // Enter goes to the next box, it never starts or ends the shift by accident
    box.onkeydown = function (e) {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault(); e.stopPropagation();
      var all = [].slice.call(box.querySelectorAll('input')), n = all[all.indexOf(e.target) + 1]; if (n) n.focus();
    };
    paint();
  }
  window.MBCount = { DENOMS: DENOMS, total: total, clean: clean, combine: combine, list: list, mount: mount };
})();
