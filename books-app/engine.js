/* Accounting engine: turns a company dataset (from tally.js or the connector feed) into
   P&L, Balance Sheet, MIS, receivables / payables and drill-down lists.
   Every figure is a sum of voucher lines or Tally balances; nothing is estimated. */
(function (root) {
'use strict';
const E = {};
const r2 = v => Math.round(v * 100) / 100;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
E.MON = MON;

/* ---------- financial-statement heads ---------- */
E.HEADS = {
  sales: { l: 'Gross Sales', st: 'pl', side: 'rev' }, disc: { l: 'Sales Discounts', st: 'pl', side: 'rev' }, ret: { l: 'Sales Returns', st: 'pl', side: 'rev' },
  purch: { l: 'Purchases', st: 'pl', side: 'cogs' }, dexp: { l: 'Direct Expenses', st: 'pl', side: 'cogs' },
  emp: { l: 'Employee Expenses', st: 'pl', side: 'opex' }, mkt: { l: 'Marketing Expenses', st: 'pl', side: 'opex' }, log: { l: 'Logistics Expenses', st: 'pl', side: 'opex' },
  rent: { l: 'Rent', st: 'pl', side: 'opex' }, prof: { l: 'Professional Fees', st: 'pl', side: 'opex' }, soft: { l: 'Software Expenses', st: 'pl', side: 'opex' },
  admin: { l: 'Administrative Expenses', st: 'pl', side: 'opex' }, oexp: { l: 'Other Operating Expenses', st: 'pl', side: 'opex' },
  oinc: { l: 'Other Income', st: 'pl', side: 'oinc' }, dep: { l: 'Depreciation', st: 'pl', side: 'dep' }, fin: { l: 'Finance Cost', st: 'pl', side: 'fin' }, tax: { l: 'Tax Expense', st: 'pl', side: 'tax' },
  fa: { l: 'Fixed Assets', st: 'bs', side: 'A' }, inv: { l: 'Investments', st: 'bs', side: 'A' }, stock: { l: 'Inventory', st: 'bs', side: 'A' }, recv: { l: 'Trade Receivables', st: 'bs', side: 'A' },
  cash: { l: 'Cash and Bank', st: 'bs', side: 'A' }, loans: { l: 'Loans and Advances', st: 'bs', side: 'A' }, gst: { l: 'GST & Tax Receivable', st: 'bs', side: 'A' }, oca: { l: 'Other Current Assets', st: 'bs', side: 'A' },
  cap: { l: 'Share Capital', st: 'bs', side: 'L' }, res: { l: 'Reserves and Surplus', st: 'bs', side: 'L' }, borr: { l: 'Borrowings', st: 'bs', side: 'L' }, pay: { l: 'Trade Payables', st: 'bs', side: 'L' },
  stat: { l: 'Statutory Liabilities', st: 'bs', side: 'L' }, dt: { l: 'Duties & Taxes (by balance: receivable or payable)', st: 'bs', side: 'X' }, prov: { l: 'Provisions', st: 'bs', side: 'L' }, ocl: { l: 'Other Current Liabilities', st: 'bs', side: 'L' },
  unm: { l: 'Not mapped', st: 'none', side: 'none' }
};
E.STOCK_SRC = { sku: 'Derived from SKU COGS', man: 'Entered in Stock updates', tally: 'From Tally', carry: 'No value for this month: carried from an earlier month', none: 'Not supplied: taken equal to opening stock' };
E.OPEX = ['emp', 'mkt', 'log', 'rent', 'prof', 'soft', 'admin', 'oexp'];
E.ASSETS = ['fa', 'inv', 'stock', 'recv', 'cash', 'loans', 'gst', 'oca'];
E.LIABS = ['cap', 'res', 'borr', 'pay', 'stat', 'prov', 'ocl'];

const IND_RULES = [
  ['dep', /depreciat|amorti[sz]/], ['tax', /income tax|tax expense|deferred tax|current tax/],
  ['fin', /interest|bank charge|finance charge|financ|processing fee|\bloan/],
  ['emp', /salar|wages|employee|staff|bonus|gratuity|provident|\bpf\b|esic|\besi\b|director.{0,8}remun|incentive|stipend|welfare|payroll/],
  ['log', /freight|courier|logistic|transport|shipping|delivery|carriage|cartage|warehous|storage|\b3pl\b|porter/],
  ['mkt', /marketing|advertis|\bads?\b|promotion|campaign|influencer|sampling|brand|channel spend|commission|platform|listing|off invoice|non-margin|margin/],
  ['soft', /software|subscription|saas|zoho|google work|aws|hosting|domain|licen[cs]e/],
  ['prof', /professional|legal|audit|consult|compliance|\broc\b|retainer/],
  ['rent', /\brent\b|lease|electric|utilit|water charge|power/],
  ['admin', /office|admin|printing|stationer|telephone|internet|mobile|travel|conveyance|repair|maintenance|insurance|postage|corporate|general|membership|fees|seminar|misc/]
];
E.defaultHead = (name, path) => {
  const prim = path[path.length - 1]; const p = path.join(' | ').toLowerCase(); const n = name.toLowerCase();
  const inPath = g => path.includes(g);
  switch (prim) {
    case 'Sales Accounts': case 'Direct Incomes': return /return/.test(n) ? 'ret' : /discount/.test(n) ? 'disc' : 'sales';
    case 'Indirect Incomes': return 'oinc';
    case 'Purchase Accounts': return 'purch';
    case 'Direct Expenses': return 'dexp';
    case 'Indirect Expenses': {
      for (const s of [n, ...path.slice(0, -1).map(g => g.toLowerCase())]) for (const [h, re] of IND_RULES) if (re.test(s)) return h;
      return 'oexp';
    }
    case 'Fixed Assets': return 'fa';
    case 'Investments': return 'inv';
    case 'Misc. Expenses (ASSET)': return 'oca';
    case 'Current Assets':
      if (inPath('Stock-in-Hand')) return 'stock'; if (inPath('Sundry Debtors')) return 'recv';
      if (inPath('Bank Accounts') || inPath('Cash-in-Hand')) return 'cash';
      if (inPath('Loans & Advances (Asset)') || inPath('Deposits (Asset)')) return 'loans';
      if (/gst|igst|cgst|sgst|\bitc\b|tds|tcs|input tax|revenue/.test(n + ' ' + p)) return 'gst';
      return 'oca';
    case 'Capital Account': return /reserve|surplus|premium/.test(p) ? 'res' : 'cap';
    case 'Loans (Liability)': return 'borr';
    case 'Current Liabilities':
      if (inPath('Sundry Creditors')) return 'pay'; if (inPath('Duties & Taxes')) return 'dt'; if (inPath('Provisions')) return 'prov';
      if (/\btds\b|\btcs\b|provident|\bpf\b|esic|\besi\b|professional tax|\bgst\b/.test(n)) return 'stat';
      return 'ocl';
    case 'Suspense A/c': case 'Branch / Divisions': return 'ocl';
    default: return 'unm';
  }
};
const CHAN_RULES = [
  ['Amazon', /amazon/], ['Flipkart', /flipkart/], ['Zepto', /zepto/], ['Blinkit', /blinkit|blink commerce|grofers/], ['Swiggy Instamart', /swiggy|instamart/],
  ['BigBasket', /big ?basket/], ['Own Website / Shopify', /shopify|website|\bd2c\b|own store/], ['Exports', /export/],
  ['Offline', /offline|retail store|counter|cash sale/], ['B2B', /b2b|distributor|wholesale|general trade|modern trade/]
];
E.CHANNELS = ['Own Website / Shopify', 'Amazon', 'Flipkart', 'Zepto', 'Blinkit', 'Swiggy Instamart', 'BigBasket', 'Offline', 'B2B', 'Exports', 'Other'];
E.defaultChannel = (name, path) => { const s = [name, ...path].join(' | ').toLowerCase(); for (const [c, re] of CHAN_RULES) if (re.test(s)) return c; return 'Other'; };
E.baseType = t => { const s = t.toLowerCase(); if (/credit note|^cn\b|^cn-|sales return/.test(s)) return 'cn'; if (/debit note|^dn\b|^dn-|purchase return/.test(s)) return 'dn'; if (/^sales|invoice/.test(s)) return 'sales'; if (/purchase|expense/.test(s)) return 'purch'; if (/receipt/.test(s)) return 'rcpt'; if (/payment/.test(s)) return 'pay'; if (/contra/.test(s)) return 'contra'; if (/journal/.test(s)) return 'jnl'; return 'other'; };
E.BT = { sales: 'Sales', purch: 'Purchase', cn: 'Credit Note', dn: 'Debit Note', rcpt: 'Receipt', pay: 'Payment', contra: 'Contra', jnl: 'Journal', other: 'Other' };

/* ---------- model ---------- */
/* cfg: { head:{ledger:h}, ghead:{group:h}, chan:{ledger:c}, vt:{type:bt}, credit:{party:days}, arDays, apDays,
          stock:{open0:{v,..}, close:{'YYYY-MM':{v,..}}}, adj:[{id, mk, h, amt, grp, off, offGrp, note, by, at}] }
   Manual stock values and adjustments never touch the imported Tally data (ds): stock values replace Tally's
   month-end stock in the stock functions, and each adjustment becomes one balanced "Manual adjustment" voucher
   on its own ledgers, so it is counted once and flows through every report. opt.system = Tally figures only. */
E.CR_HEADS = ['sales', 'oinc', 'cap', 'res', 'borr', 'pay', 'stat', 'prov', 'ocl'];
E.adjLedger = (h, grp) => `Manual adjustment · ${E.HEADS[h] ? E.HEADS[h].l : h}${grp ? ' · ' + grp : ''}`;
E.adjOffLedger = (h, grp) => `Manual adjustment offset · ${E.HEADS[h] ? E.HEADS[h].l : h}${grp ? ' · ' + grp : ''}`;
E.model = (ds, cfg = {}, opt = {}) => {
  const M = { ds, cfg, company: ds.company, system: !!opt.system };
  M.months = ds.months.map(m => { const y = +m.to.slice(0, 4), k = +m.to.slice(5, 7) - 1; return { ...m, y, m: k, label: `${MON[k]} ${String(y).slice(2)}`, long: `${MON[k]} ${y}` }; });
  const NM = M.NM = M.months.length;
  const pathOf = (g, seen = new Set()) => { const out = []; while (g && !seen.has(g)) { seen.add(g); out.push(g); g = ds.groups[g] ? ds.groups[g].parent : null; } return out; };
  M.pathOf = pathOf;
  const names = Object.keys(ds.ledgers);
  /* manual adjustments: their own ledgers and vouchers, appended after the Tally ones */
  const mkTo = {}; M.months.forEach(m => mkTo[m.key] = m.to);
  const adjs = opt.system ? [] : (cfg.adj || []).filter(x => x && mkTo[x.mk] && E.HEADS[x.h] && E.HEADS[x.off] && Math.abs(+x.amt) > 0.004);
  const synth = {}; const synV = [];
  adjs.forEach(x => {
    const ln = E.adjLedger(x.h, x.grp), on = E.adjOffLedger(x.off, x.offGrp);
    synth[ln] = synth[ln] || { parent: x.grp || null, head: x.h }; synth[on] = synth[on] || { parent: x.offGrp || null, head: x.off };
    const dr = E.CR_HEADS.includes(x.h) ? -(+x.amt) : +x.amt; /* +amt raises the head as reported */
    synV.push({ d: mkTo[x.mk], t: 'Manual adjustment', n: 'ADJ-' + x.id, adj: x.id, l: [[ln, dr], [on, -dr]] });
  });
  const allNames = names.concat(Object.keys(synth).filter(n => !ds.ledgers[n]));
  const L = M.L = allNames.map((n, i) => {
    const sy = synth[n] && !ds.ledgers[n];
    const l = sy ? { parent: synth[n].parent && ds.groups[synth[n].parent] ? synth[n].parent : null, src: 'adj' } : ds.ledgers[n]; const path = l.parent ? pathOf(l.parent) : [];
    if (sy) return { i, n, parent: l.parent, path, prim: path[path.length - 1] || null, head: synth[n].head, how: 'manual', src: 'adj', chan: null };
    const prim = path[path.length - 1] || null;
    let head = cfg.head && cfg.head[n]; let how = head ? 'ledger' : null;
    if (!head && cfg.ghead) for (const g of path) if (cfg.ghead[g]) { head = cfg.ghead[g]; how = 'group'; break; }
    if (!head) { const as = prim && ds.groups[prim] && ds.groups[prim].as; head = E.defaultHead(n, as ? path.concat(as) : path); how = 'rule'; }
    return { i, n, parent: l.parent, path, prim, head, how, src: l.src, chan: null };
  });
  const LI = M.LI = {}; L.forEach(l => LI[l.n] = l.i);
  L.forEach(l => { if (['sales', 'disc', 'ret'].includes(l.head)) l.chan = (cfg.chan && cfg.chan[l.n]) || E.defaultChannel(l.n, l.path); });
  const mIdx = {}; M.months.forEach((m, k) => mIdx[m.key] = k);
  /* vouchers + postings */
  const typeOf = t => { const b = ds.vtypes && ds.vtypes[t] ? E.baseType(ds.vtypes[t]) : 'other'; return b === 'other' ? E.baseType(t) : b; };
  const V = M.V = ds.vouchers.map((v, i) => ({ i, d: v.d, t: v.t, n: v.n, r: v.r, f: v.f, bt: (cfg.vt && cfg.vt[v.t]) || typeOf(v.t), m: mIdx[v.d.slice(0, 7)], l: v.l, it: v.it, nar: v.nar }));
  synV.forEach(v => V.push({ i: V.length, d: v.d, t: v.t, n: v.n, adj: v.adj, bt: 'jnl', m: mIdx[v.d.slice(0, 7)], l: v.l }));
  M.nAdj = synV.length;
  const PV = [], PL = [], PA = [], PM = [];
  V.forEach(v => v.l.forEach(([n, a]) => { PV.push(v.i); PL.push(LI[n]); PA.push(a); PM.push(v.m); }));
  M.P = { v: Int32Array.from(PV), l: Int32Array.from(PL), a: Float64Array.from(PA), m: Int16Array.from(PM), n: PV.length };
  M.byL = L.map(() => []); for (let p = 0; p < M.P.n; p++) M.byL[M.P.l[p]].push(p);
  M.mv = L.map(() => new Float64Array(NM)); for (let p = 0; p < M.P.n; p++) M.mv[M.P.l[p]][M.P.m[p]] += M.P.a[p];
  M.open = L.map(l => l.src === 'adj' ? 0 : ds.open[l.n] || 0);
  /* party of a voucher: first debtor / creditor line */
  V.forEach(v => { let pr = null, cash = null; for (const [n] of v.l) { const h = L[LI[n]].head; if (!pr && (h === 'recv' || h === 'pay')) pr = n; if (!cash && h === 'cash') cash = n; } v.party = pr; v.cash = cash; });
  /* stock */
  /* stock: Tally values, then manual values where entered (opening only for the first month; a later month opens
     with the previous month's closing, so one value can never be counted twice) */
  const osSys = ds.special.openStock || 0; const so = opt.system ? null : cfg.stock || null;
  const os = so && so.open0 && so.open0.v != null && isFinite(+so.open0.v) ? +so.open0.v : osSys;
  M.stockSys = { open0: osSys, close: M.months.map((_, k) => { const c = ds.special.closeStock && ds.special.closeStock[k]; return c == null ? null : c; }) };
  M.stockMan = { open0: os !== osSys || (so && so.open0 && so.open0.v != null) ? os : null, close: M.months.map(m => so && so.close && so.close[m.key] && so.close[m.key].v != null && isFinite(+so.close[m.key].v) ? +so.close[m.key].v : null) };
  M.stockClose = M.months.map((_, k) => M.stockMan.close[k] ?? M.stockSys.close[k]);
  M.plOpenAdj = os - osSys; /* a revised opening stock is last year's profit too: reserves move with it */
  M.stockOpenAt = a => a === 0 ? os : (M.stockClose[a - 1] ?? M.stockOpenAt(a - 1));
  M.stockCloseAt = b => M.stockClose[b] ?? M.stockOpenAt(b);
  M.stockKnown = M.stockClose.some(x => x != null);
  M.overrides = M.nAdj + M.stockMan.close.filter(x => x != null).length + (M.stockMan.open0 != null ? 1 : 0);
  /* SKU COGS basis (management choice): in months where every unit sold is priced, closing stock is derived as
     opening + purchases + direct expenses − SKU COGS, so COGS = SKU COGS and the balance sheet still balances.
     The system model (opt.system) never applies it: the Tally checks always see Tally's own figures. */
  M.skuMonths = [];
  const SKm = typeof SK !== 'undefined' ? SK : null;
  if (!opt.system && SKm && cfg.sku && cfg.sku.basis === 'sku') {
    SKm.monthBasis(M).forEach(x => { if (x.cogs == null) return; const k = x.k; const pd = sumHead(M, 'purch', k, k) + sumHead(M, 'dexp', k, k); M.stockClose[k] = r2(M.stockOpenAt(k) + pd - x.cogs); M.skuMonths.push(k); });
    if (M.skuMonths.length) { M.stockKnown = true; M.overrides += M.skuMonths.length; }
  }
  M.stockSrc = b => M.skuMonths.includes(b) ? 'sku' : M.stockMan.close[b] != null ? 'man' : M.stockSys.close[b] != null ? 'tally' : M.stockClose.slice(0, b).some(x => x != null) ? 'carry' : 'none';
  M.unmapped = L.filter(l => l.head === 'unm' && (M.open[l.i] || M.byL[l.i].length));
  return M;
};

/* ---------- the MIS view: branch transfers left out ----------
   Goods sent between a company's own branches are sales and purchases in Tally (GST needs the invoices) but not business
   with anyone outside. Left out: every income and cost line of invoices, credit and debit notes whose other side is a ledger
   under Tally's group "Branch / Divisions" and that have no outside party or bank on them (costs too: one branch may recharge
   another, as income here and as an expense there); plus ledgers the user always leaves out, less ledgers
   the user keeps (cfg.ict[ledger] = true / false). Postings keep their numbers, so every drill-down works on either view.
   Only MIS pages use this; statutory statements, balances and the checks against Tally use the full model. */
E.TRANSFER_HEADS = ['sales', 'ret', 'disc', 'purch'];
E.misModel = F => {
  const set = (F.cfg && F.cfg.ict) || {}, INC = new Set(['sales', 'ret', 'disc', 'oinc']), pl = F.L.map(l => !!E.HEADS[l.head] && E.HEADS[l.head].st === 'pl'), br = new Set(F.L.filter(l => l.path.includes('Branch / Divisions')).map(l => l.n)), INV = new Set(['sales', 'purch', 'cn', 'dn']);
  if (!br.size && !Object.values(set).some(x => x === true)) return F;
  const outP = new Set(), outV = new Set(), by = {}, s = new Float64Array(F.NM), p = new Float64Array(F.NM);
  const isBr = F.V.map(v => INV.has(v.bt) && !v.adj && !v.party && !v.cash && v.l.some(x => br.has(x[0])));
  for (let q = 0; q < F.P.n; q++) { const l = F.L[F.P.l[q]]; if (!pl[l.i]) continue; const vi = F.P.v[q], u = set[l.n]; if (F.V[vi].adj || !(u === true || (u !== false && isBr[vi]))) continue; outP.add(q); outV.add(vi); const a = F.P.a[q], m = F.P.m[q]; if (INC.has(l.head)) s[m] -= a; else p[m] += a; by[l.n] = (by[l.n] || 0) + 1; }
  if (!outP.size) return F;
  const M = {}; Object.keys(F).forEach(k => { if (k[0] !== '_' && k !== 'ext') M[k] = F[k]; }); Object.defineProperty(M, 'ext', { get: () => F.ext, set: v => { F.ext = v; }, enumerable: true });
  M.full = F; M.outP = outP; M.outV = outV; const hit = new Set([...outP].map(q => F.P.l[q]));
  M.byL = F.byL.map((x, i) => hit.has(i) ? x.filter(q => !outP.has(q)) : x); M.mv = F.mv.map((x, i) => { if (!hit.has(i)) return x; const o = new Float64Array(F.NM); M.byL[i].forEach(q => { o[F.P.m[q]] += F.P.a[q]; }); return o; });
  const sum = (x, a, b) => { let z = 0; for (let k = a; k <= b; k++) z += x[k]; return z; }; M.ict = { by, n: outV.size, sales: (a, b) => sum(s, a, b), purch: (a, b) => sum(p, a, b) };
  return M;
};

/* ---------- sums ---------- */
const sumL = (M, i, a, b) => { let s = 0; const mv = M.mv[i]; for (let k = a; k <= b; k++) s += mv[k]; return s; };
E.sumL = sumL;
E.bal = (M, i, b) => b < 0 ? M.open[i] : M.open[i] + sumL(M, i, 0, b); // Dr-positive closing at month b
E.ledgersOf = (M, h) => M.L.filter(l => l.head === h);
const sumHead = (M, h, a, b) => E.ledgersOf(M, h).reduce((s, l) => s + sumL(M, l.i, a, b), 0);

/* ---------- P&L for months a..b ---------- */
E.pl = (M, a, b) => {
  const R = {};
  let gross = 0, cn = 0, adj = 0;
  for (const l of E.ledgersOf(M, 'sales')) for (const p of M.byL[l.i]) { const m = M.P.m[p]; if (m < a || m > b) continue; const x = M.P.a[p]; if (x < 0) gross -= x; else if (M.V[M.P.v[p]].bt === 'cn') cn += x; else adj += x; }
  R.gross = gross; R.cn = cn; R.adj = adj; R.disc = sumHead(M, 'disc', a, b); R.ret = sumHead(M, 'ret', a, b);
  R.rev = gross - cn - adj - R.disc - R.ret;
  R.purch = sumHead(M, 'purch', a, b); R.dexp = sumHead(M, 'dexp', a, b);
  R.os = M.stockOpenAt(a); R.cs = M.stockCloseAt(b); R.dstock = R.os - R.cs;
  R.cogs = R.purch + R.dexp + R.dstock;
  R.gp = R.rev - R.cogs; R.gpp = R.rev ? R.gp / R.rev * 100 : null;
  E.OPEX.forEach(h => R[h] = sumHead(M, h, a, b));
  R.opex = E.OPEX.reduce((s, h) => s + R[h], 0);
  R.ebitda = R.gp - R.opex; R.ebitdap = R.rev ? R.ebitda / R.rev * 100 : null;
  R.oinc = -sumHead(M, 'oinc', a, b); R.dep = sumHead(M, 'dep', a, b);
  R.ebit = R.ebitda + R.oinc - R.dep; R.fin = sumHead(M, 'fin', a, b);
  R.pbt = R.ebit - R.fin; R.tax = sumHead(M, 'tax', a, b); R.pat = R.pbt - R.tax; R.patp = R.rev ? R.pat / R.rev * 100 : null;
  R.unm = M.L.filter(l => l.head === 'unm').reduce((s, l) => s + sumL(M, l.i, a, b), 0);
  return R;
};
E.plMonths = (M, a = 0, b = M.NM - 1) => { const o = []; for (let k = a; k <= b; k++) o.push(E.pl(M, k, k)); return o; };

/* ---------- Balance sheet at end of month b ---------- */
E.bs = (M, b) => { M = M.full || M; /* balances always from the full books */
  const R = { dtA: 0 }; E.ASSETS.concat(E.LIABS).forEach(h => R[h] = 0);
  const det = {}; const add = (h, i, v) => { R[h] += v; (det[h] = det[h] || []).push([i, v]); };
  M.L.forEach(l => {
    const H = E.HEADS[l.head]; if (!H || H.st !== 'bs') return;
    const v = E.bal(M, l.i, b); if (Math.abs(v) < 0.005) return;
    if (l.head === 'dt') { if (v > 0) { add('gst', l.i, v); R.dtA += v; } else add('stat', l.i, -v); }
    else if (H.side === 'A') add(l.head, l.i, v); else add(l.head, l.i, -v);
  });
  R.closingStock = b < 0 ? M.stockOpenAt(0) : M.stockCloseAt(b); R.stock += R.closingStock;
  const ytd = b < 0 ? 0 : E.pl(M, 0, b).pat; R.plOpen = -(M.ds.special.plOpen || 0) + (M.plOpenAdj || 0); R.profit = ytd; R.plres = R.plOpen + ytd; R.res += R.plres;
  R.assets = E.ASSETS.reduce((s, h) => s + R[h], 0); R.liabs = E.LIABS.reduce((s, h) => s + R[h], 0);
  R.diff = r2(R.assets - R.liabs); R.det = det;
  return R;
};

/* ---------- receivables / payables (first-in-first-out matching) ---------- */
E.BUCKETS = ['Not Due', '0–30', '31–60', '61–90', '91–180', '180+'];
E.bucketOf = od => od <= 0 ? 0 : od <= 30 ? 1 : od <= 60 ? 2 : od <= 90 ? 3 : od <= 180 ? 4 : 5;
const dnum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
E.dnum = dnum;
const addDays = (d, n) => { const t = new Date((dnum(d) + n) * 864e5); return t.toISOString().slice(0, 10); };
E.addDays = addDays;
/* kind 'ar' (debtors) or 'ap' (creditors); b = month index (as-of month end) */
E.party = (M, i, kind, b) => {
  const sign = kind === 'ar' ? 1 : -1; const asOf = M.months[b].to; const fy0 = M.months[0].from;
  const days = (M.cfg.credit && M.cfg.credit[M.L[i].n]) ?? (kind === 'ar' ? (M.cfg.arDays ?? 30) : (M.cfg.apDays ?? 30));
  const bills = [], cred = [];
  const o = M.open[i] * sign;
  if (o > 0.005) bills.push({ d: fy0, ref: 'Opening balance', amt: o, v: -1 }); else if (o < -0.005) cred.push({ amt: -o });
  const ps = M.byL[i].filter(p => M.P.m[p] <= b).sort((x, y) => M.V[M.P.v[x]].d < M.V[M.P.v[y]].d ? -1 : M.V[M.P.v[x]].d > M.V[M.P.v[y]].d ? 1 : x - y);
  for (const p of ps) { const a = M.P.a[p] * sign, v = M.V[M.P.v[p]]; if (a > 0) bills.push({ d: v.d, ref: v.n || v.t, amt: a, v: v.i, p }); else if (a < 0) cred.push({ amt: -a, d: v.d, v: v.i }); }
  let pool = cred.reduce((s, c) => s + c.amt, 0); const settle = [];
  bills.forEach(x => { const s = Math.min(pool, x.amt); x.paid = s; x.out = r2(x.amt - s); pool -= s; x.due = addDays(x.d, days); x.od = dnum(asOf) - dnum(x.due); x.bk = E.bucketOf(x.od); });
  const open = bills.filter(x => x.out > 0.005);
  const adv = r2(pool);
  const buckets = E.BUCKETS.map(() => 0); open.forEach(x => buckets[x.bk] += x.out);
  const bal = r2(E.bal(M, i, b) * sign);
  return { i, name: M.L[i].n, bal, bills, open, adv, buckets, overdue: buckets.slice(1).reduce((s, v) => s + v, 0), over90: buckets[4] + buckets[5], days };
};
/* period movement summary for a party */
E.partyMove = (M, i, kind, a, b) => {
  const sign = kind === 'ar' ? 1 : -1; const R = { open: E.bal(M, i, a - 1) * sign, inv: 0, cash: 0, note: 0, adj: 0 };
  for (const p of M.byL[i]) { const m = M.P.m[p]; if (m < a || m > b) continue; const x = M.P.a[p] * sign, bt = M.V[M.P.v[p]].bt;
    if (kind === 'ar') { if (bt === 'sales' && x > 0) R.inv += x; else if (bt === 'rcpt' && x < 0) R.cash -= x; else if (bt === 'cn' && x < 0) R.note -= x; else R.adj -= x; }
    else { if (bt === 'purch' && x > 0) R.inv += x; else if (bt === 'pay' && x < 0) R.cash -= x; else if (bt === 'dn' && x < 0) R.note -= x; else R.adj -= x; } }
  R.close = R.open + R.inv - R.cash - R.note - R.adj; return R;
};
E.partiesOf = (M, kind) => M.L.filter(l => l.head === (kind === 'ar' ? 'recv' : 'pay'));
/* Ageing source: Tally bill-wise outstandings when imported; an opt-in estimate otherwise; else none (balances only). */
E.ageSrc = (M, kind) => M.ds.bills && M.ds.bills[kind] ? 'bills' : M.cfg.estAge ? 'est' : 'none';
E.ageing = (M, kind, b) => {
  const src = E.ageSrc(M, kind); if (src === 'est') return Object.assign(E.ageingEst(M, kind, b), { src });
  const key = 'x' + kind + b; M._ag = M._ag || {}; if (M._ag[key]) return M._ag[key];
  const sign = kind === 'ar' ? 1 : -1; const byP = new Map();
  E.partiesOf(M, kind).forEach(l => { const bal = r2(E.bal(M, l.i, b) * sign); if (Math.abs(bal) > 0.5) byP.set(l.n, { i: l.i, name: l.n, bal, open: [], bills: [], adv: 0, buckets: E.BUCKETS.map(() => 0), overdue: 0, over90: 0, days: null }); });
  let asAt = null, billTot = 0, unmatched = 0;
  if (src === 'bills') { const B = M.ds.bills[kind]; asAt = B.asAt || M.months[b].to;
    /* exports differ in how they sign bills (payables as plain positive amounts, as negatives, or marked Cr). The ledgers
       decide: when the bills add up to the opposite sign of these parties' ledger balances, the file uses the other convention. */
    const led = [...byP.values()].reduce((s, r) => s + r.bal, 0), raw = B.rows.reduce((s, x) => s + x.amt * sign, 0); const bsg = raw * led < 0 ? -sign : sign;
    B.rows.forEach(x => { const amt = x.amt * bsg; const due = x.due || x.d; const od = x.od != null ? x.od : (due ? dnum(asAt) - dnum(due) : 0); const bill = { ref: x.ref, d: x.d, due: x.due, amt, paid: 0, out: amt, od, bk: E.bucketOf(od), v: -1, row: x.row };
      let r = byP.get(x.party); if (!r) { const i = M.LI[x.party]; r = { i: i == null ? -1 : i, name: x.party, bal: i == null ? 0 : r2(E.bal(M, i, b) * sign), open: [], bills: [], adv: 0, buckets: E.BUCKETS.map(() => 0), overdue: 0, over90: 0, days: null }; if (i == null) unmatched++; byP.set(x.party, r); }
      if (amt >= 0) { r.open.push(bill); r.bills.push(bill); r.buckets[bill.bk] += amt; } else r.adv += -amt; billTot += amt; });
    byP.forEach(r => { r.overdue = r.buckets.slice(1).reduce((s, v) => s + v, 0); r.over90 = r.buckets[4] + r.buckets[5]; }); }
  const rows = [...byP.values()]; const buckets = E.BUCKETS.map((_, k) => rows.reduce((s, r) => s + r.buckets[k], 0));
  return (M._ag[key] = { src, asAt, rows, buckets, total: rows.reduce((s, r) => s + r.bal, 0), billTot, unmatched, overdue: buckets.slice(1).reduce((s, v) => s + v, 0), over90: buckets[4] + buckets[5], adv: rows.reduce((s, r) => s + r.adv, 0) });
};
E.ageingEst = (M, kind, b) => {
  const key = kind + b; M._ag = M._ag || {}; if (M._ag[key]) return M._ag[key];
  const rows = E.partiesOf(M, kind).map(l => E.party(M, l.i, kind, b)).filter(r => Math.abs(r.bal) > 0.5 || r.open.length);
  /* Unallocated credits (settlement clearing ledgers, on-account receipts) settle the oldest open bills
     of other ledgers in the same Tally group, unless switched off in Settings › Credit terms. */
  if (M.cfg.pool !== false) {
    const byG = new Map(); rows.forEach(r => { const g = M.L[r.i].parent; (byG.get(g) || byG.set(g, []).get(g)).push(r); });
    byG.forEach(rs => {
      let pool = rs.reduce((s, r) => s + r.adv, 0); if (pool < 0.5) return;
      const bills = []; rs.forEach(r => r.open.forEach(x => bills.push({ x, r }))); bills.sort((p, q) => p.x.d < q.x.d ? -1 : p.x.d > q.x.d ? 1 : 0);
      for (const { x, r } of bills) { if (pool < 0.005) break; const s = Math.min(pool, x.out); x.out = r2(x.out - s); x.pooled = (x.pooled || 0) + s; pool -= s; }
      let left = pool; rs.forEach(r => { const keep = Math.min(r.adv, left); r.adv = r2(keep); left -= keep; });
      rs.forEach(r => { r.open = r.open.filter(x => x.out > 0.005); r.buckets = E.BUCKETS.map(() => 0); r.open.forEach(x => r.buckets[x.bk] += x.out); r.overdue = r.buckets.slice(1).reduce((s, v) => s + v, 0); r.over90 = r.buckets[4] + r.buckets[5]; r.pooled = true; });
    });
  }
  const buckets = E.BUCKETS.map((_, k) => rows.reduce((s, r) => s + r.buckets[k], 0));
  const total = rows.reduce((s, r) => s + r.bal, 0);
  return (M._ag[key] = { rows, buckets, total, overdue: buckets.slice(1).reduce((s, v) => s + v, 0), over90: buckets[4] + buckets[5], adv: rows.reduce((s, r) => s + r.adv, 0) });
};

/* ---------- sales analysis ---------- */
E.salesLines = (M, a, b) => {
  const out = []; const S = new Set(['sales', 'disc', 'ret']);
  M.L.forEach(l => { if (!S.has(l.head)) return; for (const p of M.byL[l.i]) { const m = M.P.m[p]; if (m < a || m > b) continue; out.push(p); } });
  return out;
};
E.byChannel = (M, a, b) => { const r = {}; for (const p of E.salesLines(M, a, b)) { const l = M.L[M.P.l[p]]; r[l.chan] = (r[l.chan] || 0) - M.P.a[p]; } return r; };
E.channelMonths = (M, a, b) => { const chans = {}; for (const p of E.salesLines(M, a, b)) { const l = M.L[M.P.l[p]]; (chans[l.chan] = chans[l.chan] || new Array(M.NM).fill(0))[M.P.m[p]] -= M.P.a[p]; } return chans; };
E.customerOf = (M, v) => v.party && M.L[M.LI[v.party]].head === 'recv' ? v.party : v.cash ? 'Cash / bank sales' : 'No party on voucher';
E.byCustomer = (M, a, b) => { const r = {}; for (const p of E.salesLines(M, a, b)) { const c = E.customerOf(M, M.V[M.P.v[p]]); r[c] = (r[c] || 0) - M.P.a[p]; } return r; };
/* Customer-wise sales: every voucher with a sales, discount or returns line in months a..b, split the same way
   as the P&L (gross = sales-ledger credits; credit notes and returns; discounts; other adjustments), plus the
   GST and other lines of invoices and credit notes. Sum of net over all customers = P&L net revenue. */
E.isGstL = l => ['dt', 'gst', 'stat'].includes(l.head) && /gst|igst|cgst|sgst|utgst|\bcess\b/i.test(l.n + ' ' + l.path.join(' '));
E.customerSales = (M, a, b) => {
  const seen = new Set(); for (const p of E.salesLines(M, a, b)) seen.add(M.P.v[p]);
  const by = new Map();
  for (const vi of [...seen].sort((x, y) => x - y)) {
    const v = M.V[vi]; const inv = v.bt === 'sales' || v.bt === 'cn';
    const r = { v: vi, gross: 0, ret: 0, disc: 0, adj: 0, gst: 0, oth: 0 };
    /* the customer side: debtor ledger, else bank / cash, else (invoices only) the largest other ledger, e.g. a branch account */
    const isRev = l => ['sales', 'ret', 'disc'].includes(l.head);
    let cp = v.party && M.L[M.LI[v.party]].head === 'recv' ? v.party : null, kind = cp ? 'debtor' : null;
    if (!cp && v.cash) { cp = v.cash; kind = 'cash'; }
    if (!cp && inv) { let big = 0; for (const [n, x] of v.l) { const l = M.L[M.LI[n]]; if (isRev(l) || E.isGstL(l) || Math.abs(x) <= big) continue; big = Math.abs(x); cp = n; } if (cp) kind = 'other'; }
    for (const [n, x] of v.l) {
      const l = M.L[M.LI[n]];
      if (l.head === 'sales') { if (x < 0) r.gross -= x; else if (v.bt === 'cn') r.ret += x; else r.adj += x; }
      else if (l.head === 'ret') r.ret += x;
      else if (l.head === 'disc') r.disc += x;
      else if (!inv || n === cp || l.head === 'recv' || l.head === 'cash') continue;
      else if (E.isGstL(l)) r.gst -= x;
      else r.oth -= x;
    }
    r.net = r.gross - r.ret - r.disc - r.adj; r.tot = r.net + r.gst + r.oth;
    const c = v.adj ? 'Manual adjustments' : kind === 'debtor' || kind === 'other' ? cp : kind === 'cash' ? 'Cash / bank sales' : 'No party on voucher';
    const e = by.get(c) || { name: c, kind: v.adj ? 'adj' : kind || 'none', li: kind === 'debtor' || kind === 'other' ? M.LI[cp] : null, gross: 0, ret: 0, disc: 0, adj: 0, net: 0, gst: 0, oth: 0, tot: 0, inv: 0, cn: 0, vs: [] };
    ['gross', 'ret', 'disc', 'adj', 'net', 'gst', 'oth', 'tot'].forEach(k => e[k] += r[k]);
    if (v.bt === 'sales') e.inv++; else if (v.bt === 'cn') e.cn++;
    e.vs.push(r); by.set(c, e);
  }
  return [...by.values()];
};
E.vendorOf = (M, v) => v.party ? v.party : v.cash ? 'Paid from bank / cash' : (v.bt === 'jnl' ? 'Journal entry' : 'No party on voucher');

/* ---------- postings filter for drill-down ---------- */
E.postings = (M, { ledgers, a = 0, b = M.NM - 1, sign, bt }) => {
  const out = []; for (const i of ledgers) for (const p of M.byL[i]) { const m = M.P.m[p]; if (m < a || m > b) continue; const x = M.P.a[p]; if (sign === 'cr' && x >= 0) continue; if (sign === 'dr' && x <= 0) continue; const v = M.V[M.P.v[p]]; if (bt && !bt(v)) continue; out.push(p); }
  return out;
};

/* ---------- cash flow ---------- */
/* Indirect method from balance-sheet movements between the end of month a-1 and month b.
   Ties to the change in cash and bank by construction; any gap is the balance-sheet difference. */
E.CF_WC = [['recv', 'trade receivables'], ['stock', 'inventories'], ['loans', 'loans and advances'], ['gst', 'GST and tax receivable'], ['oca', 'other current assets'], ['pay', 'trade payables'], ['stat', 'statutory liabilities (GST, TDS, PF)'], ['prov', 'provisions'], ['ocl', 'other current liabilities']];
E.cfs = (M, a, b) => { M = M.full || M;
  const B0 = E.bs(M, a - 1), B1 = E.bs(M, b), R = E.pl(M, a, b); const d = h => B1[h] - B0[h];
  const asset = h => E.HEADS[h].side === 'A';
  const C = { pbt: R.pbt, dep: R.dep, fin: R.fin, oinc: R.oinc, tax: R.tax, pat: R.pat };
  C.opBefore = C.pbt + C.dep + C.fin - C.oinc;
  C.wc = {}; E.CF_WC.forEach(([h]) => C.wc[h] = asset(h) ? -d(h) : d(h));
  C.wcTot = Object.values(C.wc).reduce((s, v) => s + v, 0);
  C.cfo = C.opBefore + C.wcTot - C.tax;
  C.capex = -(d('fa') + R.dep); C.invest = -d('inv'); C.oincIn = C.oinc; C.cfi = C.capex + C.invest + C.oincIn;
  C.borr = d('borr'); C.cap = d('cap'); C.oeq = d('res') - R.pat; C.finOut = -R.fin; C.cff = C.borr + C.cap + C.oeq + C.finOut;
  C.net = C.cfo + C.cfi + C.cff; C.open = B0.cash; C.close = B1.cash; C.diff = r2(C.open + C.net - C.close);
  return C;
};
/* Direct method: every bank / cash voucher, classified by the ledger on the other side.
   Contra entries between bank and cash ledgers cancel out. */
E.CF_ACT = h => ['fa', 'inv', 'oinc'].includes(h) ? 'inv' : ['cap', 'res', 'borr', 'fin'].includes(h) ? 'fin' : 'op';
E.cfsDirect = (M, a, b) => {
  const cash = new Set(M.L.filter(l => l.head === 'cash').map(l => l.i));
  const by = new Map(); let tot = 0;
  const vs = new Set(); for (const i of cash) for (const p of M.byL[i]) { const m = M.P.m[p]; if (m >= a && m <= b) vs.add(M.P.v[p]); }
  for (const vi of vs) { const v = M.V[vi]; for (const [n, x] of v.l) { const i = M.LI[n]; if (cash.has(i)) continue; const e = by.get(i) || { i, v: 0, n: 0, vs: [] }; e.v -= x; e.n++; e.vs.push(vi); by.set(i, e); tot -= x; } }
  return { rows: [...by.values()], tot, vouchers: vs.size };
};

/* ---------- checks against Tally ---------- */
E.checks = M => {
  const ds = M.ds, out = [];
  let unbal = 0, ud = 0; const ul = []; M.V.forEach(v => { const s = v.l.reduce((t, x) => t + x[1], 0); if (Math.abs(s) > 0.05) { unbal++; ud += Math.abs(s); if (ul.length < 4) ul.push(`${v.t} ${v.n} (₹${s.toFixed(2)})`); } });
  out.push({ k: 'vch', ok: !unbal, warn: unbal && ud < 1000, l: 'Every voucher balances (debits = credits)', d: unbal ? `${unbal} voucher(s) in the export do not balance, ₹${ud.toFixed(2)} in all: ${ul.join(', ')}. Tally's own balances still agree, so check these vouchers' export.` : `${M.V.length.toLocaleString('en-IN')} vouchers checked` });
  /* ledger closings vs Trial Balance */
  let bad = 0, worst = 0, badL = []; let gworst = 0;
  Object.entries(ds.tbClose || {}).forEach(([n, arr]) => { const i = M.LI[n]; if (i == null) return; const pl = E.HEADS[M.L[i].head].st === 'pl';
    arr.forEach((t, k) => { if (k >= M.NM) return; const mine = pl ? M.mv[i][k] : E.bal(M, i, k); const d = Math.abs(mine - t); if (d > 1) { bad++; worst = Math.max(worst, d); if (badL.length < 8 && !badL.includes(n)) badL.push(n); } }); });
  out.push({ k: 'tb', ok: !bad, l: 'Ledger balances match the Tally Trial Balance, every month', d: bad ? `${bad} ledger-month(s) differ (largest ₹${Math.round(worst).toLocaleString('en-IN')}): ${badL.join(', ')}` : `${Object.keys(ds.tbClose || {}).length} ledgers × ${M.NM} months agree` });
  if (ds.recon && ds.recon.pl && ds.recon.pl.netProfit) {
    const diffs = []; ds.recon.pl.periods.forEach((to, j) => { const k = M.months.findIndex(m => m.to === to); if (k < 0) return; const t = ds.recon.pl.netProfit[j]; const mine = E.pl(M, k, k).pat; if (Math.abs(mine - t) > 1) diffs.push(`${M.months[k].label}: ours ₹${Math.round(mine).toLocaleString('en-IN')} vs Tally ₹${Math.round(t).toLocaleString('en-IN')}`); });
    out.push({ k: 'pl', ok: !diffs.length, l: 'Net profit matches the Tally Profit & Loss, every month', d: diffs.length ? diffs.join('; ') : `${ds.recon.pl.periods.length} months agree` });
  }
  if (ds.recon && ds.recon.bs && ds.recon.bs.total) {
    const diffs = []; ds.recon.bs.periods.forEach((to, j) => { const k = M.months.findIndex(m => m.to === to); if (k < 0) return; const t = ds.recon.bs.total[j]; const B = E.bs(M, k); const mine = B.assets - B.dtA; if (Math.abs(mine - t) > 1) diffs.push(`${M.months[k].label}: ours ₹${Math.round(mine).toLocaleString('en-IN')} vs Tally ₹${Math.round(t).toLocaleString('en-IN')}`); });
    out.push({ k: 'bs', ok: !diffs.length, l: 'Balance-sheet total matches the Tally Balance Sheet, every month (Tally nets Duties & Taxes)', d: diffs.length ? diffs.join('; ') : `${ds.recon.bs.periods.length} month-ends agree` });
  }
  if (ds.tbGroups) {
    const gd = []; Object.entries(ds.tbGroups).forEach(([g, arr]) => { const ls = M.L.filter(l => l.path.includes(g)); const pl = ls.length && E.HEADS[ls[0].head].st === 'pl';
      arr.forEach((t, k) => { if (k >= M.NM) return; let s = ls.reduce((x, l) => x + (pl ? M.mv[l.i][k] : E.bal(M, l.i, k)), 0); if (M.pathOf('Current Assets').length && M.pathOf(g).length && (g === 'Current Assets')) s += ds.special.openStock || 0; if (Math.abs(s - t) > 1) { gworst = Math.max(gworst, Math.abs(s - t)); if (!gd.includes(g)) gd.push(g); } }); });
    out.push({ k: 'grp', ok: !gd.length, warn: gd.length && gworst < 1000, l: 'Group totals match the Tally Trial Balance, every month', d: gd.length ? `${gd.length} group(s) differ by up to ₹${Math.round(gworst).toLocaleString('en-IN')}: ${gd.slice(0, 8).join(', ')}. Usually one ledger sits in a different group in the ledger master than in Tally.` : `${Object.keys(ds.tbGroups).length} groups × ${M.NM} months agree` });
  }
  const bd = M.months.map((m, k) => ({ m: m.label, d: E.bs(M, k).diff })).filter(x => Math.abs(x.d) > 1);
  out.push({ k: 'bal', ok: !bd.length, l: 'Assets equal equity and liabilities at every month-end', d: bd.length ? bd.map(x => `${x.m}: difference ₹${Math.round(x.d).toLocaleString('en-IN')}`).join('; ') : 'Balanced' });
  out.push({ k: 'map', ok: !M.unmapped.length, l: 'Every ledger with a balance or entries is mapped to a statement head', d: M.unmapped.length ? `${M.unmapped.length} not mapped: ${M.unmapped.slice(0, 6).map(l => l.n).join(', ')}` : 'All mapped' });
  out.push({ k: 'stock', ok: M.stockKnown, warn: true, l: 'Closing stock is available for each month', d: M.stockKnown ? (ds.live ? 'From Tally\'s stock balance' : 'From the Tally Balance Sheet export') : 'Not supplied: closing stock taken as equal to opening stock, so COGS has no inventory change' });
  return out;
};

/* ---------- bank accounts: one row per bank, cash, cash-credit or overdraft ledger, as at month b ----------
   Candidates: every Cash and Bank ledger, plus Borrowings ledgers that Tally keeps as an overdraft or cash credit
   (by group or name). Term loans stay out. Type from Settings › Bank accounts (cfg.bankType), else from the
   Tally group and name. Balances are the same ledger balances the balance sheet uses, so totals reconcile. */
E.BANK_TYPES = { cur: 'Current account', sav: 'Savings account', od: 'Cash credit / overdraft', cash: 'Cash in hand', none: 'Not a bank account' };
const BANKS = [['HDFC Bank', /hdfc/], ['ICICI Bank', /icici/], ['State Bank of India', /\bsbi\b|state bank/], ['Canara Bank', /canara/], ['Axis Bank', /\baxis\b/], ['Kotak Mahindra Bank', /kotak/], ['Yes Bank', /\byes bank/], ['IDFC First Bank', /idfc/], ['IndusInd Bank', /indusind/], ['Bank of Baroda', /baroda|\bbob\b/], ['Punjab National Bank', /punjab national|\bpnb\b/], ['Union Bank of India', /union bank/], ['Federal Bank', /federal bank/], ['RBL Bank', /\brbl\b/], ['AU Small Finance Bank', /\bau small|\bau bank/], ['Bandhan Bank', /bandhan/], ['IDBI Bank', /idbi/], ['Bank of India', /bank of india/], ['Indian Bank', /indian bank/], ['Central Bank of India', /central bank/], ['Standard Chartered', /standard chartered|\bscb\b/], ['HSBC', /hsbc/], ['Citibank', /\bciti/], ['DBS Bank', /\bdbs\b/], ['Paytm Payments Bank', /paytm/], ['Razorpay', /razorpay/]];
const ODRX = /\bod\b|o\/d|overdraft|cash credit|\bcc\b|c\/c|\bocc\b/i;
E.bankName = n => { const s = n.toLowerCase(); for (const [b, rx] of BANKS) if (rx.test(s)) return b; return null; };
E.bankAutoType = (M, l) => {
  const s = l.n.toLowerCase(), p = l.path.join(' ').toLowerCase();
  if (l.head === 'borr') return 'od';
  if (/cash[- ]in[- ]hand|petty/.test(p + ' ' + s) || /^cash\b/.test(s)) return 'cash';
  if (ODRX.test(p) || ODRX.test(s)) return 'od';
  if (/saving|\bs\/?b\b|\bsb a/.test(s)) return 'sav';
  return 'cur';
};
E.bankRows = (M, b) => {
  const bt = (M.cfg && M.cfg.bankType) || {};
  const cand = M.L.filter(l => l.src !== 'adj' && (l.head === 'cash' || (l.head === 'borr' && (ODRX.test(l.path.join(' ')) || ODRX.test(l.n)))));
  return cand.map(l => {
    const auto = E.bankAutoType(M, l), type = bt[l.n] || auto; const bal = E.bal(M, l.i, b);
    const acct = (l.n.match(/\d[\d\s-]{5,}\d/) || [''])[0].replace(/[\s-]/g, '');
    return { i: l.i, n: l.n, bank: E.bankName(l.n) || (l.src === 'tb-group' ? 'Not itemised' : null), acct, type, auto, set: !!bt[l.n], head: l.head, group: l.parent, bal, tbg: l.src === 'tb-group', used: Math.abs(bal) >= 0.5 || M.byL[l.i].length > 0 || Math.abs(M.open[l.i]) >= 0.5 };
  }).filter(r => r.used);
};
/* totals as at b: regular bank balance, cash in hand, CC/OD drawn (owed), with the reconciliation to the balance sheet */
E.bankSummary = (M, b) => {
  const rows = E.bankRows(M, b); const B = E.bs(M, b); const S = { rows, bank: 0, cash: 0, other: 0, odDrawn: 0, odCredit: 0, odInCash: 0, odInBorr: 0 };
  rows.forEach(r => {
    if (r.type === 'od') { if (r.bal < 0) S.odDrawn += -r.bal; else S.odCredit += r.bal; if (r.head === 'cash') S.odInCash += r.bal; else S.odInBorr += -r.bal; }
    else if (r.head !== 'cash') return; else if (r.type === 'cash') S.cash += r.bal; else if (r.type === 'none') S.other += r.bal; else S.bank += r.bal;
  });
  S.bsCash = B.cash; S.bsBorr = B.borr;
  S.adj = r2(M.L.filter(l => l.src === 'adj' && l.head === 'cash').reduce((s, l) => s + E.bal(M, l.i, b), 0)); /* manual adjustments to cash: on no bank ledger */
  S.cashTie = r2(S.bank + S.cash + S.other + S.odInCash + S.adj - B.cash);
  return S;
};

if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.E = E;
})(typeof window !== 'undefined' ? window : globalThis);
