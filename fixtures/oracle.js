/* The independent oracle: expected answers computed from the fixture definition only.
   It uses the statement heads DECLARED in the fixture chart, never the app's mapping rules or engine. */
'use strict';
const { UNKNOWN } = require('./definition.js');
const PL = ['sales', 'disc', 'ret', 'purch', 'dexp', 'emp', 'mkt', 'log', 'rent', 'prof', 'soft', 'admin', 'oexp', 'oinc', 'dep', 'fin', 'tax'];
const OPEX = ['emp', 'mkt', 'log', 'rent', 'prof', 'soft', 'admin', 'oexp'];
const sum = a => a.reduce((s, v) => s + v, 0);

module.exports = (F) => {
  const head = Object.fromEntries(F.chart.map(c => [c[0], c[2]])), chan = Object.fromEntries(F.chart.map(c => [c[0], c[3]]));
  const N = F.months; const names = F.chart.map(c => c[0]);
  const mv = Object.fromEntries(names.concat(UNKNOWN).map(n => [n, new Array(N).fill(0)]));
  F.vouchers.forEach(v => v.l.forEach(([n, a]) => mv[n][v.k] += a));
  const close = {}; names.forEach(n => { let b = F.opening[n] || 0; close[n] = mv[n].map(x => b += x); });
  /* closing stock: a month without a value carries the previous value */
  const stock = []; F.closeStock.forEach((c, k) => stock.push(F.noStock ? F.openStock : c ?? (k ? stock[k - 1] : F.openStock)));
  const stockBefore = k => k ? stock[k - 1] : F.openStock;
  const byHead = (h, k) => sum(names.filter(n => head[n] === h).map(n => mv[n][k]));
  const pl = Array.from({ length: N }, (_, k) => {
    const R = {}; let gross = 0, cn = 0;
    F.vouchers.filter(v => v.k === k).forEach(v => v.l.forEach(([n, a]) => { if (head[n] !== 'sales') return; if (a < 0) gross -= a; else cn += a; }));
    Object.assign(R, { gross, cn, disc: byHead('disc', k), ret: byHead('ret', k) }); R.rev = gross - cn - R.disc - R.ret;
    R.purch = byHead('purch', k); R.dexp = byHead('dexp', k); R.dstock = stockBefore(k) - stock[k]; R.cogs = R.purch + R.dexp + R.dstock; R.gp = R.rev - R.cogs;
    OPEX.forEach(h => R[h] = byHead(h, k)); R.opex = sum(OPEX.map(h => R[h])); R.ebitda = R.gp - R.opex;
    R.oinc = -byHead('oinc', k); R.dep = byHead('dep', k); R.fin = byHead('fin', k); R.tax = byHead('tax', k);
    R.ebit = R.ebitda + R.oinc - R.dep; R.pbt = R.ebit - R.fin; R.pat = R.pbt - R.tax; return R;
  });
  let cumPat = 0;
  const bs = Array.from({ length: N }, (_, k) => {
    cumPat += pl[k].pat; const h = x => sum(names.filter(n => head[n] === x).map(n => close[n][k])); const dt = names.filter(n => head[n] === 'dt').map(n => close[n][k]);
    const B = { fa: h('fa'), stock: stock[k], recv: h('recv'), cash: h('cash'), loans: h('loans'), gst: sum(dt.filter(v => v > 0)), cap: -h('cap'), res: -h('res') + cumPat, borr: -h('borr'), pay: -h('pay'), stat: -sum(dt.filter(v => v < 0)), prov: -h('prov') };
    B.assets = B.fa + B.stock + B.recv + B.cash + B.loans + B.gst; B.liabs = B.cap + B.res + B.borr + B.pay + B.stat + B.prov; B.tallyTotal = B.assets - B.gst; return B;
  });
  const channels = Array.from({ length: N }, (_, k) => { const o = {}; names.forEach(n => { if (['sales', 'disc', 'ret'].includes(head[n])) o[chan[n]] = (o[chan[n]] || 0) - mv[n][k]; }); return o; });
  /* bill-wise ageing at the last month end */
  const day = d => Date.parse(d + 'T00:00:00Z') / 864e5; const asAt = F.monthsList[N - 1].to;
  const bills = F.bills.filter(b => Math.abs(b.out) > 0.005).map(b => ({ ...b, od: Math.round(day(asAt) - day(b.d) - b.days) }));
  const bucket = od => od <= 0 ? 0 : od <= 30 ? 1 : od <= 60 ? 2 : od <= 90 ? 3 : od <= 180 ? 4 : 5;
  const ageing = Object.fromEntries(['ar', 'ap'].map(kind => { const b = [0, 0, 0, 0, 0, 0]; bills.filter(x => x.kind === kind).forEach(x => b[bucket(x.od)] += x.out); return [kind, b]; }));
  return { pl, bs, channels, stock, ageing, asAt, bills, mv, close, isPL: n => PL.includes(head[n]) };
};
