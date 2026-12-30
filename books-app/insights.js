/* Report insights: a few KPI cards and one to three charts at the top of every report.
   Every figure comes from the same engine functions the report's own table uses (E.pl, E.bs, E.cfs,
   BM.run, E.customerSales, E.partyMove, E.ageing), for the same period, so cards, charts and table agree.
   The strip is added after a report renders: report tables, formulas, drills and exports are unchanged.
   KPIs and charts can be hidden per report; the choice is kept in this browser. */
(() => {
'use strict';
const IN = window.IN = {};
const $ = U.$, esc = U.esc, st = A.st;
const C1 = 'var(--c1)', C2 = 'var(--c2)', C3 = 'var(--c3)', C4 = 'var(--c4)';
/* extra category hues, in fixed order (after c1–c4) */
const CX = ['#C2417A', '#2A8FBD', '#5E8C31', '#B07A2E', '#6E6A9E', '#8C5A3C'];

/* ---------- hide / show, per report, per browser ---------- */
let mem = {};
const prefs = () => { try { return JSON.parse(localStorage.getItem(A.prefKey('cb-ins')) || '{}'); } catch (e) { return mem; } };
const savePrefs = p => { mem = p; try { localStorage.setItem(A.prefKey('cb-ins'), JSON.stringify(p)); } catch (e) { } };

/* ---------- formatting ---------- */
/* change indicator: ↑ / ↓ with % (or points), coloured by whether the move is good */
IN.arrow = (d, good = 'up', pts) => {
  if (d == null || !isFinite(d)) return '';
  const flat = Math.abs(d) < 0.05; const ok = good === 'up' ? d >= 0 : good === 'down' ? d <= 0 : null;
  return `<span class="${flat || ok == null ? 'na' : ok ? 'up' : 'dn'}">${flat ? '→' : d > 0 ? '↑' : '↓'} ${Math.abs(d).toFixed(1)}${pts ? ' pts' : '%'}</span>`;
};
/* "↑ 12.4% vs Oct 25 (₹1.20 L)" */
IN.vs = (cur, prev, o = {}) => {
  if (prev == null || !isFinite(prev) || cur == null || !isFinite(cur)) return o.none || '';
  const fp = o.fp || U.cmp; const lab = o.lab ? `vs ${esc(o.lab)}` : 'vs previous';
  if (o.pts) return `${IN.arrow(cur - prev, o.good, 1)}<span>${lab}${o.showPrev === false ? '' : ` (${esc(fp(prev))})`}</span>`;
  if (Math.abs(prev) < 0.5) return `<span>${lab}: ${esc(fp(prev))}</span>`;
  /* from a negative base, or across zero, a % change misleads: show the change in amount */
  if (prev < 0 || cur * prev < 0 || Math.abs((cur - prev) / prev) > 5) { const d = cur - prev; const ok = o.good === 'down' ? d <= 0 : o.good === 'none' ? null : d >= 0; return `<span class="${ok == null ? 'na' : ok ? 'up' : 'dn'}">${d >= 0 ? '↑' : '↓'} ${esc(fp(Math.abs(d)))}</span><span>${lab}${o.showPrev === false ? '' : ` (${esc(fp(prev))})`}</span>`; }
  return `${IN.arrow((cur - prev) / Math.abs(prev) * 100, o.good)}<span>${lab}${o.showPrev === false ? '' : ` (${esc(fp(prev))})`}</span>`;
};
const pctAx = v => Math.round(v) + '%';
const ratio = v => v == null || !isFinite(v) ? '–' : v.toFixed(2) + '×';
const cnt = v => U.num(v);
const share = (v, t) => t ? `${(v / t * 100).toFixed(1)}% of total` : '';

/* ---------- periods ---------- */
const ks = (x, y) => { const o = []; for (let k = x; k <= y; k++) o.push(k); return o; };
const lab = k => k < 0 ? 'Opening' : A.M.months[k].label;
/* trend window: the selected months; a single month shows its financial year to date (or the last 6 months) */
IN.win = () => { const { a, b } = st; if (b > a) return [a, b]; const f = A.fyStart(b); if (b > f) return [f, b]; return [Math.max(0, b - 5), b]; };
const winNote = w => st.b > st.a ? '' : ` · to ${A.M.months[w[1]].label}`;
const prevLab = () => { const pr = A.prevRange(); return pr ? A.rangeLabel(pr[0], pr[1]) : null; };
const noPrev = () => A.prevRange() ? '' : ` · no earlier ${A.span()}-month period in these books to compare with`;
const days = (x, y) => { const M = A.M; return E.dnum(M.months[y].to) - E.dnum(M.months[x].from) + 1; };

/* ---------- the strip ---------- */
/* o: { tiles: [html], moveTiles: Element, panels: [{ title, sub, legend, wide, fn(node) | node }], basis, foot } */
IN.mount = (el, key, o) => {
  const view = el.classList && el.classList.contains('view') ? el : el.querySelector('.view') || el;
  view.querySelectorAll(':scope > .ins').forEach(x => x.remove());
  const pr = prefs()[key] || {};
  const tiles = (o.tiles || []).filter(Boolean); const moved = o.moveTiles ? [...o.moveTiles.querySelectorAll(':scope > .tile')] : [];
  const panels = (o.panels || []).filter(Boolean);
  const hasK = tiles.length + moved.length > 0, hasC = panels.length > 0;
  if (!hasK && !hasC) return null;
  const sec = document.createElement('section'); sec.className = 'ins'; sec.dataset.k = key;
  sec.innerHTML = `<div class="insh"><h2 class="cap">Key figures${hasC ? ' and charts' : ''}</h2>${o.basis ? `<span class="hint">${o.basis}</span>` : ''}<span class="sp"></span>${hasK ? `<button class="lnk" data-t="k" aria-pressed="${!pr.k}">${pr.k ? 'Show' : 'Hide'} KPIs</button>` : ''}${hasC ? `<button class="lnk" data-t="c" aria-pressed="${!pr.c}">${pr.c ? 'Show' : 'Hide'} charts</button>` : ''}</div>
    ${hasK ? `<div class="tiles insk"${pr.k ? ' hidden' : ''}>${tiles.join('')}</div>` : ''}${hasC ? `<div class="insg"${pr.c ? ' hidden' : ''}></div>` : ''}${o.foot ? `<p class="insf"${pr.k && pr.c ? ' hidden' : ''}>${o.foot}</p>` : ''}`;
  const kEl = sec.querySelector('.insk'); if (kEl) moved.forEach(t => kEl.appendChild(t));
  if (o.moveTiles && !o.moveTiles.children.length) o.moveTiles.remove();
  /* anchor: before the first block after the title, tabs, pickers and filter bars */
  const skip = n => n.matches('.phx, .ph, nav.tabs, .picker, .cbar, .notice.ovn, .ctabs, .fbar, .ins');
  let at = [...view.children].find(n => !skip(n));
  if (o.before) at = o.before;
  if (at) view.insertBefore(sec, at); else view.appendChild(sec);
  const g = sec.querySelector('.insg');
  panels.forEach(p => {
    if (p.node) { g.appendChild(p.node); if (p.wide) p.node.classList.add('wide'); return; }
    const d = document.createElement('div'); d.className = 'panel ip' + (p.wide ? ' wide' : '');
    d.innerHTML = `<div class="hd"><h2>${esc(p.title)}${p.sub ? ` <span class="mut">· ${esc(p.sub)}</span>` : ''}</h2>${p.legend || ''}</div><div class="bd"><div class="ich"></div>${p.note ? `<p class="hint inote">${p.note}</p>` : ''}</div>`;
    g.appendChild(d);
    try { p.fn(d.querySelector('.ich')); } catch (e) { console.error(e); d.querySelector('.ich').innerHTML = `<p class="hint">This chart could not be drawn: ${esc(e.message)}</p>`; }
  });
  sec.querySelectorAll('button[data-t]').forEach(bt => bt.onclick = () => {
    const t = bt.dataset.t; const p = prefs(); const cur = p[key] || {}; cur[t] = !cur[t]; p[key] = cur; savePrefs(p);
    const box = sec.querySelector(t === 'k' ? '.insk' : '.insg'); box.hidden = !!cur[t];
    bt.textContent = `${cur[t] ? 'Show' : 'Hide'} ${t === 'k' ? 'KPIs' : 'charts'}`; bt.setAttribute('aria-pressed', String(!cur[t]));
    const f = sec.querySelector('.insf'); if (f) f.hidden = !!(cur.k && cur.c);
  });
  return sec;
};
const leg = items => items.length > 1 ? U.legend(items) : '';
const hb = (rows, o = {}) => node => { node.innerHTML = U.hbars(rows, o); node.firstChild.classList.toggle('static', !o.click); node.firstChild.classList.toggle('scroll', rows.length > 12); if (o.click) node.querySelectorAll('.bl').forEach(x => x.onclick = () => o.click(rows[+x.dataset.i], +x.dataset.i)); };
const ch = cfg => node => U.chart(node, Object.assign({ h: 210 }, cfg, IN._h ? { h: IN._h } : {}));

/* ---------- Profit & Loss ---------- */
const plStatement = el => {
  const M = A.M, { a, b } = st; const pr = A.prevRange(); const C = E.pl(M, a, b), Pp = pr ? E.pl(M, pr[0], pr[1]) : null; const pl = prevLab();
  const v = (k, o = {}) => IN.vs(C[k], Pp && Pp[k], Object.assign({ lab: pl }, o));
  const tiles = [
    U.tile('Net revenue', U.cmp(C.rev), v('rev'), { v: C.rev }),
    U.tile('Gross profit', U.cmp(C.gp), `<span>${U.pct(C.gpp)} margin</span>${Pp ? IN.arrow(C.gpp != null && Pp.gpp != null ? C.gpp - Pp.gpp : null, 'up', 1) : ''}`, { v: C.gp, tone: C.gp < 0 ? 'bad' : '' }),
    U.tile('EBITDA', U.cmp(C.ebitda), `<span>${U.pct(C.ebitdap)} margin</span>${v('ebitda', { showPrev: false })}`, { v: C.ebitda, tone: C.ebitda < 0 ? 'bad' : '' }),
    U.tile('Profit after tax', U.cmp(C.pat), `<span>${U.pct(C.patp)} net margin</span>${v('pat', { showPrev: false })}`, { v: C.pat, tone: C.pat < 0 ? 'bad' : '' })
  ];
  const w = IN.win(), kk = ks(w[0], w[1]); const R = kk.map(k => E.pl(M, k, k)); const cats = kk.map(lab);
  const exp = r => r.cogs + r.opex + r.dep + r.fin + r.tax;
  const panels = [];
  if (kk.length > 1) {
    panels.push({ title: 'Revenue vs expenses', sub: `by month${winNote(w)}`, legend: leg([['Net revenue', C1], ['Total expenses', C2]]), fn: ch({ cats, series: [{ name: 'Net revenue', type: 'bar', values: R.map(r => r.rev), color: C1 }, { name: 'Total expenses', type: 'bar', values: R.map(exp), color: C2 }], tipExtra: i => `<div><span>Profit after tax</span><span>${esc(U.cmp(R[i].pat))}</span></div>`, label: 'Net revenue and total expenses by month' }) });
    panels.push({ title: 'Margins', sub: `gross, EBITDA and net, by month${winNote(w)}`, legend: leg([['Gross margin', C1, 1], ['EBITDA margin', C3, 1], ['Net margin', C4, 1]]), fn: ch({ cats, series: [{ name: 'Gross margin', type: 'line', values: R.map(r => r.gpp), color: C1 }, { name: 'EBITDA margin', type: 'line', values: R.map(r => r.ebitdap), color: C3 }, { name: 'Net margin', type: 'line', values: R.map(r => r.patp), color: C4 }], fmt: pctAx, tfmt: v => U.pct(v), label: 'Margins by month' }) });
  }
  panels.push({ title: 'Revenue to profit', sub: A.periodLabel(), wide: kk.length > 1, fn: node => { const steps = [{ l: 'Net revenue', v: C.rev, kind: 'total' }, { l: 'Cost of goods sold', v: -C.cogs }, { l: 'Operating expenses', v: -C.opex }, { l: 'Other income', v: C.oinc }, { l: 'Depreciation', v: -C.dep }, { l: 'Finance cost', v: -C.fin }, { l: 'Tax', v: -C.tax }, { l: 'Profit after tax', v: C.pat, kind: 'total' }].filter(s => s.kind || Math.abs(s.v) >= 0.5); U.waterfall(node, steps, { h: 220, label: 'Revenue to profit bridge' }); node._cx.kinds = steps.map(s => s.kind || 'step'); } });
  IN.mount(el, 'pl', { tiles, panels, basis: `${esc(A.periodLabel())}${pl ? ` compared with ${esc(pl)}` : noPrev()}`, foot: 'Total expenses = cost of goods sold + operating expenses + depreciation + finance cost + tax. Margins are of net revenue.' });
};
const plVendors = el => {
  const M = A.M, { a, b } = st; const H = ['purch', 'dexp', ...E.OPEX, 'fin'];
  const ls = M.L.filter(l => H.includes(l.head)).map(l => l.i);
  const g = new Map(); let tot = 0; E.postings(M, { ledgers: ls, a, b }).forEach(p => { const k0 = E.vendorOf(M, M.V[M.P.v[p]]); const k = window.PG ? PG.key('ap', k0) : k0; const x = M.P.a[p]; g.set(k, (g.get(k) || 0) + x); tot += x; });
  const rows = [...g.entries()].sort((x, y) => y[1] - x[1]); const top10 = rows.slice(0, 10).reduce((s, r) => s + r[1], 0);
  const pr = A.prevRange(); const ptot = pr ? ls.reduce((s, i) => s + E.sumL(M, i, pr[0], pr[1]), 0) : null;
  const tiles = [
    U.tile('Total expenses', U.cmp(tot), IN.vs(tot, ptot, { lab: prevLab(), good: 'down' }), { v: tot }),
    U.tile('Vendors', cnt(rows.length), 'with expense entries in the period', { v: rows.length, f: 'int' }),
    U.tile('Largest vendor', rows[0] ? U.cmp(rows[0][1]) : '–', rows[0] ? `${esc(rows[0][0])} · ${share(rows[0][1], tot)}` : ''),
    (() => { const pos = rows.reduce((s, r) => s + Math.max(0, r[1]), 0); return U.tile('Top 10 vendors', pos ? (top10 / pos * 100).toFixed(1) + '%' : '–', `${U.cmp(top10)} of ${U.cmp(pos)} expenses before credits`, { v: pos ? top10 / pos : null, f: 'pct' }); })()
  ];
  const C = E.pl(M, a, b); const cat = [['purch', 'Purchases'], ['dexp', 'Direct expenses'], ...E.OPEX.map(h => [h, E.HEADS[h].l]), ['fin', 'Finance cost']].map(([h, l]) => ({ l, v: C[h], h })).filter(r => Math.abs(r.v) >= 0.5).sort((x, y) => y.v - x.v);
  const w = IN.win(), kk = ks(w[0], w[1]); const R = kk.map(k => E.pl(M, k, k));
  const grp = [['Purchases & direct', r => r.purch + r.dexp, C2], ['Employee', r => r.emp, CX[0]], ['Marketing', r => r.mkt, CX[1]], ['Logistics', r => r.log, CX[2]], ['Admin & other', r => r.rent + r.prof + r.soft + r.admin + r.oexp, CX[3]], ['Finance cost', r => r.fin, CX[4]]].filter(([, f]) => R.some(r => Math.abs(f(r)) >= 0.5));
  const panels = [
    { title: 'Expenses by category', sub: A.periodLabel(), fn: hb(cat.map(r => ({ l: r.l, v: r.v, sub: share(r.v, tot), c: r.v < 0 ? 'var(--t3)' : ({ purch: C2, dexp: C2, emp: CX[0], mkt: CX[1], log: CX[2], fin: CX[4] })[r.h] || CX[3] })), { click: r => U.drill(P.headDrill(r.h, a, b)) }) },
    kk.length > 1 ? { title: 'Monthly expense trend', sub: `by category${winNote(w)}`, legend: leg(grp.map(([n, , c]) => [n, c])), fn: ch({ cats: kk.map(lab), stacked: true, series: grp.map(([n, f, c]) => ({ name: n, type: 'bar', values: R.map(f), color: c })), label: 'Expenses by category and month' }) } : null
  ];
  IN.mount(el.closest('.view'), 'pl-vendors', { tiles, panels, basis: esc(A.periodLabel()) + (prevLab() ? ` compared with ${esc(prevLab())}` : noPrev()), foot: 'Expenses here are purchases, direct expenses, operating expenses and finance cost, the same ledgers as the vendor table.' });
};
const plChannels = el => {
  const M = A.M, { a, b } = st; const cm = E.channelMonths(M, a, b); const kk = ks(a, b);
  const chans = Object.keys(cm).map(c => ({ c, v: kk.reduce((s, k) => s + cm[c][k], 0) })).sort((x, y) => y.v - x.v); const tot = chans.reduce((s, r) => s + r.v, 0);
  const pr = A.prevRange(); const ptot = pr ? E.pl(M, pr[0], pr[1]).rev : null;
  const PAL = [C1, C2, C3, C4, ...CX]; const colOf = c => { const i = E.CHANNELS.indexOf(c); return i >= 0 && i < PAL.length ? PAL[i] : 'var(--t3)'; };
  const tiles = [
    U.tile('Net revenue', U.cmp(tot), IN.vs(tot, ptot, { lab: prevLab() }), { v: tot }),
    U.tile('Channels with sales', cnt(chans.filter(r => Math.abs(r.v) >= 0.5).length), A.periodLabel()),
    U.tile('Largest channel', chans[0] ? esc(chans[0].c) : '–', chans[0] ? `${U.cmp(chans[0].v)} · ${share(chans[0].v, tot)}` : '')
  ];
  const top = chans.slice(0, 6), rest = chans.slice(6);
  const series = top.map(r => ({ name: r.c, type: 'bar', values: kk.map(k => cm[r.c][k]), color: colOf(r.c) }));
  if (rest.length) series.push({ name: 'Other channels', type: 'bar', values: kk.map(k => rest.reduce((s, r) => s + cm[r.c][k], 0)), color: 'var(--t3)' });
  const panels = [
    { title: 'Channel contribution', sub: `share of net revenue · ${A.periodLabel()}`, fn: hb(chans.map(r => ({ l: r.c, v: r.v, sub: share(r.v, tot), c: colOf(r.c) })), { click: r => P.channelDrill(r.c, a, b) }) },
    kk.length > 1 ? { title: 'Revenue by channel', sub: 'by month', legend: leg(series.map(s => [s.name, s.color])), fn: ch({ cats: kk.map(lab), stacked: true, series, label: 'Net revenue by channel and month' }) } : null
  ];
  IN.mount(el.closest('.view'), 'pl-channels', { tiles, panels, basis: esc(A.periodLabel()) + (prevLab() ? ` compared with ${esc(prevLab())}` : noPrev()) });
};

/* ---------- Balance Sheet ---------- */
const CA = ['stock', 'recv', 'cash', 'loans', 'gst', 'oca'], CL = ['pay', 'stat', 'prov', 'ocl'];
const sumH = (B, hs) => hs.reduce((s, h) => s + B[h], 0);
const bsPage = el => {
  const M = A.M, b = st.b; const f0 = A.fyStart(b); const B = E.bs(M, b); const pk = b - 1; const Bp = E.bs(M, pk);
  const pl = pk < 0 ? `opening ${U.date(M.months[0].from)}` : U.date(M.months[pk].to);
  const nw = x => x.cap + x.res, wc = x => sumH(x, CA) - sumH(x, CL), cr = x => sumH(x, CL) ? sumH(x, CA) / sumH(x, CL) : null, de = x => nw(x) > 0 ? x.borr / nw(x) : null;
  const tiles = [
    U.tile('Total assets', U.cmp(B.assets), IN.vs(B.assets, Bp.assets, { lab: pl }), { v: B.assets }),
    U.tile('Net worth', U.cmp(nw(B)), IN.vs(nw(B), nw(Bp), { lab: pl }), { v: nw(B), tone: nw(B) < 0 ? 'bad' : '' }),
    U.tile('Working capital', U.cmp(wc(B)), IN.vs(wc(B), wc(Bp), { lab: pl }), { v: wc(B), tone: wc(B) < 0 ? 'bad' : '' }),
    U.tile('Current ratio', ratio(cr(B)), cr(Bp) != null ? `${IN.arrow(cr(B) != null ? (cr(B) - cr(Bp)) / cr(Bp) * 100 : null, 'up')}<span>vs ${esc(pl)} (${ratio(cr(Bp))})</span>` : '', { v: cr(B), f: 'dec' }),
    U.tile('Debt to equity', ratio(de(B)), nw(B) <= 0 ? 'net worth is not positive' : de(Bp) != null ? `${IN.arrow(de(Bp) ? (de(B) - de(Bp)) / de(Bp) * 100 : null, 'down')}<span>vs ${esc(pl)} (${ratio(de(Bp))})</span>` : 'borrowings ÷ net worth', { v: de(B), f: 'dec' })
  ];
  let pts = ks(f0 - 1, b); if (pts.length > 13) pts = pts.slice(-13); const BB = pts.map(k => k === b ? B : k === pk ? Bp : E.bs(M, k));
  const panels = [
    pts.length > 1 ? { title: 'Current assets vs current liabilities', sub: 'month-ends', wide: true, legend: leg([['Current assets', C1], ['Current liabilities', C2]]), fn: ch({ cats: pts.map(k => k < 0 ? 'Opening' : lab(k)), series: [{ name: 'Current assets', type: 'bar', values: BB.map(x => sumH(x, CA)), color: C1 }, { name: 'Current liabilities', type: 'bar', values: BB.map(x => sumH(x, CL)), color: C2 }], tipExtra: i => `<div><span>Current ratio</span><span>${ratio(cr(BB[i]))}</span></div><div><span>Working capital</span><span>${esc(U.cmp(wc(BB[i])))}</span></div>`, label: 'Current assets and current liabilities by month-end' }) } : null,
    { title: 'What the company owns', sub: `assets as at ${U.date(M.months[b].to)}`, fn: hb(E.ASSETS.map(h => ({ l: E.HEADS[h].l, v: B[h], sub: share(B[h], B.assets), c: C1 })).filter(r => Math.abs(r.v) >= 0.5).sort((x, y) => y.v - x.v)) },
    { title: 'How it is funded', sub: 'equity and liabilities', fn: hb(E.LIABS.map(h => ({ l: E.HEADS[h].l, v: B[h], sub: share(B[h], B.liabs), c: C3 })).filter(r => Math.abs(r.v) >= 0.5).sort((x, y) => y.v - x.v)) }
  ];
  IN.mount(el, 'bs', { tiles, panels, basis: `as at ${U.date(M.months[b].to)} compared with ${esc(pl)}`, foot: 'Current assets = inventories, trade receivables, cash and bank, loans and advances, GST receivable and other current assets. Current liabilities = trade payables, statutory dues, provisions and other current liabilities. Net worth = share capital + reserves (including profit to date).' });
};

/* ---------- Cash Flow ---------- */
const cfOf = (M, x, y, dir) => { const c = E.cfs(M, x, y); if (!dir) return { op: c.cfo, inv: c.cfi, fin: c.cff, net: c.net, open: c.open, close: c.close };
  const D = E.cfsDirect(M, x, y); const o = { op: 0, inv: 0, fin: 0 }; D.rows.forEach(r => o[E.CF_ACT(M.L[r.i].head)] += r.v); return Object.assign(o, { net: D.tot, open: c.open, close: c.close }); };
const cfsPage = el => {
  const M = A.M, { a, b } = st; const dir = (P._cf || {}).m === 'dir'; const pr = A.prevRange(); const pl = prevLab();
  const C = cfOf(M, a, b, dir), Pp = pr ? cfOf(M, pr[0], pr[1], dir) : null;
  const v = k => IN.vs(C[k], Pp && Pp[k], { lab: pl });
  const tiles = [
    U.tile('Operating cash flow', U.cmp(C.op), v('op'), { v: C.op, tone: C.op < 0 ? 'bad' : '' }),
    U.tile('Investing cash flow', U.cmp(C.inv), v('inv'), { v: C.inv }),
    U.tile('Financing cash flow', U.cmp(C.fin), v('fin'), { v: C.fin }),
    U.tile('Cash and bank at the end', U.cmp(C.close), `<span>${C.net >= 0 ? 'up' : 'down'} ${esc(U.cmp(Math.abs(C.net)))} from ${esc(U.cmp(C.open))}</span>`, { v: C.close })
  ];
  const w = IN.win(), kk = ks(w[0], w[1]); const R = kk.map(k => cfOf(M, k, k, dir)); const cats = kk.map(lab);
  const panels = kk.length > 1 ? [
    { title: 'Operating, investing and financing cash flows', sub: `by month${winNote(w)}`, legend: leg([['Operating', C1], ['Investing', C2], ['Financing', C3], ['Net change', C4, 1]]), fn: ch({ cats, series: [{ name: 'Operating', type: 'bar', values: R.map(r => r.op), color: C1 }, { name: 'Investing', type: 'bar', values: R.map(r => r.inv), color: C2 }, { name: 'Financing', type: 'bar', values: R.map(r => r.fin), color: C3 }, { name: 'Net change', type: 'line', values: R.map(r => r.net), color: C4 }], label: 'Cash flows by activity and month' }) },
    { title: 'Cash and bank balance', sub: `month-ends${winNote(w)}`, fn: ch({ cats: ['Opening', ...cats], series: [{ name: 'Cash and bank', type: 'bar', values: [R[0].open, ...R.map(r => r.close)], color: C1 }], label: 'Cash and bank balance by month-end' }) }
  ] : [];
  IN.mount(el, 'cfs', { tiles, panels, basis: `${dir ? 'direct method' : 'indirect method'} · ${esc(A.periodLabel())}${pl ? ` compared with ${esc(pl)}` : noPrev()}` });
};

/* ---------- Standard MIS ---------- */
const misPage = el => {
  const M = A.M, b = st.b, f0 = A.fyStart(b); const C = E.pl(M, b, b), Pm = b > 0 ? E.pl(M, b - 1, b - 1) : null, Y = E.pl(M, f0, b); const pl = b > 0 ? M.months[b - 1].label : null;
  const v = (k, o = {}) => IN.vs(C[k], Pm && Pm[k], Object.assign({ lab: pl, showPrev: false }, o));
  const tiles = [
    U.tile(`Revenue · ${M.months[b].label}`, U.cmp(C.rev), `${v('rev')}<span>YTD ${esc(U.cmp(Y.rev))}</span>`, { v: C.rev }),
    U.tile('Gross margin', U.pct(C.gpp), `${Pm ? IN.arrow(C.gpp != null && Pm.gpp != null ? C.gpp - Pm.gpp : null, 'up', 1) + `<span>vs ${esc(pl)}</span>` : ''}<span>YTD ${U.pct(Y.gpp)}</span>`, { v: C.gpp != null ? C.gpp / 100 : null, f: 'pct' }),
    U.tile('EBITDA', U.cmp(C.ebitda), `${v('ebitda')}<span>YTD ${esc(U.cmp(Y.ebitda))}</span>`, { v: C.ebitda, tone: C.ebitda < 0 ? 'bad' : '' }),
    U.tile('Profit after tax', U.cmp(C.pat), `${v('pat')}<span>YTD ${esc(U.cmp(Y.pat))}</span>`, { v: C.pat, tone: C.pat < 0 ? 'bad' : '' })
  ];
  let w = [f0, b]; if (b === f0) w = [Math.max(0, b - 5), b]; const kk = ks(w[0], w[1]); const R = kk.map(k => E.pl(M, k, k)); const cats = kk.map(lab);
  const grp = [['Cost of goods sold', r => r.cogs, C2], ['Employee', r => r.emp, CX[0]], ['Marketing', r => r.mkt, CX[1]], ['Logistics', r => r.log, CX[2]], ['Admin & other', r => r.rent + r.prof + r.soft + r.admin + r.oexp, CX[3]]].filter(([, f]) => R.some(r => Math.abs(f(r)) >= 0.5));
  const panels = kk.length > 1 ? [
    { title: 'Revenue, EBITDA and profit', sub: b === f0 ? 'last months' : 'financial year to date', legend: leg([['Revenue', C1], ['EBITDA', C3, 1], ['Profit after tax', C4, 1]]), fn: ch({ cats, series: [{ name: 'Revenue', type: 'bar', values: R.map(r => r.rev), color: C1 }, { name: 'EBITDA', type: 'line', values: R.map(r => r.ebitda), color: C3 }, { name: 'Profit after tax', type: 'line', values: R.map(r => r.pat), color: C4 }], tipExtra: i => `<div><span>EBITDA margin</span><span>${U.pct(R[i].ebitdap)}</span></div>`, label: 'Revenue, EBITDA and profit by month' }) },
    { title: 'Cost structure', sub: 'by month', legend: leg(grp.map(([n, , c]) => [n, c])), fn: ch({ cats, stacked: true, series: grp.map(([n, f, c]) => ({ name: n, type: 'bar', values: R.map(f), color: c })), tipExtra: i => `<div><span>Revenue</span><span>${esc(U.cmp(R[i].rev))}</span></div>`, label: 'Costs by head and month' }) }
  ] : [];
  IN.mount(el, 'mis', { tiles, panels, basis: `${esc(M.months[b].long)}${pl ? ` compared with ${esc(pl)}` : ''} · YTD from ${esc(M.months[f0].label)}` });
};

/* ---------- Company MIS ---------- */
const bmisPage = el => {
  const M = A.M, b = st.b, f0 = A.fyStart(b); const S = P._bm || {}; const T = (S.id && A.tplGet(S.id)) || A.tplActive('pl'); const bs = T.kind === 'bs';
  const kpi = (T.kpis || []).map(k => T.lines.find(x => x.k === k)).filter(Boolean).slice(0, 6);
  const tilesEl = el.querySelector('.view > .tiles');
  let kk = bs ? ks(f0 - 1, b) : ks(f0, b); if (!bs && kk.length < 2) kk = ks(Math.max(0, b - 5), b); if (kk.length > 13) kk = kk.slice(-13);
  const R = kk.length > 1 && kpi.length ? BM.run(M, T, kk.map(k => [k, k])) : null; const cats = kk.map(k => k < 0 ? 'Opening' : lab(k));
  const money = kpi.filter(x => x.fmt !== 'pct' && x.fmt !== 'x').slice(0, 4), pcts = kpi.filter(x => x.fmt === 'pct').slice(0, 3); const cols = [C1, C3, C4, C2];
  const panels = R ? [
    money.length ? { title: bs ? 'Key balances' : 'Key lines', sub: bs ? 'month-ends' : 'by month', legend: leg(money.map((x, i) => [x.l, cols[i], !bs && i > 0])), fn: ch({ cats, series: money.map((x, i) => ({ name: x.l, type: bs || i === 0 ? 'bar' : 'line', values: R.vals[x.k], color: cols[i] })), label: `${T.name} key lines by month` }) } : null,
    pcts.length ? { title: 'Margins', sub: 'by month', legend: leg(pcts.map((x, i) => [x.l, cols[i], 1])), fn: ch({ cats, series: pcts.map((x, i) => ({ name: x.l, type: 'line', values: R.vals[x.k], color: cols[i] })), fmt: pctAx, tfmt: v => U.pct(v), label: `${T.name} margins by month` }) } : null
  ] : [];
  IN.mount(el, 'bmis-' + T.id, { moveTiles: tilesEl, panels, basis: `${bs ? 'as at ' : ''}${esc(M.months[b].long)}${bs ? '' : ' in large, year to date (YTD) below'}`, foot: kpi.length ? 'Key figures are the KPI lines chosen for this template in Configure MIS › Templates.' : '' });
};

/* ---------- Channel P&L ---------- */
const chanPage = el => {
  const M = A.M, { a, b } = st; const T = A.tplActive('pl'); const S = P._cp || { v: 'all', cogs: false };
  const allocC = (rec, all, x, y) => { if (!S.cogs) return 0; const n = Object.values(all).reduce((s, r) => s + r.net, 0); return n ? E.pl(M, x, y).cogs * rec.net / n : 0; };
  const agg = (all, x, y, only) => { const o = { net: 0, cost: 0, cogs: 0 }; Object.entries(all).forEach(([c, r]) => { if (only && c !== only) return; o.net += r.net; o.cost += r.tot; o.cogs += allocC(r, all, x, y); }); o.ct = o.net - o.cost - o.cogs; return o; };
  const base = BM.channels(M, T, a, b); const one = S.v !== 'all' && base[S.v] ? S.v : null;
  const cur = agg(base, a, b, one); const pr = A.prevRange(); const prv = pr ? agg(BM.channels(M, T, pr[0], pr[1]), pr[0], pr[1], one) : null; const pl = prevLab();
  const ctL = S.cogs ? 'Contribution after COGS' : 'Contribution before COGS';
  const tiles = [
    U.tile(one ? `Net sales · ${one}` : 'Net sales', U.cmp(cur.net), IN.vs(cur.net, prv && prv.net, { lab: pl }), { v: cur.net }),
    U.tile('Channel costs', U.cmp(cur.cost), `<span>${cur.net ? U.pct(cur.cost / cur.net * 100) : '–'} of net sales</span>${IN.vs(cur.cost, prv && prv.cost, { lab: pl, good: 'down', showPrev: false })}`, { v: cur.cost }),
    U.tile(ctL, U.cmp(cur.ct), `<span>${cur.net ? U.pct(cur.ct / cur.net * 100) : '–'} of net sales</span>${IN.vs(cur.ct, prv && prv.ct, { lab: pl, showPrev: false })}`, { v: cur.ct, tone: cur.ct < 0 ? 'bad' : '' })
  ];
  const chans = Object.keys(base).sort((x, y) => base[y].net - base[x].net);
  if (!one && chans.length) { const best = chans.map(c => ({ c, v: base[c].net - base[c].tot - allocC(base[c], base, a, b), n: base[c].net })).sort((x, y) => y.v - x.v)[0];
    if (best && Math.abs(best.v) >= 0.5) tiles.push(U.tile('Largest contribution', esc(best.c), `${U.cmp(best.v)} · ${best.n ? U.pct(best.v / best.n * 100) : '–'} of its net sales`, { })); }
  let panels;
  if (!one) {
    const sh = chans.filter(c => Math.abs(base[c].net) >= 0.5 || Math.abs(base[c].tot) >= 0.5);
    const ct = c => base[c].net - base[c].tot - allocC(base[c], base, a, b);
    panels = sh.length ? [
      { title: 'Sales, costs and contribution by channel', sub: A.periodLabel(), legend: leg([['Net sales', C1], ['Channel costs', C2], [ctL, C3]]), fn: ch({ cats: sh.map(c => c.length > 14 ? c.slice(0, 13) + '…' : c), tipCats: sh, series: [{ name: 'Net sales', type: 'bar', values: sh.map(c => base[c].net), color: C1 }, { name: 'Channel costs', type: 'bar', values: sh.map(c => base[c].tot), color: C2 }, { name: ctL, type: 'bar', values: sh.map(ct), color: C3 }], label: 'Net sales, channel costs and contribution by channel', onClick: i => P.channelDrill(sh[i], a, b), clickHint: 'Click for this channel\'s sales' }) },
      { title: 'Contribution margin by channel', sub: '% of net sales', fn: hb(sh.filter(c => base[c].net >= 0.5).map(c => ({ l: c, v: ct(c) / base[c].net * 100, sub: U.cmp(ct(c)), c: ct(c) < 0 ? 'var(--bad)' : C3 })).sort((x, y) => y.v - x.v), { fmt: v => U.pct(v) }) }
    ] : [];
  } else {
    const kk = ks(a, b); const R = kk.map(k => { const all = BM.channels(M, T, k, k); return agg(all, k, k, one); });
    panels = kk.length > 1 ? [{ title: `${one}: sales, costs and contribution`, sub: 'by month', wide: true, legend: leg([['Net sales', C1], ['Channel costs', C2], [ctL, C3]]), fn: ch({ cats: kk.map(lab), series: [{ name: 'Net sales', type: 'bar', values: R.map(r => r.net), color: C1 }, { name: 'Channel costs', type: 'bar', values: R.map(r => r.cost), color: C2 }, { name: ctL, type: 'bar', values: R.map(r => r.ct), color: C3 }], tipExtra: i => `<div><span>Contribution margin</span><span>${R[i].net ? U.pct(R[i].ct / R[i].net * 100) : '–'}</span></div>`, label: `${one} by month` }) }] : [];
  }
  IN.mount(el, 'chanpl', { tiles, panels, basis: `${one ? esc(one) + ' · ' : ''}${esc(A.periodLabel())}${pl ? ` compared with ${esc(pl)}` : noPrev()}`, foot: S.cogs ? 'COGS is allocated by share of net sales, as ticked below: an estimate.' : 'Contribution here is before cost of goods sold, which Tally does not record by channel.' });
};

/* ---------- Customer-wise sales ---------- */
const salesPage = el => {
  const M = A.M, { a, b } = st; const all = (window.PG ? PG.custRows : E.customerSales)(M, a, b).slice().sort((x, y) => y.net - x.net); const pgOn = !!(window.PG && PG.on('ar')); const tot = all.reduce((s, r) => s + r.net, 0);
  const tilesEl = el.querySelector('.view > .tiles');
  const top = all.slice(0, 10); const t10 = top.reduce((s, r) => s + r.net, 0);
  const kk = ks(a, b); const t5 = all.slice(0, 5); const bi = r => { const v = kk.map(() => 0); r.vs.forEach(x => { const m = M.V[x.v].m; if (m >= a && m <= b) v[m - a] += x.net; }); return v; };
  const series = t5.map((r, i) => ({ name: r.name, type: 'bar', values: bi(r), color: [C1, C2, C3, C4, CX[0]][i] }));
  if (all.length > 5) { const o = kk.map(() => 0); all.slice(5).forEach(r => bi(r).forEach((v, i) => o[i] += v)); series.push({ name: 'All other customers', type: 'bar', values: o, color: 'var(--t3)' }); }
  const panels = [
    top.length ? { title: 'Top 10 customers', sub: `net sales · together ${tot ? (t10 / tot * 100).toFixed(1) : '0'}% of the total`, fn: hb(top.map(r => ({ l: r.name, v: r.net, sub: share(r.net, tot), c: C1 })), { click: r => { const x = all.find(x => x.name === r.l); if (pgOn && !x.auto && (x.kind === 'grp' || x.kind === 'debtor')) location.hash = PG.href('ar', x.name); else U.drill(P.custLevel(x, a, b)); } }) } : null,
    kk.length > 1 && all.length ? { title: 'Net sales by month', sub: 'top 5 customers and the rest', legend: leg(series.map(s => [s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name, s.color])), fn: ch({ cats: kk.map(lab), stacked: true, series, label: 'Net sales by customer and month' }) } : null
  ];
  IN.mount(el, 'sales', { moveTiles: tilesEl, panels, basis: esc(A.periodLabel()) });
};

/* ---------- Receivables / payables ---------- */
const partiesPage = (el, kind) => {
  const M = A.M, { a, b } = st; const ar = kind === 'ar';
  const view = el.querySelector('.view'); const tilesEl = view.querySelector(':scope > .tiles'); const grid = view.querySelector(':scope > .grid.g2.wide');
  const ls = E.partiesOf(M, kind).map(l => l.i);
  const mv = (x, y) => { const o = { inv: 0, cash: 0, close: 0, open: 0 }; ls.forEach(i => { const r = E.partyMove(M, i, kind, x, y); o.inv += r.inv; o.cash += r.cash; o.close += r.close; o.open += r.open; }); return o; };
  const cur = mv(a, b); const pr = A.prevRange(); const prv = pr ? mv(pr[0], pr[1]) : null;
  const dso = o => o.inv > 0.5 ? o.close / o.inv * days(...(o === cur ? [a, b] : pr)) : null;
  const d0 = dso(cur), d1 = prv ? dso(prv) : null;
  const tile = U.tile(ar ? 'Days sales outstanding' : 'Days payables outstanding', d0 == null ? '–' : `${Math.round(d0)} days`, d0 == null ? `no ${ar ? 'sales invoices' : 'purchase bills'} in the period` : d1 != null ? `${IN.arrow(d1 ? (d0 - d1) / d1 * 100 : null, ar ? 'down' : 'none')}<span>vs ${esc(prevLab())} (${Math.round(d1)} days)</span>` : `closing balance ÷ ${ar ? 'invoiced' : 'billed'} in the period`, { v: d0, f: 'int' });
  const w = IN.win(), kk = ks(w[0], w[1]); const R = kk.map(k => mv(k, k));
  const panels = [];
  const noAge = E.ageSrc(M, kind) === 'none';
  if (grid) [...grid.children].forEach(p => { if (!(noAge && p.querySelector('#agb'))) panels.push({ node: p }); });
  if (grid) grid.remove();
  if (tilesEl) tilesEl.querySelectorAll(':scope > .tile').forEach(t => { if (/Needs bill-wise outstandings/.test(t.textContent) && /^\s*–\s*$/.test(t.querySelector('.tv').textContent)) t.remove(); });
  if (kk.length > 1) panels.push({ title: ar ? 'Invoiced vs collected' : 'Billed vs paid', sub: `by month, with closing balance${winNote(w)}`, wide: !noAge, legend: leg([[ar ? 'Invoiced' : 'Billed', C1], [ar ? 'Collected' : 'Paid', C3], ['Closing balance', C2, 1]]), fn: ch({ cats: kk.map(lab), series: [{ name: ar ? 'Invoiced' : 'Billed', type: 'bar', values: R.map(r => r.inv), color: C1 }, { name: ar ? 'Collected' : 'Paid', type: 'bar', values: R.map(r => r.cash), color: C3 }, { name: 'Closing balance', type: 'line', values: R.map(r => r.close), color: C2 }], label: ar ? 'Sales invoiced, collections and receivables by month' : 'Purchases billed, payments and payables by month' }) });
  const sec = IN.mount(el, kind, { moveTiles: tilesEl, tiles: [tile], panels, basis: `balances as at ${U.date(M.months[b].to)} · movements for ${esc(A.periodLabel())}`, foot: `Invoiced and ${ar ? 'collected' : 'paid'} amounts include GST, as on the party ledgers. ${ar ? 'Days sales outstanding' : 'Days payables outstanding'} = closing balance ÷ ${ar ? 'sales invoiced' : 'purchases billed'} in the period × ${days(a, b)} days.` });
};
const ageingPage = (el, kind) => {
  const M = A.M, b = st.b; const ag = E.ageing(M, kind, b); if (ag.src === 'none') return;
  const view = el.querySelector('.view'); const old = view.querySelector(':scope > .tiles'); const chartP = view.querySelector('#agc') && view.querySelector('#agc').closest('.panel');
  const open = ag.buckets.reduce((s, v) => s + v, 0); const est = ag.src === 'est' ? ' (estimate)' : '';
  let wd = 0, wo = 0; ag.rows.forEach(r => r.open.forEach(x => { if (x.od > 0 && x.out > 0) { wd += x.od * x.out; wo += x.out; } }));
  const bad = kind === 'ar';
  const tiles = [
    U.tile('Open bills', U.cmp(ag.total), `${(window.PG ? PG.agRows(kind, ag.rows) : ag.rows).filter(r => r.bal > 0.5).length} ${kind === 'ar' ? 'customers' : 'vendors'}`, { v: ag.total }),
    U.tile('Overdue' + est, U.cmp(ag.overdue), open ? `${(ag.overdue / open * 100).toFixed(1)}% of open bills` : '', { v: ag.overdue, tone: bad && ag.overdue > 0.5 ? 'bad' : '' }),
    U.tile('Above 90 days' + est, U.cmp(ag.over90), open ? `${(ag.over90 / open * 100).toFixed(1)}% of open bills` : '', { v: ag.over90, tone: bad && ag.over90 > 0.5 ? 'bad' : '' }),
    U.tile('Average days overdue', wo ? `${Math.round(wd / wo)} days` : '–', wo ? 'weighted by overdue amount' : 'nothing overdue', { v: wo ? wd / wo : null, f: 'int' })
  ];
  if (old) old.remove();
  const pgOn = !!(window.PG && PG.on(kind)); const topO = (pgOn ? PG.agRows(kind, ag.rows) : ag.rows).filter(r => r.overdue > 0.5).sort((x, y) => y.overdue - x.overdue).slice(0, 10);
  const panels = [chartP ? { node: chartP } : null, topO.length ? { title: `Top 10 overdue ${kind === 'ar' ? 'customers' : 'vendors'}`, sub: 'amount past due date', fn: hb(topO.map(r => ({ l: r.name, v: r.overdue, sub: `of ${U.cmp(r.bal)}`, c: kind === 'ar' ? 'var(--bad)' : C2 })), { click: r => { const x = topO.find(x => x.name === r.l); if (pgOn) location.hash = PG.href(kind, x.name); else P.billsDrill(x.i, kind); } }) } : null];
  IN.mount(el, kind + '-age', { tiles, panels, basis: `as at ${U.date(ag.src === 'bills' ? ag.asAt : M.months[b].to)}${est}`, foot: 'Bucket amounts are in the chart and the table below. Average days overdue counts only overdue bills, weighted by the amount still open.' });
};

/* ---------- hook into the report pages ---------- */
const wrap = (name, fn) => { const o = P[name]; if (!o) return; P[name] = function (el, ...args) { const r = o.call(this, el, ...args); try { if (A.M) fn(el, ...args); } catch (e) { console.error(e); if (window.__err) __err.push('insights ' + name + ': ' + e.message); } return r; }; };
wrap('pl', (el, tab = 'statement') => { const body = el.querySelector('#plb'); if (tab === 'vendors') plVendors(body); else if (tab === 'channels') plChannels(body); else plStatement(el); });
wrap('bs', el => bsPage(el));
wrap('cfs', el => cfsPage(el));
wrap('mis', el => misPage(el));
wrap('bmis', (el, sub) => { if (sub === 'channels') chanPage(el); else if (sub !== 'config') bmisPage(el); });
wrap('custSales', el => salesPage(el));
wrap('parties', (el, kind) => partiesPage(el, kind));
wrap('ageing', (el, kind) => ageingPage(el, kind));
IN.hb = hb; IN.ch = ch; IN.leg = leg; IN.CX = CX;
})();
