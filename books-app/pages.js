/* Pages: dashboard, financial statements, MIS, receivables, payables, settings. */
(() => {
'use strict';
const P = window.P = {};
const $ = U.$, esc = U.esc, I = U.ICON;
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const xbtn = (id = 'xl') => `<button class="btn sm" id="${id}">${I.dl}Excel</button>`;
const st = A.st;

/* ---------- shared drills ---------- */
const HEADSIGN = h => ['sales', 'oinc'].includes(h) ? -1 : 1;
P.headDrill = (h, a, b, label) => { const M = A.M; const ls = E.ledgersOf(M, h).map(l => l.i); return A.groupLevel({ title: label || E.HEADS[h].l, sub: A.rangeLabel(a, b), posts: E.postings(M, { ledgers: ls, a, b }), by: 'ledger', sign: HEADSIGN(h) }); };
P.salesDrill = (part, a, b, ledgers) => {
  const M = A.M; const ls = ledgers || E.ledgersOf(M, 'sales').map(l => l.i);
  const cfg = { gross: ['Gross sales', { sign: 'cr' }, -1], cn: ['Credit notes', { sign: 'dr', bt: v => v.bt === 'cn' }, 1], adj: ['Other sales adjustments', { sign: 'dr', bt: v => v.bt !== 'cn' }, 1] }[part];
  return A.groupLevel({ title: cfg[0], sub: A.rangeLabel(a, b), posts: E.postings(M, Object.assign({ ledgers: ls, a, b }, cfg[1])), by: ledgers && ledgers.length === 1 ? 'customer' : 'ledger', sign: cfg[2] });
};
const ledgerSplit = (M, i, a, b) => { let g = 0, cn = 0, adj = 0; for (const p of M.byL[i]) { const m = M.P.m[p]; if (m < a || m > b) continue; const x = M.P.a[p]; if (x < 0) g -= x; else if (M.V[M.P.v[p]].bt === 'cn') cn += x; else adj += x; } return { gross: g, cn, adj }; };

/* ---------- welcome (no company yet) ---------- */
P.welcome = el => {
  const co = A.co;
  if (!co && A.cos.length) { el.innerHTML = `<div class="view">${head('Select a company', 'Choose the company you want to work on.')}<div class="panel"><div class="bd" style="padding:22px 24px"><div class="ctrls" id="cosel" style="flex-wrap:wrap">${A.cos.map(c => `<button class="btn" data-co="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div></div></div></div>`; el.querySelectorAll('[data-co]').forEach(b => b.onclick = () => A.useCompany(b.dataset.co)); return; }
  el.innerHTML = `<div class="view">${head(co ? co.name : 'Welcome', co ? 'This company has no books yet.' : 'Accounting, financial statements and MIS for any company, straight from its Tally books.')}
  <div class="panel"><div class="bd" style="padding:22px 24px">
   <p style="margin:0 0 14px;max-width:70ch">${co ? 'Import its Tally reports to open the dashboard, statements and MIS. You can already add its reference MIS and connect its data folder.' : 'Add each company you look after, whatever its business. Every company keeps its own books, MIS format, data folder and people.'}</p>
   <div class="ctrls">${co ? `<a class="btn pri" href="#/settings/data">${I.up}Import Tally reports</a><a class="btn" href="#/company/reference">Add its reference MIS</a><a class="btn" href="#/company/folder">Connect its data folder</a>` : A.team && !A.team.me.owner ? '<span>You have no company yet. Ask the owner to give you access.</span>' : `<a class="btn pri" href="#/companies/new">Add a company</a><a class="btn" href="#/settings/data">${I.up}Import from Tally</a><a class="btn" href="#/backup">Restore from a backup</a>`}</div>
  </div></div></div>`;
};

/* ---------- dashboard: see pages3.js (widgets, per-person layout) ---------- */
P.channelDrill = (c, a, b) => { const M = A.M; const ls = M.L.filter(l => l.chan === c).map(l => l.i); U.drill(A.groupLevel({ title: `${c} sales`, sub: `${A.rangeLabel(a, b)} · net of credit notes`, posts: E.postings(M, { ledgers: ls, a, b }), by: 'customer', sign: -1, note: `Sales ledgers in this channel: ${ls.map(i => esc(M.L[i].n)).join(', ')}. Change in Settings › Channel mapping.` })); };
P.customerDrill = (c, a, b) => { const M = A.M; const ps = E.salesLines(M, a, b).filter(p => E.customerOf(M, M.V[M.P.v[p]]) === c); const g = new Map(); ps.forEach(p => { const v = M.V[M.P.v[p]]; const e = g.get(v.i) || { l: `${v.t}${v.n ? ' · ' + v.n : ''}`, sub: U.date(v.d), v: 0, n: 0, vi: v.i, d: v.d }; e.v -= M.P.a[p]; e.n++; g.set(v.i, e); });
  const rows = [...g.values()].sort((x, y) => x.d < y.d ? -1 : 1); rows.forEach(r => r.go = () => ({ kind: 'voucher', v: r.vi, title: r.l, crumb: r.l }));
  const ci = M.LI[c];
  U.drill({ kind: 'list', title: c, sub: `Invoice-wise sales · ${A.rangeLabel(a, b)}`, rows, word: 'Vouchers', col: 'Voucher', note: ci != null ? `<button class="vlink" id="tostmt">Open the ledger statement of ${esc(c)}</button>` : '', bind: el => { const t = el.querySelector('#tostmt'); if (t) t.onclick = () => U.drill(A.ledgerLevel(ci), false); } });
};

/* ---------- Profit & Loss ---------- */
P.pl = (el, tab = 'statement') => {
  const M = A.M, { a, b } = st;
  el.innerHTML = `<div class="view">${head('Profit & Loss', `${esc(M.company)} · ${esc(A.periodLabel())}`)}
   <nav class="tabs" aria-label="P&L views"><a href="#/pl" class="${tab === 'statement' ? 'on' : ''}">Statement</a><a href="#/pl/vendors" class="${tab === 'vendors' ? 'on' : ''}">Expenses by vendor</a><a href="#/pl/channels" class="${tab === 'channels' ? 'on' : ''}">Revenue by channel</a></nav><div id="plb"></div></div>`;
  const body = $('#plb');
  if (tab === 'vendors') return P.plVendors(body);
  if (tab === 'channels') return P.plChannels(body);
  let mode = P._plMode || (A.span() > 1 ? 'months' : 'compare'); const pr = A.prevRange();
  if (mode === 'adjv' && !M.overrides) mode = A.span() > 1 ? 'months' : 'compare';
  let ranges, cols, rows;
  if (mode === 'adjv') {
    /* Tally's figures, the manual stock values and adjustments, and the final figures, matched line by line */
    cols = [{ l: 'Original (Tally)', nodrill: true }, { l: 'Manual adjustment', nodrill: true }, { l: 'Final', cls: 'tc' }];
    const idx = rs => { const m = new Map(); const w = r => { m.set(r.id, r); (r.kids || []).forEach(w); }; rs.forEach(w); return m; };
    const o = idx(P.plRows(A.sysM(), [[a, b]])); const z = v => v == null ? null : v;
    const mk = r => { const x = o.get(r.id); const f = r.vals[0], g = x ? x.vals[0] : (r.cls === 'pct' ? null : 0); const kids = r.kids ? r.kids.map(mk) : undefined;
      return Object.assign({}, r, { vals: [z(g), f == null || g == null ? null : f - g, z(f)], kids, drill: r.drill ? c => { if (c === 2) r.drill(0); } : null, tag: !x && r.id !== 'h-rev' ? 'manual' : r.tag }); };
    rows = P.plRows(M, [[a, b]]).map(mk);
  }
  else if (mode === 'months' && A.span() > 1) { ranges = []; for (let k = a; k <= b; k++) ranges.push([k, k]); ranges.push([a, b]); cols = ranges.map((r, i) => ({ l: i === ranges.length - 1 ? 'Total' : M.months[r[0]].label, cls: i === ranges.length - 1 ? 'tc' : '' })); }
  else { ranges = [[a, b]]; cols = [{ l: A.periodLabel(), cls: 'tc' }]; if (pr) { ranges.push(pr); cols.push({ l: A.rangeLabel(pr[0], pr[1]) }); cols.push({ l: 'Change', nodrill: true }); cols.push({ l: 'Change %', nodrill: true, fmtRow: (r, v) => r.cls === 'pct' ? '' : U.pct(v) }); } }
  if (mode !== 'adjv') rows = P.plRows(M, ranges, !!(pr && mode !== 'months'));
  body.innerHTML = `<div class="panel tpanel"><div class="tbar">${U.seg('plm', [['months', 'Month by month'], ['compare', 'vs previous period']].concat(M.overrides ? [['adjv', 'Original vs adjusted']] : []), mode)}<span class="sp"></span><button class="lnk" id="exp">Expand all</button><button class="lnk" id="col">Collapse</button>${xbtn()}</div><div id="plt"></div>
   <div class="tfoot">Amounts in ₹. Revenue lines and expenses are positive; click any amount to see its ledgers and vouchers. Heads come from Settings › Ledger mapping. ${M.stockKnown ? '' : '<b>Closing stock was not supplied, so cost of goods sold has no inventory change.</b>'}</div></div>`;
  const open = P._plOpen || (P._plOpen = new Set());
  U.stmt($('#plt'), { cols, rows, open });
  U.bindSeg(body, 'plm', v => { P._plMode = v; A.route(); });
  $('#exp').onclick = () => { const w = rs => rs.forEach(r => { if (r.kids && r.kids.length) { open.add(r.id); w(r.kids); } }); w(rows); U.stmt($('#plt'), { cols, rows, open }); };
  $('#col').onclick = () => { open.clear(); U.stmt($('#plt'), { cols, rows, open }); };
  $('#xl').onclick = () => U.excel([{ name: 'Profit & Loss', aoa: U.stmtAoa(cols, rows) }], 'Profit & Loss ' + A.periodLabel());
};
/* rows for the P&L; ranges = [[a,b],...]; cmp adds change columns from the first two ranges */
P.plRows = (M, ranges, cmp) => {
  const PL = ranges.map(([a, b]) => E.pl(M, a, b));
  const fin = (vals, cls) => { if (!cmp) return vals; const c = vals[0], p = vals[1]; if (cls === 'pct') return [c, p, c != null && p != null ? c - p : null, null]; return [c, p, c - p, p ? (c - p) / Math.abs(p) * 100 : null]; };
  const row = (id, l, key, o = {}) => ({ id, l, vals: fin(PL.map(R => R[key]), o.cls), ...o });
  const drillR = fn => c => { if (c >= ranges.length) return; const [a, b] = ranges[c]; U.drill(fn(a, b)); };
  /* ledger kids for a head, grouped by Tally group when more than one */
  const kids = (h, sign) => {
    const [A0, B0] = [Math.min(...ranges.map(r => r[0])), Math.max(...ranges.map(r => r[1]))];
    const ls = E.ledgersOf(M, h).filter(l => { for (let k = A0; k <= B0; k++) if (Math.abs(M.mv[l.i][k]) > 0.005) return true; return false; });
    const lrow = l => ({ id: `l${l.i}`, l: l.n, vals: fin(ranges.map(([a, b]) => sign * E.sumL(M, l.i, a, b))), drill: c => { if (c >= ranges.length) return; U.drill(A.ledgerLevel(l.i, ranges[c][0], ranges[c][1])); } });
    const groups = [...new Set(ls.map(l => l.parent))];
    if (groups.length <= 1) return ls.map(lrow).sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0]));
    return groups.map(g => { const gl = ls.filter(l => l.parent === g); const vals = fin(ranges.map(([a, b]) => gl.reduce((s, l) => s + sign * E.sumL(M, l.i, a, b), 0)));
      return { id: `g${h}${g}`, l: g || 'No group', tag: `${gl.length} ledger${gl.length > 1 ? 's' : ''}`, vals, kids: gl.map(lrow).sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0])), drill: drillR((a, b) => A.groupLevel({ title: g, sub: A.rangeLabel(a, b), posts: E.postings(M, { ledgers: gl.map(l => l.i), a, b }), by: 'ledger', sign })) };
    }).sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0]));
  };
  const hrow = (h, label, o = {}) => row(h, label || E.HEADS[h].l, h, Object.assign({ kids: kids(h, HEADSIGN(h)), drill: drillR((a, b) => P.headDrill(h, a, b)) }, o));
  const sl = E.ledgersOf(M, 'sales');
  const salesKids = part => sl.map(l => ({ id: `s${part}${l.i}`, l: l.n, tag: l.chan, vals: fin(ranges.map(([a, b]) => ledgerSplit(M, l.i, a, b)[part])), drill: c => { if (c < ranges.length) U.drill(P.salesDrill(part, ranges[c][0], ranges[c][1], [l.i])); } })).filter(r => r.vals.some(v => Math.abs(v || 0) > 0.5)).sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0]));
  const R = [
    { id: 'h-rev', l: 'Revenue', vals: ranges.map(() => null).concat(cmp ? [null, null] : []).slice(0, cmp ? 4 : ranges.length), cls: 'sect' },
    row('gross', 'Gross Sales', 'gross', { kids: salesKids('gross'), drill: drillR((a, b) => P.salesDrill('gross', a, b)) }),
    hrow('disc', 'Less: Sales Discounts'), hrow('ret', 'Less: Sales Returns'),
    row('cn', 'Less: Credit Notes', 'cn', { kids: salesKids('cn'), drill: drillR((a, b) => P.salesDrill('cn', a, b)) }),
    row('adj', 'Less: Other sales adjustments', 'adj', { kids: salesKids('adj'), drill: drillR((a, b) => P.salesDrill('adj', a, b)), tag: 'journals' }),
    row('rev', 'Net Revenue', 'rev', { cls: 'tot' }),
    hrow('purch'), hrow('dexp'),
    row('dstock', 'Change in inventory (opening − closing)', 'dstock', { tag: M.skuMonths.length ? 'includes SKU-derived stock' : M.stockMan.open0 != null || M.stockMan.close.some(v => v != null) ? 'includes entered stock' : M.stockKnown ? 'from Tally stock' : 'not supplied' }),
    row('cogs', 'Cost of Goods Sold', 'cogs', { cls: 'tot' }),
    row('gp', 'Gross Profit', 'gp', { cls: 'tot strong' }), row('gpp', 'Gross margin %', 'gpp', { cls: 'pct' }),
    ...E.OPEX.map(h => hrow(h)),
    row('opex', 'Total Operating Expenses', 'opex', { cls: 'tot' }),
    row('ebitda', 'EBITDA', 'ebitda', { cls: 'tot strong' }), row('ebitdap', 'EBITDA margin %', 'ebitdap', { cls: 'pct' }),
    hrow('oinc', 'Add: Other Income'), hrow('dep'),
    row('ebit', 'EBIT', 'ebit', { cls: 'tot' }), hrow('fin'),
    row('pbt', 'Profit Before Tax', 'pbt', { cls: 'tot' }), hrow('tax'),
    row('pat', 'Profit After Tax', 'pat', { cls: 'tot strong' }), row('patp', 'Net margin %', 'patp', { cls: 'pct' })
  ];
  return R.filter(r => r.cls === 'tot' || r.cls === 'pct' || r.cls === 'sect' || r.id === 'gross' || r.id === 'cn' || r.id === 'dstock' || r.vals.some(v => Math.abs(v || 0) >= 0.5) || (r.kids && r.kids.length) || E.OPEX.includes(r.id) || ['dep', 'fin', 'tax'].includes(r.id)).filter(r => r.cls !== 'sect');
};
P.plVendors = el => {
  const M = A.M, { a, b } = st; const H = ['purch', 'dexp', ...E.OPEX, 'fin'];
  const ls = M.L.filter(l => H.includes(l.head)).map(l => l.i); const posts = E.postings(M, { ledgers: ls, a, b });
  const g = new Map(); posts.forEach(p => { const v = M.V[M.P.v[p]]; const k0 = E.vendorOf(M, v); const k = window.PG ? PG.key('ap', k0) : k0; const e = g.get(k) || { l: k, v: 0, n: 0, h: {}, ps: [] }; const x = M.P.a[p], h = M.L[M.P.l[p]].head; e.v += x; e.n++; e.h[h] = (e.h[h] || 0) + x; e.ps.push(p); g.set(k, e); });
  const rows = [...g.values()].sort((x, y) => y.v - x.v); const tot = rows.reduce((s, r) => s + r.v, 0);
  P._vq = P._vq || '';
  const draw = () => {
    const q = P._vq.toLowerCase(); const rs = rows.filter(r => !q || r.l.toLowerCase().includes(q)).slice(0, 300);
    $('#vt').innerHTML = `<table class="dt flat"><thead><tr><th class="l">Vendor</th><th class="l">Main heads</th><th>Entries</th><th>Amount</th><th>Share</th></tr></thead><tbody>${rs.map(r => `<tr class="go" data-k="${esc(r.l)}"><td class="nm">${esc(r.l)}</td><td class="l nr">${Object.entries(r.h).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([h, v]) => `${esc(E.HEADS[h].l)} ${U.cmp(v)}`).join(' · ')}</td><td>${U.num(r.n)}</td><td class="${r.v < 0 ? 'neg' : ''}">${U.inr(r.v)}</td><td>${tot ? (r.v / tot * 100).toFixed(1) + '%' : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td></td><td></td><td>${U.inr(tot)}</td><td></td></tr></tfoot></table>`;
    $('#vt').querySelectorAll('tr[data-k]').forEach(t => t.onclick = () => { const r = g.get(t.dataset.k); U.drill(A.groupLevel({ title: r.l, sub: `Expenses · ${A.periodLabel()}`, posts: r.ps, by: 'ledger' })); });
  };
  el.innerHTML = `<div class="panel tpanel"><div class="tbar"><label class="sch">${I.search}<input id="vq" placeholder="Search vendor" value="${esc(P._vq)}"></label><span class="sp"></span><span class="hint">${rows.length} vendors · ${U.cmp(tot)}</span>${xbtn()}</div><div class="tscroll" id="vt"></div>
  <div class="tfoot">Cost of goods sold, operating expenses and finance cost for ${esc(A.periodLabel())}. Vendor = the creditor on the voucher; expenses paid straight from bank or booked by journal are shown on their own lines.</div></div>`;
  draw(); $('#vq').oninput = e => { P._vq = e.target.value; draw(); };
  $('#xl').onclick = () => U.excel([{ name: 'Expenses by vendor', aoa: [['Vendor', 'Entries', 'Amount'], ...rows.map(r => [r.l, r.n, Math.round(r.v)])] }], 'Expenses by vendor');
};
P.plChannels = el => {
  const M = A.M, { a, b } = st; const cm = E.channelMonths(M, a, b);
  const ks = []; for (let k = a; k <= b; k++) ks.push(k);
  const cols = ks.map(k => ({ l: M.months[k].label })).concat(ks.length > 1 ? [{ l: 'Total', cls: 'tc' }] : []);
  const v4 = arr => ks.length > 1 ? arr.concat([arr.reduce((s, v) => s + v, 0)]) : arr;
  const rng = c => c < ks.length ? [ks[c], ks[c]] : [a, b];
  const chans = Object.keys(cm).sort((x, y) => ks.reduce((s, k) => s + cm[y][k], 0) - ks.reduce((s, k) => s + cm[x][k], 0));
  const rows = chans.map(c => { const ls = M.L.filter(l => l.chan === c);
    return { id: 'c' + c, l: c, vals: v4(ks.map(k => cm[c][k])), drill: col => { const [x, y] = rng(col); P.channelDrill(c, x, y); },
      kids: ls.map(l => ({ id: 'cl' + l.i, l: l.n, vals: v4(ks.map(k => -M.mv[l.i][k])), drill: col => { const [x, y] = rng(col); U.drill(A.groupLevel({ title: l.n, sub: A.rangeLabel(x, y), posts: E.postings(M, { ledgers: [l.i], a: x, b: y }), by: 'customer', sign: -1 })); } })).filter(r => r.vals.some(v => Math.abs(v) > 0.5)) }; });
  rows.push({ id: 'ct', l: 'Net revenue', cls: 'tot', vals: v4(ks.map(k => chans.reduce((s, c) => s + cm[c][k], 0))) });
  el.innerHTML = `<div class="panel tpanel"><div class="tbar"><span class="hint">Net sales (after credit notes) by channel. Channels come from the sales ledgers; change them in <a class="lnk" href="#/settings/channels">Settings › Channel mapping</a>.</span><span class="sp"></span>${xbtn()}</div><div id="cht"></div></div>`;
  U.stmt($('#cht'), { cols, rows, open: P._chOpen || (P._chOpen = new Set()), sub: 'Channel' });
  $('#xl').onclick = () => U.excel([{ name: 'Revenue by channel', aoa: U.stmtAoa(cols, rows) }], 'Revenue by channel');
};

/* ---------- Balance Sheet ---------- */
P.bs = el => {
  const M = A.M, b = st.b; const f0 = A.fyStart(b);
  const pts = [b]; if (b - 1 > f0 - 1) pts.push(b - 1); pts.push(f0 - 1);
  const lab = k => k < 0 ? `Opening ${U.date(M.months[0].from)}` : `As at ${U.date(M.months[k].to)}`;
  const BS = pts.map(k => E.bs(M, k));
  const cols = pts.map((k, i) => ({ l: lab(k), cls: i === 0 ? 'tc' : '' })).concat([{ l: 'Change in year', nodrill: true }]);
  const cv = arr => arr.concat([arr[0] - arr[arr.length - 1]]);
  const hrow = (h) => {
    const ids = new Set(); BS.forEach(B => (B.det[h] || []).forEach(([i]) => ids.add(i)));
    const byL = BS.map(B => { const m = new Map(); (B.det[h] || []).forEach(([i, v]) => m.set(i, v)); return m; });
    const ls = [...ids].map(i => M.L[i]);
    const lrow = l => ({ id: `b${h}${l.i}`, l: l.n, vals: cv(byL.map(m => m.get(l.i) || 0)), drill: c => { if (c >= pts.length) return; const k = pts[c]; U.drill(A.ledgerLevel(l.i, Math.max(0, A.fyStart(Math.max(k, 0))), Math.max(k, 0))); } });
    let kids;
    const groups = [...new Set(ls.map(l => l.parent))];
    if (groups.length <= 1) kids = ls.map(lrow);
    else kids = groups.map(g => { const gl = ls.filter(l => l.parent === g); return { id: `bg${h}${g}`, l: g || 'No group', tag: `${gl.length}`, vals: cv(byL.map(m => gl.reduce((s, l) => s + (m.get(l.i) || 0), 0))), kids: gl.map(lrow).sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0])) }; });
    kids.sort((x, y) => Math.abs(y.vals[0]) - Math.abs(x.vals[0]));
    if (h === 'stock') kids.unshift({ id: 'cstock', l: 'Closing stock (as valued in Tally)', vals: cv(BS.map(B => B.closingStock)), tag: M.stockKnown ? '' : 'not supplied' });
    if (h === 'res') { kids.unshift({ id: 'ytdp', l: 'Profit / (loss) for the year to date', vals: cv(BS.map(B => B.profit)), drill: c => { if (c < pts.length && pts[c] >= 0) { st.a = A.fyStart(pts[c]); st.b = pts[c]; location.hash = '#/pl'; } } }); kids.unshift({ id: 'plop', l: 'Profit & Loss A/c (opening)', vals: cv(BS.map(B => B.plOpen)) }); }
    return { id: h, l: E.HEADS[h].l, vals: cv(BS.map(B => B[h])), kids };
  };
  const rows = [
    { id: 'hA', l: 'ASSETS', vals: cols.map(() => null), cls: 'sect' },
    ...E.ASSETS.map(hrow).filter(r => r.vals.some(v => Math.abs(v) >= 0.5)),
    { id: 'ta', l: 'Total Assets', cls: 'tot strong', vals: cv(BS.map(B => B.assets)) },
    { id: 'hL', l: 'EQUITY AND LIABILITIES', vals: cols.map(() => null), cls: 'sect' },
    ...E.LIABS.map(hrow).filter(r => r.vals.some(v => Math.abs(v) >= 0.5)),
    { id: 'tl', l: 'Total Equity and Liabilities', cls: 'tot strong', vals: cv(BS.map(B => B.liabs)) },
    { id: 'df', l: 'Difference', cls: 'soft', vals: cv(BS.map(B => B.diff)) }
  ];
  const ok = BS.every(B => Math.abs(B.diff) < 1); const mx = Math.max(...BS.map(B => Math.abs(B.diff)));
  el.innerHTML = `<div class="view">${head('Balance Sheet', `${esc(M.company)} · as at ${U.date(M.months[b].to)}`)}
   <div class="notice ${ok ? 'good' : mx < 1000 ? 'warn' : 'bad'}">${ok ? 'Assets equal equity and liabilities at every date shown.' : mx < 1000 ? `Assets and liabilities differ by ${U.inr2(mx)} on one date. This matches vouchers the Day Book export shows unbalanced; see <a class="lnk" href="#/settings/data">Data & sync checks</a>.` : 'Assets and liabilities do not agree; see the Difference line and <a class="lnk" href="#/settings/data">Data & sync checks</a>.'}</div>
   <div class="panel tpanel"><div class="tbar"><span class="hint">Click a ledger amount for its statement. Duties & Taxes ledgers go to GST receivable or statutory liabilities by the side of their balance.</span><span class="sp"></span><button class="lnk" id="exp">Expand all</button>${xbtn()}</div><div id="bst"></div></div></div>`;
  const open = P._bsOpen || (P._bsOpen = new Set());
  const rr = rows.map(r => r.cls === 'sect' ? Object.assign(r, { vals: r.vals.map(() => null), fmt: () => '' }) : r);
  U.stmt($('#bst'), { cols, rows: rr, open });
  $('#exp').onclick = () => { rr.forEach(r => { if (r.kids && r.kids.length) open.add(r.id); }); U.stmt($('#bst'), { cols, rows: rr, open }); };
  $('#xl').onclick = () => U.excel([{ name: 'Balance Sheet', aoa: U.stmtAoa(cols, rr) }], 'Balance Sheet ' + M.months[b].label);
};

/* ---------- MIS ---------- */
P.mis = el => {
  const M = A.M, b = st.b, f0 = A.fyStart(b);
  const C = E.pl(M, b, b), Pm = b > 0 ? E.pl(M, b - 1, b - 1) : null, Y = E.pl(M, f0, b);
  const lines = [['Revenue', 'rev'], ['Cost of Goods Sold', 'cogs'], ['Gross Profit', 'gp', 'tot'], ['Gross Margin %', 'gpp', 'pct'], ['Employee Expenses', 'emp'], ['Marketing Expenses', 'mkt'], ['Logistics Expenses', 'log'], ['Administrative & Other Expenses', 'adm2'], ['EBITDA', 'ebitda', 'tot'], ['EBITDA %', 'ebitdap', 'pct'], ['Other Income', 'oinc'], ['Depreciation', 'dep'], ['Finance Cost', 'fin'], ['Profit Before Tax', 'pbt', 'tot'], ['Tax Expense', 'tax'], ['Profit After Tax', 'pat', 'tot']];
  [C, Pm, Y].forEach(R => { if (R) R.adm2 = R.rent + R.prof + R.soft + R.admin + R.oexp; });
  const drillOf = { rev: (a, bb) => P.salesDrill('gross', a, bb), emp: (a, bb) => P.headDrill('emp', a, bb), mkt: (a, bb) => P.headDrill('mkt', a, bb), log: (a, bb) => P.headDrill('log', a, bb), dep: (a, bb) => P.headDrill('dep', a, bb), fin: (a, bb) => P.headDrill('fin', a, bb), oinc: (a, bb) => P.headDrill('oinc', a, bb), tax: (a, bb) => P.headDrill('tax', a, bb),
    adm2: (a, bb) => A.groupLevel({ title: 'Administrative & other expenses', sub: A.rangeLabel(a, bb), posts: E.postings(M, { ledgers: M.L.filter(l => ['rent', 'prof', 'soft', 'admin', 'oexp'].includes(l.head)).map(l => l.i), a, b: bb }), by: 'ledger' }),
    cogs: (a, bb) => A.groupLevel({ title: 'Cost of goods sold', sub: A.rangeLabel(a, bb), posts: E.postings(M, { ledgers: M.L.filter(l => ['purch', 'dexp'].includes(l.head)).map(l => l.i), a, b: bb }), by: 'ledger', note: 'Purchases and direct expenses. Change in inventory has no vouchers: it comes from Tally\'s stock values.' }) };
  const rngs = [[b, b], b > 0 ? [b - 1, b - 1] : null, null, [f0, b]];
  const cols = [{ l: M.months[b].long, cls: 'tc' }, { l: b > 0 ? M.months[b - 1].long : 'Previous month' }, { l: 'Change', nodrill: true }, { l: `YTD ${M.months[f0].label} – ${M.months[b].label}` }, { l: '% of revenue (YTD)', nodrill: true }];
  const rows = lines.map(([l, k, cls]) => { const c = C[k], p = Pm ? Pm[k] : null, y = Y[k];
    const ch = cls === 'pct' ? (p != null && c != null ? c - p : null) : (p != null ? c - p : null);
    return { id: 'm' + k, l, cls, vals: [c, p, ch, y, cls === 'pct' ? null : (Y.rev ? y / Y.rev * 100 : null)], drill: drillOf[k] ? col => { const r = rngs[col]; if (r) U.drill(drillOf[k](r[0], r[1])); } : null }; });
  const fmtCol = [null, null, (r, v) => r.cls === 'pct' ? (v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(1)} pts`) : U.inr(v), null, (r, v) => r.cls === 'pct' || v == null ? '' : U.pct(v)];
  cols.forEach((c, i) => { if (fmtCol[i]) c.fmtRow = fmtCol[i]; });
  const gaps = ['purch', 'dexp', 'emp', 'rent'].filter(h => Math.abs(C[h]) < 1 && b >= 3 && [1, 2, 3].every(k => Math.abs(E.pl(M, b - k, b - k)[h]) > 1)).map(h => E.HEADS[h].l);
  el.innerHTML = `<div class="view">${head('MIS report', `${esc(M.company)} · ${esc(M.months[b].long)} with year to date · choose the month with the “to” month above`)}
   ${gaps.length ? `<div class="notice warn"><b>${esc(M.months[b].long)} may not be fully booked:</b> no ${gaps.map(esc).join(', ').toLowerCase()} entries yet, though each of the last three months had them. Figures will move as entries are posted in Tally.</div>` : ''}<div class="panel tpanel"><div class="tbar"><h2 class="cap" style="margin:0">Monthly MIS</h2><span class="sp"></span>${xbtn()}</div><div id="mist"></div><div class="tfoot">Administrative & other expenses = rent, professional fees, software, administrative and other operating expenses. Click an amount for ledgers and vouchers.</div></div>
   <div class="grid g2"><div class="panel"><div class="hd"><h2>Revenue analysis <span class="mut">· by channel</span></h2></div><div id="misr"></div></div><div class="panel"><div class="hd"><h2>Expense analysis <span class="mut">· by head</span></h2></div><div id="mise"></div></div></div></div>`;
  U.stmt($('#mist'), { cols, rows, open: new Set() });
  const tbl = (rowsX, kind) => `<div class="tscroll"><table class="dt flat"><thead><tr><th class="l">${kind}</th><th>${esc(M.months[b].label)}</th><th>${b > 0 ? esc(M.months[b - 1].label) : 'Prev.'}</th><th>Change</th><th>YTD</th><th>${kind === 'Channel' ? 'Share' : '% of rev.'}</th></tr></thead><tbody>${rowsX.map((r, i) => `<tr class="go" data-i="${i}"><td class="nm">${esc(r.l)}</td><td>${U.inr(r.c)}</td><td>${U.inr(r.p)}</td><td>${U.delta(U.chg(r.c, r.p), kind === 'Channel' ? 'up' : 'down')}</td><td>${U.inr(r.y)}</td><td>${U.pct(r.s)}</td></tr>`).join('')}</tbody></table></div>`;
  const cC = E.byChannel(M, b, b), cP = b > 0 ? E.byChannel(M, b - 1, b - 1) : {}, cY = E.byChannel(M, f0, b); const yt = Object.values(cY).reduce((s, v) => s + v, 0);
  const rr = Object.keys(cY).map(c => ({ l: c, c: cC[c] || 0, p: cP[c] || 0, y: cY[c], s: yt ? cY[c] / yt * 100 : null })).sort((x, y) => y.y - x.y);
  $('#misr').innerHTML = tbl(rr, 'Channel'); $('#misr').querySelectorAll('tr[data-i]').forEach(t => t.onclick = () => P.channelDrill(rr[+t.dataset.i].l, f0, b));
  const er = ['purch', 'dexp', ...E.OPEX, 'dep', 'fin'].map(h => ({ h, l: E.HEADS[h].l, c: C[h], p: Pm ? Pm[h] : 0, y: Y[h], s: Y.rev ? Y[h] / Y.rev * 100 : null })).filter(r => Math.abs(r.y) > 0.5);
  $('#mise').innerHTML = tbl(er, 'Head'); $('#mise').querySelectorAll('tr[data-i]').forEach(t => t.onclick = () => U.drill(P.headDrill(er[+t.dataset.i].h, f0, b)));
  $('#xl').onclick = () => U.excel([{ name: 'MIS', aoa: U.stmtAoa(cols, rows) }, { name: 'Revenue by channel', aoa: [['Channel', 'Month', 'Prev. month', 'YTD'], ...rr.map(r => [r.l, Math.round(r.c), Math.round(r.p), Math.round(r.y)])] }, { name: 'Expenses by head', aoa: [['Head', 'Month', 'Prev. month', 'YTD'], ...er.map(r => [r.l, Math.round(r.c), Math.round(r.p), Math.round(r.y)])] }], 'MIS ' + M.months[b].label);
};

