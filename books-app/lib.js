/* KPI & chart library for the dashboard.
   Every figure is computed from the loaded Tally data (engine, Company MIS template, party grouping).
   Nothing is estimated: when the data needed for a metric is not there, the widget says so and why.
   Library widgets live in the user's saved dashboard layout as ['k:<id>' | 'g:<id>', size, { cfg }]. */
(function () {
'use strict';
const LB = window.LB = {};
const esc = U.esc; const st = A.st;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- periods ---------- */
const PER = [['sel', 'Period in the top bar'], ['m', 'Latest month'], ['q', 'Quarter to date'], ['ytd', 'Financial year to date'], ['l3', 'Last 3 months'], ['l6', 'Last 6 months'], ['l12', 'Last 12 months'], ['all', 'All loaded months']];
const CMP = [['prev', 'Previous period'], ['py', 'Same period last year'], ['none', 'No comparison']];
const PERL = Object.fromEntries(PER), CMPL = Object.fromEntries(CMP);
/* [a, b, note] for a period key; b always follows the end month chosen in the top bar */
const range = per => {
  const M = A.M, b = st.b; let a;
  switch (per) {
    case 'm': a = b; break;
    case 'q': { const f = A.fyStart(b); const m0 = (M.months[b].m - 3 + 12) % 12; a = Math.max(f, b - m0 % 3); break; }
    case 'ytd': a = A.fyStart(b); break;
    case 'l3': case 'l6': case 'l12': { const n = +per.slice(1); a = b - n + 1; if (a < 0) return [0, b, `only ${b + 1} of ${n} months loaded`]; break; }
    case 'all': a = 0; break;
    default: a = st.a;
  }
  return [a, b, ''];
};
const cmpRange = (cmp, a, b) => { const n = b - a + 1; if (cmp === 'prev') return a - n >= 0 ? [a - n, a - 1] : null; if (cmp === 'py') return a - 12 >= 0 ? [a - 12, b - 12] : null; return null; };
const rl = (a, b) => A.rangeLabel(a, b);

/* ---------- per-render cache over the model ---------- */
let C = null;
LB.reset = () => { C = null; if (window.UE) UE.ver++; };
const X = () => {
  const M = A.M; if (C && C.M === M) return C;
  const memo = {}; const G = (k, f) => k in memo ? memo[k] : (memo[k] = f());
  const T = () => G('T', () => A.tplActive ? A.tplActive('pl') : null);
  C = {
    M, G, T,
    pl: (a, b) => G(`pl${a}_${b}`, () => E.pl(M, a, b)),
    bs: b => G(`bs${b}`, () => E.bs(M, b)),
    cfs: (a, b) => G(`cf${a}_${b}`, () => E.cfs(M, a, b)),
    csRaw: (a, b) => G(`csr${a}_${b}`, () => E.customerSales(M, a, b)),
    cs: (a, b) => G(`cs${a}_${b}`, () => window.PG ? PG.csRows(M, a, b) : E.customerSales(M, a, b)),
    ag: (k, b) => G(`ag${k}${b}`, () => E.ageing(M, k, b)),
    /* party movements, one row per ledger, with the consolidated key */
    pm: (kind, a, b) => G(`pm${kind}${a}_${b}`, () => E.partiesOf(M, kind).map(l => Object.assign({ n: l.n, i: l.i, k: window.PG ? PG.key(kind, l.n) : l.n }, E.partyMove(M, l.i, kind, a, b)))),
    bm: (a, b) => G(`bm${a}_${b}`, () => { const t = T(); if (!t) return null; const r = BM.run(t.kind === 'bs' ? M : A.misM(), t, [[a, b]]); const o = {}; Object.keys(r.vals).forEach(k => o[k] = r.vals[k][0]); return o; }),
    bch: (a, b) => G(`bch${a}_${b}`, () => { const t = T(); return t ? BM.channels(A.misM(), t, a, b) : {}; }),
    chan: (a, b) => G(`ch${a}_${b}`, () => E.byChannel(M, a, b)),
    days: (a, b) => E.dnum(M.months[b].to) - E.dnum(M.months[a].from) + 1
  };
  return C;
};
const sumF = (rows, f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
const pc = (x, y) => y ? x / y * 100 : null;
const NA = na => ({ na });
const stockOk = b => A.M.stockKnown || A.M.stockMan.close[b] != null;
const NOSTOCK = 'Closing stock is not in the Tally export and has not been entered in Stock updates.';
const NOITEM = 'Needs item-wise sales (item and quantity on each invoice). The Tally data loaded here carries ledger amounts only.';

/* ---------- GST and TDS ledgers ---------- */
const gstL = M => M._lbG || (M._lbG = (() => { const g = M.L.filter(l => E.isGstL(l)); return { out: g.filter(l => /output/i.test(l.n)), inp: g.filter(l => /input|inward|\bitc\b/i.test(l.n)), all: g }; })());
const tdsL = M => M._lbT || (M._lbT = M.L.filter(l => ['dt', 'stat'].includes(l.head) && /\btds\b/i.test(l.n) && !/receivable/i.test(l.n)));
const flows = (M, ls, a, b, keep) => { let dr = 0, cr = 0; for (const l of ls) for (const p of M.byL[l.i]) { const m = M.P.m[p]; if (m < a || m > b) continue; if (keep && !keep(M.V[M.P.v[p]])) continue; const x = M.P.a[p]; if (x > 0) dr += x; else cr -= x; } return { dr, cr }; };

/* ---------- Company MIS template lines (CM1, CM2, CM3, MRP) ---------- */
const tline = re => { const T = X().T(); if (!T) return null; const x = T.lines.find(y => y.t !== 'sec' && (re.test(y.l) || re.test(y.k))); return x ? { T, x } : null; };
const CMRE = n => new RegExp(`\\bCM\\s*-?\\s*${n}\\b|^cm${n}$`, 'i');
const cmVal = (n, pct) => (Q, a, b) => {
  const t = tline(CMRE(n)); if (!t) return NA(`Your active Company MIS template (${X().T() ? X().T().name : 'none'}) has no line named CM${n}. Add one in Company MIS to use this KPI.`);
  const v = Q.bm(a, b); if (!v || v[t.x.k] == null) return NA(`The CM${n} line in Company MIS has no value for this period.`);
  if (!pct) return { v: v[t.x.k], s: t.x.l };
  const pl = t.T.lines.find(y => y.t === 'calc' && y.f && new RegExp(`^\\s*${t.x.k}\\s*/`).test(y.f));
  if (pl && v[pl.k] != null) return { v: v[pl.k], s: `${t.x.l}, as defined in Company MIS` };
  const R = Q.pl(a, b); return { v: pc(v[t.x.k], R.rev), s: `${t.x.l} ÷ net revenue` };
};

/* ---------- the KPI library ---------- */
const CATS = [['A', 'Financial'], ['B', 'Sales'], ['C', 'Receivables & payables'], ['D', 'Expenses'], ['E', 'Inventory'], ['F', 'Cash'], ['G', 'Tax']];
/* unit: amt ₹ | pct % | pts | days | x times | mo months | n count;  kind: flow (over the period) | bal (as at the period end);  good: up | down */
const MET = [];
const m = (id, c, l, u, kind, f, o = {}) => MET.push(Object.assign({ id, c, l, u, kind, f, good: 'up' }, o));
const pl = k => (Q, a, b) => ({ v: Q.pl(a, b)[k] });
/* A · financial */
m('rev', 'A', 'Net revenue', 'amt', 'flow', pl('rev'), { go: '#/pl', d: 'Gross sales less credit notes, discounts, returns and other adjustments to sales ledgers' });
m('gp', 'A', 'Gross profit', 'amt', 'flow', pl('gp'), { go: '#/pl', d: 'Net revenue less cost of goods sold' });
m('gpp', 'A', 'Gross profit %', 'pct', 'flow', pl('gpp'), { go: '#/pl' });
m('cm1', 'A', 'CM1 (contribution margin 1)', 'amt', 'flow', cmVal(1), { go: '#/bmis', d: 'The CM1 line of your active Company MIS template' });
m('cm1p', 'A', 'CM1 %', 'pct', 'flow', cmVal(1, 1), { go: '#/bmis' });
m('cm2', 'A', 'CM2 (contribution margin 2)', 'amt', 'flow', cmVal(2), { go: '#/bmis', d: 'The CM2 line of your active Company MIS template' });
m('cm2p', 'A', 'CM2 %', 'pct', 'flow', cmVal(2, 1), { go: '#/bmis' });
m('cm3', 'A', 'CM3 (contribution margin 3)', 'amt', 'flow', cmVal(3), { go: '#/bmis', d: 'The CM3 line of your active Company MIS template' });
m('cm3p', 'A', 'CM3 %', 'pct', 'flow', cmVal(3, 1), { go: '#/bmis' });
m('ebitda', 'A', 'EBITDA', 'amt', 'flow', pl('ebitda'), { go: '#/pl' });
m('ebitdap', 'A', 'EBITDA %', 'pct', 'flow', pl('ebitdap'), { go: '#/pl' });
m('ebit', 'A', 'EBIT', 'amt', 'flow', pl('ebit'), { go: '#/pl', d: 'EBITDA plus other income less depreciation' });
m('pbt', 'A', 'Profit before tax', 'amt', 'flow', pl('pbt'), { go: '#/pl' });
m('pat', 'A', 'Profit after tax', 'amt', 'flow', pl('pat'), { go: '#/pl' });
m('patp', 'A', 'Net profit margin %', 'pct', 'flow', pl('patp'), { go: '#/pl', d: 'Profit after tax ÷ net revenue' });
m('texp', 'A', 'Total expenses', 'amt', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: R.cogs + R.opex + R.dep + R.fin, s: 'COGS, operating, depreciation and finance' }; }, { go: '#/pl', good: 'down' });
m('opex', 'A', 'Operating expenses', 'amt', 'flow', pl('opex'), { go: '#/pl', good: 'down' });
m('fin', 'A', 'Finance costs', 'amt', 'flow', pl('fin'), { go: '#/pl', good: 'down' });
m('cash', 'A', 'Cash and bank balance', 'amt', 'bal', (Q, a, b) => ({ v: Q.bs(b).cash }), { go: '#/bs' });
/* B · sales */
m('gross', 'B', 'Gross sales (invoiced, excl. GST)', 'amt', 'flow', pl('gross'), { go: '#/sales', d: 'Credits to sales ledgers' });
m('net', 'B', 'Net sales', 'amt', 'flow', pl('rev'), { go: '#/sales', d: 'Gross sales less credit notes, discounts and returns (same as net revenue)' });
m('tsales', 'B', 'Total sales incl. GST', 'amt', 'flow', (Q, a, b) => ({ v: sumF(Q.csRaw(a, b), 'tot'), s: 'Invoice value: net sales + GST + other invoice lines' }), { go: '#/sales' });
m('gmv', 'B', 'Gross sales at MRP / GMV', 'amt', 'flow', (Q, a, b) => { const t = tline(/\bMRP\b|\bGMV\b/i); if (!t) return NA('Your Company MIS template has no MRP / GMV line. MRP values are not in Tally.'); const v = Q.bm(a, b); return !v || v[t.x.k] == null ? NA('MRP / GMV has not been entered in Company MIS for these months.') : { v: v[t.x.k], s: 'Entered in Company MIS' }; }, { go: '#/bmis' });
m('mom', 'B', 'Sales growth, month on month', 'pct', 'flow', (Q, a, b) => b < 1 ? NA('Needs the month before; it is not loaded.') : { v: U.chg(Q.pl(b, b).rev, Q.pl(b - 1, b - 1).rev), s: `${A.M.months[b].label} vs ${A.M.months[b - 1].label}`, ch: 1 }, { go: '#/pl', nocmp: 1 });
m('yoy', 'B', 'Sales growth, year on year', 'pct', 'flow', (Q, a, b) => a - 12 < 0 ? NA(`Needs the same months last year; the loaded books start ${A.M.months[0].long}.`) : { v: U.chg(Q.pl(a, b).rev, Q.pl(a - 12, b - 12).rev), s: `vs ${rl(a - 12, b - 12)}`, ch: 1 }, { go: '#/pl', nocmp: 1 });
m('cust', 'B', 'Sales to a customer', 'amt', 'flow', (Q, a, b, p) => { if (!p.who) return NA('Choose a customer.'); const rows = Q.cs(a, b); const r = rows.find(x => x.name === p.who); const t = sumF(rows, 'net'); return { v: r ? r.net : 0, s: r && t ? `${(r.net / t * 100).toFixed(1)}% of net sales` : 'No sales in this period' }; }, { par: 'cust', go: p => window.PG && p.who ? PG.href('ar', p.who) : '#/sales' });
m('chan', 'B', 'Sales in a channel', 'amt', 'flow', (Q, a, b, p) => { if (!p.ch) return NA('Choose a channel.'); const o = Q.chan(a, b); const t = Object.values(o).reduce((s, v) => s + v, 0); const v = o[p.ch] || 0; return { v, s: t ? `${(v / t * 100).toFixed(1)}% of net sales` : '' }; }, { par: 'chan', go: '#/sales' });
m('sku', 'B', 'Product and SKU-wise sales', 'amt', 'flow', () => NA(NOITEM));
m('aiv', 'B', 'Average invoice value', 'amt', 'flow', (Q, a, b) => { const r = Q.csRaw(a, b); const n = sumF(r, 'inv'); return n ? { v: sumF(r, 'net') / n, s: `Net sales ÷ ${U.num(n)} sales invoices` } : NA('No sales invoices in this period.'); }, { go: '#/sales' });
m('aov', 'B', 'Average order value (AOV)', 'amt', 'flow', () => NA('Needs order counts from the sales channels; Tally has invoices, and a platform invoice can hold many orders. Average invoice value is available instead.'));
m('asp', 'B', 'Average selling price (ASP)', 'amt', 'flow', () => NA(NOITEM));
m('retp', 'B', 'Returns and credit notes %', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.cn + R.ret, R.gross), s: `${U.cmp(R.cn + R.ret)} of ${U.cmp(R.gross)} gross` }; }, { go: '#/sales', good: 'down' });
m('cnv', 'B', 'Credit notes issued', 'amt', 'flow', pl('cn'), { go: '#/sales', good: 'down' });
m('real', 'B', 'Realisation %', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.rev, R.gross), s: 'Net sales ÷ gross sales' }; }, { go: '#/sales' });
m('tgt', 'B', 'Net sales vs target', 'pct', 'flow', (Q, a, b, p) => { const t = +p.tgt; if (!(t > 0)) return NA('Enter a target for this widget.'); const v = Q.pl(a, b).rev; return { v: v / t * 100, s: `${U.cmp(v)} actual vs ${U.cmp(t)} target you entered` }; }, { par: 'tgt', go: '#/pl', nocmp: 1 });
/* C · receivables and payables */
m('ar', 'C', 'Receivables', 'amt', 'bal', (Q, a, b) => ({ v: Q.ag('ar', b).total }), { go: '#/ar', good: 'down' });
m('ap', 'C', 'Payables', 'amt', 'bal', (Q, a, b) => ({ v: Q.ag('ap', b).total }), { go: '#/ap' });
m('nwc', 'C', 'Net working capital', 'amt', 'bal', (Q, a, b) => { const B = Q.bs(b); return { v: B.stock + B.recv + B.cash + B.loans + B.gst + B.oca - (B.pay + B.stat + B.prov + B.ocl), s: 'Current assets less current liabilities (borrowings excluded)' }; }, { go: '#/bs' });
const dso = (Q, a, b) => { const s = sumF(Q.csRaw(a, b), 'tot'); return s > 0 ? Q.ag('ar', b).total / s * Q.days(a, b) : null; };
const dpo = (Q, a, b) => { const p = sumF(Q.pm('ap', a, b), 'inv'); return p > 0 ? Q.ag('ap', b).total / p * Q.days(a, b) : null; };
const dio = (Q, a, b) => { const R = Q.pl(a, b); return R.cogs > 0 ? (R.os + R.cs) / 2 / R.cogs * Q.days(a, b) : null; };
m('dso', 'C', 'Debtor days', 'days', 'flow', (Q, a, b) => { const v = dso(Q, a, b); return v == null ? NA('No sales in this period.') : { v, s: 'Receivables ÷ sales incl. GST × days' }; }, { go: '#/ar', good: 'down' });
m('dpo', 'C', 'Creditor days', 'days', 'flow', (Q, a, b) => { const v = dpo(Q, a, b); return v == null ? NA('No vendor bills in this period.') : { v, s: 'Payables ÷ vendor bills incl. GST × days' }; }, { go: '#/ap' });
const odm = (k, l) => (Q, a, b) => { const g = Q.ag(k, b); return g.src === 'none' ? NA('Needs Tally bill-wise outstandings, or the due-date estimate switched on in Settings.') : { v: l === 90 ? g.over90 : g.overdue, s: `${g.total ? ((l === 90 ? g.over90 : g.overdue) / g.total * 100).toFixed(0) + '% of balance' : ''}${g.src === 'est' ? ' · estimate' : ''}` }; };
m('arod', 'C', 'Overdue receivables', 'amt', 'bal', odm('ar'), { go: '#/ar/ageing', good: 'down' });
m('ar90', 'C', 'Receivables over 90 days', 'amt', 'bal', odm('ar', 90), { go: '#/ar/ageing', good: 'down' });
m('apod', 'C', 'Overdue payables', 'amt', 'bal', odm('ap'), { go: '#/ap/ageing', good: 'down' });
m('ap90', 'C', 'Payables over 90 days', 'amt', 'bal', odm('ap', 90), { go: '#/ap/ageing', good: 'down' });
const odp = k => (Q, a, b) => { const g = Q.ag(k, b); if (g.src === 'none') return odm(k)(Q, a, b); const t = g.buckets.reduce((s, v) => s + v, 0); return t > 0 ? { v: g.overdue / t * 100, s: `Overdue ÷ open bills${g.src === 'est' ? ' · estimate' : ''}` } : NA('No open bills at this date.'); };
m('arodp', 'C', 'Overdue receivables %', 'pct', 'bal', odp('ar'), { go: '#/ar/ageing', good: 'down' });
m('apodp', 'C', 'Overdue payables %', 'pct', 'bal', odp('ap'), { go: '#/ap/ageing', good: 'down' });
const topShare = (rows, n) => { rows = rows.filter(r => r.v > 0).sort((x, y) => y.v - x.v); const t = rows.reduce((s, r) => s + r.v, 0); if (!t) return null; const top = rows.slice(0, n); return { v: top.reduce((s, r) => s + r.v, 0) / t * 100, s: n === 1 ? top[0].k : `${top.length} largest of ${rows.length}`, top }; };
const custRows = (Q, a, b) => Q.cs(a, b).filter(r => !['adj', 'none'].includes(r.kind)).map(r => ({ k: r.name, v: r.net }));
const vendRows = (Q, a, b) => { const o = {}; Q.pm('ap', a, b).forEach(r => o[r.k] = (o[r.k] || 0) + r.inv); return Object.entries(o).map(([k, v]) => ({ k, v })); };
m('conc', 'C', 'Customer concentration', 'pct', 'flow', (Q, a, b, p) => { const r = topShare(custRows(Q, a, b), +p.n || 5); return r ? { v: r.v, s: `Top ${+p.n || 5} customers' share of net sales` } : NA('No sales in this period.'); }, { par: 'n', go: '#/sales', good: 'down' });
m('vconc', 'C', 'Vendor concentration', 'pct', 'flow', (Q, a, b, p) => { const r = topShare(vendRows(Q, a, b), +p.n || 5); return r ? { v: r.v, s: `Top ${+p.n || 5} vendors' share of vendor bills` } : NA('No vendor bills in this period.'); }, { par: 'n', go: '#/ap', good: 'down' });
m('coll', 'C', 'Collection ratio', 'pct', 'flow', (Q, a, b) => { const r = Q.pm('ar', a, b); const inv = sumF(r, 'inv'); return inv ? { v: sumF(r, 'cash') / inv * 100, s: `${U.cmp(sumF(r, 'cash'))} received ÷ ${U.cmp(inv)} invoiced` } : NA('No invoices to customer ledgers in this period.'); }, { go: '#/ar' });
/* D · expenses */
m('cogs', 'D', 'Cost of goods sold', 'amt', 'flow', pl('cogs'), { go: '#/pl', good: 'down' });
m('purch', 'D', 'Purchases', 'amt', 'flow', pl('purch'), { go: '#/pl', good: 'down' });
m('mkt', 'D', 'Marketing expenses', 'amt', 'flow', pl('mkt'), { go: '#/pl', good: 'down' });
m('chmkt', 'D', 'Channel spends', 'amt', 'flow', (Q, a, b, p) => { if (!p.ch) return NA('Choose a channel.'); const c = Q.bch(a, b)[p.ch]; return { v: c ? c.tot : 0, s: c && c.net ? `${(c.tot / c.net * 100).toFixed(1)}% of the channel's net sales` : 'Expense ledgers tagged to this channel' }; }, { par: 'chan', go: '#/bmis', good: 'down' });
m('log', 'D', 'Logistics expenses', 'amt', 'flow', pl('log'), { go: '#/pl', good: 'down' });
m('emp', 'D', 'Employee expenses', 'amt', 'flow', pl('emp'), { go: '#/pl', good: 'down' });
m('radm', 'D', 'Rent and administration', 'amt', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: R.rent + R.admin, s: 'Rent, utilities and administrative heads' }; }, { go: '#/pl', good: 'down' });
m('head', 'D', 'Any expense head', 'amt', 'flow', (Q, a, b, p) => { const h = p.h || 'oexp'; return { v: Q.pl(a, b)[h], s: E.HEADS[h].l }; }, { par: 'head', go: '#/pl', good: 'down' });
m('e2r', 'D', 'Expense-to-revenue %', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.opex, R.rev), s: 'Operating expenses ÷ net revenue' }; }, { go: '#/pl', good: 'down' });
m('c2r', 'D', 'Cost-to-revenue %', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.cogs + R.opex, R.rev), s: 'COGS + operating expenses ÷ net revenue' }; }, { go: '#/pl', good: 'down' });
m('mkp', 'D', 'Marketing % of revenue', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.mkt, R.rev) }; }, { go: '#/pl', good: 'down' });
m('finp', 'D', 'Finance cost % of revenue', 'pct', 'flow', (Q, a, b) => { const R = Q.pl(a, b); return { v: pc(R.fin, R.rev) }; }, { go: '#/pl', good: 'down' });
m('vtop', 'D', 'Largest vendor\'s share', 'pct', 'flow', (Q, a, b) => { const r = topShare(vendRows(Q, a, b), 1); return r ? { v: r.v, s: r.s } : NA('No vendor bills in this period.'); }, { go: '#/ap', good: 'down' });
/* E · inventory */
m('os', 'E', 'Opening stock', 'amt', 'flow', (Q, a, b) => stockOk(b) ? { v: Q.pl(a, b).os } : NA(NOSTOCK), { go: '#/adjust/stock' });
m('cs', 'E', 'Closing stock (valuation)', 'amt', 'bal', (Q, a, b) => stockOk(b) ? { v: Q.pl(a, b).cs, s: E.STOCK_SRC[A.M.stockSrc(b)] } : NA(NOSTOCK), { go: '#/adjust/stock' });
m('smov', 'E', 'Stock movement', 'amt', 'flow', (Q, a, b) => { if (!stockOk(b)) return NA(NOSTOCK); const R = Q.pl(a, b); return { v: R.cs - R.os, s: 'Closing less opening stock' }; }, { go: '#/adjust/stock' });
m('turn', 'E', 'Inventory turnover', 'x', 'flow', (Q, a, b) => { if (!stockOk(b)) return NA(NOSTOCK); const R = Q.pl(a, b); const av = (R.os + R.cs) / 2; return av > 0 ? { v: R.cogs / av, s: 'COGS ÷ average stock, for the period' } : NA('Average stock is zero.'); }, { go: '#/adjust/stock' });
m('dio', 'E', 'Inventory days', 'days', 'flow', (Q, a, b) => { if (!stockOk(b)) return NA(NOSTOCK); const v = dio(Q, a, b); return v == null ? NA('No cost of goods sold in this period.') : { v, s: 'Average stock ÷ COGS × days' }; }, { go: '#/adjust/stock', good: 'down' });
m('s2s', 'E', 'Stock-to-sales ratio', 'x', 'flow', (Q, a, b) => { if (!stockOk(b)) return NA(NOSTOCK); const R = Q.pl(a, b); const ms = R.rev / (b - a + 1); return ms > 0 ? { v: R.cs / ms, s: 'Closing stock ÷ average monthly net sales' } : NA('No sales in this period.'); }, { go: '#/adjust/stock', good: 'down' });
m('slow', 'E', 'Slow and non-moving stock', 'amt', 'bal', () => NA('Needs item-wise stock with movement dates. The Tally data loaded here has stock values only.'));
/* F · cash */
const cf = k => (Q, a, b) => ({ v: Q.cfs(a, b)[k] });
m('ocf', 'F', 'Operating cash flow', 'amt', 'flow', cf('cfo'), { go: '#/cfs' });
m('icf', 'F', 'Investing cash flow', 'amt', 'flow', cf('cfi'), { go: '#/cfs' });
m('ffcf', 'F', 'Financing cash flow', 'amt', 'flow', cf('cff'), { go: '#/cfs' });
m('fcf', 'F', 'Free cash flow', 'amt', 'flow', (Q, a, b) => { const c = Q.cfs(a, b); return { v: c.cfo + c.capex, s: 'Operating cash flow less capital expenditure' }; }, { go: '#/cfs' });
m('ncf', 'F', 'Net cash flow', 'amt', 'flow', cf('net'), { go: '#/cfs' });
m('burn', 'F', 'Cash burn per month', 'amt', 'flow', (Q, a, b) => { const c = Q.cfs(a, b); const v = -c.net / (b - a + 1); return v > 0 ? { v, s: 'Average monthly fall in cash and bank' } : { v: 0, s: 'Cash and bank grew: no burn in this period' }; }, { go: '#/cfs', good: 'down' });
m('runway', 'F', 'Cash runway', 'mo', 'flow', (Q, a, b) => { const c = Q.cfs(a, b); const burn = -c.net / (b - a + 1); if (!(burn > 0)) return NA('Cash and bank did not fall in this period, so there is no burn to divide by.'); if (c.close <= 0) return NA('Cash and bank is overdrawn at the period end.'); return { v: c.close / burn, s: `${U.cmp(c.close)} ÷ ${U.cmp(burn)} burn a month` }; }, { go: '#/cfs' });
m('wcd', 'F', 'Working capital days', 'days', 'flow', (Q, a, b) => { const B = Q.bs(b), R = Q.pl(a, b); const nwc = B.stock + B.recv + B.loans + B.gst + B.oca - (B.pay + B.stat + B.prov + B.ocl); return R.rev > 0 ? { v: nwc / R.rev * Q.days(a, b), s: 'Working capital excl. cash ÷ net revenue × days' } : NA('No sales in this period.'); }, { go: '#/bs', good: 'down' });
m('ccc', 'F', 'Cash conversion cycle', 'days', 'flow', (Q, a, b) => { if (!stockOk(b)) return NA(NOSTOCK); const x = dio(Q, a, b), y = dso(Q, a, b), z = dpo(Q, a, b); return x == null || y == null || z == null ? NA('Needs sales, vendor bills and COGS in the period.') : { v: x + y - z, s: `${Math.round(x)} inventory + ${Math.round(y)} debtor − ${Math.round(z)} creditor days` }; }, { go: '#/cfs', good: 'down' });
/* G · tax */
m('gsto', 'G', 'Output GST', 'amt', 'flow', (Q, a, b) => ({ v: sumF(Q.csRaw(a, b), 'gst'), s: 'GST on sales invoices less credit notes' }), { go: '#/comp' });
m('itc', 'G', 'Input tax credit booked', 'amt', 'flow', (Q, a, b) => { const g = gstL(Q.M); if (!g.inp.length) return NA('No input GST ledgers found (ledger names with Input, Inward or ITC).'); const f = flows(Q.M, g.inp, a, b); return { v: f.dr, s: `Debits to ${g.inp.length} input GST ledgers` }; }, { go: '#/comp' });
m('gstn', 'G', 'Net GST for the period', 'amt', 'flow', (Q, a, b) => { const g = gstL(Q.M); if (!g.inp.length) return NA('No input GST ledgers found (ledger names with Input, Inward or ITC).'); const o = sumF(Q.csRaw(a, b), 'gst'), i = flows(Q.M, g.inp, a, b).dr; return { v: o - i, s: 'Output GST less input tax credit booked' }; }, { go: '#/comp', good: 'down' });
m('gstb', 'G', 'GST balance payable', 'amt', 'bal', (Q, a, b) => { const g = gstL(Q.M); const v = -g.all.reduce((s, l) => s + E.bal(Q.M, l.i, b), 0); return { v, s: v < 0 ? 'Net credit available (GST ledgers in debit)' : 'Net credit balance of GST ledgers' }; }, { go: '#/bs', good: 'down' });
m('tdsp', 'G', 'TDS payable', 'amt', 'bal', (Q, a, b) => { const t = tdsL(Q.M); if (!t.length) return NA('No TDS ledgers found under duties and taxes.'); return { v: -t.reduce((s, l) => s + E.bal(Q.M, l.i, b), 0), s: `${t.length} TDS ledgers` }; }, { go: '#/bs', good: 'down' });
m('tdsd', 'G', 'TDS deducted', 'amt', 'flow', (Q, a, b) => { const t = tdsL(Q.M); if (!t.length) return NA('No TDS ledgers found under duties and taxes.'); return { v: flows(Q.M, t, a, b, v => !['pay', 'rcpt', 'contra'].includes(v.bt)).cr, s: 'Credits to TDS ledgers outside payments' }; }, { go: '#/comp' });
m('tdspd', 'G', 'TDS paid', 'amt', 'flow', (Q, a, b) => { const t = tdsL(Q.M); if (!t.length) return NA('No TDS ledgers found under duties and taxes.'); return { v: flows(Q.M, t, a, b, v => v.bt === 'pay').dr, s: 'Debits to TDS ledgers in payment vouchers' }; }, { go: '#/comp' });
m('stat', 'G', 'Statutory dues outstanding', 'amt', 'bal', (Q, a, b) => ({ v: Q.bs(b).stat, s: 'GST, TDS, PF, ESI and other statutory liabilities' }), { go: '#/bs', good: 'down' });
const MI = Object.fromEntries(MET.map(x => [x.id, x]));
LB.metrics = MET; LB.cats = CATS;

