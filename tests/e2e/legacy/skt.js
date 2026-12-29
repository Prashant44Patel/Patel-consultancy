window.__skt = (async () => {
  const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
  const near = (x, y, t = 0.5) => Math.abs(x - y) <= t;
  try {
    const M0 = A.M; const ds = A.co.ds; const NM = M0.NM;
    const plBefore = E.pl(A.sysM(), 0, NM - 1); const checksBefore = JSON.stringify(E.checks(A.sysM()).map(c => [c.k, c.ok]));
    const chs = UE.channels(M0, 0, NM - 1); out.push('channels ' + chs.join(' | '));
    const tCh = chs[0], uCh = chs[1];
    const chanOf = v => { for (const [n] of v.l) { const l = M0.L[M0.LI[n]]; if (l && l.head === 'sales' && l.chan) return l.chan; } return null; };
    // 1. Tally item lines on every sales / credit-note voucher of tCh
    let nT = 0; const exp = { q: 0, mrp: 0, cogs: 0, qU: 0 };
    const S = SK.cfg();
    S.m = { 'ITEM-A': { c: 'ITEM-A', n: 'Alpha pack', cat: 'Cat1', h: [{ f: M0.months[0].from, t: '', mrp: 100, cost: 40, at: '2026-01-01' }, { f: M0.months[3].from, t: '', mrp: 120, cost: 45, at: '2026-01-02' }] },
      'B-CODE': { c: 'B-CODE', n: 'ITEM-B', cat: 'Cat2', h: [{ f: M0.months[0].from, t: '', mrp: 200, cost: 90, at: '2026-01-01' }] } };
    const price = (code, d) => { const h = SK.priceAt(S.m[code], d); return h; };
    M0.V.forEach(v => { if (v.adj || (v.bt !== 'sales' && v.bt !== 'cn')) return; if (chanOf(v) !== tCh) return; const sg = v.bt === 'cn' ? -1 : 1;
      const it = nT % 2 ? 'ITEM-B' : 'ITEM-A'; const q = 1 + (nT % 7); const myst = v.m === 2 && nT % 5 === 0;
      ds.vouchers[v.i].it = myst ? [[it, q, 50 * q], ['Mystery item', 2, 77]] : [[it, q, 50 * q]];
      const code = it === 'ITEM-A' ? 'ITEM-A' : 'B-CODE'; const p = price(code, v.d);
      exp.q += sg * q; exp.mrp += sg * q * p.mrp; exp.cogs += sg * q * p.cost; if (myst) { exp.q += sg * 2; exp.qU += sg * 2; }
      nT++; });
    out.push('tally vouchers with items ' + nT);
    // 2. uploads: every other channel that sold, every month, ITEM-A x5; plus one tCh line (must be superseded)
    S.ups = [{ id: 'u1', file: 'test-upload.xlsx', at: new Date().toISOString(), by: 'test', n: 0 }]; S.lines = [];
    for (let k = 0; k < NM; k++) { const sold = Object.entries(E.byChannel(M0, k, k)).filter(([, x]) => Math.abs(x) >= 0.5).map(([c]) => c);
      sold.forEach(c => { if (c === tCh) return; const d = M0.months[k].from; S.lines.push({ u: 'u1', d, ch: c, it: 'ITEM-A', q: 5, a: 450, ref: 'T' + k }); const p = price('ITEM-A', d); exp.q += 5; exp.mrp += 5 * p.mrp; exp.cogs += 5 * p.cost; }); }
    S.lines.push({ u: 'u1', d: M0.months[0].from, ch: tCh, it: 'ITEM-A', q: 999, a: 1, ref: 'SUP' });
    SK.bump(); A.rebuild(true); const M = A.M;
    ok(M.V.some(v => v.it && v.it.length), 'item lines carried into the model');
    const R = SK.calc(M, 0, NM - 1);
    ok(near(R.qty, exp.q, 1e-6), `total qty ${R.qty} = expected ${exp.q}`);
    ok(near(R.qtyU, exp.qU, 1e-6), `unmatched qty ${R.qtyU} = ${exp.qU}`);
    ok(near(R.mrp, exp.mrp), `MRP sales ${R.mrp} = ${exp.mrp}`);
    ok(near(R.cogs, exp.cogs), `SKU COGS ${R.cogs} = ${exp.cogs}`);
    ok(R.sup.length === 1, `superseded upload lines ${R.sup.length} = 1`);
    ok(R.exc.length === 1 && R.exc[0].it === 'Mystery item' && R.exc[0].why === 'nosku', 'exception lists the unknown item');
    ok(Object.keys(R.sku).sort().join() === 'B-CODE,ITEM-A', 'ITEM-B matched by SKU name to B-CODE');
    // price history: month 0 uses MRP 100, month 3 uses 120
    const l0 = R.lines.find(x => x.code === 'ITEM-A' && x.m === 0), l3 = R.lines.find(x => x.code === 'ITEM-A' && x.m >= 3);
    ok(l0 && l0.mrp === 100 && l3 && l3.mrp === 120, `dated prices: month0 MRP ${l0 && l0.mrp}, later ${l3 && l3.mrp}`);
    // sum of months = total; sum of channels = total
    let sm = 0; for (let k = 0; k < NM; k++) sm += SK.calc(M, k, k).mrp; ok(near(sm, R.mrp), 'months add up to the total');
    ok(near(Object.values(R.ch_).reduce((t, g) => t + g.mrp, 0), R.mrp), 'channels add up to the total');
    // month basis
    const mb = SK.monthBasis(M); out.push('basis months ' + mb.map(x => x.cogs == null ? 'x' : 'ok').join(''));
    ok(mb[2].cogs == null && /without a SKU/.test(mb[2].why), 'month with unmatched item keeps books COGS');
    // books unchanged while basis = tally
    ok(near(E.pl(M, 0, NM - 1).cogs, plBefore.cogs), 'books basis: P&L COGS unchanged');
    // switch to SKU basis
    S.basis = 'sku'; SK.bump(); A.rebuild(true); const M2 = A.M;
    ok(M2.skuMonths.length === mb.filter(x => x.cogs != null).length, `SKU basis applied to ${M2.skuMonths.length} months`);
    let allOk = true; M2.skuMonths.forEach(k => { if (!near(E.pl(M2, k, k).cogs, mb[k].cogs, 1)) allOk = false; }); ok(allOk, 'SKU months: P&L COGS = SKU COGS');
    let bsOk = true; for (let k = 0; k < NM; k++) if (Math.abs(E.bs(M2, k).diff) > 1) bsOk = false; ok(bsOk, 'balance sheet balances every month on SKU basis');
    ok(near(E.pl(A.sysM(), 0, NM - 1).cogs, plBefore.cogs) && JSON.stringify(E.checks(A.sysM()).map(c => [c.k, c.ok])) === checksBefore, 'Tally system model and checks unchanged');
    const nonSku = [...Array(NM).keys()].filter(k => !M2.skuMonths.includes(k)); ok(nonSku.every(k => near(E.pl(M2, k, k).cogs, E.pl(A.sysM(), k, k).cogs, 1) || (k > 0 && M2.skuMonths.includes(k - 1))), 'other months keep books COGS (except opening-stock carry from a SKU month)');
    // UE units and GMV
    const k0 = M2.skuMonths[0]; if (k0 != null) { const U0 = UE.calc(M2, k0, k0); const r0 = SK.calc(M2, k0, k0); ok(U0.vol.u === r0.qtyM && near(U0.gmv, r0.mrp), `UE month ${k0}: units ${U0.vol.u}, GMV from ${U0.gmvSrc}`); }
    // library
    const v = LB.value('sk_mrp', 'all'); out.push('LB sk_mrp ' + JSON.stringify(v).slice(0, 120));
    const cd = LB.chartData({ dim: 'skud', ty: 'bar', mm: 'mrp', per: 'all' }); ok(cd && !cd.na, 'chart by SKU has data: ' + JSON.stringify(cd).slice(0, 100));
    const cd2 = LB.chartData({ dim: 'prod', ty: 'donut', mm: 'cogs', per: 'all' }); ok(cd2 && !cd2.na, 'chart by product category has data');
    // pages render
    for (const r of ['sku', 'sku/sales', 'sku/recon', 'sku/uploads', 'sku/map']) { location.hash = '#/' + r; await new Promise(z => setTimeout(z, 250)); const t = document.getElementById('view').textContent; ok(t.length > 200 && !/undefined|NaN/.test(t), `page #/${r} renders (${t.length} chars)${/undefined|NaN/.test(t) ? ' has undefined/NaN' : ''}`); }
    S.basis = 'tally'; SK.bump(); A.rebuild(true);
  } catch (e) { out.push('FAIL exception ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
  return out;
})();