/* ---------- receivables / payables ---------- */
const KW = { ar: { t: 'Accounts Receivable', who: 'Customer', whos: 'customers', inv: 'Sales', cash: 'Receipts', note: 'Credit notes', tot: 'Total receivables', page: 'Customer-wise receivables' },
             ap: { t: 'Accounts Payable', who: 'Vendor', whos: 'vendors', inv: 'Purchases', cash: 'Payments', note: 'Debit notes', tot: 'Total payables', page: 'Vendor-wise payables' } };
const termsNote = (kind) => { const ag = E.ageing(A.M, kind, st.b); if (ag.src === 'none') return P.ageNeed(kind); if (ag.src === 'bills') return `<div class="notice good">Ageing from Tally bill-wise outstandings (${esc(A.M.ds.bills[kind].name)}) as at ${U.date(ag.asAt)}: bill dates and due dates as recorded in Tally. ${ag.unmatched ? `${ag.unmatched} party name(s) in that report are not ledgers in these books.` : ''} Bills total ${U.inr(ag.billTot)} against ledger balances of ${U.inr(ag.total)}.</div>`; return `<div class="notice warn"><b>Estimated ageing.</b> Due dates are invoice date + ${kind === 'ar' ? (A.M.cfg.arDays ?? 30) : (A.M.cfg.apDays ?? 30)} credit days (set per ${kind === 'ar' ? 'customer' : 'vendor'} in <a class="lnk" href="#/settings/terms">Settings › Credit terms</a>). The Tally Day Book export carries no bill references, so receipts and payments are matched to the oldest bills first${A.M.cfg.pool !== false ? ', and credits left in settlement-clearing or on-account ledgers settle the oldest bills of the same Tally group' : ''}. Import Tally bill-wise outstandings to replace this estimate. ${A.can('mapping') ? '<button class="btn sm" data-estoff="1">Stop estimating</button>' : ''}</div>`; };
P.ageNeed = (kind, short) => { const w = kind === 'ap' ? 'Payables' : kind === 'ar' ? 'Receivables' : 'Receivables and Payables'; return `<div class="notice warn age-need"><b>Ageing needs bill-wise data that these exports do not contain.</b> ${short ? '' : 'The Day Book export has no bill references or due dates, so the age of each open bill cannot be read from it, and this tool does not invent one. '}Export from TallyPrime: <b>Display More Reports › Statements of Accounts › Outstandings › ${w}</b> (Bills Receivable / Bills Payable, with Ref. No., Party\'s Name, Pending Amount and Due on) and import it with the other files. ${short ? '' : 'Balances on this page are exact. '}${A.can('mapping') ? '<button class="btn sm" data-eston="1">Show an estimate instead</button>' : ''}</div>`; };
document.addEventListener('click', e => { const on = e.target.closest('[data-eston]'), off = e.target.closest('[data-estoff]'); if (!on && !off) return; if (!A.can('mapping')) { U.toast('Your role cannot change the ageing setting'); return; } const c = A.cfg(); c.estAge = !!on; A.log('Ageing estimate', 'Receivables / payables', on ? 'off' : 'on', on ? 'on' : 'off'); A.saveCfg(); A.rebuild(true); A.route(); });
P.billsDrill = (i, kind) => {
  const M = A.M, b = st.b; const ag0 = E.ageing(M, kind, b); if (ag0.src === 'none') { if (i >= 0) U.drill(A.ledgerLevel(i, A.fyStart(b), b)); return; } const r = ag0.rows.find(x => x.i === i) || E.party(M, i, kind, b); const K = KW[kind];
  U.drill({ kind: 'html', title: r.name, sub: ag0.src === 'bills' ? `Bill-wise outstanding from Tally as at ${U.date(ag0.asAt)}` : `Estimated: outstanding bills as at ${U.date(M.months[b].to)} · ${r.days} credit days, oldest bills settled first`,
    stats: `<div class="dstats"><div><span>Balance</span><b class="${r.bal < 0 ? 'neg' : ''}">${U.cmp(r.bal)}</b></div><div><span>Overdue</span><b>${U.cmp(r.overdue)}</b></div><div><span>Above 90 days</span><b>${U.cmp(r.over90)}</b></div><div><span>Unadjusted ${kind === 'ar' ? 'receipts' : 'payments'}</span><b>${U.cmp(r.adv)}</b></div></div>`,
    html: () => `<div class="dtools"><button class="btn sm" id="stmt">Ledger statement</button><button class="btn sm" id="bx">${I.dl}Excel</button></div><table class="dt"><thead><tr><th class="l">Bill</th><th>Bill date</th><th>Due date</th><th>Amount</th><th>${kind === 'ar' ? 'Received' : 'Paid'}</th>${r.pooled ? '<th>From group clearing</th>' : ''}<th>Outstanding</th><th>Overdue days</th><th class="l">Ageing</th></tr></thead><tbody>${r.open.map((x, k) => `<tr class="go" data-b="${k}"><td class="l">${x.v >= 0 ? `<button class="vlink">${esc(x.ref)}</button>` : esc(x.ref)}</td><td>${U.date(x.d)}</td><td>${U.date(x.due)}</td><td>${U.inr(x.amt)}</td><td>${U.inr(x.paid)}</td>${r.pooled ? `<td>${U.inr(x.pooled || 0)}</td>` : ''}<td><b>${U.inr(x.out)}</b></td><td>${x.od > 0 ? x.od : '–'}</td><td class="l">${E.BUCKETS[x.bk]}</td></tr>`).join('') || '<tr><td class="empty" colspan="8">No open bills</td></tr>'}</tbody></table>
      ${r.bills.length > r.open.length ? `<p class="dfoot">${r.bills.length - r.open.length} earlier bill(s) are fully settled.</p>` : ''}`,
    bind: el => { el.querySelector('#stmt').onclick = () => { if (i >= 0) U.drill(A.ledgerLevel(i, A.fyStart(b), b), false); }; el.querySelector('#bx').onclick = () => U.excel([{ name: 'Open bills', aoa: [['Bill', 'Date', 'Due', 'Amount', 'Settled', 'Outstanding', 'Overdue days', 'Ageing'], ...r.open.map(x => [x.ref, x.d, x.due, x.amt, x.paid, x.out, Math.max(0, x.od), E.BUCKETS[x.bk]])] }], r.name);
      el.querySelectorAll('tr[data-b]').forEach(t => t.onclick = () => { const x = r.open[+t.dataset.b]; if (x.v >= 0) U.drill({ kind: 'voucher', v: x.v, title: x.ref, crumb: x.ref }, false); }); } });
};
P.parties = (el, kind) => {
  const M = A.M, { a, b } = st; const K = KW[kind]; const ag = E.ageing(M, kind, b);
  const ls = E.partiesOf(M, kind);
  const pgOn = !!(window.PG && PG.on(kind)); const go = (i, k) => pgOn ? (location.hash = PG.href(kind, k)) : P.billsDrill(i, kind);
  const rows0 = ls.map(l => { const mv = E.partyMove(M, l.i, kind, a, b); const pr = ag.rows.find(r => r.i === l.i); return { i: l.i, n: l.n, g: l.parent, ...mv, overdue: pr && ag.src !== 'none' ? pr.overdue : null }; }).filter(r => [r.open, r.inv, r.cash, r.note, r.adj, r.close].some(v => Math.abs(v) > 0.5));
  const rows = pgOn ? PG.groupRows(kind, rows0) : rows0; const agR = pgOn ? PG.agRows(kind, ag.rows) : ag.rows;
  const notDue = ag.buckets[0];
  const upcoming = kind === 'ap' ? ag.rows.reduce((s, r) => s + r.open.filter(x => x.od <= 0 && x.od > -15).reduce((t, x) => t + x.out, 0), 0) : null;
  const topO = agR.slice().sort((x, y) => y.bal - x.bal).slice(0, 10);
  const PS = P._ps = P._ps || {}; const S = PS[kind] = PS[kind] || { q: '', only: true, sort: 'close' };
  el.innerHTML = `<div class="view">${head(K.page, `${esc(M.company)} · movements for ${esc(A.periodLabel())} · balances as at ${U.date(M.months[b].to)}`)}
   <div class="tiles t5">${U.tile(K.tot, U.cmp(ag.total), `${agR.filter(r => r.bal > 0.5).length} ${K.whos} with a balance`)}${ag.src === 'none' ? U.tile('Current (not due)', '–', 'Needs bill-wise outstandings') : U.tile('Current (not due)', U.cmp(notDue), ag.total ? `${(notDue / ag.total * 100).toFixed(0)}%` : '')}${ag.src === 'none' ? U.tile('Overdue', '–', 'Needs bill-wise outstandings', { go: `#/${kind}/ageing` }) + U.tile('Above 90 days', '–', 'Needs bill-wise outstandings', { go: `#/${kind}/ageing` }) : U.tile(ag.src === 'est' ? 'Overdue (estimate)' : 'Overdue', U.cmp(ag.overdue), '', { tone: ag.overdue > 0 && kind === 'ar' ? 'bad' : '', go: `#/${kind}/ageing` }) + U.tile(ag.src === 'est' ? 'Above 90 days (estimate)' : 'Above 90 days', U.cmp(ag.over90), '', { tone: ag.over90 > 0 && kind === 'ar' ? 'bad' : '', go: `#/${kind}/ageing` })}${kind === 'ap' ? U.tile('Due in next 15 days', ag.src === 'none' ? '–' : U.cmp(upcoming), ag.src === 'none' ? 'Needs bill-wise outstandings' : 'Upcoming payments') : U.tile('Unadjusted receipts', U.cmp(ag.adv), 'Credit balances / advances')}</div>
   ${termsNote(kind)}${window.PG ? PG.hint(M, kind) : ''}
   <div class="grid g2 wide"><div class="panel"><div class="hd"><h2>Top 10 outstanding ${K.whos}</h2></div><div class="bd" id="top10"></div></div>
   <div class="panel"><div class="hd"><h2>Ageing${ag.src === 'est' ? ' <span class="mut">· estimate</span>' : ''}</h2><a class="lnk" href="#/${kind}/ageing">Open ${kind.toUpperCase()} ageing</a></div><div class="bd" id="agb"></div></div></div>
   <div class="panel tpanel"><div class="tbar"><label class="sch">${I.search}<input id="pq" placeholder="Search ${K.who.toLowerCase()}" value="${esc(S.q)}"></label>${window.PG ? PG.toggle(kind) : ''}<label class="chk"><input type="checkbox" id="only"${S.only ? ' checked' : ''}>Only with a closing balance</label><span class="sp"></span><span class="hint" id="pcnt"></span>${xbtn()}</div><div class="tscroll" id="ptab"></div></div></div>`;
  $('#top10').innerHTML = U.hbars(topO.map(r => ({ l: r.name, v: r.bal, sub: r.overdue > 0.5 ? `${U.cmp(r.overdue)} overdue` : '' })));
  $('#top10').querySelectorAll('.bl').forEach(x => x.onclick = () => go(topO[+x.dataset.i].i, topO[+x.dataset.i].name));
  $('#agb').innerHTML = ag.src === 'none' ? '<p class="hint" style="margin:0">No bill-wise data: see the note above.</p>' : U.hbars(E.BUCKETS.map((l, k) => ({ l: k ? l + ' days past due' : 'Not due', v: ag.buckets[k], c: k === 0 ? 'var(--good)' : k >= 4 ? 'var(--bad)' : 'var(--warn)' })));
  const draw = () => {
    const q = S.q.toLowerCase(); let rs = rows.filter(r => (!q || r.n.toLowerCase().includes(q)) && (!S.only || Math.abs(r.close) > 0.5));
    rs.sort((x, y) => S.sort === 'name' ? x.n.localeCompare(y.n) : (y[S.sort] || 0) - (x[S.sort] || 0));
    const t = k => rs.reduce((s, r) => s + r[k], 0);
    const th = (k, l) => `<th class="${k === 'name' ? 'l' : ''}"><button class="lnk sortb${S.sort === k ? ' on' : ''}" data-s="${k}">${l}</button></th>`;
    $('#pcnt').textContent = `${rs.length} ${K.whos}`;
    $('#ptab').innerHTML = `<table class="dt flat"><thead><tr>${th('name', K.who)}${th('open', 'Opening')}${th('inv', K.inv)}${th('cash', K.cash)}${th('note', K.note)}${th('adj', 'Adjustments')}${th('close', 'Closing')}${ag.src === 'none' ? '' : th('overdue', ag.src === 'est' ? 'Overdue (est.)' : 'Overdue')}</tr></thead><tbody>${rs.slice(0, 400).map(r => `<tr class="go" data-i="${r.i}" data-k="${esc(r.n)}"><td class="nm">${esc(r.n)}<small class="mut">${esc(r.g || '')}</small></td><td>${U.inr(r.open)}</td><td>${U.inr(r.inv)}</td><td>${U.inr(r.cash)}</td><td>${U.inr(r.note)}</td><td>${U.inr(r.adj)}</td><td><b>${U.inr(r.close)}</b></td>${ag.src === 'none' ? '' : `<td class="${r.overdue > 0.5 ? 'neg' : ''}">${U.inr(r.overdue)}</td>`}</tr>`).join('') || '<tr><td class="empty" colspan="8">No match</td></tr>'}</tbody>
     <tfoot><tr><td>Total${rs.length > 400 ? ` (first 400 of ${rs.length} shown)` : ''}</td><td>${U.inr(t('open'))}</td><td>${U.inr(t('inv'))}</td><td>${U.inr(t('cash'))}</td><td>${U.inr(t('note'))}</td><td>${U.inr(t('adj'))}</td><td>${U.inr(t('close'))}</td>${ag.src === 'none' ? '' : `<td>${U.inr(t('overdue'))}</td>`}</tr></tfoot></table>`;
    $('#ptab').querySelectorAll('tr[data-i]').forEach(x => x.onclick = () => go(+x.dataset.i, x.dataset.k));
    $('#ptab').querySelectorAll('.sortb').forEach(x => x.onclick = () => { S.sort = x.dataset.s; draw(); });
  };
  draw(); if (window.PG) PG.bindToggle(el, kind);
  $('#pq').oninput = e => { S.q = e.target.value; draw(); }; $('#only').onchange = e => { S.only = e.target.checked; draw(); };
  $('#xl').onclick = () => U.excel([{ name: K.page, aoa: [[K.who, 'Group', 'Opening', K.inv, K.cash, K.note, 'Adjustments', 'Closing', 'Overdue'], ...rows.map(r => [r.n, r.g || '', Math.round(r.open), Math.round(r.inv), Math.round(r.cash), Math.round(r.note), Math.round(r.adj), Math.round(r.close), Math.round(r.overdue)])] }], K.page);
};
P.ageing = (el, kind) => {
  const M = A.M, b = st.b; const K = KW[kind]; const ag = E.ageing(M, kind, b);
  if (ag.src === 'none') { el.innerHTML = `<div class="view">${head(`${kind.toUpperCase()} ageing`, `${esc(M.company)} · as at ${U.date(M.months[b].to)}`)}${P.ageNeed(kind)}<div class="panel"><div class="hd"><h2>Balances as at ${U.date(M.months[b].to)} <span class="mut">· exact, from the books</span></h2><a class="lnk" href="#/${kind}">Open ${esc(K.page.toLowerCase())}</a></div><div class="bd" id="nb"></div></div></div>`; const top = ag.rows.slice().sort((x, y) => y.bal - x.bal).slice(0, 15); $('#nb').innerHTML = U.hbars(top.map(r => ({ l: r.name, v: r.bal }))); $('#nb').querySelectorAll('.bl').forEach(x => x.onclick = () => U.drill(A.ledgerLevel(top[+x.dataset.i].i, A.fyStart(b), b))); return; }
  const S = (P._ag = P._ag || {})[kind] = (P._ag[kind] || { q: '', sort: 'bal' }); const pgOn = !!(window.PG && PG.on(kind)); const agR = pgOn ? PG.agRows(kind, ag.rows) : ag.rows;
  el.innerHTML = `<div class="view">${head(`${kind.toUpperCase()} ageing${ag.src === 'est' ? ' (estimate)' : ''}`, `${esc(M.company)} · as at ${U.date(ag.src === 'bills' ? ag.asAt : M.months[b].to)} · by days past due date`)}
   <div class="tiles t5">${E.BUCKETS.map((l, k) => U.tile(k ? `${l} days` : 'Not due', U.cmp(ag.buckets[k]), ag.total ? `${(ag.buckets[k] / Math.max(1, ag.buckets.reduce((s, v) => s + v, 0)) * 100).toFixed(0)}% of open bills` : '', { tone: k >= 4 && ag.buckets[k] > 0.5 && kind === 'ar' ? 'bad' : '' })).join('')}</div>
   ${termsNote(kind)}
   <div class="panel"><div class="hd"><h2>Open bills by age</h2></div><div class="bd"><div id="agc"></div></div></div>
   <div class="panel tpanel"><div class="tbar"><label class="sch">${I.search}<input id="aq" placeholder="Search ${K.who.toLowerCase()}" value="${esc(S.q)}"></label>${window.PG ? PG.toggle(kind) : ''}<span class="sp"></span>${xbtn()}</div><div class="tscroll" id="agt"></div></div></div>`;
  U.chart($('#agc'), { cats: E.BUCKETS.map((l, k) => k ? l + ' days' : 'Not due'), series: [{ name: 'Outstanding', type: 'bar', values: ag.buckets, color: (v, i) => i === 0 ? 'var(--good)' : i >= 4 ? 'var(--bad)' : 'var(--c2)' }], h: 200, bw: 48 });
  const draw = () => {
    const q = S.q.toLowerCase(); const rs = agR.filter(r => !q || r.name.toLowerCase().includes(q)).sort((x, y) => S.sort === 'name' ? x.name.localeCompare(y.name) : S.sort === 'bal' ? y.bal - x.bal : y.buckets[+S.sort] - x.buckets[+S.sort]);
    const th = (k, l) => `<th class="${k === 'name' ? 'l' : ''}"><button class="lnk sortb${String(S.sort) === String(k) ? ' on' : ''}" data-s="${k}">${l}</button></th>`;
    $('#agt').innerHTML = `<table class="dt flat"><thead><tr>${th('name', K.who)}${th('bal', 'Balance')}${E.BUCKETS.map((l, k) => th(k, k ? l : 'Not due')).join('')}<th>Unadjusted</th></tr></thead><tbody>${rs.slice(0, 400).map(r => `<tr class="go" data-i="${r.i}" data-k="${esc(r.name)}"><td class="nm">${esc(r.name)}${r.grp ? `<small class="mut">${r.kids.length} ledgers consolidated</small>` : ''}</td><td><b>${U.inr(r.bal)}</b></td>${r.buckets.map((v, k) => `<td class="${k >= 4 && v > 0.5 ? 'neg' : ''}">${U.inr(v)}</td>`).join('')}<td>${U.inr(r.adv ? -r.adv : 0)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total open bills</td><td>${U.inr(ag.total)}</td>${ag.buckets.map(v => `<td>${U.inr(v)}</td>`).join('')}<td>${U.inr(-ag.adv)}</td></tr></tfoot></table>`;
    $('#agt').querySelectorAll('tr[data-i]').forEach(x => x.onclick = () => pgOn ? (location.hash = PG.href(kind, x.dataset.k)) : P.billsDrill(+x.dataset.i, kind));
    $('#agt').querySelectorAll('.sortb').forEach(x => x.onclick = () => { S.sort = x.dataset.s; draw(); });
  };
  draw(); if (window.PG) PG.bindToggle(el, kind); $('#aq').oninput = e => { S.q = e.target.value; draw(); };
  $('#xl').onclick = () => U.excel([{ name: `${kind.toUpperCase()} ageing`, aoa: [[K.who, 'Balance', ...E.BUCKETS, 'Unadjusted'], ...agR.map(r => [r.name, Math.round(r.bal), ...r.buckets.map(Math.round), Math.round(-r.adv)])] }], `${kind.toUpperCase()} ageing ${M.months[b].label}`);
};

/* ---------- later phases ---------- */
P.soon = (el, k) => {
  const T = { close: ['Month-End Close', 'Phase 3', 'Closing checklist by category (bank and cash, sales, purchases, statutory, payroll, final review) with owner, due date, status, remarks and attachments; a closing dashboard and month-wise history. Tasks are only marked done automatically where the books prove it.'] }[k];
  el.innerHTML = `<div class="view">${head(T[0], '')}<div class="panel"><div class="bd" style="padding:22px 24px"><span class="pill p-acc">${T[1]}</span><p style="max-width:70ch;margin:12px 0 0">${esc(T[2])}</p><p class="hint" style="margin-top:12px">It is built on the same checked data as the dashboard and statements, so it will ship once phases 1 and 2 are signed off.</p></div></div></div>`;
};

/* ---------- settings ---------- */
const STABS = [['data', 'Data & sync'], ['companies', 'Clients & companies'], ['mapping', 'Ledger mapping'], ['channels', 'Channel mapping'], ['vouchers', 'Voucher types'], ['terms', 'Credit terms'], ['groups', 'Customer & vendor groups'], ['banks', 'Bank accounts'], ['users', 'Users & roles']];
P.settings = (el, tab) => {
  el.innerHTML = `<div class="view">${head('Settings', A.co ? esc(A.co.name) : A.cos.length ? 'No company selected' : 'Add a company to begin')}<nav class="tabs">${STABS.map(([k, l]) => `<a href="#/settings/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="setb"></div></div>`;
  const b = $('#setb');
  if (!A.M && !['data', 'companies', 'users'].includes(tab)) { b.innerHTML = '<div class="notice">Import this company\'s Tally reports first (Data & sync).</div>'; return; }
  ({ data: P.setData, companies: P.setCompanies, mapping: P.setMapping, channels: P.setChannels, vouchers: P.setVouchers, terms: P.setTerms, groups: P.setGroups, banks: P.setBanks, users: P.setUsers }[tab] || P.setData)(b);
};
const changed = (msg) => { A.saveCfg(); A.rebuild(true); U.toast(msg || 'Saved. Reports now use this mapping.'); };
P.setData = el => {
  const M = A.M; const co = A.co;
  el.innerHTML = `
  <div id="lvbox"></div>
  <div class="panel"${co && co.live && co.live.on ? ' hidden' : ''}><div class="hd"><h2>Import Tally reports from files${co && !co.ds ? ' <span class="mut">· into ' + esc(co.name) + '</span>' : ''}</h2></div><div class="bd">
   <label class="upl" id="drop"><input type="file" id="files" multiple accept=".xls,.xlsx"><b>${I.up} Choose or drop Tally Excel exports</b><span>${A.team ? 'The figures are saved on the office computer for everyone with access to this company.' : 'All files stay in this browser. Nothing is uploaded.'}</span></label>
   <table class="dt flat need"><thead><tr><th class="l">Report from TallyPrime</th><th class="l">Needed for</th><th class="l">How to export</th><th class="l"></th></tr></thead><tbody>
    <tr><td class="l"><b>Day Book</b> <span class="pill p-bad">Required</span></td><td class="l nr">Every voucher and ledger line</td><td class="l nr">Display More Reports › Day Book › Alt+F2 the full period › F12 / Alt+F5 detailed › Export › Excel</td><td></td></tr>
    <tr><td class="l"><b>Trial Balance</b>, monthly columns <span class="pill p-bad">Required</span></td><td class="l nr">Opening balances, Tally check of every month</td><td class="l nr">Trial Balance › Alt+F5 detailed › Alt+C new column per month › Export › Excel. Show all ledgers (no collapsed groups) for ledger-level openings.</td><td></td></tr>
    <tr><td class="l"><b>Ledger / group master</b> <span class="pill p-acc">Recommended</span></td><td class="l nr">Exact group tree</td><td class="l nr">List of Accounts › Export, or a sheet with Ledger Name + Group Path</td><td></td></tr>
    <tr><td class="l"><b>Balance Sheet</b>, monthly <span class="pill p-acc">Recommended</span></td><td class="l nr">Closing stock, balance-sheet check</td><td class="l nr">Balance Sheet › Alt+C monthly columns › Export</td><td></td></tr>
    <tr><td class="l"><b>Profit & Loss</b>, monthly</td><td class="l nr">Net-profit check</td><td class="l nr">Profit & Loss A/c › Alt+C monthly columns › Export</td><td></td></tr>
    <tr><td class="l"><b>Bills Receivable / Bills Payable</b> <span class="pill p-acc">For ageing</span></td><td class="l nr">Real receivable and payable ageing by bill and due date</td><td class="l nr">Display More Reports › Statements of Accounts › Outstandings › Receivables (and Payables) › Export, with Ref. No., Party's Name, Pending Amount and Due on</td><td></td></tr>
    <tr><td class="l"><b>MIS grouping sheet</b> <span class="pill p-acc">For brand MIS</span></td><td class="l nr">Your MIS heads for groups and ledgers</td><td class="l nr">Excel with Particulars | General MIS Head | Channelwise MIS Head</td><td></td></tr>
   </tbody></table><div id="impres"></div></div></div>
  ${M ? (co.ds.live ? '' : P.importStatus(co)) + P.coverage(M) : ''}
  ${M ? `<div class="panel"><div class="hd"><h2>Reconciliation with Tally <span class="mut">· ${esc(M.company)}</span></h2></div><div class="bd"><div class="checks">${A.checks().map(c => `<div class="ck ${c.ok ? 'good' : c.warn ? 'warn' : 'bad'}"><span class="k">${c.ok ? 'Pass' : c.warn ? 'Note' : 'Check'}</span><b>${esc(c.l)}</b><p>${esc(c.d)}</p></div>`).join('')}</div>
    ${(co.ds.collapsed || []).length ? `<p class="hint" style="margin-top:12px">Groups the Trial Balance showed as one line (opening carried in total): ${co.ds.collapsed.map(c => esc(c.g)).join(', ')}.</p>` : ''}</div></div>
  <div class="panel"><div class="hd"><h2>Sync history</h2></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">When</th><th class="l">Type</th><th class="l">Files</th><th>Months</th><th>Vouchers</th><th class="l">Status</th></tr></thead><tbody>${(co.syncs || []).slice().reverse().map(s => `<tr><td class="l">${new Date(s.at).toLocaleString('en-IN')}</td><td class="l">${esc(s.kind)}</td><td class="l nr" style="white-space:normal">${esc((s.files || []).join(', '))}</td><td>${s.months || ''}</td><td>${U.num(s.vouchers || 0)}</td><td class="l">${s.ok ? '<span class="pill p-good">Done</span>' : '<span class="pill p-bad">Failed</span>'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  const inp = $('#files'), drop = $('#drop');
  const go = async (list) => {
    const files = [...list]; if (!files.length) return;
    $('#impres').innerHTML = `<div class="notice">Reading ${files.length} file(s)…</div>`;
    await new Promise(r => setTimeout(r, 30));
    try {
      const bufs = await Promise.all(files.map(async f => ({ name: f.name, buf: new Uint8Array(await f.arrayBuffer()) })));
      const { ds, report } = T.build(bufs);
      const lst = `<ul class="flist">${report.files.map(f => `<li><b>${esc(f.name)}</b> · ${esc(P.KIND[f.kind] || f.kind)}</li>`).join('')}</ul>`;
      if (!ds) { $('#impres').innerHTML = `<div class="notice bad"><b>Not imported.</b> ${report.errors.map(esc).join(' ')}</div>${lst}`; return; }
      await A.addCompany(ds, report); location.hash = '#/settings/data'; A.route();
      $('#impres').innerHTML = `<div class="notice good"><b>${esc(ds.company)}</b> imported: ${U.num(ds.vouchers.length)} vouchers, ${ds.months.length} months (${esc(ds.months[0].key)} to ${esc(ds.months[ds.months.length - 1].key)}).</div>${report.warnings.map(w => `<div class="notice warn">${esc(w)}</div>`).join('')}${lst}`;
    } catch (e) { console.error(e); $('#impres').innerHTML = `<div class="notice bad">Could not read these files: ${esc(e.message)}</div>`; }
  };
  inp.onchange = () => go(inp.files);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); go(e.dataTransfer.files); };
  if (A.M && A.co.report && A.co.report.warnings && A.co.report.warnings.length && !$('#impres').innerHTML) $('#impres').innerHTML = A.co.report.warnings.map(w => `<div class="notice warn">${esc(w)}</div>`).join('');
};
P.KIND = { daybook: 'Day Book', tb: 'Trial Balance', coa: 'List of Ledgers', pl: 'Profit & Loss', bs: 'Balance Sheet', live: 'Live from TallyPrime', master: 'Ledger / group master', mismap: 'MIS grouping sheet', billsar: 'Bills Receivable (outstandings)', billsap: 'Bills Payable (outstandings)', unknown: 'Not recognised' };
P.importStatus = co => {
  const rep = co.report || {}; const files = co.ds.files || [];
  return `<div class="panel"><div class="hd"><h2>Import status <span class="mut">· ${esc(new Date(co.importedAt || co.ds.importedAt).toLocaleString('en-IN'))}</span></h2></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">File</th><th class="l">Sheet</th><th class="l">Read as</th><th>Rows</th><th>Records used</th><th>Duplicates skipped</th><th>Rows not read</th></tr></thead><tbody>
  ${files.map(f => `<tr><td class="l nr" style="white-space:normal"><b>${esc(f.name)}</b></td><td class="l nr">${esc(f.sheet || '')}</td><td class="l">${f.kind === 'unknown' ? '<span class="pill p-bad">Not recognised</span>' : esc(P.KIND[f.kind] || f.kind)}</td><td>${U.num(f.rows || 0)}</td><td>${f.records != null ? U.num(f.records) : '–'}</td><td>${f.dup ? U.num(f.dup) : '–'}</td><td>${f.failed ? `<span class="neg">${U.num(f.failed)}</span>` : '–'}</td></tr>`).join('')}
  </tbody></table></div>${(rep.failed || []).length ? `<div class="bd"><div class="cap">Rows not read</div><table class="dt flat"><thead><tr><th class="l">File</th><th>Row</th><th class="l">Reason</th><th class="l">Text</th></tr></thead><tbody>${rep.failed.slice(0, 50).map(x => `<tr><td class="l">${esc(x.file)}</td><td>${x.row}</td><td class="l">${esc(x.reason)}</td><td class="l">${esc(x.text)}</td></tr>`).join('')}</tbody></table></div>` : ''}${(rep.dupList || []).length ? `<div class="bd"><div class="cap">Duplicates skipped (first 50)</div><table class="dt flat"><thead><tr><th class="l">Voucher</th><th class="l">Date</th><th class="l">File / row</th><th class="l">Already in</th></tr></thead><tbody>${rep.dupList.map(x => `<tr><td class="l">${esc(x.t)} ${esc(x.n)}</td><td class="l">${U.date(x.d)}</td><td class="l">${esc(x.file)} row ${x.row}</td><td class="l">${esc(x.first)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="tfoot">Original files are only read, never changed. To refresh, drop the updated exports above: the company is rebuilt and your mapping, templates and history are kept. A voucher that appears in two Day Book files (same type, number, date and lines) is counted once; identical vouchers inside one file are kept, as Tally has them.</div></div>`;
};
P.coverage = M => {
  const c = M.ds.coverage || {}; const ds = M.ds;
  const last = M.months[M.NM - 1]; const thin = ['purch', 'dexp'].some(h => Math.abs(E.pl(M, M.NM - 1, M.NM - 1)[h]) < 1 && M.NM > 3);
  const rows = [
    ['Vouchers and ledger lines', true, 'Every report and drill-down', ''],
    ['Opening balances by ledger', !c.collapsed, c.collapsed ? `${c.collapsed} group(s) were collapsed in the Trial Balance; their opening is held on one “opening not itemised” line per group, so ledger statements of those parties start from zero.` : 'Complete', c.collapsed ? 'Trial Balance with every ledger shown (F12: show all ledgers / expand all groups)' : ''],
    ['Exact group tree', !!c.master, c.master ? 'From the ledger / group master' : 'Rebuilt from the Trial Balance', c.master ? '' : 'List of Accounts or a ledger master (Ledger Name + Group Path)'],
    ['Monthly closing stock', !!c.stockMoves, c.stock ? (c.stockMoves ? (ds.live ? 'From Tally' : 'From the Balance Sheet export') : `Tally holds the same stock value (${U.cmp(M.stockOpenAt(0))}) every month, so COGS has no inventory change and margins swing with purchases.`) : 'Not supplied', c.stockMoves ? '' : 'Post monthly closing stock in Tally, or export Stock Summary month by month'],
    ['Bill-wise references and due dates', !!(c.billsAr && c.billsAp), c.billsAr || c.billsAp ? `Imported for ${[c.billsAr && 'receivables', c.billsAp && 'payables'].filter(Boolean).join(' and ')}` : (ds.live ? 'Bill-by-bill is off in Tally for most parties: ageing is not shown unless you opt into an estimate' : 'Not in the Day Book export: ageing is not shown unless you opt into an estimate'), c.billsAr && c.billsAp ? '' : ds.live ? 'Turn on “Maintain balances bill-by-bill” in the party ledgers' : 'Outstandings › Receivables and Payables (Bills Receivable / Bills Payable)'],
    ['Narrations', !!c.narration, c.narration ? 'Included' : 'Not in the export: vouchers show type, number, date and ledgers only', c.narration ? '' : 'Day Book with Show Narration = Yes (F12)'],
    ['Cost centres', !!c.costCentres, c.costCentres ? 'Included' : 'Not in the export: no cost-centre or brand split inside the company', c.costCentres ? '' : 'Cost Centre Break-up, if cost centres are used in Tally'],
    ['MRP value and channel margin', false, 'Not recorded in Tally: an MRP line in an MIS is an entered value or comes from a file', 'Keep it in the company\'s data folder, or enter it monthly under Configure MIS › Entered values'],
    ['Cost of goods by channel', false, 'Not recorded in Tally: Channel P&L shows contribution before COGS, or an allocation you switch on', 'Item-wise sales and stock by channel (Stock Summary / Sales Register by item)'],
    ['Latest month complete', !thin, thin ? `${last.long} has no purchases or direct expenses yet: treat it as provisional` : 'Looks complete', thin ? 'Re-export after the month is closed in Tally' : ''],
    ['Duplicate or unreadable rows', !(c.dup || c.failed), c.dup || c.failed ? `${c.dup || 0} duplicate voucher(s) skipped, ${c.failed || 0} row(s) not read` : 'None', '']
  ];
  return `<div class="panel"><div class="hd"><h2>${ds.live ? 'What the live books cover' : 'What these exports cover'}</h2></div><div class="tscroll"><table class="dt flat cov"><thead><tr><th class="l">Data</th><th class="l">Status</th><th class="l">Effect on reports</th><th class="l">Tally export that fills the gap</th></tr></thead><tbody>${rows.map(([l, ok, d, need]) => `<tr><td class="l"><b>${esc(l)}</b></td><td class="l">${ok ? '<span class="pill p-good">Available</span>' : '<span class="pill p-bad">Missing</span>'}</td><td class="l">${esc(d)}</td><td class="l">${esc(need)}</td></tr>`).join('')}</tbody></table></div></div>`;
};
P.setCompanies = el => P.companyTable(el);
const headOpts = (st, cur) => { const hs = Object.entries(E.HEADS).filter(([k, h]) => h.st === st || k === 'unm'); return hs.map(([k, h]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(h.l)}</option>`).join(''); };
P.setMapping = el => {
  const M = A.M, { a, b } = st; const S = P._mp = P._mp || { q: '', f: 'pl', lim: 200 };
  const stOf = l => l.prim && ['Sales Accounts', 'Direct Incomes', 'Indirect Incomes', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses'].includes(l.prim) ? 'pl' : 'bs';
  el.innerHTML = `<div class="help">Each ledger rolls up to one statement head. Defaults follow the Tally group (for example Sundry Debtors → Trade Receivables) and, for indirect expenses, the ledger and group names. Change a ledger here or a whole group below; changes apply at once and stay with this company.</div>
   <div class="panel tpanel"><div class="tbar">${U.seg('mf', [['pl', 'Profit & Loss ledgers'], ['bs', 'Balance sheet ledgers'], ['rev', 'Needs review']], S.f)}<label class="sch">${I.search}<input id="mq" placeholder="Search ledger or group" value="${esc(S.q)}"></label><span class="sp"></span><span class="hint" id="mc"></span></div><div class="tscroll" id="mt"></div></div>
   <div class="panel tpanel"><div class="tbar"><h2 class="cap" style="margin:0">Group mapping</h2><span class="sp"></span><span class="hint">Applies to every ledger under the group unless the ledger is mapped itself</span></div><div class="tscroll" id="gt"></div></div>`;
  const draw = () => {
    const q = S.q.toLowerCase();
    let ls = M.L.filter(l => !l.n.endsWith('(opening not itemised in TB)') || true).filter(l => S.f === 'rev' ? (l.head === 'unm' || l.head === 'oexp' || l.head === 'oca' || l.head === 'ocl') && (M.byL[l.i].length || M.open[l.i]) : stOf(l) === S.f);
    if (q) ls = ls.filter(l => (l.n + ' ' + l.path.join(' ')).toLowerCase().includes(q));
    const amt = l => stOf(l) === 'pl' ? E.sumL(M, l.i, a, b) : E.bal(M, l.i, b);
    ls.sort((x, y) => Math.abs(amt(y)) - Math.abs(amt(x)));
    $('#mc').textContent = `${ls.length} ledgers`;
    $('#mt').innerHTML = `<table class="dt flat"><thead><tr><th class="l">Ledger</th><th class="l">Tally group path</th><th class="l">Statement head</th><th class="l">Set by</th><th>${stOf(ls[0] || {}) === 'pl' ? esc(A.periodLabel()) : 'Balance ' + esc(M.months[b].label)}</th></tr></thead><tbody>${ls.slice(0, S.lim).map(l => `<tr><td class="nm">${esc(l.n)}</td><td class="l nr" style="white-space:normal">${esc(l.path.slice().reverse().join(' › ') || '–')}</td><td class="l"><select class="sm hs" data-n="${esc(l.n)}" aria-label="Head for ${esc(l.n)}">${headOpts(stOf(l), l.head)}</select></td><td class="l nr">${l.how === 'ledger' ? '<span class="pill p-acc">You</span>' : l.how === 'group' ? 'Group' : 'Default'}</td><td>${U.inr(amt(l))}</td></tr>`).join('')}</tbody></table>${ls.length > S.lim ? `<div class="more">Showing ${S.lim} of ${ls.length} <button class="btn sm" id="mm">Show more</button></div>` : ''}`;
    $('#mt').querySelectorAll('.hs').forEach(s => s.onchange = () => { const c = A.cfg(); c.head = c.head || {}; const lw = M.L[M.LI[s.dataset.n]]; A.log('Ledger → statement head', s.dataset.n, lw ? E.HEADS[lw.head].l : '', E.HEADS[s.value].l); c.head[s.dataset.n] = s.value; changed(); draw(); });
    const mm = $('#mm'); if (mm) mm.onclick = () => { S.lim += 300; draw(); };
    const gs = Object.keys(M.ds.groups).filter(g => M.L.some(l => l.path.includes(g) && stOf(l) === (S.f === 'bs' ? 'bs' : 'pl')));
    const cfg = A.cfg(); const gh = cfg.ghead || {};
    $('#gt').innerHTML = `<table class="dt flat"><thead><tr><th class="l">Group</th><th class="l">Path</th><th class="l">Map every ledger under it to</th></tr></thead><tbody>${gs.map(g => `<tr><td class="nm">${esc(g)}</td><td class="l nr">${esc(M.pathOf(g).slice(1).reverse().join(' › ') || 'Primary')}</td><td class="l"><select class="sm gs" data-g="${esc(g)}"><option value="">Default rules</option>${headOpts(S.f === 'bs' ? 'bs' : 'pl', gh[g]).replace(/ selected/g, '')}</select></td></tr>`).join('')}</tbody></table>`;
    $('#gt').querySelectorAll('.gs').forEach(s => { if (gh[s.dataset.g]) s.value = gh[s.dataset.g]; s.onchange = () => { const c = A.cfg(); c.ghead = c.ghead || {}; A.log('Group → statement head', s.dataset.g, c.ghead[s.dataset.g] ? E.HEADS[c.ghead[s.dataset.g]].l : 'default rules', s.value ? E.HEADS[s.value].l : 'default rules'); if (s.value) c.ghead[s.dataset.g] = s.value; else delete c.ghead[s.dataset.g]; changed(); A.route(); }; });
  };
  draw();
  U.bindSeg(el, 'mf', v => { S.f = v; S.lim = 200; P.setMapping(el); });
  $('#mq').oninput = e => { S.q = e.target.value; S.lim = 200; draw(); };
};
P.setChannels = el => {
  const M = A.M, { a, b } = st; const ls = M.L.filter(l => ['sales', 'disc', 'ret'].includes(l.head));
  const CH = [...new Set([...(A.cfg().channels || []), ...E.CHANNELS, ...M.L.map(l => l.chan).filter(Boolean)])];
  el.innerHTML = `<div class="help">Each sales ledger belongs to one channel; channel charts and the revenue-by-channel report follow this list. A channel can be anything this company sells by: a branch, a region, a service line, a product line.</div><div class="panel"><div class="bd"><form class="ctrls" id="chf"><input class="cli" id="chn" placeholder="New channel, e.g. North branch" aria-label="New channel" maxlength="60"><button class="btn sm">Add channel</button>${(A.cfg().channels || []).map(c => `<span class="pill p-acc">${esc(c)}</span>`).join('')}</form></div></div><div class="panel tpanel"><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Sales ledger</th><th class="l">Group</th><th class="l">Channel</th><th>${esc(A.periodLabel())}</th></tr></thead><tbody>${ls.sort((x, y) => E.sumL(M, x.i, a, b) - E.sumL(M, y.i, a, b)).map(l => `<tr><td class="nm">${esc(l.n)}</td><td class="l nr">${esc(l.parent || '')}</td><td class="l"><select class="sm cs" data-n="${esc(l.n)}">${CH.map(c => `<option${c === l.chan ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></td><td>${U.inr(-E.sumL(M, l.i, a, b))}</td></tr>`).join('')}</tbody></table></div></div>`;
  el.querySelectorAll('.cs').forEach(s => s.onchange = () => { const c = A.cfg(); c.chan = c.chan || {}; A.log('Sales ledger → channel', s.dataset.n, (M.L[M.LI[s.dataset.n]] || {}).chan, s.value); c.chan[s.dataset.n] = s.value; changed('Channel saved'); });
  $('#chf').onsubmit = e => { e.preventDefault(); const v = $('#chn').value.trim(); if (!v) return; if (!A.can('mapping')) { U.toast('Your role cannot change mapping'); return; } const c = A.cfg(); if (CH.some(x => x.toLowerCase() === v.toLowerCase())) { U.toast('This channel is already in the list'); return; } (c.channels = c.channels || []).push(v); A.log('Channel added', v, '', ''); A.saveCfg(); P.setChannels(el); U.toast('Channel added'); };
  const xs = M.L.filter(l => BM.isPL(l) && !['sales', 'disc', 'ret', ...BM.NOCHAN].includes(l.head) && (M.byL[l.i].length)).sort((x, y) => E.sumL(M, y.i, a, b) - E.sumL(M, x.i, a, b));
  el.insertAdjacentHTML('beforeend', `<div class="help" style="margin-top:18px">Expense ledgers go to a channel's P&L when they belong to one platform (fees, margins, ads). Leave “Shared” for costs that serve every channel.</div><div class="panel tpanel"><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Expense ledger</th><th class="l">Group</th><th class="l">Channel</th><th>${esc(A.periodLabel())}</th></tr></thead><tbody>${xs.map(l => { const cur = BM.chanOf(M, l) || ''; return `<tr><td class="nm">${esc(l.n)}</td><td class="l nr">${esc(l.parent || '')}</td><td class="l"><select class="sm xs" data-n="${esc(l.n)}"><option value="">Shared (no channel)</option>${CH.filter(c => c !== 'Other').map(c => `<option${c === cur ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></td><td>${U.inr(E.sumL(M, l.i, a, b))}</td></tr>`; }).join('')}</tbody></table></div></div>`);
  el.querySelectorAll('.xs').forEach(s => s.onchange = () => { const c = A.cfg(); c.xchan = c.xchan || {}; A.log('Expense ledger → channel', s.dataset.n, BM.chanOf(M, M.L[M.LI[s.dataset.n]]) || 'shared', s.value || 'shared'); c.xchan[s.dataset.n] = s.value; changed('Channel saved'); });
};
P.setVouchers = el => {
  const M = A.M; const ty = {}; M.V.forEach(v => { (ty[v.t] = ty[v.t] || { n: 0, bt: v.bt }).n++; });
  el.innerHTML = `<div class="help">Tally voucher types are grouped into classes. The class decides, for example, what counts as a credit note in the revenue bridge or as a receipt in customer statements.</div><div class="panel tpanel"><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Tally voucher type</th><th>Vouchers</th><th class="l">Class</th></tr></thead><tbody>${Object.entries(ty).sort((x, y) => y[1].n - x[1].n).map(([t, o]) => `<tr><td class="nm">${esc(t)}</td><td>${U.num(o.n)}</td><td class="l"><select class="sm vs" data-t="${esc(t)}">${Object.entries(E.BT).map(([k, l]) => `<option value="${k}"${k === o.bt ? ' selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div></div>`;
  el.querySelectorAll('.vs').forEach(s => s.onchange = () => { const c = A.cfg(); c.vt = c.vt || {}; A.log('Voucher type → class', s.dataset.t, E.BT[ty[s.dataset.t].bt], E.BT[s.value]); c.vt[s.dataset.t] = s.value; changed('Voucher class saved'); });
};
P.setTerms = el => {
  const M = A.M, c = A.cfg(); const S = P._tm = P._tm || { q: '' };
  el.innerHTML = `<div class="panel"><div class="hd"><h2>Default credit days</h2></div><div class="bd"><div class="ctrls"><label class="chk">Customers <input type="number" min="0" id="ard" value="${c.arDays ?? 30}" class="num"> days</label><label class="chk">Vendors <input type="number" min="0" id="apd" value="${c.apDays ?? 30}" class="num"> days</label></div>
   <label class="chk" style="margin-top:10px"><input type="checkbox" id="est"${c.estAge ? ' checked' : ''}>Estimate ageing when Tally bill-wise outstandings are not imported (oldest bills settled first, due date = bill date + credit days)</label>
   <label class="chk" style="margin-top:10px"><input type="checkbox" id="pool"${c.pool !== false ? ' checked' : ''}>Let credits in settlement-clearing and on-account ledgers settle the oldest bills of other ledgers in the same Tally group</label>
   <p class="hint" style="margin:4px 0 0">Marketplaces often post receipts to one clearing ledger while invoices sit on state-wise ledgers. With this on, ageing follows the money; with it off, ageing follows each ledger strictly.</p></div></div>
   <div class="panel tpanel"><div class="tbar"><h2 class="cap" style="margin:0">Party-specific terms</h2><label class="sch">${I.search}<input id="tq" placeholder="Search customer or vendor" value="${esc(S.q)}"></label></div><div class="tscroll" id="tt"></div></div>`;
  $('#ard').onchange = e => { c.arDays = Math.max(0, +e.target.value || 0); changed('Credit days saved'); };
  $('#apd').onchange = e => { c.apDays = Math.max(0, +e.target.value || 0); changed('Credit days saved'); };
  $('#pool').onchange = e => { c.pool = e.target.checked; changed('Saved'); };
  $('#est').onchange = e => { A.log('Ageing estimate', 'Receivables / payables', c.estAge ? 'on' : 'off', e.target.checked ? 'on' : 'off'); c.estAge = e.target.checked; changed('Saved'); };
  const draw = () => { const q = S.q.toLowerCase(); const ls = M.L.filter(l => (l.head === 'recv' || l.head === 'pay') && (!q || l.n.toLowerCase().includes(q)) && (M.byL[l.i].length || M.open[l.i])).slice(0, 150);
    $('#tt').innerHTML = `<table class="dt flat"><thead><tr><th class="l">Party</th><th class="l">Type</th><th class="l">Credit days</th></tr></thead><tbody>${ls.map(l => `<tr><td class="nm">${esc(l.n)}</td><td class="l nr">${l.head === 'recv' ? 'Customer' : 'Vendor'}</td><td class="l"><input type="number" min="0" class="num pd" data-n="${esc(l.n)}" value="${c.credit && c.credit[l.n] != null ? c.credit[l.n] : ''}" placeholder="${l.head === 'recv' ? (c.arDays ?? 30) : (c.apDays ?? 30)}"></td></tr>`).join('')}</tbody></table>`;
    $('#tt').querySelectorAll('.pd').forEach(x => x.onchange = () => { c.credit = c.credit || {}; if (x.value === '') delete c.credit[x.dataset.n]; else c.credit[x.dataset.n] = Math.max(0, +x.value); changed('Credit days saved'); }); };
  draw(); $('#tq').oninput = e => { S.q = e.target.value; draw(); };
};
/* P.setUsers: see pages3.js */
})();