/* ---------- formatting ---------- */
const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT = { rs: v => (v < 0 ? '−₹' : '₹') + nf2.format(Math.abs(v)), amt: v => U.cmp(v), pct: v => U.pct(v), days: v => `${Math.round(v)} days`, x: v => `${v.toFixed(2)}×`, mo: v => `${v.toFixed(1)} months`, n: v => U.num(v) };
const AXF = { rs: v => '₹' + (Math.abs(v) >= 1000 ? U.ax(v) : +v.toFixed(1)), amt: U.ax, pct: v => `${+v.toFixed(1)}%`, days: v => `${Math.round(v)}d`, x: v => `${+v.toFixed(2)}×`, mo: v => `${+v.toFixed(1)}`, n: v => U.num(v) };
const fmt = (u, v) => v == null || !isFinite(v) ? '–' : FMT[u](v);
const evalM = (mt, a, b, p) => { try { const r = mt.f(X(), a, b, p || {}); return r && r.v != null && !isFinite(r.v) ? NA('Not defined for this period (division by zero).') : r || NA('No value.'); } catch (e) { return NA('Could not be calculated: ' + e.message); } };

/* ---------- KPI widget ---------- */
const kTitle = c => c.t || (MI[c.m] ? MI[c.m].l + parLabel(c) : 'KPI');
const parLabel = c => { const mt = MI[c.m]; if (!mt || !mt.par) return ''; if (mt.par === 'cust') return c.p && c.p.who ? ` · ${c.p.who}` : ''; if (mt.par === 'chan') return c.p && c.p.ch ? ` · ${c.p.ch}` : ''; if (mt.par === 'head') return c.p && c.p.h ? ` · ${E.HEADS[c.p.h].l}` : ''; if (mt.par === 'n') return ` (top ${(c.p && +c.p.n) || 5})`; return ''; };
const kpiHtml = c => {
  const mt = MI[c.m]; if (!mt) return U.tile(kTitle(c), '–', '<span class="na">This KPI is no longer in the library.</span>');
  const [a, b, note] = range(c.per || 'sel'); const r = evalM(mt, a, b, c.p);
  const go = typeof mt.go === 'function' ? mt.go(c.p || {}) : mt.go; const lab = kTitle(c);
  const when = mt.kind === 'bal' ? `as at ${U.date(A.M.months[b].to)}` : rl(a, b);
  if (r.na) return `<div class="tile lbna"><span class="tl">${esc(lab)}</span><span class="tv na">–</span><span class="ts"><span class="lbwhy">Cannot be calculated: ${esc(r.na)}</span></span></div>`;
  let dl = '';
  const cr = !mt.nocmp && c.cmp !== 'none' ? cmpRange(c.cmp || 'prev', a, b) : null;
  if (cr) { const q = evalM(mt, cr[0], cr[1], c.p); if (q.na || q.v == null) dl = `<span class="na">no comparison value</span>`; else if (mt.u === 'pct') { const d = r.v - q.v; const ok = mt.good === 'down' ? d <= 0 : d >= 0; dl = `<span class="${ok ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)} pts</span>`; } else dl = U.delta(U.chg(r.v, q.v), mt.good); dl += ` <span class="mut">vs ${esc(mt.kind === 'bal' ? U.date(A.M.months[cr[1]].to) : rl(cr[0], cr[1]))}</span>`; }
  else if (!mt.nocmp && c.cmp !== 'none') dl = `<span class="na lbnc">no ${c.cmp === 'py' ? 'last-year' : 'earlier'} data loaded</span>`;
  /* the period part is marked so report pages (whose period is in the title) can leave it out; the dashboard shows it */
  const own = !c.per || c.per === 'sel';
  const sub = `<span class="${own ? 'lbw' : ''}">${esc(when)}${note ? ' (' + esc(note) + ')' : ''}${r.s ? ' · ' : ''}</span>${r.s ? esc(r.s) : ''}${dl ? `<br class="${!cr || (own && !r.s) ? 'lbbr' : ''}">` + dl : ''}`;
  const tone = (mt.u === 'amt' || mt.u === 'pct') && mt.good === 'up' && r.v < 0 ? 'bad' : '';
  return U.tile(lab, fmt(mt.u, r.v), sub, { go: P._dEdit ? null : go, v: mt.u === 'amt' ? r.v : mt.u === 'pct' && r.v != null ? r.v / 100 : null, f: mt.u === 'pct' ? 'pct' : 'inr', tone });
};

