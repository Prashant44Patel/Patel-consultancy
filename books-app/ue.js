/* Unit Economics & contribution analysis.
   Every P&L cost ledger (purchases, direct and operating expenses) sits in exactly one Unit Economics category,
   and each category sits at one contribution level (CM1, CM2, CM3 or below CM3), so nothing is counted twice and
   Net sales − all categories = EBITDA of the P&L. Units, orders, new customers and MRP / GMV are never estimated:
   they come only from what an authorised user enters or uploads, and are labelled as entered.
   Manual adjustments live here only (never in the books), with reason, effective date, user and audit trail. */
(function () {
'use strict';
const UE = window.UE = {};
const esc = U.esc; const st = A.st; const $ = (s, r = document) => r.querySelector(s);
const now = () => new Date().toISOString();
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const fl = (id, label, ctl, hint) => `<label class="fl" for="${id}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ''}</label>`;
const opts = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('');

/* ---------- categories and levels ---------- */
UE.CATS = [
  ['cogs', 'Cost of goods sold', 'Materials, purchases and change in stock'], ['pack', 'Packaging', ''], ['mfg', 'Manufacturing and factory', 'Factory wages, power, job work'], ['inlog', 'Inward logistics', 'Freight on purchases, inbound to warehouse'], ['odpc', 'Other direct product costs', ''],
  ['comm', 'Marketplace commission and fees', 'Commission, platform, listing and closing fees'], ['oim', 'Off-invoice margin', 'Brand-funded discounts and margin support'], ['chs', 'Channel spends', 'Ads and visibility bought on a platform'], ['nme', 'Non-margin expenses', ''], ['dpc', 'Distribution partner cost', ''], ['pg', 'Payment gateway charges', ''], ['omd', 'Other marketplace deductions', 'Return fees, penalties, claims'],
  ['olog', 'Outward logistics', 'Freight and courier to customers'], ['wh', 'Warehousing and storage', ''], ['ful', 'Fulfilment charges', 'Pick and pack, weight handling'], ['mkt', 'Marketing', 'Brand and performance marketing off-platform'], ['ovs', 'Other variable selling expenses', 'Sales commission to agents etc.'],
  ['oh', 'Fixed overheads', 'Salaries, rent, admin, software: below CM3']
];
const CL = Object.fromEntries(UE.CATS.map(c => [c[0], c[1]]));
const LVS = [['cm1', 'CM1 · product costs'], ['cm2', 'CM2 · marketplace and channel costs'], ['cm3', 'CM3 · logistics, fulfilment and marketing'], ['oh', 'Below CM3 · fixed overheads (to EBITDA)']];
const DEFLV = { cogs: 'cm1', pack: 'cm1', mfg: 'cm1', inlog: 'cm1', odpc: 'cm1', comm: 'cm2', oim: 'cm2', chs: 'cm2', nme: 'cm2', dpc: 'cm2', pg: 'cm2', omd: 'cm2', olog: 'cm3', wh: 'cm3', ful: 'cm3', mkt: 'cm3', ovs: 'cm3', oh: 'oh' };
const HEADS = ['purch', 'dexp', ...E.OPEX];
const DEDUCT = ['comm', 'oim', 'nme', 'omd', 'pg', 'ful', 'wh']; /* marketplace deductions, for net realisation and the deduction alert */
const ADS = ['chs', 'mkt'];
const cfgU = () => { const c = A.cfg(); return c.ue || (c.ue = { map: {}, lv: {}, alloc: 'none', vol: {}, adj: [], hist: [], tgt: {} }); };
const lvOf = k => (cfgU().lv || {})[k] || DEFLV[k];

/* default category for a ledger: its name first, then the Company MIS line it falls in, then its head */
const defCat = (M, l, tl) => {
  const n = l.n.toLowerCase(); const ch = BM.chanOf(M, l); const h = l.head;
  if (h === 'purch') return /pack|carton|pouch|label|bottle|\bjar\b/.test(n) ? 'pack' : 'cogs';
  if (h === 'dexp') return /pack|carton|pouch|label/.test(n) ? 'pack' : /factory|wage|labour|manufactur|job ?work|power|conversion/.test(n) ? 'mfg' : /transport|freight|inward|carriage/.test(n) ? 'inlog' : 'odpc';
  if (/payment gateway|razorpay|payu|cashfree|ccavenue|stripe|phonepe pg/.test(n)) return 'pg';
  if (/off.?invoice|brand funded/.test(n)) return 'oim';
  if (/non.?margin/.test(n)) return 'nme';
  if (/commission/.test(n)) return ch ? 'comm' : 'ovs';
  if (/platform fee|closing fee|listing fee|referral fee|business support|marketplace fee|subscription fee/.test(n) && ch) return 'comm';
  if (/pick.{0,5}pack|\bfba\b|fulfil|weight handling|easyship|giftwrap|removal fee|inbound/.test(n) && ch) return 'ful';
  if (/storage|warehous/.test(n)) return 'wh';
  if (/inward|inbound/.test(n)) return 'inlog';
  if (/return fee|cancellation|penalt|claim|chargeback|deduction/.test(n) && ch) return 'omd';
  if (/shipping fee/.test(n) && ch) return 'ful';
  if (/\bads?\b|marketing|advert|sponsor|visibility|campaign|wallet/.test(n) && ch && h === 'mkt') return 'chs';
  if (/distribut|super ?stockist|\bdp\b/.test(n)) return 'dpc';
  if (/outward|freight|courier|shipping|delivery|logistic|transport/.test(n)) return 'olog';
  if (tl) { if (/off.?invoice/i.test(tl)) return 'oim'; if (/non.?margin/i.test(tl)) return 'nme'; if (/distribution partner/i.test(tl)) return 'dpc'; if (/outward logistic/i.test(tl)) return 'olog'; if (/inward logistic/i.test(tl)) return 'inlog'; if (/advertisement|channel spend/i.test(tl)) return 'chs'; if (/performance marketing|brand building|^marketing/i.test(tl)) return 'mkt'; }
  if (h === 'mkt') return ch ? 'omd' : 'mkt'; if (h === 'log') return 'olog';
  return 'oh';
};
UE.ledgers = M => M._ueL || (M._ueL = (() => { const T = A.tplActive ? A.tplActive('pl') : null; const As = T ? BM.assign(M, T) : null; return M.L.filter(l => HEADS.includes(l.head)).map(l => ({ l, ch: BM.chanOf(M, l), def: defCat(M, l, As && As.line[l.i] >= 0 ? T.lines[As.line[l.i]].l : '') })); })());
UE.catOf = (M, x) => { const m = cfgU().map || {}; return m[x.l.n] && CL[m[x.l.n]] ? m[x.l.n] : x.def; };

/* revenue split for a set of sales-side ledgers, the same way as the P&L */
const revOf = (M, ls, a, b) => { const r = { gross: 0, cn: 0, adj: 0, disc: 0, ret: 0 };
  for (const l of ls) { if (l.head === 'sales') { for (const p of M.byL[l.i]) { const m = M.P.m[p]; if (m < a || m > b) continue; const x = M.P.a[p]; if (x < 0) r.gross -= x; else if (M.V[M.P.v[p]].bt === 'cn') r.cn += x; else r.adj += x; } } else if (l.head === 'disc') r.disc += E.sumL(M, l.i, a, b); else if (l.head === 'ret') r.ret += E.sumL(M, l.i, a, b); }
  r.net = r.gross - r.cn - r.adj - r.disc - r.ret; return r; };
const revLs = M => M._ueR || (M._ueR = M.L.filter(l => ['sales', 'disc', 'ret'].includes(l.head)));
UE.channels = (M, a, b) => { const o = E.byChannel(M, a, b); return E.CHANNELS.filter(c => o[c] != null).concat(Object.keys(o).filter(c => !E.CHANNELS.includes(c))).filter(c => Math.abs(o[c]) >= 0.5); };
const mIdx = (M, d) => M.months.findIndex(m => d >= m.from && d <= m.to);

/* volumes entered or uploaded: units, orders, new customers, GMV at MRP */
const VF = [['u', 'Units sold'], ['o', 'Orders'], ['nc', 'New customers'], ['g', 'GMV at MRP (₹)']];
/* a channel needs its own figure each month; the business total needs either a business-total figure for the month
   or a figure for every channel that sold in that month, so a partial set is never divided into all sales */
const volOf = (M, a, b, ch) => { const V = cfgU().vol || {}; const out = {}; const has = (e, f) => e && e[f] != null && e[f] !== '';
  VF.forEach(([f]) => { let s = 0; const miss = []; for (let k = a; k <= b; k++) { const row = V[M.months[k].key] || {}; let v = null;
    if (ch) { if (has(row[ch], f)) v = +row[ch][f]; }
    else if (has(row._all, f)) v = +row._all[f];
    else { const sold = Object.entries(E.byChannel(M, k, k)).filter(([, x]) => Math.abs(x) >= 0.5).map(([c]) => c); if (sold.length && sold.every(c => has(row[c], f))) v = sold.reduce((t, c) => t + +row[c][f], 0); }
    if (v == null && (f === 'u' || f === 'g') && window.SK) { const sv = SK.vol(M, k, ch); if (sv) { v = sv[f]; out[f + 'Sku'] = (out[f + 'Sku'] || 0) + 1; } }
    if (v == null) miss.push(M.months[k].label); else s += v; }
  out[f] = miss.length ? null : s; out[f + 'Miss'] = miss; }); return out; };

/* ---------- the calculation ---------- */
UE.calc = (M, a, b, o = {}) => {
  const key = `${a}_${b}_${o.ch || ''}_${o.alloc ? 1 : 0}`; const cache = M._ueC || (M._ueC = {}); if (cache[key] && cache[key].v === UE.ver) return cache[key].r;
  const ch = o.ch || null; const R = { a, b, ch, c: {}, li: {}, al: {}, ad: {}, un: {} }; UE.CATS.forEach(([k]) => { R.c[k] = 0; R.li[k] = []; R.al[k] = 0; R.ad[k] = 0; R.un[k] = 0; });
  Object.assign(R, revOf(M, ch ? revLs(M).filter(l => (l.chan || 'Other') === ch) : revLs(M), a, b));
  UE.ledgers(M).forEach(x => { const s = E.sumL(M, x.l.i, a, b); if (Math.abs(s) < 0.005 && !M.byL[x.l.i].length) return; const k = UE.catOf(M, x);
    if (!ch || x.ch === ch) { R.c[k] += s; R.li[k].push(x.l.i); } else if (!x.ch) R.un[k] += s; });
  const dstock = M.stockOpenAt(a) - M.stockCloseAt(b); R.dstock = dstock;
  if (!ch) R.c.cogs += dstock; else R.un.cogs += dstock;
  if (ch) { const tot = revOf(M, revLs(M), a, b).net; R.share = tot ? R.net / tot : 0;
    if (o.alloc) UE.CATS.forEach(([k]) => { if (lvOf(k) === 'oh' || !R.un[k]) return; R.al[k] = R.un[k] * R.share; R.c[k] += R.al[k]; }); }
  (cfgU().adj || []).forEach(j => { if (j.void) return; const m = mIdx(M, j.d); if (m < a || m > b) return; if (ch ? j.ch !== ch : false) return; if (!CL[j.cat]) return; R.c[j.cat] += +j.amt; R.ad[j.cat] += +j.amt; });
  R.lv = { cm1: 0, cm2: 0, cm3: 0, oh: 0 }; UE.CATS.forEach(([k]) => R.lv[lvOf(k)] += R.c[k]);
  R.cm1 = R.net - R.lv.cm1; R.cm2 = R.cm1 - R.lv.cm2; R.cm3 = R.cm2 - R.lv.cm3; R.ebitda = R.cm3 - R.lv.oh;
  R.adjTot = UE.CATS.reduce((s, [k]) => s + R.ad[k], 0); R.alTot = UE.CATS.reduce((s, [k]) => s + R.al[k], 0);
  R.unTot = UE.CATS.reduce((s, [k]) => s + (lvOf(k) === 'oh' ? 0 : R.un[k]), 0);
  R.vol = volOf(M, a, b, ch);
  if (R.vol.g != null) { R.gmv = R.vol.g; R.gmvSrc = R.vol.gSku ? (R.vol.gSku === b - a + 1 ? 'SKU master' : 'entered + SKU master') : 'entered'; } else if (!ch) { const t = A.tplActive && A.tplActive('pl'); const x = t && t.lines.find(y => y.t === 'manual' && /\bMRP\b|\bGMV\b/i.test(y.l)); if (x) { const r2 = BM.run(M, t, [[a, b]]).vals[x.k][0]; if (r2 != null) { R.gmv = r2; R.gmvSrc = 'Company MIS'; } } }
  /* product costs not attributable to a channel: CM1 and below are not computable per channel unless allocation is on */
  R.partial = !!ch && !o.alloc && UE.CATS.some(([k]) => lvOf(k) !== 'oh' && Math.abs(R.un[k]) >= 0.5);
  cache[key] = { v: UE.ver, r: R }; return R;
};
UE.ver = 0; const bump = () => { UE.ver++; if (window.LB) LB.reset(); };

/* ---------- metrics (sections 7A–E) ---------- */
const NA = na => ({ na }); const pc = (x, y) => y ? x / y * 100 : null;
const need = (R, f, lab) => R.vol[f] == null ? NA(`${lab} not entered for ${R.vol[f + 'Miss'].slice(0, 4).join(', ')}${R.vol[f + 'Miss'].length > 4 ? ' and more' : ''}. Enter them under Unit Economics › Volumes & GMV.`) : R.vol[f] <= 0 ? NA(`${lab} entered as zero.`) : null;
const per = (f, lab, num) => R => need(R, f, lab) || { v: num(R) / R.vol[f], tag: 'uses entered ' + lab.toLowerCase() };
const sumC = (R, ks) => ks.reduce((s, k) => s + R.c[k], 0);
const prodC = R => sumC(R, UE.CATS.filter(([k]) => lvOf(k) === 'cm1').map(c => c[0]));
const chOk = R => R.partial ? NA('Product costs are not booked by channel. Switch on allocation by net-sales share under Setup to see this per channel.') : null;
UE.MET = [
  /* A revenue */
  ['gmv', 'A', 'Gross sales at MRP / GMV', 'amt', R => R.gmv == null ? NA('MRP / GMV is not in Tally. Enter it under Volumes & GMV (or the MRP line of Company MIS).') : { v: R.gmv, tag: R.gmvSrc }],
  ['gmvu', 'A', 'Gross sales per unit (MRP)', 'rs', R => R.gmv == null ? NA('Needs MRP / GMV, entered under Volumes & GMV.') : need(R, 'u', 'Units') || { v: R.gmv / R.vol.u, tag: 'uses entered figures' }],
  ['gross', 'A', 'Gross sales (invoiced, excl. GST)', 'amt', R => ({ v: R.gross })],
  ['net', 'A', 'Net sales', 'amt', R => ({ v: R.net })],
  ['asp', 'A', 'Average selling price (ASP)', 'rs', per('u', 'Units', R => R.gross)],
  ['nrpu', 'A', 'Net realisation per unit', 'rs', per('u', 'Units', R => R.net - sumC(R, DEDUCT))],
  ['aov', 'A', 'Average order value (AOV)', 'rs', per('o', 'Orders', R => R.net)],
  ['retp', 'A', 'Sales return %', 'pct', R => ({ v: pc(R.ret + R.cn, R.gross) })],
  ['discp', 'A', 'Discount %', 'pct', R => ({ v: pc(R.disc, R.gross) })],
  ['realp', 'A', 'Sales realisation %', 'pct', R => R.gmv ? { v: pc(R.net, R.gmv), tag: 'net sales ÷ GMV' } : { v: pc(R.net, R.gross), tag: 'net ÷ gross invoiced' }],
  /* B product */
  ['cogs', 'B', 'Total COGS', 'amt', R => chOk(R) || { v: R.c.cogs }],
  ['cogsu', 'B', 'COGS per unit', 'rs', R => chOk(R) || per('u', 'Units', R2 => R2.c.cogs)(R)],
  ['pgp', 'B', 'Product gross profit (CM1)', 'amt', R => chOk(R) || { v: R.cm1 }],
  ['pgm', 'B', 'Product gross margin %', 'pct', R => chOk(R) || { v: pc(R.cm1, R.net) }],
  ['packu', 'B', 'Packaging cost per unit', 'rs', R => chOk(R) || per('u', 'Units', R2 => R2.c.pack)(R)],
  ['mfgu', 'B', 'Manufacturing cost per unit', 'rs', R => chOk(R) || per('u', 'Units', R2 => R2.c.mfg)(R)],
  ['pcp', 'B', 'Product contribution %', 'pct', R => chOk(R) || { v: pc(R.cm1, R.net), tag: 'CM1 ÷ net sales' }],
  ['odpc', 'B', 'Other direct product costs', 'amt', R => chOk(R) || { v: R.c.odpc + R.c.inlog }],
  /* C marketplace and channel */
  ['commp', 'C', 'Marketplace commission %', 'pct', R => ({ v: pc(R.c.comm, R.net) })],
  ['commu', 'C', 'Marketplace commission per unit', 'rs', per('u', 'Units', R => R.c.comm)],
  ['oim', 'C', 'Off-invoice margin', 'amt', R => ({ v: R.c.oim })],
  ['disc', 'C', 'On-invoice discount', 'amt', R => ({ v: R.disc, tag: 'discount ledgers, inside net sales' })],
  ['chs', 'C', 'Channel spends', 'amt', R => ({ v: R.c.chs })],
  ['nme', 'C', 'Non-margin expenses', 'amt', R => ({ v: R.c.nme })],
  ['dpc', 'C', 'Distribution partner cost', 'amt', R => ({ v: R.c.dpc })],
  ['olog', 'C', 'Outward logistics cost', 'amt', R => ({ v: R.c.olog })],
  ['olgu', 'C', 'Logistics cost per unit', 'rs', per('u', 'Units', R => R.c.olog + R.c.wh + R.c.ful)],
  ['wh', 'C', 'Warehousing cost', 'amt', R => ({ v: R.c.wh })],
  ['ful', 'C', 'Fulfilment charges', 'amt', R => ({ v: R.c.ful })],
  ['pg', 'C', 'Payment gateway charges', 'amt', R => ({ v: R.c.pg })],
  ['omd', 'C', 'Other marketplace deductions', 'amt', R => ({ v: R.c.omd })],
  /* D marketing */
  ['mspend', 'D', 'Marketing spend', 'amt', R => ({ v: sumC(R, ADS), tag: 'marketing + channel spends' })],
  ['mpo', 'D', 'Marketing spend per order', 'rs', per('o', 'Orders', R => sumC(R, ADS))],
  ['cac', 'D', 'Customer acquisition cost (CAC)', 'rs', per('nc', 'New customers', R => sumC(R, ADS))],
  ['roas', 'D', 'ROAS', 'x', R => { const s = sumC(R, ADS); return s > 0 ? { v: R.net / s, tag: 'net sales ÷ marketing spend' } : NA('No marketing spend in this period.'); }],
  ['mrev', 'D', 'Marketing spend % of revenue', 'pct', R => ({ v: pc(sumC(R, ADS), R.net) })],
  ['cbm', 'D', 'Contribution before marketing', 'amt', R => chOk(R) || { v: R.cm3 + sumC(R, ADS) }],
  ['cam', 'D', 'Contribution after marketing', 'amt', R => chOk(R) || { v: R.cm3 }],
  /* E profitability */
  ['cm1', 'E', 'CM1', 'amt', R => chOk(R) || { v: R.cm1 }], ['cm1p', 'E', 'CM1 %', 'pct', R => chOk(R) || { v: pc(R.cm1, R.net) }],
  ['cm2', 'E', 'CM2', 'amt', R => chOk(R) || { v: R.cm2 }], ['cm2p', 'E', 'CM2 %', 'pct', R => chOk(R) || { v: pc(R.cm2, R.net) }],
  ['cm3', 'E', 'CM3', 'amt', R => chOk(R) || { v: R.cm3 }], ['cm3p', 'E', 'CM3 %', 'pct', R => chOk(R) || { v: pc(R.cm3, R.net) }],
  ['ebitda', 'E', 'EBITDA contribution', 'amt', R => R.ch ? NA('Fixed overheads are not split by channel.') : { v: R.ebitda }],
  ['ncpu', 'E', 'Net contribution per unit', 'rs', R => chOk(R) || per('u', 'Units', R2 => R2.cm3)(R)],
  ['ncpo', 'E', 'Net contribution per order', 'rs', R => chOk(R) || per('o', 'Orders', R2 => R2.cm3)(R)]
];
const MG = { A: 'Revenue', B: 'Product cost', C: 'Marketplace & channel cost', D: 'Marketing', E: 'Profitability' };
const UMI = Object.fromEntries(UE.MET.map(m => [m[0], m]));
const GOOD_DOWN = new Set(['retp', 'discp', 'cogs', 'cogsu', 'packu', 'mfgu', 'odpc', 'commp', 'commu', 'oim', 'chs', 'nme', 'dpc', 'olog', 'olgu', 'wh', 'ful', 'pg', 'omd', 'mspend', 'mpo', 'cac', 'mrev']);
UE.val = (id, R) => { const m = UMI[id]; try { const r = m[4](R); return r && r.v != null && !isFinite(r.v) ? NA('Not defined (division by zero).') : r; } catch (e) { return NA(e.message); } };
const F = (u, v) => window.LB ? LB.fmt(u, v) : U.cmp(v);

/* ---------- comparison and highlights ---------- */
const cmpOf = (k, a, b) => { const n = b - a + 1; if (k === 'prev') return a - n >= 0 ? [a - n, a - 1] : null; if (k === 'py') return a - 12 >= 0 ? [a - 12, b - 12] : null; return null; };
const dl = (id, v, p) => { const m = UMI[id]; if (v == null || p == null) return '<span class="na">–</span>'; const down = GOOD_DOWN.has(id); if (m[3] === 'pct') { const d = v - p; const ok = down ? d <= 0 : d >= 0; return `<span class="${ok ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)} pts</span>`; } return U.delta(U.chg(v, p), down ? 'down' : 'up'); };
UE.highlights = (M, a, b, cr) => {
  const out = []; const R = UE.calc(M, a, b); const P0 = cr ? UE.calc(M, cr[0], cr[1]) : null; const lab = cr ? A.rangeLabel(cr[0], cr[1]) : '';
  if (P0) ['cm1', 'cm2', 'cm3'].forEach(k => { const v = pc(R[k], R.net), p = pc(P0[k], P0.net); if (v == null || p == null) return; const d = v - p; if (Math.abs(d) >= 1) out.push({ t: d > 0 ? 'good' : 'bad', m: `${k.toUpperCase()} margin ${d > 0 ? 'improved' : 'declined'} from ${p.toFixed(1)}% to ${v.toFixed(1)}% (vs ${lab}).` }); });
  if (R.cm3 < 0) out.push({ t: 'bad', m: `Business-level CM3 is negative: ${U.cmp(R.cm3)}.` });
  const chs = UE.channels(M, a, b); const alloc = cfgU().alloc === 'sales';
  chs.forEach(c => { const X = UE.calc(M, a, b, { ch: c, alloc }); if (X.net <= 0) return; const ded = sumC(X, DEDUCT); const dp = ded / X.net * 100; if (dp >= 30) out.push({ t: 'warn', m: `${c}: marketplace deductions are ${dp.toFixed(1)}% of net sales (${U.cmp(ded)}).`, ch: c });
    const cont = alloc ? X.cm3 : X.net - UE.CATS.reduce((s, [k]) => s + (['cm2', 'cm3'].includes(lvOf(k)) ? X.c[k] : 0), 0); if (cont < 0) out.push({ t: 'bad', m: `${c}: ${alloc ? 'CM3' : 'contribution after channel costs'} is negative (${U.cmp(cont)}).`, ch: c }); });
  if (P0) { const r1 = UE.val('roas', R), r0 = UE.val('roas', P0); if (r1.v != null && r0.v != null && Math.abs(U.chg(r1.v, r0.v)) >= 10) out.push({ t: r1.v > r0.v ? 'good' : 'warn', m: `Marketing efficiency ${r1.v > r0.v ? 'improved' : 'weakened'}: ROAS ${r0.v.toFixed(2)}× → ${r1.v.toFixed(2)}×.` });
    const u1 = UE.val('cogsu', R), u0 = UE.val('cogsu', P0); if (u1.v != null && u0.v != null && U.chg(u1.v, u0.v) >= 5) out.push({ t: 'warn', m: `COGS per unit rose ${U.chg(u1.v, u0.v).toFixed(1)}% to ${F('rs', u1.v)}.` });
    const l1 = UE.val('olgu', R), l0 = UE.val('olgu', P0); if (l1.v != null && l0.v != null && U.chg(l1.v, l0.v) >= 5) out.push({ t: 'warn', m: `Logistics cost per unit rose ${U.chg(l1.v, l0.v).toFixed(1)}% to ${F('rs', l1.v)}.` }); }
  const tg = cfgU().tgt || {}; ['cm1', 'cm2', 'cm3'].forEach(k => { const t = tg[k + 'p']; if (t == null || t === '') return; const v = pc(R[k], R.net); if (v == null) return; out.push({ t: v >= +t ? 'good' : 'bad', m: `${k.toUpperCase()} % is ${v.toFixed(1)}% against your target of ${(+t).toFixed(1)}%.` }); });
  return out;
};

/* ---------- Revenue-to-CM3 waterfall steps ---------- */
UE.steps = R => { const s = []; const SH = { cogs: 'COGS', pack: 'Packaging', mfg: 'Manufacturing', inlog: 'Inward log.', odpc: 'Other direct', comm: 'Commission', oim: 'Off-invoice', chs: 'Channel spends', nme: 'Non-margin', dpc: 'Distribution', pg: 'Gateway', omd: 'Other deduct.', olog: 'Outward log.', wh: 'Warehousing', ful: 'Fulfilment', mkt: 'Marketing', ovs: 'Other selling' };
  if (R.gmv != null) { s.push({ l: 'Gross sales at MRP / GMV', sl: 'GMV', v: R.gmv, kind: 'total' }); s.push({ l: 'MRP to invoice value', sl: 'MRP gap', v: -(R.gmv - R.gross) }); } else s.push({ l: 'Gross sales (invoiced)', sl: 'Gross sales', v: R.gross, kind: 'total' });
  if (R.disc) s.push({ l: 'Discounts', sl: 'Discounts', v: -R.disc }); if (R.cn + R.ret) s.push({ l: 'Returns and credit notes', sl: 'Returns & CN', v: -(R.cn + R.ret) }); if (Math.abs(R.adj) >= 1) s.push({ l: 'Other sales adjustments', sl: 'Other adj.', v: -R.adj });
  s.push({ l: 'Net sales', sl: 'Net sales', v: R.net, kind: 'total' });
  [['cm1', 'CM1'], ['cm2', 'CM2'], ['cm3', 'CM3']].forEach(([lv, L]) => { UE.CATS.forEach(([k, l]) => { if (lvOf(k) === lv && Math.abs(R.c[k]) >= 0.5) s.push({ l, sl: SH[k] || l, v: -R.c[k], cat: k }); }); s.push({ l: L, sl: L, v: R[lv], kind: 'total' }); });
  return s; };

/* ---------- page ---------- */
const TABS = [['', 'Overview'], ['channels', 'Channels & marketplaces'], ['customers', 'Customers'], ['products', 'Products & SKUs'], ['volumes', 'Volumes & GMV'], ['setup', 'Mapping & formulas'], ['adjust', 'Adjustments']];
const S = () => P._ue || (P._ue = { cmp: 'prev', ch: '' });
P.ue = (el, tab, x) => {
  const M = A.M; tab = tab || ''; UE.ver++; if (tab === 'ch') return chanPage(el, x);
  const tabsH = `<nav class="tabs" aria-label="Unit Economics">${TABS.map(([k, l]) => `<a href="#/ue${k ? '/' + k : ''}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
  el.innerHTML = `<div class="view ue">${head('Unit Economics', `${esc(M.company)} · ${esc(A.periodLabel())} · contribution from net sales to CM1, CM2 and CM3, from your Tally ledgers`)}${tabsH}<div id="ueb"></div></div>`;
  const body = $('#ueb', el);
  ({ '': overview, channels, customers, products, volumes, setup, adjust })[tab] ? ({ '': overview, channels, customers, products, volumes, setup, adjust })[tab](body) : overview(body);
};
const cbar = () => `<div class="cbar ue-cb"><label class="chk">Compare with ${'<select id="uecmp" class="in sm">' + opts([['prev', 'Previous period'], ['py', 'Same period last year'], ['none', 'No comparison']], S().cmp) + '</select>'}</label><span class="hint">Period from the top bar: use Month, Quarter or YTD to compare month on month, quarter on quarter or year on year.</span></div>`;
const bindCbar = el => { const s = $('#uecmp', el); if (s) s.onchange = () => { S().cmp = s.value; A.route(); }; };
const tag = t => t ? `<span class="uet">${esc(t)}</span>` : '';
const statusNote = R => { const n = []; if (R.adjTot) n.push(`includes ${U.cmp(R.adjTot)} of manual adjustments (Adjustments tab)`); if (R.alTot) n.push(`includes ${U.cmp(R.alTot)} allocated by net-sales share`); return n; };

/* statement table: category rows with % of net sales, per unit, per order, comparison */
const stmt = (R, P0, lab, opt = {}) => {
  const u = R.vol.u, o = R.vol.o; const pcol = P0 ? `<th>${esc(lab)}</th><th>Change</th>` : '';
  const row = (l, v, pv, cls, cat, kind) => `<tr class="${cls || ''}${cat ? ' go' : ''}"${cat ? ` data-cat="${cat}"` : ''}><td class="nm">${esc(l)}${cat && R.ad[cat] ? tag('adjusted') : ''}${cat && R.al[cat] ? tag('allocated') : ''}${kind ? tag(kind) : ''}</td><td>${U.inr(v, { minus: 1 })}</td><td>${R.net ? (v / R.net * 100).toFixed(1) + '%' : '–'}</td><td>${u ? F('rs', v / u) : '<span class="na">–</span>'}</td><td>${o ? F('rs', v / o) : '<span class="na">–</span>'}</td>${P0 ? `<td>${pv == null ? '<span class="na">–</span>' : U.inr(pv, { minus: 1 })}</td><td>${pv == null ? '' : U.delta(U.chg(v, pv), cls && /tot/.test(cls) ? 'up' : 'down')}</td>` : ''}</tr>`;
  let h = `<div class="tscroll"><table class="dt ues"><thead><tr><th class="l">Particulars</th><th>Amount</th><th>% of net sales</th><th>Per unit</th><th>Per order</th>${pcol}</tr></thead><tbody>`;
  if (R.gmv != null) h += row('Gross sales at MRP / GMV', R.gmv, P0 ? P0.gmv : null, '', '', R.gmvSrc);
  h += row('Gross sales (invoiced, excl. GST)', R.gross, P0 && P0.gross) + row('Less: on-invoice discounts', -R.disc, P0 && -P0.disc) + row('Less: returns and credit notes', -(R.ret + R.cn), P0 && -(P0.ret + P0.cn));
  if (Math.abs(R.adj) >= 1) h += row('Less: other adjustments to sales ledgers', -R.adj, P0 && -P0.adj);
  h += row('Net sales', R.net, P0 && P0.net, 'tot');
  LVS.forEach(([lv, ll]) => { if (lv === 'oh' && opt.noOh) return; h += `<tr class="sect"><td class="l" colspan="${P0 ? 7 : 5}">${esc(ll)}</td></tr>`;
    UE.CATS.forEach(([k, l]) => { if (lvOf(k) !== lv) return; if (Math.abs(R.c[k]) < 0.5 && !(P0 && Math.abs(P0.c[k]) >= 0.5)) return; h += row(l + (k === 'cogs' && !R.ch ? ' (incl. change in stock)' : ''), -R.c[k], P0 && -P0.c[k], 'd1', k); });
    const L2 = lv === 'oh' ? 'EBITDA' : lv.toUpperCase(); h += row(L2, R[lv === 'oh' ? 'ebitda' : lv], P0 && P0[lv === 'oh' ? 'ebitda' : lv], 'tot strong'); });
  return h + '</tbody></table></div>';
};
const bindStmt = (el, R) => el.querySelectorAll('tr[data-cat]').forEach(t => t.onclick = () => { const k = t.dataset.cat; const ls = R.li[k]; if (!ls.length) { U.toast('This amount has no ledger postings to open (stock change, allocation or adjustment).'); return; } U.drill(A.groupLevel({ title: CL[k] + (R.ch ? ' · ' + R.ch : ''), sub: A.rangeLabel(R.a, R.b), posts: E.postings(A.M, { ledgers: ls, a: R.a, b: R.b }), by: 'ledger', sign: 1, note: 'Ledgers in this Unit Economics category (Mapping & formulas).' })); });

const tiles = (R, P0, ids) => `<div class="tiles ue-t">${ids.map(id => { const m = UMI[id]; const r = UE.val(id, R); if (r.na) return `<div class="tile lbna"><span class="tl">${esc(m[2])}</span><span class="tv na">–</span><span class="ts"><span class="lbwhy">Data not available: ${esc(r.na)}</span></span></div>`; const p = P0 ? UE.val(id, P0) : null; return U.tile(m[2], F(m[3], r.v), `${r.tag ? esc(r.tag) + '<br>' : ''}${P0 ? dl(id, r.v, p && !p.na ? p.v : null) : ''}`, { v: m[3] === 'amt' ? r.v : m[3] === 'pct' ? r.v / 100 : null, f: m[3] === 'pct' ? 'pct' : 'inr', tone: (m[3] === 'amt' || m[3] === 'pct') && !GOOD_DOWN.has(id) && r.v < 0 ? 'bad' : '' }); }).join('')}</div>`;

const overview = el => {
  const M = A.M, { a, b } = st; const cr = cmpOf(S().cmp, a, b); const R = UE.calc(M, a, b); const P0 = cr ? UE.calc(M, cr[0], cr[1]) : null; const lab = cr ? A.rangeLabel(cr[0], cr[1]) : '';
  const pl = E.pl(M, a, b); const diff = R.ebitda + R.adjTot - pl.ebitda;
  const hl = UE.highlights(M, a, b, cr); const notes = statusNote(R);
  const missU = R.vol.u == null;
  el.innerHTML = `${cbar()}
  <div class="notice ${Math.abs(diff) < 1 ? 'good' : 'warn'}">${Math.abs(diff) < 1 ? `Reconciles with the P&L: net sales ${U.cmp(R.net)} and EBITDA ${U.cmp(pl.ebitda)} match ${esc(A.periodLabel())}. Every cost ledger sits in one category only.` : `EBITDA here differs from the P&L by ${U.inr(diff)}: check Mapping & formulas.`}${R.adjTot ? ` Manual adjustments of ${U.cmp(R.adjTot)} are applied on top and shown separately.` : ''}</div>
  ${missU ? `<p class="notice">Per-unit and per-order figures need units and orders, which Tally does not hold. Enter or upload them under <a class="lnk" href="#/ue/volumes">Volumes & GMV</a>. Until then they show as not available; nothing is estimated.</p>` : ''}
  ${tiles(R, P0, ['net', 'cm1', 'cm1p', 'cm2', 'cm2p', 'cm3', 'cm3p', 'ebitda', 'roas', 'mrev', 'ncpu', 'ncpo'])}
  <div class="panel ue-wfp"><div class="hd"><h2>Revenue to CM3 <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="bd"><div id="ue-wf"></div><p class="hint">How much of revenue each stage consumes: hover a bar for the amount, see the statement below for % of net sales. Click a cost to open its ledgers.</p></div></div>
  <div class="grid g2 wide">
    <div class="panel"><div class="hd"><h2>Highlights</h2></div><div class="bd">${hl.length ? `<ul class="uehl">${hl.map(h => `<li class="${h.t}">${h.ch ? `<a class="lnk" href="#/ue/ch/${encodeURIComponent(h.ch)}">` : ''}${esc(h.m)}${h.ch ? '</a>' : ''}</li>`).join('')}</ul>` : '<p class="hint">Nothing unusual against the comparison period.</p>'}<p class="hint">Flags: margin moves of 1 point or more, negative contribution, marketplace deductions at 30% of net sales or more, ROAS change of 10% or more, cost per unit up 5% or more, and your targets.</p></div></div>
    <div class="panel"><div class="hd"><h2>Where net sales go <span class="mut">· % of net sales</span></h2></div><div class="bd" id="ue-share"></div></div>
  </div>
  <div class="panel tpanel"><div class="hd"><h2>Unit economics statement <span class="mut">· ${esc(A.periodLabel())}</span></h2></div>${stmt(R, P0, lab)}<p class="hint" style="padding:0 20px 14px">Click a cost line for its ledgers and vouchers. Per unit and per order use entered volumes.${notes.length ? ' This view ' + esc(notes.join('; ')) + '.' : ''}</p></div>
  <div class="grid g2 wide">
    <div class="panel"><div class="hd"><h2>Revenue vs COGS vs contribution <span class="mut">· by month</span></h2><span id="ue-l1"></span></div><div class="bd"><div id="ue-c1"></div></div></div>
    <div class="panel"><div class="hd"><h2>CM1, CM2 and CM3 trend <span class="mut">· % of net sales</span></h2><span id="ue-l2"></span></div><div class="bd"><div id="ue-c2"></div></div></div>
    <div class="panel"><div class="hd"><h2>Marketing spend vs revenue <span class="mut">· by month</span></h2><span id="ue-l3"></span></div><div class="bd"><div id="ue-c3"></div></div></div>
    <div class="panel"><div class="hd"><h2>Gross margin vs net contribution <span class="mut">· % of net sales</span></h2><span id="ue-l4"></span></div><div class="bd"><div id="ue-c4"></div></div></div>
  </div>
  <div class="panel tpanel"><div class="hd"><h2>All unit economics metrics <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Group</th><th class="l">Metric</th><th>Value</th>${P0 ? `<th>${esc(lab)}</th><th>Change</th>` : ''}<th class="l">Source</th></tr></thead><tbody>${UE.MET.map(m => { const r = UE.val(m[0], R); const p = P0 ? UE.val(m[0], P0) : null; return `<tr><td class="l nr">${esc(MG[m[1]])}</td><td class="nm">${esc(m[2])}</td><td>${r.na ? '<span class="na">not available</span>' : esc(F(m[3], r.v))}</td>${P0 ? `<td>${!p || p.na ? '<span class="na">–</span>' : esc(F(m[3], p.v))}</td><td>${r.na || !p || p.na ? '' : dl(m[0], r.v, p.v)}</td>` : ''}<td class="l w">${r.na ? esc(r.na) : r.tag ? esc(r.tag) : 'ledgers'}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  bindCbar(el); bindStmt(el, R);
  const steps = UE.steps(R); $('#ue-share', el).innerHTML = U.hbars([['cm1', 'Product costs (to CM1)'], ['cm2', 'Marketplace and channel costs (to CM2)'], ['cm3', 'Logistics, fulfilment and marketing (to CM3)'], ['oh', 'Fixed overheads (to EBITDA)']].map(([k, l], i) => ({ l, v: R.lv[k], sub: R.net ? (R.lv[k] / R.net * 100).toFixed(1) + '%' : '', c: U.C[i] })).concat([{ l: 'EBITDA', v: R.ebitda, sub: R.net ? (R.ebitda / R.net * 100).toFixed(1) + '%' : '', c: R.ebitda < 0 ? 'var(--bad)' : 'var(--good)' }]));
  U.waterfall($('#ue-wf', el), steps.map(s => Object.assign({}, s, { l: steps.length > 9 ? s.sl : s.l })), { h: 280, onClick: s => { if (s.cat) { const tr = el.querySelector(`tr[data-cat="${s.cat}"]`); if (tr) tr.click(); } } });
  const f0 = A.fyStart(b); const ks = []; for (let k = f0; k <= b; k++) ks.push(k); const RS = ks.map(k => UE.calc(M, k, k)); const cats = ks.map(k => M.months[k].label);
  const s1 = [{ name: 'Net sales', type: 'bar', values: RS.map(r => r.net), color: 'var(--c1)' }, { name: 'Product costs (CM1 level)', type: 'bar', values: RS.map(r => r.lv.cm1), color: 'var(--c2)' }, { name: 'CM3', type: 'bar', values: RS.map(r => r.cm3), color: 'var(--c3)' }];
  U.chart($('#ue-c1', el), { cats, series: s1, h: 230, bw: 14, label: 'Revenue vs COGS vs contribution' }); $('#ue-l1', el).innerHTML = U.legend(s1.map(s => [s.name, s.color]));
  const s2 = [['CM1 %', 'cm1', 'var(--c1)'], ['CM2 %', 'cm2', 'var(--c2)'], ['CM3 %', 'cm3', 'var(--c3)']].map(([n, k, c]) => ({ name: n, type: 'line', values: RS.map(r => pc(r[k], r.net)), color: c }));
  U.chart($('#ue-c2', el), { cats, series: s2, h: 230, fmt: v => v.toFixed(0) + '%', tfmt: v => U.pct(v), label: 'CM trend' }); $('#ue-l2', el).innerHTML = U.legend(s2.map(s => [s.name, s.color, 1]));
  const s3 = [{ name: 'Net sales', type: 'bar', values: RS.map(r => r.net), color: 'var(--c1)' }, { name: 'Marketing spend', type: 'bar', values: RS.map(r => sumC(r, ADS)), color: '#C2417A' }];
  U.chart($('#ue-c3', el), { cats, series: s3, h: 230, bw: 16, label: 'Marketing vs revenue' }); $('#ue-l3', el).innerHTML = U.legend(s3.map(s => [s.name, s.color]));
  const s4 = [{ name: 'Gross margin %', type: 'line', values: RS.map(r => pc(r.cm1, r.net)), color: 'var(--c1)' }, { name: 'Net contribution (CM3) %', type: 'line', values: RS.map(r => pc(r.cm3, r.net)), color: 'var(--c3)' }];
  U.chart($('#ue-c4', el), { cats, series: s4, h: 230, fmt: v => v.toFixed(0) + '%', tfmt: v => U.pct(v), label: 'Gross margin vs net contribution' }); $('#ue-l4', el).innerHTML = U.legend(s4.map(s => [s.name, s.color, 1]));
};

/* channels side by side */
const CROWS = [['net', 'Net sales'], ['gross', 'Gross sales (invoiced)'], ['gmv', 'GMV at MRP'], ['retp', 'Sales return %'], ['commp', 'Commission %'], ['oim', 'Off-invoice margin'], ['nme', 'Non-margin expenses'], ['chs', 'Channel spends'], ['dpc', 'Distribution partner cost'], ['olog', 'Outward logistics'], ['ful', 'Fulfilment charges'], ['wh', 'Warehousing'], ['omd', 'Other deductions'], ['_ded', 'Marketplace deductions % of net sales'], ['_ctb', 'Contribution after channel costs'], ['_ctbp', 'Contribution after channel costs %'], ['cm1', 'CM1'], ['cm1p', 'CM1 %'], ['cm2', 'CM2'], ['cm2p', 'CM2 %'], ['cm3', 'CM3'], ['cm3p', 'CM3 %'], ['roas', 'ROAS'], ['asp', 'ASP'], ['ncpu', 'Contribution per unit']];
const chanX = (R, id) => { if (id === '_ded') return R.net ? { v: sumC(R, DEDUCT) / R.net * 100, u: 'pct' } : { na: 1 }; const ctb = R.net - UE.CATS.reduce((s, [k]) => s + (['cm2', 'cm3'].includes(lvOf(k)) ? R.c[k] - R.al[k] : 0), 0); if (id === '_ctb') return { v: ctb, u: 'amt' }; if (id === '_ctbp') return R.net ? { v: ctb / R.net * 100, u: 'pct' } : { na: 1 }; const r = UE.val(id, R); return Object.assign({ u: UMI[id][3] }, r); };
const channels = el => {
  const M = A.M, { a, b } = st; const alloc = cfgU().alloc === 'sales'; const chs = UE.channels(M, a, b); const RR = chs.map(c => UE.calc(M, a, b, { ch: c, alloc })); const T = UE.calc(M, a, b);
  el.innerHTML = `<div class="notice">${alloc ? 'Product costs and other costs not booked to a channel are <b>allocated by net-sales share</b> (Mapping & formulas): CM1 to CM3 per channel include these allocations, tagged as allocated.' : 'Shown per channel: revenue and the costs booked to that channel in your ledgers. Product costs (COGS) and costs without a channel are not split, so CM1 to CM3 per channel are not available; <b>contribution after channel costs</b> is. To see CM1 to CM3 per channel, switch on allocation by net-sales share in Mapping & formulas.'}</div>
  <div class="panel tpanel"><div class="hd"><h2>Channel-wise unit economics <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="tscroll"><table class="dt uem"><thead><tr><th class="l">Metric</th>${chs.map(c => `<th><a class="lnk" href="#/ue/ch/${encodeURIComponent(c)}">${esc(c)}</a></th>`).join('')}<th>All channels</th></tr></thead><tbody>${CROWS.map(([id, l]) => { const cells = RR.concat([T]).map(R => { const x = chanX(R, id); return x.na ? '<td><span class="na">–</span></td>' : `<td class="${x.v < 0 && /ctb|cm/.test(id) ? 'neg' : ''}">${esc(F(x.u, x.v))}</td>`; }); if (cells.every(c => c.includes('class="na"'))) return ''; if (!alloc && /^cm\d/.test(id)) return ''; return `<tr class="${/^(cm\d|_ctb)$/.test(id) ? 'tot' : ''}"><td class="nm">${esc(l)}</td>${cells.join('')}</tr>`; }).join('')}</tbody></table></div><p class="hint" style="padding:0 20px 14px">Marketplace deductions = commission, off-invoice margin, non-margin, other deductions, gateway, fulfilment and warehousing. Click a channel for its drill-down.</p></div>
  <div class="grid g2 wide">${[['Contribution margin % by channel', R => alloc ? pc(R.cm3, R.net) : chanX(R, '_ctbp').v, alloc ? 'CM3 % (with allocation)' : 'Contribution after channel costs %'], ['Marketplace commission comparison', R => pc(R.c.comm, R.net), 'Commission and fees % of net sales'], ['ROAS comparison', R => { const s = sumC(R, ADS); return s > 0 ? R.net / s : null; }, 'Net sales ÷ marketing spend booked to the channel'], ['Marketplace deductions % of net sales', R => chanX(R, '_ded').v, 'All marketplace deductions']].map(([t, f, sub], i) => `<div class="panel"><div class="hd"><h2>${esc(t)}</h2></div><div class="bd"><div class="cap">${esc(sub)}</div><div id="uec${i}"></div></div></div>`).join('')}</div>`;
  const F4 = [R => alloc ? pc(R.cm3, R.net) : chanX(R, '_ctbp').v, R => pc(R.c.comm, R.net), R => { const s = sumC(R, ADS); return s > 0 ? R.net / s : null; }, R => chanX(R, '_ded').v];
  F4.forEach((f, i) => { const rows = chs.map((c, j) => ({ l: c, v: f(RR[j]) })).filter(r => r.v != null).sort((x, y) => y.v - x.v); $('#uec' + i, el).innerHTML = rows.length ? U.hbars(rows.map(r => ({ l: r.l, v: r.v, c: r.v < 0 ? 'var(--bad)' : 'var(--c1)' })), { fmt: v => i === 2 ? v.toFixed(2) + '×' : U.pct(v) }) : '<p class="hint">No values.</p>'; $('#uec' + i, el).querySelectorAll('.bl').forEach(x => x.onclick = () => { location.hash = '#/ue/ch/' + encodeURIComponent(rows[+x.dataset.i].l); }); });
};
/* one channel: the drill-down of section 10 */
const chanPage = (el, ch) => {
  const M = A.M, { a, b } = st; const alloc = cfgU().alloc === 'sales'; const cr = cmpOf(S().cmp, a, b); const R = UE.calc(M, a, b, { ch, alloc }); const P0 = cr ? UE.calc(M, cr[0], cr[1], { ch, alloc }) : null;
  const ids = ['gmv', 'net', 'asp', 'cogs', 'commp', 'oim', 'nme', 'dpc', 'olog', 'mspend', 'cm1', 'cm2', 'cm3', 'ncpu'];
  const f0 = A.fyStart(b); const ks = []; for (let k = f0; k <= b; k++) ks.push(k); const RS = ks.map(k => UE.calc(M, k, k, { ch, alloc }));
  const custs = (window.PG ? PG.csRows(M, a, b) : E.customerSales(M, a, b)).map(r => { const vs = r.vs.filter(v => M.V[v.v].l.some(([n]) => { const l = M.L[M.LI[n]]; return ['sales', 'disc', 'ret'].includes(l.head) && (l.chan || 'Other') === ch; })); return { n: r.name, net: vs.reduce((s, v) => s + v.net, 0) }; }).filter(r => Math.abs(r.net) >= 0.5).sort((x, y) => y.net - x.net);
  el.innerHTML = `<div class="view ue">${head(ch + ' · unit economics', `${esc(A.periodLabel())} · <a class="lnk" href="#/ue/channels">All channels</a>`)}${cbar()}
  ${R.partial ? '<div class="notice">COGS and costs without a channel are not split per channel, so CM1 to CM3 are not available here. Switch on allocation by net-sales share in <a class="lnk" href="#/ue/setup">Mapping & formulas</a> to see them, tagged as allocated.</div>' : alloc ? '<div class="notice">Includes product and shared costs allocated by net-sales share (tagged allocated).</div>' : ''}
  ${tiles(R, P0, ids)}
  <div class="panel tpanel"><div class="hd"><h2>${esc(ch)} statement <span class="mut">· ${esc(A.periodLabel())}</span></h2></div>${stmt(R, P0, cr ? A.rangeLabel(cr[0], cr[1]) : '', { noOh: 1 })}<p class="hint" style="padding:0 20px 14px">Cost lines include only ledgers booked to ${esc(ch)}${alloc ? ', plus allocated shares' : ''}. Click a line for its ledgers and vouchers.</p></div>
  <div class="grid g2 wide"><div class="panel"><div class="hd"><h2>${esc(ch)} by month</h2><span id="uecl"></span></div><div class="bd"><div id="uecm"></div></div></div>
  <div class="panel"><div class="hd"><h2>Customers in ${esc(ch)} <span class="mut">· net sales</span></h2></div><div class="bd">${custs.length ? U.hbars(custs.slice(0, 12).map(r => ({ l: r.n, v: r.net }))) : '<p class="hint">No customer sales.</p>'}<p class="hint">${window.SK && SK.calc(M, a, b, { ch }).n ? 'Product and SKU detail: <a class="lnk" href="#/ue/products">Products & SKUs</a>.' : 'Product, SKU and order-level drill-down needs item-wise sales data, which is not in the Tally export loaded here.'}</p></div></div></div></div>`;
  bindCbar(el); bindStmt(el, R);
  const s = [{ name: 'Net sales', type: 'bar', values: RS.map(r => r.net), color: 'var(--c1)' }, { name: R.partial ? 'Contribution after channel costs' : 'CM3', type: 'line', values: RS.map(r => r.partial ? chanX(r, '_ctb').v : r.cm3), color: 'var(--c3)' }];
  U.chart($('#uecm', el), { cats: ks.map(k => M.months[k].label), series: s, h: 230, label: ch + ' by month' }); $('#uecl', el).innerHTML = U.legend(s.map(x => [x.name, x.color, x.type === 'line']));
  el.querySelectorAll('.blist .bl').forEach(x => x.onclick = () => { const n = custs[+x.dataset.i].n; if (window.PG && (PG.isGroup('ar', n) || M.LI[n] != null)) location.hash = PG.href('ar', n); });
};
const customers = el => {
  const M = A.M, { a, b } = st; const rows = (window.PG ? PG.csRows(M, a, b) : E.customerSales(M, a, b)).filter(r => r.kind !== 'adj').sort((x, y) => y.net - x.net); const t = rows.reduce((s, r) => s + r.net, 0);
  el.innerHTML = `<div class="notice">Customer level: revenue, discounts, returns and credit notes come from each customer's invoices. Costs in your ledgers are booked by channel or expense head, not by customer, so CM1 to CM3 are shown per channel (a marketplace customer such as a quick-commerce platform is analysed under its channel).</div>
  <div class="panel tpanel"><div class="hd"><h2>Customer-wise revenue metrics <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="tscroll"><table class="dt"><thead><tr><th class="l">Customer</th><th>Gross sales</th><th>Discounts</th><th>Returns & CN</th><th>Net sales</th><th>Share</th><th>Return %</th><th>Realisation %</th><th>Invoices</th><th>Avg invoice</th></tr></thead><tbody>${rows.slice(0, 300).map((r, i) => `<tr class="go" data-i="${i}"><td class="nm">${esc(r.name)}</td><td>${U.inr(r.gross)}</td><td>${U.inr(r.disc)}</td><td>${U.inr(r.ret)}</td><td>${U.inr(r.net)}</td><td>${t ? (r.net / t * 100).toFixed(1) + '%' : ''}</td><td>${r.gross ? (r.ret / r.gross * 100).toFixed(1) + '%' : '–'}</td><td>${r.gross ? (r.net / r.gross * 100).toFixed(1) + '%' : '–'}</td><td>${r.inv}</td><td>${r.inv ? U.inr(r.net / r.inv) : '–'}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td>${U.inr(rows.reduce((s, r) => s + r.gross, 0))}</td><td>${U.inr(rows.reduce((s, r) => s + r.disc, 0))}</td><td>${U.inr(rows.reduce((s, r) => s + r.ret, 0))}</td><td>${U.inr(t)}</td><td></td><td></td><td></td><td>${rows.reduce((s, r) => s + r.inv, 0)}</td><td></td></tr></tfoot></table></div>${rows.length > 300 ? '<p class="hint" style="padding:0 20px">First 300 customers shown; Export has all.</p>' : ''}</div>`;
  el.querySelectorAll('tr[data-i]').forEach(x => x.onclick = () => { const r = rows[+x.dataset.i]; if (window.PG && (r.kind === 'grp' || r.kind === 'debtor')) location.hash = PG.href('ar', r.name); else P.customerDrill && P.customerDrill(r.name, a, b); });
};
/* product, category and SKU level: the same SK.calc figures as Inventory & SKU, per unit. Channel costs, logistics and
   marketing are not booked by SKU in the ledgers, so this level stops at gross profit on SKU cost; nothing is allocated. */
const products = el => {
  const M = A.M, { a, b } = st; const R = window.SK && SK.has(M) ? SK.calc(M, a, b) : null;
  if (!R || !R.n) { el.innerHTML = `<div class="panel"><div class="bd lbna2 uep"><b>Product, SKU, category and order-level unit economics: data not available</b><span>${R ? `No item-wise sales fall in ${esc(A.periodLabel())}. Choose a period that has them, or upload more.` : 'The Tally data loaded here has ledger amounts only: invoices do not carry items or quantities. To analyse by product or SKU, the app needs item-wise sales (item, quantity and value) and the cost of each item.'} Nothing is estimated in the meantime.</span><span>Upload them under <a class="lnk" href="#/sku/uploads">Item-wise sales uploads</a> and keep costs in the <a class="lnk" href="#/sku">SKU Master</a>. Channel and business-level unit economics are available now, and per-unit figures work once you enter units under <a class="lnk" href="#/ue/volumes">Volumes & GMV</a>.</span></div></div>`; return; }
  const m = (window.SK.cfg() || {}).m || {}; const rev = E.pl(M, a, b).rev; const per = (v, q) => q ? U.inr2(v / q) : '–';
  const table = (title, first, bag, name) => { const rows = Object.values(bag).sort((x, y) => (y.amt - y.cogs) - (x.amt - x.cogs)); const line = (l, g, cls = '') => { const gp = g.amt - g.cogs; return `<tr class="${cls}"><td class="nm">${l}</td><td>${U.num(g.q)}</td><td>${U.inr(g.amt)}</td><td>${U.inr(g.cogs)}</td><td class="${gp < 0 ? 'neg' : ''}">${U.inr(gp, { zero: true })}</td><td>${g.amt ? U.pct(gp / g.amt * 100) : '–'}</td><td>${per(g.amt, g.q)}</td><td>${per(g.cogs, g.q)}</td><td class="${gp < 0 ? 'neg' : ''}">${per(gp, g.q)}</td></tr>`; };
    return `<div class="panel tpanel"><div class="hd"><h2>${title} <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="tscroll"><table class="dt"><thead><tr><th class="l">${first}</th><th>Units</th><th>Sales value</th><th>SKU COGS</th><th>Gross profit</th><th>Gross margin</th><th>Price per unit</th><th>Cost per unit</th><th>Gross profit per unit</th></tr></thead><tbody>${rows.slice(0, 500).map(g => line(name(g), g)).join('')}${line('Total', { q: R.qtyM, amt: R.amtM, cogs: R.cogs }, 'tot')}</tbody></table></div>${rows.length > 500 ? '<p class="hint" style="padding:0 20px">First 500 shown; the total has all.</p>' : ''}</div>`; };
  el.innerHTML = `<div class="notice${R.qtyU || Math.abs(R.amt - rev) > Math.max(1, Math.abs(rev) * 0.01) ? ' warn' : ''}">Item-wise sales of ${U.cmp(R.amt)} against net revenue of ${U.cmp(rev)} in the P&L.${R.exc.length ? ` ${R.exc.length} item(s) without a SKU or a price are left out: <a class="lnk" href="#/sku/recon">match them</a>.` : ''} Cost is the SKU master cost on the sale date, not books COGS. Channel costs, logistics and marketing are not booked by SKU, so this level stops at gross profit.</div>
  ${table('SKU-wise unit economics', 'SKU', R.sku, g => `<b>${esc(g.k)}</b><small class="mut">${esc((m[g.k] || {}).n || '')}</small>`)}${table('Category-wise unit economics', 'Category', R.cat, g => esc(g.k))}
  <p class="hint">MRP sales, dated prices and matching are under <a class="lnk" href="#/sku/sales">SKU-wise Sales & COGS</a>. Order-level figures need orders per channel, entered under <a class="lnk" href="#/ue/volumes">Volumes & GMV</a>.</p>`;
};

/* volumes & GMV: entered or uploaded, labelled as entered */
const volumes = el => {
  const M = A.M; const C = cfgU(); const can = A.can('adjust'); const chs = UE.channels(M, 0, M.NM - 1); const s = S(); if (!s.vch || !chs.concat(['_all']).includes(s.vch)) s.vch = chs[0] || '_all';
  const V = C.vol || (C.vol = {}); const ks = []; for (let k = 0; k < M.NM; k++) ks.push(k);
  el.innerHTML = `<div class="notice">Units, orders, new customers and GMV at MRP are not in Tally. Enter them here (or upload an Excel file) from channel dashboards or settlement reports. They are used only for per-unit, per-order, CAC and GMV figures, labelled as entered. A period needs a value for every month, or those figures stay not available.</div>
  <div class="panel tpanel"><div class="tbar"><label class="chk">Channel <select id="uevc" class="in sm">${opts(chs.map(c => [c, c]).concat([['_all', 'Not by channel (business total)']]), s.vch)}</select></label><span class="sp"></span><button class="btn sm" id="uevt">Download Excel template</button>${can ? '<label class="btn sm">Upload Excel<input type="file" id="uevu" accept=".xlsx,.xls,.csv" hidden></label><button class="btn sm pri" id="uevs">Save</button>' : ''}</div>
  <div class="tscroll"><table class="dt uev"><thead><tr><th class="l">Month</th>${VF.map(([f, l]) => `<th>${esc(l)}</th>`).join('')}<th class="l">Last change</th></tr></thead><tbody>${ks.map(k => { const e = (V[M.months[k].key] || {})[s.vch] || {}; return `<tr><td class="l">${esc(M.months[k].long)}</td>${VF.map(([f]) => `<td>${can ? `<input class="in sm uevi" data-k="${M.months[k].key}" data-f="${f}" inputmode="decimal" value="${e[f] ?? ''}" aria-label="${esc(f)} ${esc(M.months[k].label)}">` : esc(e[f] ?? '–')}</td>`).join('')}<td class="l nr">${e.by ? esc(e.by) + ' · ' + U.date(e.at.slice(0, 10)) : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  $('#uevc', el).onchange = e => { s.vch = e.target.value; A.route(); };
  $('#uevt', el).onclick = () => { const rows = [['Month', 'Channel', 'Units sold', 'Orders', 'New customers', 'GMV at MRP']]; ks.forEach(k => chs.forEach(c => { const e = (V[M.months[k].key] || {})[c] || {}; rows.push([M.months[k].label, c, e.u ?? '', e.o ?? '', e.nc ?? '', e.g ?? '']); })); U.excel([{ name: 'Volumes', aoa: rows }], 'Unit economics volumes template'); };
  const apply = async (changes, src) => { if (!changes.length) { U.toast('Nothing changed'); return; } const ok = await U.modal({ title: 'Save volumes?', ok: 'Save', body: `<p class="mlead">${changes.length} value${changes.length > 1 ? 's' : ''} from ${esc(src)}. Each change is recorded in the audit trail with your name.</p><div class="tscroll" style="max-height:300px"><table class="dt flat"><thead><tr><th class="l">Month</th><th class="l">Channel</th><th class="l">Field</th><th>Was</th><th>Now</th></tr></thead><tbody>${changes.slice(0, 200).map(c => `<tr><td class="l">${esc(c.ml)}</td><td class="l">${esc(c.ch === '_all' ? 'Business total' : c.ch)}</td><td class="l">${esc(VF.find(f => f[0] === c.f)[1])}</td><td>${c.was ?? '–'}</td><td>${c.v ?? '–'}</td></tr>`).join('')}</tbody></table></div>` });
    if (!ok) return; changes.forEach(c => { const row = V[c.k] || (V[c.k] = {}); const e = row[c.ch] || (row[c.ch] = {}); if (c.v == null) delete e[c.f]; else e[c.f] = c.v; e.by = A.who(); e.at = now(); A.log('Unit economics volume', `${c.ml} · ${c.ch === '_all' ? 'Business total' : c.ch} · ${VF.find(f => f[0] === c.f)[1]}`, c.was ?? '', c.v ?? '', src); });
    bump(); await A.saveCfg(); A.route(); U.toast('Volumes saved'); };
  if ($('#uevs', el)) $('#uevs', el).onclick = () => { const ch = []; let bad = ''; el.querySelectorAll('.uevi').forEach(i => { const t = i.value.replace(/[₹,\s]/g, ''); const v = t === '' ? null : +t; if (t !== '' && !(isFinite(v) && v >= 0)) { bad = `Not a valid number: ${i.value}`; return; } const k = i.dataset.k, f = i.dataset.f; const was = ((V[k] || {})[s.vch] || {})[f]; if ((was ?? null) !== v) ch.push({ k, ml: M.months.find(m => m.key === k).label, ch: s.vch, f, was, v }); }); if (bad) { U.toast(bad); return; } apply(ch, 'entered on screen'); };
  if ($('#uevu', el)) $('#uevu', el).onchange = async e => { const file = e.target.files[0]; if (!file) return; try { const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }); const hi = rows.findIndex(r => r.some(c => /month/i.test(c)) && r.some(c => /channel/i.test(c))); if (hi < 0) { U.toast('Need columns Month and Channel: use the template.'); return; }
    const H = rows[hi].map(c => String(c).toLowerCase()); const col = re => H.findIndex(h => re.test(h)); const cm = col(/month/), cc = col(/channel/), cf = { u: col(/unit/), o: col(/order/), nc: col(/new cust/), g: col(/gmv|mrp/) }; const chg = []; const skipped = [];
    rows.slice(hi + 1).forEach((r, i) => { if (!String(r[cm]).trim()) return; let mm = null; const raw = r[cm]; if (typeof raw === 'number') { const d = XLSX.SSF.parse_date_code(raw); mm = M.months.find(m => m.y === d.y && m.m === d.m - 1); } else { const t = String(raw).trim().toLowerCase(); mm = M.months.find(m => m.label.toLowerCase() === t || m.long.toLowerCase() === t || m.key === t); }
      const c = String(r[cc]).trim(); const chn = /business total|^all$|^total$/i.test(c) ? '_all' : chs.find(x => x.toLowerCase() === c.toLowerCase()); if (!mm || !chn) { skipped.push(hi + i + 2); return; }
      Object.entries(cf).forEach(([f, j]) => { if (j < 0) return; const t = String(r[j]).replace(/[₹,\s]/g, ''); if (t === '') return; const v = +t; if (!(isFinite(v) && v >= 0)) { skipped.push(hi + i + 2); return; } const was = ((V[mm.key] || {})[chn] || {})[f]; if (was !== v) chg.push({ k: mm.key, ml: mm.label, ch: chn, f, was, v }); }); });
    if (skipped.length) U.toast(`${skipped.length} row(s) skipped: month or channel not recognised, or a bad number (rows ${skipped.slice(0, 6).join(', ')})`); apply(chg, 'uploaded ' + file.name); } catch (er) { U.toast('Could not read that file: ' + er.message); } e.target.value = ''; };
};

/* mapping and formula configuration */
const setup = el => {
  const M = A.M, { a, b } = st; const C = cfgU(); const can = A.can('mapping'); const s = S(); const q0 = s.q || '';
  const LX = UE.ledgers(M).map(x => ({ x, cat: UE.catOf(M, x), amt: E.sumL(M, x.l.i, a, b), set: !!(C.map || {})[x.l.n] })).filter(r => Math.abs(r.amt) >= 0.5 || r.set);
  const byCat = {}; LX.forEach(r => byCat[r.cat] = (byCat[r.cat] || 0) + r.amt);
  el.innerHTML = `<div class="grid g2 wide"><div class="panel"><div class="hd"><h2>Contribution levels <span class="mut">· the formula</span></h2></div><div class="bd">
    <p class="hint">CM1 = Net sales − CM1 costs · CM2 = CM1 − CM2 costs · CM3 = CM2 − CM3 costs · EBITDA = CM3 − fixed overheads. Move a category to another level to change the definition for this company.</p>
    <table class="dt flat"><thead><tr><th class="l">Category</th><th class="l">Level</th><th>${esc(A.periodLabel())}</th></tr></thead><tbody>${UE.CATS.map(([k, l, d]) => `<tr><td class="nm">${esc(l)}${d ? `<small class="mut" style="display:block">${esc(d)}</small>` : ''}</td><td class="l">${can ? `<select class="in sm uelv" data-k="${k}">${opts(LVS.map(([v, t]) => [v, t.split(' · ')[0]]), lvOf(k))}</select>` : esc(lvOf(k).toUpperCase())}</td><td>${U.inr(byCat[k] || 0)}</td></tr>`).join('')}</tbody></table>
    ${can ? '<div class="mf" style="display:flex;gap:8px;margin-top:10px"><button class="btn sm pri" id="uelvs">Save formula</button><button class="btn sm" id="uelvd">Restore default levels</button></div>' : ''}</div></div>
    <div class="panel"><div class="hd"><h2>Options and targets</h2></div><div class="bd fgrid">
      ${fl('ueal', 'Costs without a channel, per channel', `<select id="ueal" class="in"${can ? '' : ' disabled'}>${opts([['none', 'Do not allocate (show as not available)'], ['sales', 'Allocate by net-sales share (tagged allocated)']], C.alloc || 'none')}</select>`, 'Affects the channel views only. Business-level figures never use allocation.')}
      ${['cm1', 'cm2', 'cm3'].map(k => fl('uet' + k, `Target ${k.toUpperCase()} %`, `<input id="uet${k}" class="in" inputmode="decimal" value="${esc((C.tgt || {})[k + 'p'] ?? '')}"${can ? '' : ' disabled'}>`, 'Entered by you; compared in Highlights')).join('')}
      ${can ? '<div><button class="btn sm pri" id="ueos">Save options</button></div>' : ''}</div>
      <div class="hd"><h2>Formula history</h2></div><div class="bd">${(C.hist || []).length ? `<ul class="uehist">${C.hist.slice().reverse().slice(0, 20).map(h => `<li><b>${esc(U.date(h.at.slice(0, 10)))}</b> · ${esc(h.by)}: ${esc(h.note)}</li>`).join('')}</ul>` : '<p class="hint">Default formula in use; no changes yet.</p>'}</div></div></div>
  <div class="panel tpanel"><div class="hd"><h2>Ledger mapping <span class="mut">· ${LX.length} cost ledgers with entries · amounts for ${esc(A.periodLabel())}</span></h2></div><div class="tbar"><input type="search" id="ueq" class="in" placeholder="Search ledgers" value="${esc(q0)}"><span class="hint">Each ledger belongs to one category only, so no cost is counted twice. Discounts and returns ledgers sit inside net sales; depreciation, finance cost and tax are below EBITDA.</span></div>
  <div class="tscroll"><table class="dt"><thead><tr><th class="l">Ledger</th><th class="l">P&L head</th><th class="l">Channel</th><th>Amount</th><th class="l">Unit Economics category</th></tr></thead><tbody>${LX.sort((p, r) => r.amt - p.amt).map((r, i) => `<tr data-s="${esc(r.x.l.n.toLowerCase())}"${q0 && !r.x.l.n.toLowerCase().includes(q0.toLowerCase()) ? ' hidden' : ''}><td class="nm">${esc(r.x.l.n)}</td><td class="l nr">${esc(E.HEADS[r.x.l.head].l)}</td><td class="l nr">${esc(r.x.ch || '–')}</td><td>${U.inr(r.amt, { minus: 1 })}</td><td class="l">${can ? `<select class="in sm uecat" data-n="${esc(r.x.l.n)}">${opts(UE.CATS.map(([k, l]) => [k, l + (k === r.x.def ? ' (suggested)' : '')]), r.cat)}</select>` : esc(CL[r.cat])}${r.set ? ' <span class="uet">set by you</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
  const q = $('#ueq', el); q.oninput = () => { s.q = q.value; const t = q.value.toLowerCase(); el.querySelectorAll('tr[data-s]').forEach(r => r.hidden = t && !r.dataset.s.includes(t)); };
  if (!can) return;
  el.querySelectorAll('.uecat').forEach(x => x.onchange = async () => { const n = x.dataset.n; const it = UE.ledgers(M).find(y => y.l.n === n); const was = UE.catOf(M, it); C.map = C.map || {}; if (x.value === it.def) delete C.map[n]; else C.map[n] = x.value; A.log('Unit economics mapping', n, CL[was], CL[x.value]); bump(); await A.saveCfg(); U.toast(`${n}: ${CL[x.value]}`); A.route(); });
  $('#uelvs', el).onclick = async () => { const nl = {}; el.querySelectorAll('.uelv').forEach(x => { if (x.value !== DEFLV[x.dataset.k]) nl[x.dataset.k] = x.value; }); const chg = UE.CATS.filter(([k]) => (nl[k] || DEFLV[k]) !== lvOf(k)); if (!chg.length) { U.toast('No change'); return; }
    const r = await U.modal({ title: 'Save the contribution formula?', ok: 'Save formula', body: `<p class="mlead">${chg.map(([k, l]) => `${esc(l)}: ${lvOf(k).toUpperCase()} → ${(nl[k] || DEFLV[k]).toUpperCase()}`).join('<br>')}</p>` + fl('uelvn', 'Reason', '<input id="uelvn" class="in" autocomplete="off">'), submit: bx => { const n = bx.querySelector('#uelvn').value.trim(); return n.length < 4 ? 'Add a reason for the change.' : { n }; } });
    if (!r) return; const before = JSON.stringify(C.lv || {}); C.lv = nl; (C.hist = C.hist || []).push({ at: now(), by: A.who(), lv: nl, note: `${chg.map(([k, l]) => `${l} to ${(nl[k] || DEFLV[k]).toUpperCase()}`).join(', ')}. Reason: ${r.n}` }); A.log('Unit economics formula', 'Contribution levels', before, JSON.stringify(nl), r.n); bump(); await A.saveCfg(); A.route(); U.toast('Formula saved'); };
  $('#uelvd', el).onclick = () => { el.querySelectorAll('.uelv').forEach(x => x.value = DEFLV[x.dataset.k]); U.toast('Defaults filled in: press Save formula to apply'); };
  $('#ueos', el).onclick = async () => { const t = {}; for (const k of ['cm1', 'cm2', 'cm3']) { const v = $('#uet' + k, el).value.trim(); if (v !== '' && !isFinite(+v)) { U.toast(`Target ${k.toUpperCase()} % must be a number`); return; } if (v !== '') t[k + 'p'] = +v; } const al = $('#ueal', el).value; A.log('Unit economics options', 'Allocation and targets', JSON.stringify({ alloc: C.alloc, tgt: C.tgt }), JSON.stringify({ alloc: al, tgt: t })); C.alloc = al; C.tgt = t; bump(); await A.saveCfg(); A.route(); U.toast('Options saved'); };
};

/* manual adjustments: Unit Economics only, never posted to the books; voided, not deleted */
const adjust = el => {
  const M = A.M; const C = cfgU(); const can = A.can('adjust'); const list = (C.adj || (C.adj = [])).slice().sort((x, y) => y.at < x.at ? -1 : 1); const chs = UE.channels(M, 0, M.NM - 1);
  el.innerHTML = `<div class="notice">Manual adjustments change Unit Economics figures only; your Tally entries and financial statements are untouched. Each adjustment shows as adjusted wherever it is used. Adjustments are voided, never deleted, so the trail stays complete.</div>
  <div class="panel tpanel"><div class="tbar"><b class="tt">Adjustments</b><span class="sp"></span>${can ? '<button class="btn sm pri" id="ueaa">+ Add adjustment</button>' : ''}</div><div class="tscroll"><table class="dt"><thead><tr><th class="l">Effective date</th><th class="l">Category</th><th class="l">Channel</th><th>Amount</th><th class="l">Reason</th><th class="l">By</th><th class="l">Status</th><th class="l"></th></tr></thead><tbody>${list.map(j => `<tr class="${j.void ? 'void' : ''}"><td class="l">${U.date(j.d)}</td><td class="l">${esc(CL[j.cat] || j.cat)}</td><td class="l">${esc(j.ch || 'Whole business')}</td><td>${U.inr(+j.amt, { minus: 1 })}</td><td class="l w">${esc(j.reason)}</td><td class="l nr">${esc(j.by)} · ${U.date(j.at.slice(0, 10))}</td><td class="l">${j.void ? `<span class="pill">Voided</span> <small class="mut">${esc(j.void.reason)} · ${esc(j.void.by)}</small>` : '<span class="pill p-acc">Applied</span>'}</td><td class="l">${!j.void && A.can('delete') ? `<button class="lnk bad" data-void="${esc(j.id)}">Void</button>` : ''}</td></tr>`).join('') || '<tr><td class="empty" colspan="8">No adjustments.</td></tr>'}</tbody></table></div></div>`;
  if ($('#ueaa', el)) $('#ueaa', el).onclick = async () => { const r = await U.modal({ title: 'Add a Unit Economics adjustment', ok: 'Add adjustment', body: `<div class="fgrid">${fl('uaj_c', 'Category', `<select id="uaj_c" class="in">${opts(UE.CATS.map(([k, l]) => [k, l]), 'mkt')}</select>`)}${fl('uaj_h', 'Channel', `<select id="uaj_h" class="in"><option value="">Whole business</option>${opts(chs.map(c => [c, c]), '')}</select>`)}${fl('uaj_a', 'Amount (₹)', '<input id="uaj_a" class="in" inputmode="decimal" autocomplete="off">', 'Positive adds cost, negative reduces it')}${fl('uaj_d', 'Effective date', `<input id="uaj_d" type="date" class="in" min="${M.months[0].from}" max="${M.months[M.NM - 1].to}" value="${M.months[st.b].to}">`)}</div>${fl('uaj_r', 'Reason', '<textarea id="uaj_r" class="in" rows="2"></textarea>', 'Say where the amount comes from, for example a settlement report not yet booked')}`,
      submit: bx => { const g = s => bx.querySelector(s).value; const amt = +String(g('#uaj_a')).replace(/[₹,\s]/g, ''); if (!isFinite(amt) || !amt) return 'Enter a non-zero amount.'; const d = g('#uaj_d'); if (!d || mIdx(M, d) < 0) return 'Pick a date within the loaded months.'; if (g('#uaj_r').trim().length < 6) return 'Add the reason for this adjustment.'; return { cat: g('#uaj_c'), ch: g('#uaj_h'), amt, d, reason: g('#uaj_r').trim() }; } });
    if (!r) return; const j = Object.assign({ id: 'ua' + Date.now().toString(36), by: A.who(), at: now() }, r); C.adj.push(j); A.log('Unit economics adjustment', `${CL[j.cat]}${j.ch ? ' · ' + j.ch : ''}`, '', U.inr(j.amt), `${j.d}: ${j.reason}`); bump(); await A.saveCfg(); A.route(); U.toast('Adjustment added'); };
  el.querySelectorAll('[data-void]').forEach(x => x.onclick = async () => { const j = C.adj.find(y => y.id === x.dataset.void); const r = await U.modal({ title: 'Void this adjustment?', ok: 'Void', danger: true, body: `<p class="mlead">${esc(CL[j.cat])} · ${U.inr(+j.amt)} · ${U.date(j.d)}. It stays in the list, marked voided, and stops affecting the figures.</p>` + fl('uav', 'Reason', '<input id="uav" class="in" autocomplete="off">'), submit: bx => { const n = bx.querySelector('#uav').value.trim(); return n.length < 4 ? 'Add a reason.' : { n }; } }); if (!r) return; j.void = { by: A.who(), at: now(), reason: r.n }; A.log('Unit economics adjustment voided', CL[j.cat], U.inr(+j.amt), 'voided', r.n); bump(); await A.saveCfg(); A.route(); });
};

/* ---------- KPI and chart library entries (dashboard: Add KPI / Add chart) ---------- */
if (window.LB) {
  LB.addCat('H', 'Unit economics');
  UE.MET.forEach(([id, g, l, u]) => LB.addMetric({ id: 'ue_' + id, c: 'H', l: `${l} (unit economics)`, u, kind: 'flow', go: '#/ue', good: GOOD_DOWN.has(id) ? 'down' : 'up', f: (Q, a, b) => { const R = UE.calc(A.M, a, b); const r = UE.val(id, R); return r.na ? { na: r.na } : { v: r.v, s: r.tag || '' }; }, d: MG[g] }));
  LB.addDim('uewf', 'Unit economics: revenue to CM3', null, { steps: (a, b) => UE.steps(UE.calc(A.M, a, b)) });
  const chM = [['ctbp', 'Contribution after channel costs %', 'pct'], ['cm3p', 'CM3 % (needs allocation)', 'pct'], ['commp', 'Marketplace commission %', 'pct'], ['roas', 'ROAS', 'x'], ['ded', 'Marketplace deductions %', 'pct'], ['net', 'Net sales', 'amt'], ['olgu', 'Logistics cost per unit', 'rs'], ['ncpu', 'Contribution per unit', 'rs']];
  LB.addDim('uech', 'Unit economics by channel', chM, { vals: (mm, a, b) => { const alloc = cfgU().alloc === 'sales'; const rows = UE.channels(A.M, a, b).map(c => { const R = UE.calc(A.M, a, b, { ch: c, alloc }); const x = mm === 'ctbp' ? chanX(R, '_ctbp') : mm === 'ded' ? chanX(R, '_ded') : UE.val(mm, R); return { k: c, v: x.na ? null : x.v }; }).filter(r => r.v != null); return rows.length ? { rows } : { na: mm === 'cm3p' ? 'CM3 per channel needs allocation by net-sales share (Unit Economics › Mapping & formulas).' : /u$/.test(mm) ? 'Needs units entered under Unit Economics › Volumes & GMV.' : 'No values for this period.' }; } });
}
})();
