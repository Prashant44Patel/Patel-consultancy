window.__skt2 = (async () => {
  const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m); const W = ms => new Promise(r => setTimeout(r, ms));
  const modal = () => document.querySelector('#modal .mbox'); const submit = () => modal().querySelector('form').requestSubmit();
  try {
    const M = A.M; const S = SK.cfg(); S.m = {}; S.lines = []; S.ups = []; S.map = {}; SK.bump(); A.rebuild(true);
    const f0 = M.months[0].from, f3 = M.months[3].from;
    const d = s => s.split('-').reverse().join('-');
    // 1. master upload with good, duplicate and bad rows
    location.hash = '#/sku'; await W(300);
    const rows = [['SKU Code / Item Code *', 'SKU Name / Product Name *', 'Product Category', 'MRP per Unit *', 'Cost Price per Unit *', 'GST Rate %', 'Unit of Measurement', 'Effective From Date *', 'Effective To Date'],
      ['A1', 'Alpha', 'Snacks', 100, 40, 12, 'Nos', d(f0), ''], ['B1', 'Beta', 'Drinks', '250', '110.5', 5, 'Nos', d(f0), ''], ['A1', 'Alpha', 'Snacks', 100, 40, 12, 'Nos', d(f0), ''],
      ['C1', 'Gamma', '', '', 30, '', '', d(f0), ''], ['D1', 'Delta', '', 50, 20, '', '', '31-02-2026', ''], ['A1', 'Alpha', 'Snacks', 120, 45, 12, 'Nos', d(f3), '']];
    SK._importMaster(rows, 'master.xlsx'); await W(200);
    const t = modal().textContent; ok(/New SKUs\s*2/.test(t) && /Rows with errors\s*3/.test(t), 'master preview: 2 new, 3 error rows');
    ok(/duplicate of row 2/.test(t) && /MRP missing/.test(t) && /not understood/.test(t), 'errors name duplicate, missing MRP and bad date');
    submit(); await W(600);
    ok(Object.keys(S.m).sort().join() === 'A1,B1' && S.m.A1.h.length === 2 && S.m.B1.h[0].cost === 110.5, 'imported 2 SKUs, A1 with 2 dated prices');
    ok((A.cfg().hist || []).filter(h => /^SKU/.test(h.kind)).length >= 3, 'audit trail has SKU entries');
    // 2. re-upload: change B1 name, correct A1 first price
    SK._importMaster([rows[0], ['A1', 'Alpha', 'Snacks', 105, 40, 12, 'Nos', d(f0), ''], ['B1', 'Beta Max', 'Drinks', 250, 110.5, 5, 'Nos', d(f0), '']], 'master2.xlsx'); await W(200);
    const t2 = modal().textContent; ok(/Updated\s*2/.test(t2) && /corrects the price/.test(t2) && /details: n/.test(t2), 're-upload preview shows correction and detail change');
    submit(); await W(600);
    ok(S.m.B1.n === 'Beta Max' && S.m.A1.h.filter(h => !h.void).length === 2 && S.m.A1.h.some(h => h.void) && SK.priceAt(S.m.A1, f0).mrp === 105, 'correction keeps the old entry (voided) and applies the new one');
    // 3. sales upload
    const chs = UE.channels(A.M, 0, A.M.NM - 1);
    const srows = [['Date', 'Channel', 'SKU Code', 'Quantity', 'Sales value excl. GST', 'Order / invoice reference'], [d(f0), chs[1], 'A1', 10, 900, 'O1'], [d(f0), chs[1], 'Beta Max', 4, 900, 'O2'], [d(f3), chs[1], 'A1', -2, -200, 'R1'], [d(f3), 'Mars Store', 'A1', 1, 1, 'X'], ['', chs[1], 'A1', 1, 1, 'X'], [d(f3), chs[1], 'ZZ9', 3, 300, 'O3']];
    location.hash = '#/sku/uploads'; await W(300);
    SK._importSales(srows, 'sales.xlsx'); await W(200);
    const t3 = modal().textContent; ok(/Lines to add\s*4/.test(t3) && /Rows with errors\s*2/.test(t3) && /Items not in the SKU master\s*1/.test(t3), 'sales preview: 4 lines, 2 errors, 1 unknown item');
    submit(); await W(600);
    ok(S.lines.length === 4 && S.ups.length === 1, 'sales lines imported with their upload');
    let R = SK.calc(A.M, 0, A.M.NM - 1); ok(R.qty === 15 && R.qtyU === 3 && Math.abs(R.mrp - (10 * 105 + 4 * 250 - 2 * 120)) < 0.01, `calc: qty ${R.qty}, MRP ${R.mrp}`);
    // 4. same file again -> all duplicates
    SK._importSales(srows, 'sales.xlsx'); await W(200);
    const t4 = modal().textContent; ok(/Lines to add\s*0/.test(t4) && /Already uploaded\s*4/.test(t4), 're-upload: 4 duplicates skipped');
    modal().querySelector('[data-c]').click(); await W(100);
    // 5. map the unknown item from reconciliation
    location.hash = '#/sku/recon'; await W(400);
    const sel = document.querySelector('.skmap'); ok(!!sel, 'exception row offers mapping'); sel.value = 'B1'; sel.onchange(); await W(600);
    R = SK.calc(A.M, 0, A.M.NM - 1); ok(R.qtyU === 0 && S.map.ZZ9 === 'B1', 'after mapping ZZ9 → B1 nothing is unmatched');
    // 6. withdraw upload
    location.hash = '#/sku/uploads'; await W(300); document.querySelector('[data-wv]').click(); await W(150); modal().querySelector('#u_r').value = 'test withdraw'; submit(); await W(600);
    R = SK.calc(A.M, 0, A.M.NM - 1); ok(R.n === 0 && S.lines.length === 4, 'withdrawn upload stops counting, lines kept');
    // 7. new price via UI, withdraw SKU via UI
    location.hash = '#/sku'; await W(300); document.querySelector('[data-p="B1"]').click(); await W(150);
    modal().querySelector('#p_mrp').value = '260'; modal().querySelector('#p_cost').value = '115'; modal().querySelector('#p_f').value = M.months[5].from; modal().querySelector('#p_r').value = 'Price revision'; submit(); await W(600);
    ok(S.m.B1.h.filter(h => !h.void).length === 2 && SK.priceAt(S.m.B1, M.months[6].from).mrp === 260 && SK.priceAt(S.m.B1, M.months[1].from).mrp === 250, 'new dated price: later months 260, earlier 250');
    document.querySelector('[data-w="A1"]').click(); await W(150); modal().querySelector('#w_r').value = 'Discontinued'; submit(); await W(600);
    ok(S.m.A1.del === true && !document.querySelector('[data-w="A1"]'), 'SKU withdrawn and hidden');
    const kinds = (A.cfg().hist || []).map(h => h.kind); out.push('audit kinds: ' + [...new Set(kinds)].join(', '));
  } catch (e) { out.push('FAIL exception ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
  return out;
})();