/* ---------- chart library: dimensions, measures, types ---------- */
const TIME = ['mo', 'qt', 'yr'];
const DIMS = [['mo', 'Monthly'], ['qt', 'Quarterly'], ['yr', 'Yearly (financial year)'], ['cust', 'Customer'], ['vend', 'Vendor'], ['chan', 'Channel'], ['head', 'Expense head'], ['state', 'State (customer)'], ['gstin', 'GSTIN (customer)'], ['age', 'Ageing bucket'], ['plc', 'P&L cascade'], ['prod', 'Product'], ['skud', 'SKU']];
const DIML = Object.fromEntries(DIMS);
/* measures for category dimensions: [key, label, unit, kind] */
const DM = {
  cust: [['sales', 'Net sales', 'amt'], ['tot', 'Sales incl. GST', 'amt'], ['recv', 'Receivable balance', 'amt', 'bal'], ['od', 'Overdue receivables', 'amt', 'bal'], ['rcpt', 'Receipts', 'amt']],
  vend: [['bills', 'Vendor bills incl. GST', 'amt'], ['pay', 'Payable balance', 'amt', 'bal'], ['paid', 'Payments made', 'amt']],
  chan: [['sales', 'Net sales', 'amt'], ['spend', 'Channel spends', 'amt'], ['gst', 'GST on sales', 'amt']],
  head: [['amt', 'Amount', 'amt']],
  state: [['sales', 'Net sales', 'amt'], ['recv', 'Receivable balance', 'amt', 'bal']],
  gstin: [['sales', 'Net sales', 'amt']],
  age: [['ar', 'Receivables', 'amt', 'bal'], ['ap', 'Payables', 'amt', 'bal']],
  plc: [['amt', 'Amount', 'amt']]
};
const TYPES = [['column', 'Column'], ['stackcol', 'Stacked column'], ['bar', 'Bar'], ['stackbar', 'Stacked bar'], ['line', 'Line'], ['trend', 'Trend (line with trend line)'], ['area', 'Area'], ['stackarea', 'Stacked area'], ['comp', 'Comparative (current vs comparison)'], ['pie', 'Pie'], ['donut', 'Donut'], ['waterfall', 'Waterfall'], ['funnel', 'Funnel'], ['scatter', 'Scatter'], ['heatmap', 'Heatmap'], ['ageing', 'Ageing']];
const TYL = Object.fromEntries(TYPES);
const OVERTIME = ['stackcol', 'stackbar', 'line', 'trend', 'area', 'stackarea', 'heatmap']; /* on a category dimension these plot the top N over months */
const cTitle = c => c.t || defTitle(c);
const defTitle = c => { if (c.ty === 'ageing') return 'Receivables and payables ageing'; if (c.dim === 'plc') return 'P&L cascade'; if (isStep(c.dim)) return DIML[c.dim]; const ms = TIME.includes(c.dim) ? (c.ms || []).map(k => MI[k] ? MI[k].l : k) : [((DM[c.dim] || []).find(x => x[0] === c.mm) || [, ''])[1]]; if (['prod', 'skud'].includes(c.dim)) return `${DIML[c.dim]}-wise sales`; if (TIME.includes(c.dim)) return `${ms.join(', ')} · ${{ mo: 'monthly', qt: 'quarterly', yr: 'yearly (FY)' }[c.dim]}`; return `${ms.join(', ')} by ${DIML[c.dim].replace(' (customer)', '').replace(/^[A-Z](?=[a-z])/, x => x.toLowerCase())}`; };

