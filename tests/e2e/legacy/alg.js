window.__alg = (async () => {
  const out = [], W8 = ms => new Promise(r => setTimeout(r, ms));
  const R = ['pl','pl/vendors','pl/channels','bs','cfs','mis','bmis','bmis/channels','sales','ar','ap','ar/ageing','ap/ageing','ue','ue/channels','ue/customers','ue/products','ue/volumes','sku/sales','sku/recon'];
  for (const r of R) {
    location.hash = '#/' + r; await W8(1400);
    const gs = [...document.querySelectorAll('.rv .rvg')], g = gs[0];
    if (!g) { out.push('FAIL ' + r + ' no grid'); continue; }
    const gw = g.getBoundingClientRect().width;
    const ws = gs.flatMap(x => [...x.children]).filter(x => x.offsetParent);
    const rows = {};
    ws.forEach(x => { const b = x.getBoundingClientRect(); const k = Math.round(b.top); (rows[k] = rows[k] || []).push(b); });
    const bad = [];
    Object.entries(rows).forEach(([t, bs]) => {
      const L = Math.min(...bs.map(b => b.left)), Rr = Math.max(...bs.map(b => b.right));
      const hs = bs.map(b => Math.round(b.height));
      if (Rr - L < gw - 4) bad.push('row@' + t + ' width ' + Math.round(Rr - L) + '/' + Math.round(gw));
      if (bs.length > 1 && Math.max(...hs) - Math.min(...hs) > 2) bad.push('row@' + t + ' heights ' + hs.join(','));
    });
    const vis = s => [...document.querySelectorAll(s)].filter(x => x.offsetParent && x.closest('.rv')).length;
    const stray = vis('.lbnc') + vis('.lbw');
    const nb = document.querySelectorAll('.ntb').length, nbIn = document.querySelectorAll('.rv .insh .ntb').length;
    const txt = [...document.querySelectorAll('.view *')].filter(x => x.offsetParent && x.children.length === 0 && /no earlier/i.test(x.textContent) && !x.closest('.ntray')).length;
    out.push((bad.length || stray || txt ? 'FAIL ' : 'PASS ') + r + ' · ' + ws.length + ' widgets, ' + Object.keys(rows).length + ' rows' + (bad.length ? ' · ' + bad.join('; ') : '') + (stray ? ' · stray ' + stray : '') + (txt ? ' · noearlier ' + txt : '') + ' · notesBtn ' + nb + (nbIn ? ' (in strip)' : ''));
  }
  return out;
})();