/* time buckets inside [a, b] */
const buckets = (dim, a, b) => {
  const M = A.M; const out = [];
  if (dim === 'mo') { for (let k = a; k <= b; k++) out.push({ a: k, b: k, l: M.months[k].label }); return out; }
  const fyOf = k => M.months[k].m >= 3 ? M.months[k].y : M.months[k].y - 1;
  const key = k => dim === 'qt' ? `${fyOf(k)}Q${Math.floor(((M.months[k].m - 3 + 12) % 12) / 3) + 1}` : String(fyOf(k));
  for (let k = a; k <= b; k++) { const kk = key(k); const l = out[out.length - 1]; if (l && l.key === kk) l.b = k; else out.push({ key: kk, a: k, b: k }); }
  out.forEach(x => { const fy = +x.key.slice(0, 4); const fyl = `FY${String(fy + 1).slice(2)}`; const n = x.b - x.a + 1; x.l = dim === 'qt' ? `${x.key.slice(4)} ${fyl}` : fyl; if ((dim === 'qt' && n < 3) || (dim === 'yr' && n < 12)) x.part = `${n} month${n > 1 ? 's' : ''}`; });
  return out;
};
/* category values for one range: [{k, v}] */
const EXT = {}; const isStep = dim => dim === 'plc' || !!(EXT[dim] && EXT[dim].steps);
const catVals = (dim, mm, a, b) => {
  if (EXT[dim] && EXT[dim].vals) return EXT[dim].vals(mm, a, b);
  const Q = X(), M = A.M; const o = {}; const add = (k, v) => { o[k] = (o[k] || 0) + v; };
  const grpBal = kind => E.partiesOf(M, kind).forEach(l => { const v = E.bal(M, l.i, b) * (kind === 'ar' ? 1 : -1); if (Math.abs(v) > 0.5) add(window.PG ? PG.key(kind, l.n) : l.n, v); });
  if (dim === 'cust') {
    if (mm === 'sales' || mm === 'tot') Q.cs(a, b).forEach(r => add(r.name, r[mm === 'sales' ? 'net' : 'tot']));
    else if (mm === 'recv') grpBal('ar');
    else if (mm === 'rcpt') Q.pm('ar', a, b).forEach(r => add(r.k, r.cash));
    else if (mm === 'od') { const g = Q.ag('ar', b); if (g.src === 'none') return { na: 'Needs Tally bill-wise outstandings, or the due-date estimate switched on in Settings.' }; (window.PG ? PG.agRows('ar', g.rows) : g.rows).forEach(r => add(r.name, r.overdue)); }
  } else if (dim === 'vend') {
    if (mm === 'pay') grpBal('ap'); else Q.pm('ap', a, b).forEach(r => add(r.k, mm === 'paid' ? r.cash : r.inv));
  } else if (dim === 'chan') {
    if (mm === 'sales') Object.entries(Q.chan(a, b)).forEach(([k, v]) => add(k, v));
    else Object.values(Q.bch(a, b)).forEach(c => add(c.c, mm === 'spend' ? c.tot : c.gst));
  } else if (dim === 'head') {
    const R = Q.pl(a, b); [['purch', R.purch], ['dexp', R.dexp], ['dstock', R.dstock]].concat(E.OPEX.map(h => [h, R[h]])).concat([['dep', R.dep], ['fin', R.fin]]).forEach(([h, v]) => { if (Math.abs(v) >= 0.5) add(h === 'dstock' ? 'Change in stock' : E.HEADS[h].l, v); });
  } else if (dim === 'state' || dim === 'gstin') {
    if (!window.PG) return { na: 'Party details are not available.' };
    if (mm === 'recv') E.partiesOf(M, 'ar').forEach(l => { const v = E.bal(M, l.i, b); if (Math.abs(v) > 0.5) add((PG.state(l.n) || {}).st || 'State not known', v); });
    else Q.csRaw(a, b).forEach(r => { if (r.kind === 'adj') return; const n = r.li != null ? M.L[r.li].n : r.name; add(dim === 'state' ? ((r.li != null && PG.state(n) || {}).st || 'State not known') : (r.li != null && PG.gstin(n) ? `${PG.gstin(n)} · ${n}` : 'No GSTIN recorded'), r.net); });
  } else if (dim === 'age') {
    const g = Q.ag(mm === 'ap' ? 'ap' : 'ar', b); if (g.src === 'none') return { na: 'Ageing needs Tally bill-wise outstandings, or the due-date estimate switched on in Settings.' };
    E.BUCKETS.forEach((l, k) => add(l === 'Not Due' ? 'Not due' : l + ' days', g.buckets[k])); return { rows: Object.entries(o).map(([k, v]) => ({ k, v })), ordered: 1 };
  }
  return { rows: Object.entries(o).map(([k, v]) => ({ k, v })).filter(r => Math.abs(r.v) >= 0.5) };
};
/* P&L cascade steps */
const plSteps = (a, b) => { const R = X().pl(a, b); const s = [{ l: 'Gross sales', v: R.gross, kind: 'total' }]; if (R.cn) s.push({ l: 'Credit notes', v: -R.cn }); if (R.disc + R.ret) s.push({ l: 'Discounts and returns', v: -(R.disc + R.ret) }); if (Math.abs(R.adj) >= 1) s.push({ l: 'Other adjustments', v: -R.adj }); s.push({ l: 'Net revenue', v: R.rev, kind: 'total' }, { l: 'Cost of goods sold', v: -R.cogs }, { l: 'Gross profit', v: R.gp, kind: 'total' }, { l: 'Operating expenses', v: -R.opex }, { l: 'EBITDA', v: R.ebitda, kind: 'total' }); if (R.oinc) s.push({ l: 'Other income', v: R.oinc }); if (R.dep) s.push({ l: 'Depreciation', v: -R.dep }); if (R.fin) s.push({ l: 'Finance cost', v: -R.fin }); if (R.tax) s.push({ l: 'Tax', v: -R.tax }); s.push({ l: 'Profit after tax', v: R.pat, kind: 'total' }); return s; };
const topN = (rows, n, ordered) => { if (ordered) return rows; rows = rows.slice().sort((x, y) => Math.abs(y.v) - Math.abs(x.v)); if (rows.length <= n) return rows; const top = rows.slice(0, n); const rest = rows.slice(n); top.push({ k: `Others (${rest.length})`, v: rest.reduce((s, r) => s + r.v, 0), other: 1 }); return top; };

/* build the data for a chart config: { cats, series:[{name, values, unit}], unit, note, na, steps, mat } */
const chartData = c => {
  if (c.ty === 'comp' && (!c.cmp || c.cmp === 'none')) c = Object.assign({}, c, { cmp: 'prev' });
  const [a, b, note] = range(c.per || 'l12'); const notes = []; if (note) notes.push(note);
  if (['prod', 'skud'].includes(c.dim) && !(EXT[c.dim] && EXT[c.dim].vals)) return { na: NOITEM };
  if (c.ty === 'ageing') { const r1 = catVals('age', 'ar', a, b), r2 = catVals('age', 'ap', a, b); if (r1.na && r2.na) return { na: r1.na }; return { cats: E.BUCKETS.map(l => l === 'Not Due' ? 'Not due' : l + ' days'), series: [{ name: 'Receivables', values: r1.na ? [] : r1.rows.map(r => r.v), color: U.C[0] }, { name: 'Payables', values: r2.na ? [] : r2.rows.map(r => r.v), color: U.C[2] }], unit: 'amt', when: `as at ${U.date(A.M.months[b].to)}` }; }
  if (isStep(c.dim)) { const SF = c.dim === 'plc' ? plSteps : EXT[c.dim].steps; const st0 = SF(a, b); if (st0.na) return { na: st0.na }; const cr = c.cmp && c.cmp !== 'none' ? cmpRange(c.cmp, a, b) : null; const out = { steps: st0, cats: st0.map(s => s.l), series: [{ name: rl(a, b), values: st0.map(s => s.v), color: U.C[0] }], unit: 'amt', when: rl(a, b) }; if (cr) out.series.push({ name: rl(cr[0], cr[1]), values: (r => r.na ? [] : r.map(s => s.v))(SF(cr[0], cr[1])), color: 'var(--t3)', cmp: 1 }); return out; }
  if (TIME.includes(c.dim)) {
    const ms = (c.ms || []).map(k => MI[k]).filter(Boolean); if (!ms.length) return { na: 'Choose at least one measure.' };
    const bk = buckets(c.dim, a, b); const part = bk.filter(x => x.part); if (part.length) notes.push(`${part.map(x => `${x.l}: ${x.part}`).join(', ')} loaded`);
    const series = []; const nas = [];
    ms.forEach((mt, j) => { const vals = bk.map(x => { const r = evalM(mt, x.a, x.b, (c.ps || {})[mt.id] || c.p); if (r.na) { nas.push(r.na); return null; } return r.v; }); if (vals.every(v => v == null)) return; series.push({ name: mt.l, values: vals, color: U.C[j], mt }); });
    if (!series.length) return { na: nas[0] || 'No data for this period.' };
    const cr = c.cmp && c.cmp !== 'none' ? c.cmp : null;
    if (cr && series.length === 1) { const mt = series[0].mt; const vals = bk.map(x => { const r2 = cmpRange(cr === 'py' ? 'py' : 'prev', x.a, x.b); if (!r2) return null; const r = evalM(mt, r2[0], r2[1], c.p); return r.na ? null : r.v; }); if (vals.some(v => v != null)) series.push({ name: cr === 'py' ? 'Same period last year' : 'Previous period', values: vals, color: 'var(--t3)', cmp: 1, dash: c.ty !== 'comp' }); else notes.push(cr === 'py' ? 'no last-year data loaded for comparison' : 'no earlier data loaded for comparison'); }
    else if (cr && series.length > 1) notes.push('comparison is drawn for one measure at a time');
    return { cats: bk.map(x => x.l), bk, series, unit: ms[0].u, when: rl(a, b), notes, scatterOk: ms.length >= 2 };
  }
  const mm = c.mm || (DM[c.dim] || [[]])[0][0]; const md = (DM[c.dim] || []).find(x => x[0] === mm); if (!md) return { na: 'Choose a measure.' };
  const isBal = md[3] === 'bal'; const n = +c.n || 8;
  if (OVERTIME.includes(c.ty)) {
    const tot = catVals(c.dim, mm, a, b); if (tot.na) return { na: tot.na }; const keys = topN(tot.rows, n, tot.ordered).filter(r => !r.other).map(r => r.k);
    const ks = []; for (let k = a; k <= b; k++) ks.push(k); const per = ks.map(k => { const r = catVals(c.dim, mm, isBal ? 0 : k, k); return r.na ? {} : Object.fromEntries(r.rows.map(x => [x.k, x.v])); });
    const series = keys.map((k, j) => ({ name: k, values: per.map(o => o[k] || 0), color: U.C[j % 10] }));
    if (!tot.ordered) { const oth = per.map(o => Object.entries(o).reduce((s, [k, v]) => keys.includes(k) ? s : s + v, 0)); if (oth.some(v => Math.abs(v) >= 0.5)) series.push({ name: 'Others', values: oth, color: U.C[10] }); }
    return { cats: ks.map(k => A.M.months[k].label), ks, series, unit: md[2], when: rl(a, b), notes, mname: md[1] };
  }
  const cur = catVals(c.dim, mm, a, b); if (cur.na) return { na: cur.na };
  const rows = topN(cur.rows, n, cur.ordered); const out = { cats: rows.map(r => r.k), rows, series: [{ name: isBal ? `as at ${U.date(A.M.months[b].to)}` : rl(a, b), values: rows.map(r => r.v), color: U.C[0] }], unit: md[2], when: isBal ? `as at ${U.date(A.M.months[b].to)}` : rl(a, b), notes, mname: md[1] };
  const cr = c.cmp && c.cmp !== 'none' ? cmpRange(c.cmp, a, b) : null;
  if (cr) { const pv = catVals(c.dim, mm, cr[0], cr[1]); if (!pv.na) { const o = Object.fromEntries(pv.rows.map(r => [r.k, r.v])); const oth = rows.find(r => r.other) ? pv.rows.filter(r => !rows.some(x => x.k === r.k)).reduce((s, r) => s + r.v, 0) : 0; out.series.push({ name: isBal ? `as at ${U.date(A.M.months[cr[1]].to)}` : rl(cr[0], cr[1]), values: rows.map(r => r.other ? oth : o[r.k] || 0), color: 'var(--t3)', cmp: 1 }); } }
  else if (c.cmp && c.cmp !== 'none') notes.push(`no ${c.cmp === 'py' ? 'last-year' : 'earlier'} data loaded for comparison`);
  if (cur.rows.length === 0) return { na: 'No values in this period.' };
  return out;
};

/* ---------- renderers (SVG / HTML), all set el._cx so Excel, PDF and PowerPoint exports pick them up ---------- */
const nice = (lo, hi, n = 4) => { if (lo === hi) hi = lo + 1; const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag; const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag; const t = []; for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) t.push(Math.abs(v) < step / 1e6 ? 0 : v); return t; };
const cx = (el, cats, series, o = {}) => { el.classList.add('chart'); el._cx = { kind: o.kind || 'chart', cats, series: series.map(s => ({ name: s.name, type: o.type || s.type || 'bar', values: s.values.map(v => v == null ? null : v), color: typeof s.color === 'string' ? s.color : null })), stacked: !!o.stacked, pct: !!o.pct }; };
const tipOn = (el, tip, html, x, y) => { tip.innerHTML = html; tip.style.opacity = 1; const tw = tip.offsetWidth; let l = x + 14; if (l + tw > el.clientWidth) l = x - tw - 14; tip.style.left = Math.max(0, l) + 'px'; tip.style.top = Math.max(0, y - 10) + 'px'; };
const resize = (el, draw) => { draw(); if (el._ro) el._ro.disconnect(); el._ro = new ResizeObserver(() => draw()); el._ro.observe(el); };
/* area / stacked area (one y-axis) */
const area = (el, d, o) => {
  const { cats, series } = d; const stacked = o.stacked; const f = AXF[d.unit], tf = v => fmt(d.unit, v); cx(el, cats, series, { type: 'line', stacked, pct: d.unit === 'pct' });
  el.innerHTML = '<svg role="img"></svg><div class="tip" aria-hidden="true"></div>'; const svg = el.firstChild, tip = el.lastChild; svg.setAttribute('aria-label', o.label || 'Area chart');
  resize(el, () => {
    const W = el.clientWidth || 600; if (W < 40) return; const H = o.h, pL = 56, pR = 10, pT = 10, pB = 26, pw = W - pL - pR, ph = H - pT - pB;
    const cum = series.map(() => cats.map(() => 0)); series.forEach((s, j) => cats.forEach((_, i) => { cum[j][i] = (stacked && j ? cum[j - 1][i] : 0) + (s.values[i] || 0); }));
    let lo = 0, hi = 0; cum.forEach(r => r.forEach(v => { hi = Math.max(hi, v); lo = Math.min(lo, v); })); const tk = nice(lo, hi); const y0 = tk[0], y1 = tk[tk.length - 1];
    const Y = v => pT + ph - (v - y0) / (y1 - y0) * ph; const X = i => pL + (cats.length > 1 ? i / (cats.length - 1) * pw : pw / 2);
    let s = '<g class="grid">' + tk.map(t => `<line x1="${pL}" x2="${W - pR}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${pL - 8}" y="${Y(t) + 3.5}" text-anchor="end">${esc(f(t))}</text>`).join('') + '</g>';
    const every = Math.max(1, Math.ceil(cats.length / Math.max(2, Math.floor(pw / 58)))); cats.forEach((c, i) => { if (i % every === 0) s += `<text class="axl" x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(c)}</text>`; });
    for (let j = series.length - 1; j >= 0; j--) { const top = cum[j].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`); const base = stacked && j ? cum[j - 1].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).reverse() : [`${X(cats.length - 1).toFixed(1)},${Y(Math.max(y0, 0)).toFixed(1)}`, `${X(0).toFixed(1)},${Y(Math.max(y0, 0)).toFixed(1)}`]; const col = series[j].color;
      s += `<path d="M${top.join('L')}L${base.join('L')}Z" style="fill:${col};fill-opacity:${stacked ? 0.55 : 0.18}"/><path d="M${top.join('L')}" style="fill:none;stroke:${col};stroke-width:2;stroke-linejoin:round"/>`; }
    s += `<line class="xh" y1="${pT}" y2="${pT + ph}" style="stroke:var(--t4);opacity:0"/>`; const band = cats.length > 1 ? pw / (cats.length - 1) : pw;
    cats.forEach((_, i) => s += `<rect class="hit" data-i="${i}" x="${X(i) - band / 2}" y="${pT}" width="${band}" height="${ph}" style="fill:transparent"/>`);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = s; const xh = svg.querySelector('.xh');
    svg.querySelectorAll('.hit').forEach(r => { const i = +r.dataset.i; r.onmouseenter = () => { xh.setAttribute('x1', X(i)); xh.setAttribute('x2', X(i)); xh.style.opacity = 1; tipOn(el, tip, `<b>${esc(cats[i])}</b>` + series.map(se => `<div><span><i class="key" style="background:${se.color}"></i>${esc(se.name)}</span><span>${esc(tf(se.values[i]))}</span></div>`).join('') + (stacked && series.length > 1 ? `<div><span>Total</span><span>${esc(tf(cum[series.length - 1][i]))}</span></div>` : ''), X(i), pT); }; r.onmouseleave = () => { xh.style.opacity = 0; tip.style.opacity = 0; }; if (o.onClick) { r.style.cursor = 'pointer'; r.onclick = () => o.onClick(i); } });
  });
};
/* pie / donut: one series of non-negative parts */
const pie = (el, d, o) => {
  const rows = d.cats.map((k, i) => ({ k, v: d.series[0].values[i] || 0, c: U.C[i % 10] })).filter(r => r.v > 0); const neg = d.series[0].values.filter(v => v < 0).length;
  const tot = rows.reduce((s, r) => s + r.v, 0); cx(el, rows.map(r => r.k), [{ name: d.series[0].name, values: rows.map(r => r.v), color: U.C[0] }]);
  if (!tot) { el.innerHTML = '<p class="empty">No positive values to show as parts of a whole.</p>'; return; }
  const H = Math.max(160, o.h), R = H / 2 - 6, r0 = o.donut ? R * 0.58 : 0; let ang = -Math.PI / 2; const P = (r, t) => `${(H / 2 + r * Math.cos(t)).toFixed(2)},${(H / 2 + r * Math.sin(t)).toFixed(2)}`;
  const arcs = rows.map((r, i) => { const t0 = ang, t1 = ang + r.v / tot * Math.PI * 2; ang = t1; const big = t1 - t0 > Math.PI ? 1 : 0; const full = rows.length === 1;
    const d1 = full ? (o.donut ? `M${P(R, 0)}A${R},${R} 0 1 1 ${P(R, Math.PI)}A${R},${R} 0 1 1 ${P(R, 0)}M${P(r0, 0)}A${r0},${r0} 0 1 0 ${P(r0, Math.PI)}A${r0},${r0} 0 1 0 ${P(r0, 0)}Z` : `M${P(R, 0)}A${R},${R} 0 1 1 ${P(R, Math.PI)}A${R},${R} 0 1 1 ${P(R, 0)}Z`)
      : o.donut ? `M${P(R, t0)}A${R},${R} 0 ${big} 1 ${P(R, t1)}L${P(r0, t1)}A${r0},${r0} 0 ${big} 0 ${P(r0, t0)}Z` : `M${H / 2},${H / 2}L${P(R, t0)}A${R},${R} 0 ${big} 1 ${P(R, t1)}Z`;
    return `<path data-i="${i}" d="${d1}" style="fill:${r.c};stroke:var(--surface);stroke-width:2;fill-rule:evenodd;cursor:${o.onClick ? 'pointer' : 'default'}"/>`; }).join('');
  el.innerHTML = `<div class="lbpie"><div class="lbpw" style="width:${H}px"><svg viewBox="0 0 ${H} ${H}" width="${H}" height="${H}" role="img" aria-label="${esc(o.label || 'Pie chart')}">${arcs}${o.donut ? `<text x="${H / 2}" y="${H / 2 - 2}" text-anchor="middle" class="lbdt">${esc(fmt(d.unit, tot))}</text><text x="${H / 2}" y="${H / 2 + 14}" text-anchor="middle" class="lbds">total</text>` : ''}</svg><div class="tip" aria-hidden="true"></div></div>
    <div class="lbleg">${rows.map((r, i) => `<button class="lbli" data-i="${i}"><i class="key" style="background:${r.c}"></i><span class="lbln">${esc(r.k)}</span><span class="lblv">${esc(fmt(d.unit, r.v))} <small class="mut">${(r.v / tot * 100).toFixed(1)}%</small></span></button>`).join('')}</div></div>${neg ? `<p class="hint">${neg} negative value${neg > 1 ? 's' : ''} left out: a pie shows parts of a whole.</p>` : ''}`;
  const tip = el.querySelector('.tip'), w = el.querySelector('.lbpw');
  el.querySelectorAll('path[data-i]').forEach(p => { const r = rows[+p.dataset.i]; p.onmousemove = e => { const b = w.getBoundingClientRect(); tip.innerHTML = `<b>${esc(r.k)}</b><div><span>${esc(d.mname || d.series[0].name)}</span><span>${esc(fmt(d.unit, r.v))}</span></div><div><span>Share</span><span>${(r.v / tot * 100).toFixed(1)}%</span></div>`; tip.style.opacity = 1; tip.style.left = Math.min(e.clientX - b.left + 12, H - 40) + 'px'; tip.style.top = (e.clientY - b.top) + 'px'; }; p.onmouseleave = () => tip.style.opacity = 0; });
  if (o.onClick) el.querySelectorAll('[data-i]').forEach(x => x.onclick = () => o.onClick(d.cats.indexOf(rows[+x.dataset.i].k)));
};
/* funnel: values in order, each with its share of the first */
const funnel = (el, d, o) => {
  const rows = d.cats.map((k, i) => ({ k, v: d.series[0].values[i] || 0 })); const first = rows.length ? Math.abs(rows[0].v) : 0; const max = Math.max(1, ...rows.map(r => Math.abs(r.v)));
  cx(el, d.cats, [d.series[0]]);
  el.innerHTML = `<div class="lbfun">${rows.map((r, i) => `<button class="lbfr" data-i="${i}"><span class="lbfl">${esc(r.k)}</span><span class="lbft"><i style="width:${Math.max(1.5, Math.abs(r.v) / max * 100)}%;background:${r.v < 0 ? 'var(--bad)' : 'var(--c1)'}"></i></span><span class="lbfv">${esc(fmt(d.unit, r.v))}${i && first ? ` <small class="mut">${(r.v / first * 100).toFixed(1)}%</small>` : ''}</span></button>`).join('')}</div><p class="hint">Percentages are of the first step.</p>`;
  if (o.onClick) el.querySelectorAll('.lbfr').forEach(x => x.onclick = () => o.onClick(+x.dataset.i));
};
/* stacked horizontal bars */
const sbar = (el, d, o) => {
  const { cats, series } = d; const tot = cats.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i] || 0), 0)); const max = Math.max(1, ...tot); cx(el, cats, series, { stacked: 1 });
  el.innerHTML = `<div class="lbsb">${cats.map((c, i) => `<div class="lbsr" data-i="${i}"><span class="lbfl">${esc(c)}</span><span class="lbst">${series.map(s => { const v = Math.max(0, s.values[i] || 0); return v ? `<i title="${esc(s.name)}: ${esc(fmt(d.unit, v))}" style="width:${v / max * 100}%;background:${s.color}"></i>` : ''; }).join('')}</span><span class="lbfv">${esc(fmt(d.unit, tot[i]))}</span></div>`).join('')}</div>`;
  if (o.onClick) el.querySelectorAll('.lbsr').forEach(x => { x.style.cursor = 'pointer'; x.onclick = () => o.onClick(+x.dataset.i); });
};
/* scatter: x = first series, y = second, one point per category */
const scatter = (el, d, o) => {
  const xs = d.series[0], ys = d.series[1]; const pts = d.cats.map((c, i) => ({ c, x: xs.values[i], y: ys.values[i] })).filter(p => p.x != null && p.y != null);
  el.classList.add('chart'); el._cx = { kind: 'chart', cats: pts.map(p => p.c), series: [{ name: xs.name, type: 'bar', values: pts.map(p => p.x), color: null }, { name: ys.name, type: 'bar', values: pts.map(p => p.y), color: null }] };
  el.innerHTML = '<svg role="img"></svg><div class="tip" aria-hidden="true"></div>'; const svg = el.firstChild, tip = el.lastChild; svg.setAttribute('aria-label', o.label || 'Scatter chart');
  resize(el, () => {
    const W = el.clientWidth || 600; if (W < 40) return; const H = o.h, pL = 56, pR = 14, pT = 10, pB = 40, pw = W - pL - pR, ph = H - pT - pB;
    const tx = nice(Math.min(0, ...pts.map(p => p.x)), Math.max(0, ...pts.map(p => p.x))), ty = nice(Math.min(0, ...pts.map(p => p.y)), Math.max(0, ...pts.map(p => p.y)));
    const Xs = v => pL + (v - tx[0]) / (tx[tx.length - 1] - tx[0]) * pw, Ys = v => pT + ph - (v - ty[0]) / (ty[ty.length - 1] - ty[0]) * ph; const fx = AXF[xs.mt ? xs.mt.u : d.unit], fy = AXF[ys.mt ? ys.mt.u : d.unit];
    let s = '<g class="grid">' + ty.map(t => `<line x1="${pL}" x2="${W - pR}" y1="${Ys(t)}" y2="${Ys(t)}"/><text x="${pL - 8}" y="${Ys(t) + 3.5}" text-anchor="end">${esc(fy(t))}</text>`).join('') + tx.map(t => `<text x="${Xs(t)}" y="${pT + ph + 16}" text-anchor="middle">${esc(fx(t))}</text>`).join('') + '</g>';
    s += `<text class="axl" x="${pL + pw / 2}" y="${H - 4}" text-anchor="middle">${esc(xs.name)} →</text><text class="axl" x="${pL + 4}" y="${pT + 10}">↑ ${esc(ys.name)}</text>`;
    s += pts.map((p, i) => `<circle data-i="${i}" cx="${Xs(p.x).toFixed(1)}" cy="${Ys(p.y).toFixed(1)}" r="5" style="fill:var(--c1);fill-opacity:.85;stroke:var(--surface);stroke-width:2;cursor:default"/>`).join('');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = s;
    svg.querySelectorAll('circle').forEach(cn => { const p = pts[+cn.dataset.i]; cn.onmouseenter = () => tipOn(el, tip, `<b>${esc(p.c)}</b><div><span>${esc(xs.name)}</span><span>${esc(fmt(xs.mt ? xs.mt.u : d.unit, p.x))}</span></div><div><span>${esc(ys.name)}</span><span>${esc(fmt(ys.mt ? ys.mt.u : d.unit, p.y))}</span></div>`, Xs(p.x), Ys(p.y)); cn.onmouseleave = () => tip.style.opacity = 0; });
  });
};
/* heatmap: rows × columns, one hue light → dark, shading within each row */
const heat = (el, rowsL, colsL, mat, unit, o) => {
  el.classList.add('chart'); el._cx = { kind: 'chart', cats: colsL, series: rowsL.map((r, j) => ({ name: r, type: 'bar', values: mat[j].slice(), color: null })) };
  const cell = (v, mx) => { if (v == null) return '<td class="lbhn">–</td>'; const t = mx > 0 ? Math.max(0, v) / mx : 0; const p = Math.round(8 + t * 72); return `<td title="${esc(fmt(unit, v))}" style="background:color-mix(in srgb,var(--c1) ${p}%,var(--surface));color:${p > 48 ? '#fff' : 'var(--t1)'}">${esc(AXF[unit](v))}</td>`; };
  el.innerHTML = `<div class="tscroll"><table class="lbheat"><thead><tr><th></th>${colsL.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rowsL.map((r, j) => { const mx = Math.max(0, ...mat[j].filter(v => v != null)); return `<tr><th class="l">${esc(r)}</th>${mat[j].map(v => cell(v, mx)).join('')}</tr>`; }).join('')}</tbody></table></div><p class="hint">Darker = higher, compared within each row.</p>`;
};
const trendLine = vals => { const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null); if (pts.length < 2) return null; const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0), sxy = pts.reduce((s, p) => s + p[0] * p[1], 0), sxx = pts.reduce((s, p) => s + p[0] * p[0], 0); const k = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1), c = (sy - k * sx) / n; return vals.map((_, i) => c + k * i); };

/* ---------- chart widget ---------- */
const chartHtml = c => `<div class="panel lbc"><div class="hd"><h2>${esc(cTitle(c))} <span class="mut lbw"></span></h2><span class="lbr"></span></div><div class="bd"><div class="lbx"></div><p class="hint lbn" hidden></p></div></div>`;
const drawChart = (sec, c, h, ed) => {
  const box = sec.querySelector('.lbx'); const nt = sec.querySelector('.lbn'); const d = chartData(c);
  if (d.na) { box.innerHTML = `<div class="lbna2"><b>Cannot be drawn yet</b><span>${esc(d.na)}</span></div>`; return; }
  sec.querySelector('.lbw').textContent = '· ' + d.when; const ty = c.ty || 'column'; const label = cTitle(c);
  const notes = (d.notes || []).slice(); const tf = v => fmt(d.unit, v);
  const isT = TIME.includes(c.dim) || OVERTIME.includes(ty) && !isStep(c.dim) && c.dim !== 'age';
  const click = ed ? null : i => { if (d.bk) { const x = d.bk[i]; st.a = x.a; st.b = x.b; location.hash = '#/pl'; return; } if (d.ks) { st.a = st.b = d.ks[i]; location.hash = '#/pl'; return; } const k = d.cats[i]; if (!k || /^Others/.test(k)) return; if (c.dim === 'cust' && window.PG) location.hash = PG.href('ar', k); else if (c.dim === 'vend' && window.PG) location.hash = PG.href('ap', k); else if (c.dim === 'chan' && P.channelDrill) { const [a, b] = range(c.per || 'l12'); P.channelDrill(k, a, b); } else if (c.dim === 'age' || ty === 'ageing') location.hash = '#/ar/ageing'; };
  const leg = d.series.length > 1 && !['pie', 'donut', 'funnel', 'heatmap', 'scatter'].includes(ty) ? U.legend(d.series.map(s => [s.name, s.color, ['line', 'trend', 'area', 'stackarea'].includes(ty) || s.dash])) : '';
  sec.querySelector('.lbr').innerHTML = leg;
  const one = { cats: d.cats, series: [d.series[0]], unit: d.unit, mname: d.mname };
  switch (ty) {
    case 'pie': case 'donut': pie(box, one, { h: Math.min(h, 300), donut: ty === 'donut', label, onClick: click }); if (d.series.length > 1) notes.push('Only the first measure is shown: a pie shows one measure.'); break;
    case 'funnel': funnel(box, one, { onClick: click }); break;
    case 'bar': if (isT || d.series.length > 1) { sbarGrouped(box, d, click); } else { box.innerHTML = U.hbars(d.cats.map((k, i) => ({ l: k, v: d.series[0].values[i] || 0, c: (d.series[0].values[i] || 0) < 0 ? 'var(--bad)' : 'var(--c1)' })), { fmt: tf }); if (click) box.querySelectorAll('.bl').forEach(x => x.onclick = () => click(+x.dataset.i)); } break;
    case 'stackbar': sbar(box, d, { onClick: click }); break;
    case 'area': case 'stackarea': area(box, d, { h, stacked: ty === 'stackarea', label, onClick: click }); break;
    case 'scatter': if (d.series.length < 2 || d.series[1].cmp) { box.innerHTML = `<div class="lbna2"><b>Cannot be drawn yet</b><span>A scatter needs two measures: pick a second one in the chart settings.</span></div>`; break; } scatter(box, d, { h, label }); break;
    case 'heatmap': if (isT && !d.ks) heat(box, d.series.map(s => s.name), d.cats, d.series.map(s => s.values), d.unit); else heat(box, d.series.map(s => s.name), d.cats, d.series.map(s => s.values), d.unit); break;
    case 'waterfall': { const steps = d.steps || d.cats.map((k, i) => ({ l: k, v: d.series[0].values[i] || 0 })).concat(isT || !isStep(c.dim) ? [{ l: 'Total', v: d.series[0].values.reduce((s, v) => s + (v || 0), 0), kind: 'total' }] : []); const SH = { 'Gross sales': 'Gross', 'Credit notes': 'Credit notes', 'Discounts and returns': 'Disc. & returns', 'Other adjustments': 'Other adj.', 'Net revenue': 'Net revenue', 'Cost of goods sold': 'COGS', 'Gross profit': 'Gross profit', 'Operating expenses': 'Opex', 'Other income': 'Other inc.', 'Depreciation': 'Depreciation', 'Finance cost': 'Finance', 'Profit after tax': 'PAT' }; const wide = box.clientWidth || 600; U.waterfall(box, d.steps && steps.length * 62 > wide ? steps.map(s => Object.assign({}, s, { l: s.sl || SH[s.l] || s.l })) : steps, { h, onClick: () => { } }); if (d.series.length > 1 && !d.steps) notes.push('Waterfall shows the first measure.'); break; }
    case 'trend': { const s0 = d.series[0]; const tl = trendLine(s0.values); const ser = [{ name: s0.name, type: 'line', values: s0.values, color: s0.color }]; if (tl) ser.push({ name: 'Trend', type: 'line', values: tl, color: 'var(--t3)', dash: 1 }); d.series.slice(1).forEach(s => ser.push(Object.assign({}, s, { type: 'line' }))); U.chart(box, { cats: d.cats, series: ser, h, fmt: AXF[d.unit], tfmt: tf, label, onClick: click }); sec.querySelector('.lbr').innerHTML = U.legend(ser.map(s => [s.name, s.color, 1])); if (tl) { const k = tl[1] - tl[0]; notes.push(`Trend line: least-squares fit, ${k >= 0 ? 'rising' : 'falling'} by about ${tf(Math.abs(k))} per ${c.dim === 'qt' ? 'quarter' : c.dim === 'yr' ? 'year' : 'month'}.`); } break; }
    case 'line': U.chart(box, { cats: d.cats, series: d.series.map(s => Object.assign({}, s, { type: 'line' })), h, fmt: AXF[d.unit], tfmt: tf, label, onClick: click }); break;
    case 'comp': case 'ageing': case 'stackcol': case 'column': default: {
      const stacked = ty === 'stackcol'; const ser = d.series.map(s => Object.assign({}, s, { type: s.dash && !stacked ? 'line' : 'bar' }));
      if (ty === 'comp' && d.series.length < 2) notes.push('No comparison values: choose a comparison period with data loaded.');
      if (stacked && ser.some(s => s.cmp)) { ser.forEach(s => { if (s.cmp) s.type = 'line'; }); }
      U.chart(box, { cats: d.cats, series: ser, stacked, h, fmt: AXF[d.unit], tfmt: tf, label, onClick: click, bw: ser.filter(s => s.type === 'bar').length > 2 ? 14 : 28 });
    }
  }
  if (notes.length) { nt.hidden = false; nt.textContent = notes.map(n => n[0].toUpperCase() + n.slice(1)).join(' · ') + '.'; }
};
/* grouped horizontal bars (several series) */
const sbarGrouped = (box, d, click) => {
  const max = Math.max(1, ...d.series.flatMap(s => s.values.map(v => Math.abs(v || 0)))); cx(box, d.cats, d.series);
  box.innerHTML = `<div class="lbsb">${d.cats.map((c, i) => `<div class="lbsr g" data-i="${i}"><span class="lbfl">${esc(c)}</span><span class="lbgg">${d.series.map(s => `<span class="lbgr"><span class="lbst"><i style="width:${Math.max(0.5, Math.abs(s.values[i] || 0) / max * 100)}%;background:${s.color}"></i></span><span class="lbfv">${esc(fmt(d.unit, s.values[i]))}</span></span>`).join('')}</span></div>`).join('')}</div>`;
  if (click) box.querySelectorAll('.lbsr').forEach(x => { x.style.cursor = 'pointer'; x.onclick = () => click(+x.dataset.i); });
};

/* ---------- layout integration ---------- */
LB.isLib = id => /^[kg]:/.test(id);
LB.meta = (id, c) => { c = c || {}; const kpi = id[0] === 'k'; return { id, lib: true, kind: kpi ? 'kpi' : 'chart', title: kpi ? kTitle(c) : cTitle(c), sizes: kpi ? ['s', 'm', 'l'] : ['m', 'l', 'f'] }; };
LB.html = (id, c) => { c = c || {}; return id[0] === 'k' ? kpiHtml(c) : chartHtml(c); };
LB.mount = (el, L, o) => { L.forEach(([id, z, w]) => { if (!LB.isLib(id) || id[0] !== 'g') return; const sec = el.querySelector(`.dw[data-id="${CSS.escape(id)}"]`); if (!sec) return; try { drawChart(sec, (w && w.cfg) || {}, o.HH(id, 240, 110), o.ed); } catch (e) { sec.querySelector('.lbx').innerHTML = `<div class="lbna2"><b>Cannot be drawn</b><span>${esc(e.message)}</span></div>`; } }); };
LB.value = (id, per = 'sel', p) => { const mt = MI[id]; if (!mt) return NA('Unknown KPI'); const [a, b] = range(per); return Object.assign({ a, b, u: mt.u }, evalM(mt, a, b, p)); };
LB.chartData = c => chartData(c);
LB.addMetric = o => { const mt = Object.assign({ good: 'up' }, o); MET.push(mt); MI[mt.id] = mt; };
LB.setMetric = (id, f) => { const mt = MI[id]; if (mt) mt.f = f; };
LB.addCat = (k, l) => { if (!CATS.some(c => c[0] === k)) CATS.push([k, l]); };
LB.addDim = (key, label, measures, o) => { if (!DIML[key]) { DIMS.splice(DIMS.length - 2, 0, [key, label]); DIML[key] = label; } if (measures) DM[key] = measures; EXT[key] = o || {}; };
LB.fmt = fmt;
LB.newId = kind => (kind === 'kpi' ? 'k:' : 'g:') + uid();

/* ---------- the pickers (Add KPI / Add chart) and the settings dialog ---------- */
const opts = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const fl = (id, label, ctl, hint) => `<label class="fl" for="${id}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ''}</label>`;
const custList = () => { const M = A.M; const rows = X().cs(0, M.NM - 1).filter(r => !['adj', 'none'].includes(r.kind)).sort((x, y) => y.net - x.net); return rows.map(r => [r.name, r.name]); };
const chanList = () => { const o = X().chan(0, A.M.NM - 1); return E.CHANNELS.filter(c => o[c] != null).concat(Object.keys(o).filter(c => !E.CHANNELS.includes(c))).map(c => [c, c]); };
const HEADS = ['purch', 'dexp', ...E.OPEX, 'dep', 'fin', 'tax'].map(h => [h, E.HEADS[h].l]);
const parCtl = (mt, p) => { p = p || {}; if (!mt || !mt.par) return ''; if (mt.par === 'cust') return fl('lb_who', 'Customer', `<select id="lb_who" class="in">${opts(custList(), p.who)}</select>`, 'Grouped customers appear once, as set in Settings › Customer & vendor groups');
  if (mt.par === 'chan') return fl('lb_ch', 'Channel', `<select id="lb_ch" class="in">${opts(chanList(), p.ch)}</select>`);
  if (mt.par === 'head') return fl('lb_h', 'Expense head', `<select id="lb_h" class="in">${opts(HEADS, p.h || 'oexp')}</select>`);
  if (mt.par === 'n') return fl('lb_n', 'How many of the largest', `<select id="lb_n" class="in">${opts([[1, 'Largest 1'], [3, 'Top 3'], [5, 'Top 5'], [10, 'Top 10']], p.n || 5)}</select>`);
  if (mt.par === 'tgt') return fl('lb_tg', 'Target net sales for the period (₹)', `<input id="lb_tg" class="in" inputmode="decimal" value="${esc(p.tgt || '')}" autocomplete="off">`, 'Entered by you; shown as the target on the tile. Not from Tally.');
  return ''; };
const readPar = (bx, mt) => { const q = s => bx.querySelector(s); if (!mt || !mt.par) return {}; if (mt.par === 'cust') return { who: q('#lb_who') && q('#lb_who').value }; if (mt.par === 'chan') return { ch: q('#lb_ch') && q('#lb_ch').value }; if (mt.par === 'head') return { h: q('#lb_h').value }; if (mt.par === 'n') return { n: +q('#lb_n').value }; if (mt.par === 'tgt') return { tgt: String(q('#lb_tg').value).replace(/[₹,\s]/g, '') }; return {}; };

/* Add or edit a KPI. Resolves to a config, or null. */
LB.editKpi = async (c0, pref) => {
  /* pref (optional, from a report page): { cats: categories to list first, as suggested for that report, m: KPI selected by default } */
  const c = Object.assign({ m: (pref && pref.m) || 'rev', per: 'sel', cmp: 'prev', p: {} }, c0 || {}); const [a, b] = range('sel');
  const PC = pref && pref.cats ? pref.cats : []; const cats = PC.map(k => CATS.find(x => x[0] === k)).filter(Boolean).concat(CATS.filter(x => !PC.includes(x[0])));
  const avail = MET.map(mt => { const r = evalM(mt, a, b, mt.par === 'cust' ? { who: (custList()[0] || [])[0] } : mt.par === 'chan' ? { ch: (chanList()[0] || [])[0] } : mt.par === 'tgt' ? { tgt: 1 } : {}); return [mt.id, r.na && !mt.par ? r.na : '']; });
  const AV = Object.fromEntries(avail);
  const list = cats.map(([k, l]) => `<div class="lbcat" data-c="${k}"><div class="cap">${k} · ${esc(l)}${PC.includes(k) ? ' · suggested for this report' : ''}</div>${MET.filter(x => x.c === k).map(x => `<label class="lbm${AV[x.id] ? ' off' : ''}" data-s="${esc((x.l + ' ' + (x.d || '') + ' ' + l).toLowerCase())}"><input type="radio" name="lbm" value="${x.id}"${x.id === c.m ? ' checked' : ''}><span><b>${esc(x.l)}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}${AV[x.id] ? `<small class="lbwhy">Not available now: ${esc(AV[x.id])}</small>` : ''}</span></label>`).join('')}</div>`).join('');
  const body = `<div class="lbpick"><div class="lbpl"><input type="search" class="in" id="lb_q" placeholder="Search ${MET.length} KPIs" autocomplete="off"><div class="lblist">${list}</div></div>
    <div class="lbpr"><div id="lb_par"></div>${fl('lb_t', 'Title', `<input id="lb_t" class="in" value="${esc(c.t || '')}" placeholder="${esc(kTitle(Object.assign({}, c, { t: '' })))}" autocomplete="off">`, 'Leave blank to use the KPI name')}
    ${fl('lb_per', 'Reporting period', `<select id="lb_per" class="in">${opts(PER, c.per)}</select>`, 'Ends at the month chosen in the top bar')}
    ${fl('lb_cmp', 'Compare with', `<select id="lb_cmp" class="in">${opts(CMP, c.cmp)}</select>`)}
    <p class="hint" id="lb_prev"></p></div></div>`;
  return U.modal({ title: c0 ? 'KPI settings' : 'Add a KPI', ok: c0 ? 'Save' : 'Add KPI', wide: true, body,
    bind: bx => { const q = s => bx.querySelector(s); const cur = () => { const r = q('input[name=lbm]:checked'); return r ? MI[r.value] : null; };
      const showPar = () => { const mt = cur(); q('#lb_par').innerHTML = parCtl(mt, mt && mt.id === c.m ? c.p : {}); q('#lb_t').placeholder = mt ? mt.l : ''; prev(); q('#lb_par').querySelectorAll('select,input').forEach(x => x.oninput = x.onchange = prev); };
      const prev = () => { const mt = cur(); if (!mt) return; const [a2, b2, n2] = range(q('#lb_per').value); const r = evalM(mt, a2, b2, readPar(bx, mt)); q('#lb_prev').innerHTML = `${esc(rl(a2, b2))}${n2 ? ' (' + esc(n2) + ')' : ''}: <b>${r.na ? 'cannot be calculated' : esc(fmt(mt.u, r.v))}</b>${r.na ? ' · ' + esc(r.na) : r.s ? ' · ' + esc(r.s) : ''}${mt.nocmp ? ' · this KPI carries its own comparison' : ''}`; };
      bx.querySelectorAll('input[name=lbm]').forEach(x => x.onchange = showPar); q('#lb_per').onchange = prev;
      q('#lb_q').oninput = () => { const t = q('#lb_q').value.trim().toLowerCase(); bx.querySelectorAll('.lbm').forEach(x => x.hidden = t && !x.dataset.s.includes(t)); bx.querySelectorAll('.lbcat').forEach(g => g.hidden = ![...g.querySelectorAll('.lbm')].some(x => !x.hidden)); };
      showPar(); const on = q('input[name=lbm]:checked'); if (on) setTimeout(() => on.closest('.lbm').scrollIntoView({ block: 'nearest' }), 0); setTimeout(() => q('#lb_q').focus(), 0); },
    submit: bx => { const q = s => bx.querySelector(s); const r = q('input[name=lbm]:checked'); if (!r) return 'Choose a KPI from the list.'; const mt = MI[r.value]; const p = readPar(bx, mt);
      if (mt.par === 'tgt' && !(+p.tgt > 0)) return 'Enter the target as a number greater than zero.'; if (mt.par === 'cust' && !p.who) return 'Choose a customer.'; if (mt.par === 'chan' && !p.ch) return 'Choose a channel.';
      return { m: mt.id, t: q('#lb_t').value.trim(), per: q('#lb_per').value, cmp: q('#lb_cmp').value, p }; } });
};
/* which chart types make sense for a dimension */
const typesFor = dim => isStep(dim) ? ['column', 'bar', 'waterfall', 'funnel', 'comp'] : dim === 'age' ? ['column', 'bar', 'pie', 'donut', 'funnel', 'ageing', 'comp'] : TIME.includes(dim) ? TYPES.map(t => t[0]).filter(t => !['ageing', 'funnel'].includes(t)) : TYPES.map(t => t[0]).filter(t => !['ageing', 'scatter'].includes(t));
LB.editChart = async (c0, pref) => {
  const c = Object.assign({ ty: 'column', dim: 'mo', ms: ['rev'], per: 'l12', cmp: 'none', n: 8 }, (pref && pref.chart) || {}, c0 || {});
  const tm = MET.filter(x => !x.par || x.par === 'n' || x.par === 'head').map(x => [x.id, `${x.c} · ${x.l}`]);
  const msCtl = i => `<select id="lb_m${i}" class="in">${i ? '<option value="">None</option>' : ''}${opts(tm, (c.ms || [])[i] || '')}</select>`;
  const body = `<div class="fgrid lbcg">${fl('lb_t', 'Title', `<input id="lb_t" class="in" value="${esc(c.t || '')}" autocomplete="off" placeholder="Automatic">`, 'Leave blank for an automatic title')}
    ${fl('lb_dim', 'Dimension', `<select id="lb_dim" class="in">${opts(DIMS, c.dim)}</select>`)}
    ${fl('lb_ty', 'Chart type', `<select id="lb_ty" class="in"></select>`)}
    <div class="fl lbms" id="lb_tm"><span>Measures <small class="mut">(same unit share one axis; a scatter uses the first two)</small></span>${[0, 1, 2, 3].map(msCtl).join('')}</div>
    ${fl('lb_mm', 'Measure', `<select id="lb_mm" class="in"></select>`)}
    ${fl('lb_n', 'Show the largest', `<select id="lb_n" class="in">${opts([[5, '5, then Others'], [8, '8, then Others'], [10, '10, then Others'], [15, '15, then Others']], c.n)}</select>`)}
    ${fl('lb_per', 'Reporting period', `<select id="lb_per" class="in">${opts(PER, c.per)}</select>`, 'Ends at the month chosen in the top bar')}
    ${fl('lb_cmp', 'Compare with', `<select id="lb_cmp" class="in">${opts(CMP, c.cmp)}</select>`)}</div>
    <p class="hint" id="lb_why"></p><div class="lbprev"><div class="cap">Preview</div><section class="dw lbpv" data-id="pv"><div class="dwc">${chartHtml({ t: ' ' })}</div></section></div>`;
  const read = bx => { const q = s => bx.querySelector(s); const dim = q('#lb_dim').value; const ty = q('#lb_ty').value; const o = { t: q('#lb_t').value.trim(), dim, ty, per: q('#lb_per').value, cmp: q('#lb_cmp').value, n: +q('#lb_n').value };
    if (TIME.includes(dim)) o.ms = [0, 1, 2, 3].map(i => q('#lb_m' + i).value).filter((v, i, a) => v && a.indexOf(v) === i); else o.mm = q('#lb_mm').value; return o; };
  const check = o => { if (['prod', 'skud'].includes(o.dim) && !(EXT[o.dim] && EXT[o.dim].vals)) return NOITEM; if (TIME.includes(o.dim)) { if (!o.ms.length) return 'Choose at least one measure.'; const us = new Set(o.ms.map(k => MI[k].u)); if (us.size > 1 && o.ty !== 'scatter' && o.ty !== 'heatmap') return 'These measures use different units (₹, %, days…). One chart has one axis: pick measures with the same unit, or use a scatter.'; if (o.ty === 'scatter' && o.ms.length < 2) return 'A scatter needs two measures.'; } return ''; };
  return U.modal({ title: c0 ? 'Chart settings' : 'Add a chart', ok: c0 ? 'Save' : 'Add chart', wide: true, body,
    bind: bx => { const q = s => bx.querySelector(s);
      const sync = () => { const dim = q('#lb_dim').value; const tys = typesFor(dim); const cur = q('#lb_ty').value || c.ty; q('#lb_ty').innerHTML = opts(TYPES.filter(t => tys.includes(t[0])), tys.includes(cur) ? cur : tys[0]);
        const t = TIME.includes(dim); q('#lb_tm').hidden = !t; const dm = DM[dim] || []; q('label[for=lb_mm]').hidden = t || !dm.length || q('#lb_ty').value === 'ageing'; const mmv = q('#lb_mm').value; q('#lb_mm').innerHTML = opts(dm.map(x => [x[0], x[1]]), dm.some(x => x[0] === mmv) ? mmv : dm.some(x => x[0] === c.mm) ? c.mm : (dm[0] || [])[0]);
        q('label[for=lb_n]').hidden = t || dim === 'age' || isStep(dim); pv(); };
      const pv = () => { const o = read(bx); const e = check(o); q('#lb_why').textContent = e; const sec = q('.lbpv'); sec.querySelector('.hd h2').firstChild.textContent = (o.t || defTitle(o)) + ' '; sec.querySelector('.lbn').hidden = true; sec.querySelector('.lbr').innerHTML = ''; sec.querySelector('.lbw').textContent = ''; if (e) { sec.querySelector('.lbx').innerHTML = `<div class="lbna2"><b>Cannot be drawn</b><span>${esc(e)}</span></div>`; return; } LB.reset(); try { drawChart(sec, o, 220, true); } catch (er) { sec.querySelector('.lbx').textContent = er.message; } };
      q('#lb_dim').onchange = sync; bx.querySelectorAll('select:not(#lb_dim)').forEach(x => x.onchange = pv); q('#lb_ty').onchange = sync; q('#lb_t').oninput = pv; sync(); },
    submit: bx => { const o = read(bx); const e = check(o); return e || o; } });
};
})();
