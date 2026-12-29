/* Customer and vendor groups: one parent customer or vendor over many state-wise / GSTIN-wise Tally ledgers.
   Presentation only. Ledgers, vouchers and balances are never changed: a group's figures are the sums of its
   ledgers' figures, computed by the same engine functions the reports already use. Customer groups and vendor
   groups are kept apart, so receivables are never offset against payables. */
(() => {
'use strict';
const PG = window.PG = {};
const $ = U.$, esc = U.esc, I = U.ICON, st = A.st;
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const now = () => new Date().toISOString();
const KW = {
  ar: { who: 'Customer', whos: 'customers', inv: 'Sales', cash: 'Receipts', note: 'Credit notes', other: 'Debit notes', tot: 'Receivables', head: 'recv', sign: 1, back: ['#/sales', 'Customer-wise Sales'], grp: 'Customer groups' },
  ap: { who: 'Vendor', whos: 'vendors', inv: 'Purchases', cash: 'Payments', note: 'Debit notes', other: 'Credit notes', tot: 'Payables', head: 'pay', sign: -1, back: ['#/ap', 'Vendor-wise Payables'], grp: 'Vendor groups' }
};
PG.KW = KW;

/* ---------- mapping store: cfg.pgrp[kind] = { g: { name: { at, by } }, m: { ledger: name } }, cfg.pmeta[ledger] = { st, gstin } ---------- */
const R = kind => { const c = A.co ? A.cfg() : {}; const x = (c.pgrp || {})[kind]; return x && x.g ? x : { g: {}, m: {} }; };
const W = kind => { const c = A.cfg(); c.pgrp = c.pgrp || {}; if (!c.pgrp[kind] || !c.pgrp[kind].g) c.pgrp[kind] = { g: {}, m: {} }; return c.pgrp[kind]; };
const META = () => { const c = A.cfg(); return c.pmeta = c.pmeta || {}; };
PG.view = { ar: 'cons', ap: 'cons' };
PG.has = kind => Object.keys(R(kind).g).length > 0;
/* the customer or vendor a ledger belongs to: a group made in Settings first, then (customers) the same debtor's other
   ledgers as found in Tally. Every page asks here, so a debtor with several GST registrations is one debtor everywhere. */
const AUTO = kind => kind === 'ar' && A.M ? PG.sameDebtor(A.M) : {};
PG.grpOf = (kind, n) => { const r = R(kind); return r.m[n] && r.g[r.m[n]] ? r.m[n] : AUTO(kind)[n] || null; };
PG.any = kind => PG.has(kind) || Object.keys(AUTO(kind)).length > 0;
PG.on = kind => PG.any(kind) && PG.view[kind] !== 'led';
PG.key = (kind, n) => PG.on(kind) ? PG.grpOf(kind, n) || n : n;
PG.isGroup = (kind, k) => !!R(kind).g[k] || Object.values(AUTO(kind)).includes(k);
PG.href = (kind, k) => `#/party/${kind}/${encodeURIComponent(k)}`;
PG.partyLs = (M, kind) => M.L.filter(l => l.head === KW[kind].head && l.src !== 'adj');
PG.ledgers = (M, kind, k) => { const r = R(kind); if (PG.isGroup(kind, k)) { const s = new Set(Object.keys(r.m).filter(n => r.m[n] === k)); Object.keys(AUTO(kind)).forEach(n => { if (PG.grpOf(kind, n) === k) s.add(n); }); if (M.LI[k] != null && !PG.grpOf(kind, k)) s.add(k); return [...s].filter(n => M.LI[n] != null).map(n => M.LI[n]); } return M.LI[k] != null ? [M.LI[k]] : []; };

/* ---------- state and GSTIN: entered, else from a GSTIN in the ledger name, else read from the name ---------- */
const STATES = [['01', 'Jammu and Kashmir', ['JK'], /jammu|kashmir/], ['02', 'Himachal Pradesh', ['HP'], /himachal/], ['03', 'Punjab', ['PB'], /punjab|mohali|ludhiana/], ['04', 'Chandigarh', ['CH'], /chandigarh/], ['05', 'Uttarakhand', ['UK'], /uttarakhand|dehradun/],
  ['06', 'Haryana', ['HR', 'GGN'], /haryana|gurgaon|gurugram|jhajjar|faridabad/], ['07', 'Delhi', ['DL'], /delhi(?!very)/], ['08', 'Rajasthan', ['RJ'], /rajasthan|jaipur/], ['09', 'Uttar Pradesh', ['UP'], /uttar pradesh|noida|lucknow|ghaziabad/], ['10', 'Bihar', ['BH', 'BR'], /bihar|patna/],
  ['11', 'Sikkim', ['SK'], /sikkim/], ['12', 'Arunachal Pradesh', ['AR'], /arunachal/], ['13', 'Nagaland', ['NL'], /nagaland/], ['14', 'Manipur', ['MN'], /manipur/], ['15', 'Mizoram', ['MZ'], /mizoram/], ['16', 'Tripura', ['TR'], /tripura/], ['17', 'Meghalaya', ['ML'], /meghalaya/],
  ['18', 'Assam', ['AS'], /assam|guwahati/], ['19', 'West Bengal', ['WB'], /west bengal|kolkata|howrah/], ['20', 'Jharkhand', ['JH'], /jharkhand|ranchi/], ['21', 'Odisha', ['OD', 'OR'], /odisha|orissa/], ['22', 'Chhattisgarh', ['CG', 'CHS'], /chhattisgarh|raipur/],
  ['23', 'Madhya Pradesh', ['MP'], /madhya pradesh|indore|bhopal|chh?indwara/], ['24', 'Gujarat', ['GJ', 'GUJ'], /gujr?a?rat|gujrat|ahmedabad|\bsurat\b|vadodara|rajkot/], ['26', 'Dadra and Nagar Haveli and Daman and Diu', ['DD', 'DNH'], /daman|dadra/], ['27', 'Maharashtra', ['MH'], /maharas?h?tra|mumbai|\bpune\b|bhiwandi|nagpur/],
  ['29', 'Karnataka', ['KA', 'KR'], /kara?na?taka|bengaluru|bangalore/], ['30', 'Goa', ['GA', 'GOA'], /\bgoa\b/], ['31', 'Lakshadweep', ['LD'], /lakshadweep/], ['32', 'Kerala', ['KL'], /kerala|kochi/], ['33', 'Tamil Nadu', ['TN'], /tamil ?nadu|chennai|\bt\.n\b/], ['34', 'Puducherry', ['PY'], /puducherry|pondicherry/],
  ['35', 'Andaman and Nicobar Islands', ['AN'], /andaman/], ['36', 'Telangana', ['TL', 'TS', 'TEL'], /telangana|hyderabad/], ['37', 'Andhra Pradesh', ['AP'], /andhra/], ['38', 'Ladakh', ['LA'], /ladakh/]];
const BYCODE = Object.fromEntries(STATES.map(s => [s[0], s[1]]));
const ONE = { T: 'Telangana', H: 'Haryana', M: 'Maharashtra', U: 'Uttar Pradesh', K: 'Karnataka', D: 'Delhi' };
const RX_GSTIN = /\b(\d{2})[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;
PG.STATES = STATES.map(s => s[1]);
PG.validGstin = g => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) && !!BYCODE[g.slice(0, 2)];
PG.stateFromName = n => {
  const g = String(n).match(RX_GSTIN); if (g && BYCODE[g[1]]) return BYCODE[g[1]];
  const s = String(n).toLowerCase(); for (const x of STATES) if (x[3].test(s)) return x[1];
  const c = String(n).match(/(?:^|[^0-9A-Za-z])(0[1-9]|[1-3][0-9])(?![0-9])/); if (c && BYCODE[c[1]]) return BYCODE[c[1]];
  const toks = String(n).split(/[^0-9A-Za-z.]+/).filter(Boolean);
  for (const t of toks) { const u = t.replace(/\./g, ''); for (const x of STATES) if (x[2].includes(u) && (u === t.toUpperCase() || u.length >= 3 || u === 'Kr')) return x[1]; if (u === 'Kr') return 'Karnataka'; }
  const one = String(n).match(/\(\s*([A-Z])\s*\)|[-–]\s*\(?([A-Z])\)?\s*$/); if (one && ONE[one[1] || one[2]]) return ONE[one[1] || one[2]];
  return null;
};
PG.gstin = n => { const m = META()[n]; if (m && m.gstin) return m.gstin; const g = String(n).match(RX_GSTIN); if (g) return g[0]; const t = A.co && A.co.tax && A.co.tax.led && A.co.tax.led[n]; return t && t[0] && PG.validGstin(t[0]) ? t[0] : ''; };
PG.state = n => { const m = META()[n] || {}; if (m.st) return { st: m.st, how: 'entered' }; const g = PG.gstin(n); if (g && BYCODE[g.slice(0, 2)]) return { st: BYCODE[g.slice(0, 2)], how: 'from the GSTIN' }; const s = PG.stateFromName(n); return s ? { st: s, how: 'read from the ledger name' } : { st: '', how: '' }; };

/* ---------- suggestions: platforms by name, otherwise ledgers whose names share the same stem once state,
   code and legal words are taken out. Nothing is applied until someone reviews and accepts it. ---------- */
const ALIAS = [[/zepto/i, 'Zepto'], [/blink ?commerce|blinkit/i, 'Blinkit'], [/swiggy|instamart/i, 'Swiggy Instamart'], [/innovative retail concepts|big ?basket/i, 'BigBasket'], [/amazon/i, 'Amazon'], [/flipkart/i, 'Flipkart'], [/shopify/i, 'Shopify'], [/myntra/i, 'Myntra'], [/nykaa/i, 'Nykaa'], [/meesho/i, 'Meesho'], [/jio ?mart/i, 'JioMart'], [/shiprocket/i, 'Shiprocket'], [/delhivery/i, 'Delhivery'], [/razorpay/i, 'Razorpay'], [/xpressbees/i, 'Xpressbees'], [/blue ?dart/i, 'Blue Dart'], [/\bdtdc\b/i, 'DTDC'], [/interglobe|\bindigo\b/i, 'InterGlobe Aviation (IndiGo)'], [/make ?my ?trip/i, 'MakeMyTrip']];
const LEGAL = new Set('private pvt limited ltd llp inc company corporation corp the and of opc'.split(' '));
const NOISE = new Set('cr dr debtor debtors creditor creditors purchase purchases sales sale b2b b2c settlement clearing celaring ac account inter intra state new hyperlocal pmddn chs kr tel guj rcm'.split(' '));
const stem = n => {
  let s = String(n).replace(RX_GSTIN, ' ').replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/&/g, ' and ').replace(/a\/c/g, ' ac ');
  STATES.forEach(x => { s = s.replace(new RegExp(x[3].source, 'g'), ' '); });
  const t = s.split(/[^a-z0-9]+/).filter(Boolean).filter((w, i) => !/^\d+$/.test(w) && !LEGAL.has(w) && !NOISE.has(w) && !(i > 0 && w.length <= 2));
  return t;
};
const lev = (a, b) => { if (Math.abs(a.length - b.length) > 1) return 2; const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; for (let j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; } return d[a.length][b.length]; };
const pretty = (toks, origs) => toks.map(w => { const occ = origs.filter(o => new RegExp('\\b' + w + '\\b', 'i').test(o)); const caps = occ.filter(o => new RegExp('\\b' + w.toUpperCase() + '\\b').test(o)).length; const up = (w.length <= 3 || w.length === 4 && !/[aeiou]/.test(w)) && occ.length && caps * 2 >= occ.length; return up ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1); }).join(' ');
PG.suggest = (M, kind) => {
  const r = R(kind); const exist = Object.keys(r.g); const findG = n => exist.find(g => g.toLowerCase() === n.toLowerCase());
  const ls = PG.partyLs(M, kind).filter(l => !PG.grpOf(kind, l.n) && (M.byL[l.i].length || Math.abs(M.open[l.i]) > 0.5));
  const al = new Map(), rest = [];
  ls.forEach(l => { const a = ALIAS.find(([re]) => re.test(l.n)); if (a) (al.get(a[1]) || al.set(a[1], []).get(a[1])).push(l.n); else { const t = stem(l.n); if (t.length) rest.push({ n: l.n, t, k1: t[0], k2: t[0] + (t[1] || '') }); } });
  const par = rest.map((_, i) => i); const find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
    const x = rest[i], y = rest[j]; let same = x.k2 === y.k2 && (x.k2.length >= 8 || !x.t[2] || !y.t[2] || x.t[2] === y.t[2]);
    if (!same && x.k1.length >= 5 && y.k1.length >= 5) { const k1 = x.k1 === y.k1 || lev(x.k1, y.k1) <= 1; same = k1 && (x.t.length === 1 || y.t.length === 1 || x.t[1] === y.t[1]); }
    if (!same && x.k2.length >= 10 && lev(x.k2, y.k2) <= 1) same = true;
    if (same) par[find(i)] = find(j);
  }
  const cl = new Map(); rest.forEach((x, i) => { const k = find(i); (cl.get(k) || cl.set(k, []).get(k)).push(x); });
  const out = [];
  al.forEach((ns, name) => { const g = findG(name); if (ns.length >= 2 || g) out.push({ name: g || name, ledgers: ns, into: !!g }); });
  cl.forEach(xs => { const cnt = {}; xs.forEach(x => { const k = x.t.join(' '); cnt[k] = (cnt[k] || 0) + 1; }); const sh = xs.slice().sort((p, q) => cnt[q.t.join(' ')] - cnt[p.t.join(' ')] || p.t.length - q.t.length || p.n.length - q.n.length)[0]; const name = pretty(sh.t.slice(0, 3), xs.map(x => x.n)); const g = findG(name); if (xs.length >= 2 || g) out.push({ name: g || name, ledgers: xs.map(x => x.n), into: !!g }); });
  return out.sort((p, q) => q.ledgers.length - p.ledgers.length || p.name.localeCompare(q.name));
};

/* ---------- customers as Tally groups them: a group under Sundry Debtors that holds one customer's ledgers (one per
   GST registration). A group of unrelated customers ("Export Debtors") is recognised by its ledger names and left
   alone; a customer group inside it still counts. Returns { ledger: customer }. ---------- */
const TG = new WeakMap(); const DEB = /^sundry debtors$/i;
const tidyG = g => String(g).replace(/[\s\-–(\[]*\b(?:sundry\s+)?(?:debtors?|customers?|receivables?)\b[\s)\]]*$/i, '').trim() || g;
PG.tallyGroups = M => {
  if (TG.has(M)) return TG.get(M); const out = {}, node = new Map(); const at = g => node.get(g) || node.set(g, { own: [], sub: new Set() }).get(g); const tops = new Set();
  M.L.forEach(l => { if (l.src === 'adj') return; const p = l.path || []; const d = p.findIndex(g => DEB.test(g)); if (d < 1) return; at(p[0]).own.push(l.n); for (let i = 1; i < d; i++) at(p[i]).sub.add(p[i - 1]); tops.add(p[d - 1]); });
  const tok = n => { const t = stem(n); return t.length ? t : [String(n).toLowerCase()]; };
  const near = (x, y) => x === y || (x.length >= 5 && y.length >= 5 && lev(x, y) <= 1);
  const see = g => { const x = node.get(g); if (x.names) return x; x.names = x.own.slice(); x.sub.forEach(s => { const y = see(s); if (y.one) x.names.push(...y.names); });
    const t = x.names.map(tok), gt = stem(g)[0]; const cnt = {}; t.forEach(w => cnt[w[0]] = (cnt[w[0]] || 0) + 1);
    /* belongs: the ledger names the group's customer anywhere, or shares its first word with another ledger here */
    const own = gt && t.some(w => near(w[0], gt)), fits = t.filter((w, i) => cnt[w[0]] > 1 || x.names[i].toLowerCase().split(/[^a-z0-9]+/).includes(gt)).length;
    x.one = x.names.length > 1 && (own ? Object.keys(cnt).length <= 3 || fits >= x.names.length * 0.6 : new Set(t.map(w => w[0] + ' ' + (w[1] || ''))).size === 1); return x; };
  const put = g => { const x = see(g); if (!x.one) { x.sub.forEach(put); return; } const inG = new Set(x.names); let k = tidyG(g); if (M.LI[k] != null && !inG.has(k)) k = M.LI[g] != null && !inG.has(g) ? g + ' (group)' : g; x.names.forEach(n => out[n] = k); };
  tops.forEach(put); TG.set(M, out); return out;
};

/* Tally's groups, and debtors that share a PAN (characters 3 to 12 of the GSTIN) */
let SD = new WeakMap(); PG.fresh = () => { SD = new WeakMap(); };
PG.sameDebtor = M => {
  if (SD.has(M)) return SD.get(M); const out = Object.assign({}, PG.tallyGroups(M)), by = new Map();
  PG.partyLs(M, 'ar').forEach(l => { const g = PG.gstin(l.n); if (g) (by.get(g.slice(2, 12)) || by.set(g.slice(2, 12), []).get(g.slice(2, 12))).push(l.n); });
  by.forEach(ns => { if (ns.length < 2) return; const k0 = ns.map(n => out[n]).find(Boolean); let k = k0; if (!k) { const t = ns.map(stem).filter(x => x.length).sort((x, y) => x.length - y.length)[0]; k = t ? pretty(t.slice(0, 3), ns) : ns[0]; if (M.LI[k] != null && !ns.includes(k)) k = ns[0]; } ns.forEach(n => { if (!out[n]) out[n] = k; }); });
  SD.set(M, out); return out;
};

/* ---------- consolidation helpers used by the reports ---------- */
const SUMK = ['gross', 'ret', 'disc', 'adj', 'net', 'gst', 'oth', 'tot', 'inv', 'cn'];
PG.csRows = (M, a, b) => {
  const rows = E.customerSales(M, a, b); if (!PG.on('ar')) return rows; const r = R('ar'); const by = new Map(), out = [];
  rows.forEach(x => { const k = x.kind === 'debtor' ? PG.grpOf('ar', x.name) : null; if (!k) { out.push(x); return; }
    let e = by.get(k); if (!e) { e = { name: k, kind: 'grp', auto: !r.g[k], li: null, lis: [], kids: [], vs: [] }; SUMK.forEach(f => e[f] = 0); by.set(k, e); out.push(e); }
    SUMK.forEach(f => e[f] += x[f]); e.lis.push(x.li); e.kids.push(x); e.vs = e.vs.concat(x.vs); });
  by.forEach(e => { e.vs.sort((p, q) => p.v - q.v); e.n = e.kids.length; }); return out;
};
PG.groupRows = (kind, rows) => {
  if (!PG.on(kind)) return rows; const by = new Map(), out = [];
  rows.forEach(x => { const k = PG.grpOf(kind, x.n); if (!k) { out.push(x); return; }
    let e = by.get(k); if (!e) { e = { i: -1, n: k, g: '', grp: true, kids: [], open: 0, inv: 0, cash: 0, note: 0, adj: 0, close: 0, overdue: null }; by.set(k, e); out.push(e); }
    ['open', 'inv', 'cash', 'note', 'adj', 'close'].forEach(f => e[f] += x[f]); if (x.overdue != null) e.overdue = (e.overdue || 0) + x.overdue; e.kids.push(x); });
  by.forEach(e => e.g = `${e.kids.length} ledger${e.kids.length > 1 ? 's' : ''} consolidated`); return out;
};
PG.agRows = (kind, rows) => {
  if (!PG.on(kind)) return rows; const by = new Map(), out = [];
  rows.forEach(x => { const k = PG.grpOf(kind, x.name); if (!k) { out.push(x); return; }
    let e = by.get(k); if (!e) { e = { i: -1, name: k, grp: true, kids: [], bal: 0, adv: 0, overdue: 0, over90: 0, buckets: E.BUCKETS.map(() => 0), open: [], bills: [] }; by.set(k, e); out.push(e); }
    e.bal += x.bal; e.adv += x.adv; e.overdue += x.overdue; e.over90 += x.over90; x.buckets.forEach((v, j) => e.buckets[j] += v); e.open = e.open.concat(x.open.map(o => Object.assign({ led: x.name }, o))); e.kids.push(x); });
  return out;
};
PG.sumBy = (kind, obj) => { if (!PG.on(kind)) return obj; const o = {}; Object.entries(obj).forEach(([k, v]) => { const g = PG.key(kind, k); o[g] = (o[g] || 0) + v; }); return o; };
PG.custRows = PG.csRows;
PG.toggle = (kind, force) => force || PG.any(kind) ? `<span class="pgv" title="Consolidated shows each ${KW[kind].who.toLowerCase()} once, summing its ledgers; By ledger shows every Tally ledger">${U.seg('pgv-' + kind, [['cons', 'Consolidated'], ['led', 'By ledger']], PG.view[kind])}</span>` : '';
PG.bindToggle = (el, kind) => U.bindSeg(el, 'pgv-' + kind, v => { PG.view[kind] = v; A.route(); });
PG.hint = (M, kind) => { if (PG.has(kind) || !A.can('mapping')) return ''; let n = 0; try { n = PG.suggest(M, kind).length; } catch (e) { } return n ? `<div class="notice pgn">${n} ${KW[kind].whos} appear under several Tally ledgers (state-wise or GSTIN-wise). <a class="lnk" href="#/settings/groups" data-pgk="${kind}">Review suggested ${KW[kind].who.toLowerCase()} groups</a> to show each one once.</div>` : ''; };
document.addEventListener('click', e => { const x = e.target.closest('[data-pgk]'); if (x) { P._sg = Object.assign(P._sg || {}, { kind: x.dataset.pgk, sel: null }); } });

/* ---------- Settings › Customer & vendor groups ---------- */
const save = async (msg) => { await A.saveCfg(); if (msg) U.toast(msg); };
P.setGroups = el => {
  const M = A.M, b = st.b; const S = P._sg = P._sg || { kind: 'ar', sel: null, q: '' }; S.kind = S.kind || 'ar';
  const kind = S.kind, K = KW[kind], can = A.can('mapping'); const r = R(kind);
  const ls = PG.partyLs(M, kind).filter(l => M.byL[l.i].length || Math.abs(M.open[l.i]) > 0.5);
  const bal = l => E.bal(M, l.i, b) * K.sign;
  const inG = g => ls.filter(l => r.m[l.n] === g || (l.n === g && !r.m[l.n]));
  const groups = Object.keys(r.g).sort((x, y) => x.localeCompare(y)).map(g => ({ g, ls: inG(g) }));
  const ung = ls.filter(l => !(r.m[l.n] && r.g[r.m[l.n]]) && !r.g[l.n]);
  if (S.sel && S.sel !== '__u' && !r.g[S.sel]) S.sel = null; if (!S.sel) S.sel = groups.length ? groups[0].g : '__u';
  const q = (S.q || '').toLowerCase();
  const item = (k, name, n, v) => `<button class="sgi${S.sel === k ? ' on' : ''}" data-g="${esc(k)}"><b>${esc(name)}</b><small>${n} ledger${n === 1 ? '' : 's'} · ${U.cmp(v)}</small></button>`;
  const list = groups.filter(x => !q || x.g.toLowerCase().includes(q) || x.ls.some(l => l.n.toLowerCase().includes(q))).map(x => item(x.g, x.g, x.ls.length, x.ls.reduce((s, l) => s + bal(l), 0))).join('');
  const selLs = S.sel === '__u' ? ung.filter(l => !q || l.n.toLowerCase().includes(q)) : (groups.find(x => x.g === S.sel) || { ls: [] }).ls;
  const stOpts = cur => `<option value="">Auto</option>${PG.STATES.map(s => `<option${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join('')}`;
  const row = l => { const m = META()[l.n] || {}; const s = PG.state(l.n); return `<tr data-l="${esc(l.n)}"><td class="ck">${can ? `<input type="checkbox" aria-label="Select ${esc(l.n)}">` : ''}</td><td class="l nm">${esc(l.n)}<small class="mut">${esc(l.parent || '')}</small></td>
    <td class="l"><select class="sm pst"${can ? '' : ' disabled'} aria-label="State of ${esc(l.n)}">${stOpts(m.st || '')}</select><small class="mut">${m.st ? 'entered' : s.st ? esc(s.st) + ' · ' + esc(s.how) : 'not identified'}</small></td>
    <td class="l"><input class="in sm mono pgs" value="${esc(m.gstin || '')}" placeholder="${esc(PG.gstin(l.n) || '15-character GSTIN')}"${can ? '' : ' disabled'} aria-label="GSTIN of ${esc(l.n)}" maxlength="15"></td><td>${U.inr(bal(l), { zero: true })}</td></tr>`; };
  const isU = S.sel === '__u';
  el.innerHTML = `<div class="notice">A group puts several Tally ledgers of one ${K.who.toLowerCase()} (state-wise or GSTIN-wise) under one name. Reports then show the ${K.who.toLowerCase()} once, with figures equal to the sum of its ledgers, and the ledgers stay one click away. Tally ledgers, vouchers and balances are not changed. Customer and vendor groups are separate: a receivable is never set off against a payable.</div>
  ${can ? '' : `<div class="notice">Your role, ${esc(A.user().role)}, can see groups but not change them.</div>`}
  <div class="panel tpanel"><div class="tbar">${U.seg('sgk', [['ar', 'Customers'], ['ap', 'Vendors']], kind)}<label class="sch">${I.search}<input id="sgq" placeholder="Search group or ledger" value="${esc(S.q || '')}"></label><span class="sp"></span><span class="hint">${groups.length} group${groups.length === 1 ? '' : 's'} · ${ung.length} ledgers not in a group</span>${can ? `<button class="btn sm" id="sgs">Suggest groups</button><button class="btn sm" id="sgn">New group</button>` : ''}<button class="btn sm" id="xl">${I.dl}Excel</button></div>
  <div class="sgw"><nav class="sgl" aria-label="${esc(K.grp)}">${list || `<p class="hint" style="padding:12px">${groups.length ? 'No group matches.' : `No ${K.who.toLowerCase()} groups yet. Press Suggest groups to start from the ledger names, or New group.`}</p>`}${item('__u', 'Not in a group', ung.length, ung.reduce((s, l) => s + bal(l), 0))}</nav>
  <div class="sgd"><div class="sgh"><h3>${isU ? 'Ledgers not in a group' : esc(S.sel)}</h3>${!isU ? `<a class="lnk" href="${PG.href(kind, S.sel)}">Open ${K.who.toLowerCase()} profile</a>` : ''}<span class="sp"></span>${can ? (isU ? `<button class="btn sm" id="sgadd2">Add selected to a group…</button>` : `<button class="btn sm" id="sgadd">Add ledgers…</button><button class="btn sm" id="sgrm">Remove selected</button><button class="btn sm" id="sgren">Rename</button><button class="btn sm" id="sgdel">Delete group</button>`) : ''}</div>
  <div class="tscroll"><table class="dt flat sgt"><thead><tr><th class="ck"></th><th class="l">Ledger</th><th class="l">State</th><th class="l">GSTIN</th><th>Balance as at ${esc(M.months[b].label)}</th></tr></thead><tbody>${selLs.slice(0, 600).map(row).join('') || `<tr><td class="empty" colspan="5">${isU ? 'Every ledger is in a group.' : 'No ledgers in this group.'}</td></tr>`}</tbody>
  <tfoot><tr><td></td><td>${selLs.length} ledger${selLs.length === 1 ? '' : 's'}</td><td></td><td></td><td>${U.inr(selLs.reduce((s, l) => s + bal(l), 0), { zero: true })}</td></tr></tfoot></table></div>
  <p class="tfoot">State is read from the ledger name or GSTIN unless you choose one. GSTINs are not in the Tally Day Book or ledger export, so enter them here for the GSTIN-wise breakup. Every change is kept in the audit trail.</p></div></div></div>`;
  const redraw = () => { const y = $('#main').scrollTop; P.setGroups(el); $('#main').scrollTop = y; };
  U.bindSeg(el, 'sgk', v => { S.kind = v; S.sel = null; redraw(); });
  $('#sgq', el).oninput = e => { S.q = e.target.value; const p = e.target.selectionStart; redraw(); const i = $('#sgq', el); i.focus(); i.setSelectionRange(p, p); };
  el.querySelectorAll('.sgi').forEach(x => x.onclick = () => { S.sel = x.dataset.g; redraw(); });
  const picked = () => [...el.querySelectorAll('.sgt tbody tr[data-l]')].filter(t => t.querySelector('input[type=checkbox]') && t.querySelector('input[type=checkbox]').checked).map(t => t.dataset.l);
  el.querySelectorAll('.sgt tr[data-l]').forEach(t => { const n = t.dataset.l;
    const s = t.querySelector('.pst'); if (s) s.onchange = async () => { const m = META(); const o = m[n] || {}; A.log('Party state', n, o.st || 'auto', s.value || 'auto', K.grp); m[n] = Object.assign({}, o, { st: s.value || undefined }); await save('State saved'); redraw(); };
    const g = t.querySelector('.pgs'); if (g) g.onchange = async () => { const v = g.value.trim().toUpperCase(); if (v && !PG.validGstin(v)) { U.toast('That is not a valid GSTIN (15 characters, state code first).'); g.focus(); return; } const m = META(); const o = m[n] || {}; A.log('Party GSTIN', n, o.gstin || '', v, K.grp); m[n] = Object.assign({}, o, { gstin: v || undefined }); await save('GSTIN saved'); redraw(); };
  });
  $('#xl', el).onclick = () => { const out = []; ['ar', 'ap'].forEach(k => { const rr = R(k); PG.partyLs(M, k).filter(l => M.byL[l.i].length || Math.abs(M.open[l.i]) > 0.5).forEach(l => { const g = rr.m[l.n] && rr.g[rr.m[l.n]] ? rr.m[l.n] : rr.g[l.n] ? l.n : ''; out.push([KW[k].who, g, l.n, l.parent || '', PG.state(l.n).st, PG.gstin(l.n), Math.round(E.bal(M, l.i, b) * KW[k].sign)]); }); });
    U.excel([{ name: 'Customer & vendor groups', aoa: [['Kind', 'Group', 'Ledger', 'Tally group', 'State', 'GSTIN', `Balance ${M.months[b].label}`], ...out.sort((x, y) => (x[0] + x[1] + x[2]).localeCompare(y[0] + y[1] + y[2]))] }], 'Customer and vendor groups'); };
  if (!can) return;
  const mapTo = async (g, names, why) => { const w = W(kind); if (!w.g[g]) w.g[g] = { at: now(), by: A.who() }; names.forEach(n => { const was = w.m[n] || ''; if (was === g) return; w.m[n] = g; A.log('Party group', n, was || 'no group', g, why || K.grp); }); await save(); };
  const newName = async (title, cur = '') => { const f = await U.modal({ title, ok: 'Save', body: `<label class="fl" for="sgnm"><span>Group name</span><input id="sgnm" class="in" value="${esc(cur)}" autocomplete="off"></label><p class="hint">For example Zepto, or the customer's legal name.</p>`,
    submit: bx => { const v = bx.querySelector('#sgnm').value.trim().replace(/\s+/g, ' '); if (!v) return 'Enter a name.'; if (v !== cur && Object.keys(R(kind).g).some(x => x.toLowerCase() === v.toLowerCase())) return 'A group with this name exists.'; return { v }; } }); return f && f.v; };
  $('#sgn', el).onclick = async () => { const v = await newName('New ' + K.who.toLowerCase() + ' group'); if (!v) return; const w = W(kind); w.g[v] = { at: now(), by: A.who() }; A.log('Party group created', v, '', K.who, K.grp); if (M.LI[v] != null && PG.partyLs(M, kind).some(l => l.n === v)) w.m[v] = v; await save('Group created'); S.sel = v; redraw(); };
  const pickLedgers = async (title, pool) => { const f = await U.modal({ title, ok: 'Add', wide: true, body: `<label class="sch">${I.search}<input id="pkq" placeholder="Search ledger"></label><div class="pkl">${pool.map(l => `<label class="cko pk" data-n="${esc(l.n.toLowerCase())}"><input type="checkbox" value="${esc(l.n)}"> ${esc(l.n)} <small class="mut">${esc(PG.state(l.n).st || '')}</small></label>`).join('') || '<p class="hint">No ledgers left to add.</p>'}</div>`,
    bind: bx => { bx.querySelector('#pkq').oninput = e => { const v = e.target.value.toLowerCase(); bx.querySelectorAll('.pk').forEach(x => x.hidden = v && !x.dataset.n.includes(v)); }; },
    submit: bx => { const v = [...bx.querySelectorAll('.pk input:checked')].map(x => x.value); return v.length ? { v } : 'Tick at least one ledger.'; } }); return f && f.v; };
  const b1 = $('#sgadd', el); if (b1) b1.onclick = async () => { const v = await pickLedgers(`Add ledgers to ${S.sel}`, ung); if (!v) return; await mapTo(S.sel, v); U.toast(`${v.length} ledger${v.length > 1 ? 's' : ''} added`); redraw(); };
  const b2 = $('#sgadd2', el); if (b2) b2.onclick = async () => { const v = picked(); if (!v.length) return U.toast('Tick the ledgers to add first.');
    const gs = Object.keys(R(kind).g).sort(); const f = await U.modal({ title: `Add ${v.length} ledger${v.length > 1 ? 's' : ''} to a group`, ok: 'Add', body: `<label class="fl" for="sgto"><span>Group</span><select id="sgto" class="in">${gs.map(g => `<option>${esc(g)}</option>`).join('')}<option value="__new">New group…</option></select></label><label class="fl" for="sgnm"><span>New group name</span><input id="sgnm" class="in" value="${esc(pretty(stem(v[0]).slice(0, 3), v) || '')}"></label>`,
      submit: bx => { const to = bx.querySelector('#sgto').value; if (to !== '__new') return { g: to }; const nm = bx.querySelector('#sgnm').value.trim(); if (!nm) return 'Enter the new group name.'; if (gs.some(x => x.toLowerCase() === nm.toLowerCase())) return 'A group with this name exists: choose it from the list.'; return { g: nm }; } });
    if (!f) return; await mapTo(f.g, v); S.sel = f.g; U.toast(`Added to ${f.g}`); redraw(); };
  const b3 = $('#sgrm', el); if (b3) b3.onclick = async () => { const v = picked(); if (!v.length) return U.toast('Tick the ledgers to remove first.'); const w = W(kind); v.forEach(n => { if (w.m[n]) { A.log('Party group', n, w.m[n], 'no group', K.grp); delete w.m[n]; } }); await save(`${v.length} ledger${v.length > 1 ? 's' : ''} removed from the group`); redraw(); };
  const b4 = $('#sgren', el); if (b4) b4.onclick = async () => { const v = await newName('Rename group', S.sel); if (!v || v === S.sel) return; const w = W(kind); w.g[v] = Object.assign({}, w.g[S.sel], { renamed: now() }); delete w.g[S.sel]; Object.keys(w.m).forEach(n => { if (w.m[n] === S.sel) w.m[n] = v; }); A.log('Party group renamed', S.sel, S.sel, v, K.grp); S.sel = v; await save('Renamed'); redraw(); };
  const b5 = $('#sgdel', el); if (b5) b5.onclick = async () => { const ok = await U.modal({ title: `Delete the group ${S.sel}?`, ok: 'Delete group', danger: true, body: '<p class="mlead">Its ledgers go back to “Not in a group” and show separately in reports. No ledger or voucher is deleted.</p>' }); if (!ok) return; const w = W(kind); Object.keys(w.m).forEach(n => { if (w.m[n] === S.sel) delete w.m[n]; }); delete w.g[S.sel]; A.log('Party group deleted', S.sel, S.sel, '', K.grp); S.sel = null; await save('Group deleted'); redraw(); };
  $('#sgs', el).onclick = async () => {
    const sg = PG.suggest(M, kind); if (!sg.length) return U.toast('No suggestions: every ledger with similar names is already grouped.');
    const f = await U.modal({ title: `Suggested ${K.who.toLowerCase()} groups`, ok: 'Create ticked groups', wide: true,
      body: `<p class="mlead">Built from ledger names: platform names, and names that match once state, state code and words such as Private Limited are taken out. Check each one: untick a group or a ledger that does not belong, and edit names as you like.</p><div class="sgsug">${sg.map((x, i) => `<div class="sgx"><label class="cko"><input type="checkbox" data-gi="${i}" checked> <input class="in sm sgxn" data-gi="${i}" value="${esc(x.name)}"${x.into ? ' disabled' : ''} aria-label="Group name"> ${x.into ? '<span class="pill p-mute">existing group</span>' : ''}<span class="mut">${x.ledgers.length} ledger${x.ledgers.length > 1 ? 's' : ''}</span></label><div class="sgxl">${x.ledgers.map(n => `<label class="cko"><input type="checkbox" data-li="${i}" value="${esc(n)}" checked> ${esc(n)}</label>`).join('')}</div></div>`).join('')}</div>`,
      submit: bx => { const out = []; const names = new Set(); for (const c of bx.querySelectorAll('input[data-gi][type=checkbox]:checked')) { const i = +c.dataset.gi; const nm = bx.querySelector(`.sgxn[data-gi="${i}"]`).value.trim(); if (!nm) return 'Every ticked group needs a name.'; if (!sg[i].into && (names.has(nm.toLowerCase()) || Object.keys(R(kind).g).some(g => g.toLowerCase() === nm.toLowerCase()))) return `The name ${nm} is used twice.`; names.add(nm.toLowerCase()); const ls = [...bx.querySelectorAll(`input[data-li="${i}"]:checked`)].map(x => x.value); if (ls.length) out.push({ g: sg[i].into ? sg[i].name : nm, ls }); } return out.length ? { out } : 'Tick at least one group.'; } });
    if (!f) return; for (const x of f.out) await mapTo(x.g, x.ls, 'Accepted suggestion'); S.sel = f.out[0].g; U.toast(`${f.out.length} group${f.out.length > 1 ? 's' : ''} created or extended`); redraw();
  };
};

/* ---------- customer / vendor profile ---------- */
P.partyPage = (el, kind, key) => {
  kind = kind === 'ap' ? 'ap' : 'ar'; const K = KW[kind]; const M = A.M, { a, b } = st; const sg = K.sign;
  const lis = PG.ledgers(M, kind, key); const isG = PG.isGroup(kind, key);
  if (!lis.length) { el.innerHTML = `<div class="view">${head(key || K.who, '')}<div class="notice warn">No ${K.who.toLowerCase()} ledger or group named “${esc(key)}” in these books.</div><a class="lnk" href="${K.back[0]}">Back to ${K.back[1]}</a></div>`; return; }
  const set = new Set(lis); const L = i => M.L[i];
  const mv = lis.map(i => Object.assign({ i, n: L(i).n }, E.partyMove(M, i, kind, a, b)));
  const T = f => mv.reduce((s, r) => s + r[f], 0);
  const balAt = k => lis.reduce((s, i) => s + E.bal(M, i, k) * sg, 0);
  const close = balAt(b);
  /* vouchers on these ledgers in the period */
  const posts = E.postings(M, { ledgers: lis, a, b }).sort((x, y) => { const vx = M.V[M.P.v[x]], vy = M.V[M.P.v[y]]; return vx.d < vy.d ? -1 : vx.d > vy.d ? 1 : x - y; });
  const notes = { cn: { n: new Set(), v: 0 }, dn: { n: new Set(), v: 0 } };
  posts.forEach(p => { const v = M.V[M.P.v[p]]; if (v.bt === 'cn' || v.bt === 'dn') { notes[v.bt].n.add(v.i); notes[v.bt].v += Math.abs(M.P.a[p]); } });
  /* sales side (customers) */
  const cs = kind === 'ar' ? E.customerSales(M, a, b).filter(r => r.kind === 'debtor' && set.has(r.li)) : [];
  const CS = f => cs.reduce((s, r) => s + r[f], 0);
  /* purchase bills (vendors) */
  const bills = kind === 'ap' ? posts.filter(p => ['purch', 'dn', 'jnl', 'cn'].includes(M.V[M.P.v[p]].bt) && (M.V[M.P.v[p]].bt !== 'jnl' || M.P.a[p] < 0)).map(p => { const v = M.V[M.P.v[p]]; const amt = -M.P.a[p]; let gst = 0; const parties = v.l.filter(([n]) => { const l = M.L[M.LI[n]]; return l && l.head === 'pay'; }).length;
    if (parties === 1) v.l.forEach(([n, x]) => { const l = M.L[M.LI[n]]; if (l && E.isGstL(l)) gst += x; }); if (amt < 0) gst = -Math.abs(gst); return { p, v, led: L(M.P.l[p]).n, amt, gst, tax: amt - gst }; }) : [];
  const ag = E.ageing(M, kind, b); const agR = ag.rows.filter(r => set.has(r.i)); const bk = E.BUCKETS.map((_, j) => agR.reduce((s, r) => s + r.buckets[j], 0));
  const openBills = agR.flatMap(r => r.open.map(o => Object.assign({ led: r.name }, o))).sort((x, y) => (x.d || '') < (y.d || '') ? -1 : 1);
  /* per-ledger, per-state, per-GSTIN breakup */
  const ledRows = mv.map(r => { const s = PG.state(r.n); const c = cs.find(x => x.li === r.i); return Object.assign({}, r, { st: s.st || 'State not identified', how: s.how, gstin: PG.gstin(r.n), net: c ? c.net : 0, gross: c ? c.gross : 0, close: E.bal(M, r.i, b) * sg }); }).filter(r => [r.open, r.inv, r.cash, r.note, r.adj, r.close, r.net].some(v => Math.abs(v) > 0.5)).sort((x, y) => Math.abs(y.close) + Math.abs(y.inv) - Math.abs(x.close) - Math.abs(x.inv));
  const agg = k => { const m = new Map(); ledRows.forEach(r => { const key = r[k] || ''; const e = m.get(key) || { k: key, n: 0, inv: 0, cash: 0, note: 0, net: 0, close: 0 }; e.n++; ['inv', 'cash', 'note', 'net', 'close'].forEach(f => e[f] += r[f]); m.set(key, e); }); return [...m.values()].sort((x, y) => y.inv - x.inv); };
  const byState = agg('st'), byG = agg('gstin'); const anyG = ledRows.some(r => r.gstin);
  const asAt = U.date(M.months[b].to); const per = esc(A.periodLabel());
  const tiles = kind === 'ar' ? [
    U.tile('Gross sales', U.cmp(CS('gross')), `${U.num(CS('inv'))} invoices`, { v: CS('gross') }),
    U.tile('Net sales', U.cmp(CS('net')), 'after returns, credit notes and discounts', { v: CS('net') }),
    U.tile('Receivables', U.cmp(close), `as at ${asAt}`, { v: close, tone: close < -0.5 ? 'bad' : '' }),
    U.tile('Receipts', U.cmp(T('cash')), `received in ${per}`, { v: T('cash') }),
    U.tile('Credit notes', U.cmp(notes.cn.v), `${notes.cn.n.size} note${notes.cn.n.size === 1 ? '' : 's'}`, { v: notes.cn.v }),
    U.tile('Debit notes', U.cmp(notes.dn.v), `${notes.dn.n.size} note${notes.dn.n.size === 1 ? '' : 's'}`, { v: notes.dn.v })] : [
    U.tile('Purchases', U.cmp(T('inv')), `${U.num(bills.filter(x => x.v.bt === 'purch').length)} bills, including GST`, { v: T('inv') }),
    U.tile('Payables', U.cmp(close), `as at ${asAt}`, { v: close, tone: close < -0.5 ? 'bad' : '' }),
    U.tile('Payments made', U.cmp(T('cash')), `paid in ${per}`, { v: T('cash') }),
    U.tile('Debit notes', U.cmp(notes.dn.v), `${notes.dn.n.size} note${notes.dn.n.size === 1 ? '' : 's'}`, { v: notes.dn.v }),
    U.tile('Credit notes', U.cmp(notes.cn.v), `${notes.cn.n.size} note${notes.cn.n.size === 1 ? '' : 's'}`, { v: notes.cn.v }),
    U.tile('Ledgers', U.num(lis.length), isG ? 'consolidated in this group' : 'single ledger', { v: lis.length, f: 'int' })];
  const kk = []; for (let k = a; k <= b; k++) kk.push(k);
  const inr0 = v => U.inr(v, { zero: true });
  const ledTable = `<table class="dt flat"><thead><tr><th class="l">Ledger</th><th class="l">State</th><th class="l">GSTIN</th><th>Opening</th>${kind === 'ar' ? '<th>Net sales</th>' : ''}<th>${K.inv}</th><th>${K.cash}</th><th>${K.note}</th><th>Adjustments</th><th>Closing</th></tr></thead><tbody>${ledRows.map(r => `<tr class="go" data-li="${r.i}"><td class="nm">${esc(r.n)}<small class="mut">${esc(L(r.i).parent || '')}</small></td><td class="l">${esc(r.st)}${r.how && r.how !== 'entered' ? `<small class="mut">${esc(r.how)}</small>` : ''}</td><td class="l mono">${esc(r.gstin || '–')}</td><td>${inr0(r.open)}</td>${kind === 'ar' ? `<td>${inr0(r.net)}</td>` : ''}<td>${inr0(r.inv)}</td><td>${inr0(r.cash)}</td><td>${inr0(r.note)}</td><td>${inr0(r.adj)}</td><td><b>${inr0(r.close)}</b></td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td>${inr0(T('open'))}</td>${kind === 'ar' ? `<td>${inr0(CS('net'))}</td>` : ''}<td>${inr0(T('inv'))}</td><td>${inr0(T('cash'))}</td><td>${inr0(T('note'))}</td><td>${inr0(T('adj'))}</td><td>${inr0(close)}</td></tr></tfoot></table>`;
  const aggTable = (rows, lab) => `<table class="dt flat"><thead><tr><th class="l">${lab}</th><th>Ledgers</th>${kind === 'ar' ? '<th>Net sales</th>' : ''}<th>${K.inv}</th><th>${K.cash}</th><th>${K.note}</th><th>Closing</th></tr></thead><tbody>${rows.map(r => `<tr><td class="l${lab === 'GSTIN' ? ' mono' : ''}">${esc(r.k || (lab === 'GSTIN' ? 'GSTIN not entered' : 'State not identified'))}</td><td>${r.n}</td>${kind === 'ar' ? `<td>${inr0(r.net)}</td>` : ''}<td>${inr0(r.inv)}</td><td>${inr0(r.cash)}</td><td>${inr0(r.note)}</td><td><b>${inr0(r.close)}</b></td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td>${ledRows.length}</td>${kind === 'ar' ? `<td>${inr0(CS('net'))}</td>` : ''}<td>${inr0(T('inv'))}</td><td>${inr0(T('cash'))}</td><td>${inr0(T('note'))}</td><td>${inr0(close)}</td></tr></tfoot></table>`;
  const PS = P._pp = P._pp || { q: '' };
  el.innerHTML = `<div class="view">${head(key, `${isG ? `${K.who} group · ${lis.length} Tally ledgers consolidated` : `${K.who} · one Tally ledger`} · ${per} · balances as at ${asAt}`, `<div class="phr"><a class="btn sm" href="${K.back[0]}">← ${K.back[1]}</a>${A.can('mapping') ? `<a class="btn sm" href="#/settings/groups" id="pgedit">${isG ? 'Edit group' : 'Add to a group'}</a>` : ''}</div>`)}
   <div class="tiles t6">${tiles.join('')}</div>
   ${Math.abs(ledRows.reduce((s, r) => s + r.close, 0) - close) < 1 ? `<div class="notice good">Consolidated figures are the sums of ${lis.length} ledger${lis.length > 1 ? 's' : ''}: the closing ${K.tot.toLowerCase()} of ${U.inr(close, { zero: true })} equals the ledger balances in Tally as at ${asAt}.</div>` : ''}
   <div class="grid g2 wide"><div class="panel"><div class="hd"><h2>${kind === 'ar' ? 'Sales and receipts' : 'Purchases and payments'} <span class="mut">· by month</span></h2><span id="pgl"></span></div><div class="bd"><div id="pgc"></div></div></div>
   <div class="panel"><div class="hd"><h2>Outstanding ageing <span class="mut">· days past due, as at ${asAt}${ag.src === 'est' ? ', estimate' : ''}</span></h2></div><div class="bd" id="pga"></div></div></div>
   <div class="panel tpanel"><div class="hd"><h2>Ledger-wise breakup <span class="mut">· the Tally ledgers behind this ${K.who.toLowerCase()}</span></h2></div><div class="tscroll">${ledTable}</div><p class="tfoot">Click a ledger for its Tally ledger statement.</p></div>
   <div class="grid g2 wide"><div class="panel tpanel"><div class="hd"><h2>State-wise breakup</h2></div><div class="tscroll">${aggTable(byState, 'State')}</div></div>
   <div class="panel tpanel"><div class="hd"><h2>GSTIN-wise breakup</h2></div>${anyG ? `<div class="tscroll">${aggTable(byG, 'GSTIN')}</div>` : `<div class="bd"><p class="hint" style="margin:0">GSTINs are not in the Tally exports. ${A.can('mapping') ? '<a class="lnk" href="#/settings/groups">Enter them in Settings › Customer &amp; vendor groups</a>' : 'Someone with mapping rights can enter them in Settings'} to see this breakup.</p></div>`}</div></div>
   <div class="panel tpanel"><div class="hd"><h2>${kind === 'ar' ? 'Invoices and credit notes' : 'Bills and notes'} <span class="mut">· invoice-wise</span></h2></div><div class="tbar"><label class="sch">${I.search}<input id="pgq" placeholder="Search voucher no., ledger or date" value="${esc(PS.q)}"></label><span class="sp"></span><span class="hint" id="pgn"></span><button class="btn sm" id="pgx">${I.dl}Excel</button></div><div class="tscroll" id="pgi"></div></div>
   <div class="panel tpanel"><div class="hd"><h2>Transaction history</h2></div><div class="tbar"><span class="hint">every entry on ${lis.length > 1 ? 'these ledgers' : 'this ledger'} in ${per}, with the running balance</span><span class="sp"></span><button class="btn sm" id="pgh">${I.dl}Excel</button></div><div class="tscroll" id="pgt"></div></div></div>`;
  $('#pgedit') && ($('#pgedit').onclick = () => { P._sg = Object.assign(P._sg || {}, { kind, sel: R(kind).g[key] ? key : '__u', q: R(kind).g[key] ? '' : isG ? L(lis[0]).n : key }); });
  /* monthly chart */
  if (kk.length > 1) {
    const m1 = kk.map(k => kind === 'ar' ? cs.reduce((s, r) => s + r.vs.filter(x => M.V[x.v].m === k).reduce((t, x) => t + x.net, 0), 0) : lis.reduce((s, i) => s + E.partyMove(M, i, kind, k, k).inv, 0));
    const m2 = kk.map(k => lis.reduce((s, i) => s + E.partyMove(M, i, kind, k, k).cash, 0)); const m3 = kk.map(k => balAt(k));
    const ser = [{ name: kind === 'ar' ? 'Net sales' : 'Purchases', type: 'bar', values: m1, color: 'var(--c1)' }, { name: K.cash, type: 'bar', values: m2, color: 'var(--c3)' }, { name: `Closing ${K.tot.toLowerCase()}`, type: 'line', values: m3, color: 'var(--c2)' }];
    U.chart($('#pgc'), { cats: kk.map(k => M.months[k].label), series: ser, h: 220, label: `${key}: by month` }); $('#pgl').innerHTML = U.legend(ser.map(s => [s.name, s.color, s.type === 'line' ? 1 : 0]));
  } else $('#pgc').innerHTML = `<p class="hint" style="margin:0">Choose a period of two months or more for the monthly view. ${per}: ${kind === 'ar' ? 'net sales ' + U.inr(CS('net')) : 'purchases ' + U.inr(T('inv'))}, ${K.cash.toLowerCase()} ${U.inr(T('cash'))}.</p>`;
  /* ageing */
  if (ag.src === 'none') $('#pga').innerHTML = P.ageNeed(kind, true);
  else { const tot = bk.reduce((s, v) => s + v, 0); $('#pga').innerHTML = `${U.hbars(E.BUCKETS.map((l, j) => ({ l: j ? l + ' days' : 'Not due', v: bk[j], sub: tot ? (bk[j] / tot * 100).toFixed(1) + '%' : '', c: j === 0 ? 'var(--good)' : j >= 4 ? 'var(--bad)' : 'var(--warn)' })))}
    <table class="dt flat sm" style="margin-top:10px"><thead><tr><th class="l">Bucket</th><th>Outstanding</th><th>Share</th></tr></thead><tbody>${E.BUCKETS.map((l, j) => `<tr><td class="l">${j ? esc(l) + ' days past due' : 'Not due'}</td><td>${U.inr(bk[j], { zero: true })}</td><td>${tot ? (bk[j] / tot * 100).toFixed(1) + '%' : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td>Open bills</td><td>${U.inr(tot, { zero: true })}</td><td></td></tr></tfoot></table>
    <p class="hint">${ag.src === 'bills' ? 'From Tally bill-wise outstandings.' : `Estimate: due date = bill date + credit days; ${K.cash.toLowerCase()} settle the oldest bills first.`} ${openBills.length} open bill${openBills.length === 1 ? '' : 's'}.</p>`;
    $('#pga').querySelectorAll('.bl').forEach(x => x.style.cursor = 'default'); }
  el.querySelectorAll('tr[data-li]').forEach(t => t.onclick = () => U.drill(A.ledgerLevel(+t.dataset.li, a, b)));
  /* invoice-wise */
  const inv = kind === 'ar' ? cs.flatMap(r => r.vs.map(x => ({ v: M.V[x.v], led: r.name, x }))).sort((p, q) => p.v.d < q.v.d ? -1 : p.v.d > q.v.d ? 1 : p.v.i - q.v.i) : bills.map(x => ({ v: x.v, led: x.led, x }));
  const icol = kind === 'ar' ? [['gross', 'Gross'], ['ret', 'Returns / CN'], ['disc', 'Discounts'], ['net', 'Net sales'], ['gst', 'GST'], ['tot', 'Invoice value']] : [['tax', 'Taxable and other'], ['gst', 'GST input'], ['amt', 'Bill value']];
  const drawI = () => { const q = PS.q.toLowerCase(); const rs = inv.filter(r => !q || `${r.v.t} ${r.v.n} ${r.v.d} ${r.led}`.toLowerCase().includes(q));
    $('#pgn').textContent = `${rs.length} voucher line${rs.length === 1 ? '' : 's'}`;
    $('#pgi').innerHTML = `<table class="dt flat"><thead><tr><th>Date</th><th class="l">Voucher</th><th class="l">Ledger</th>${icol.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rs.slice(0, 500).map(r => `<tr class="go" data-v="${r.v.i}"><td>${U.date(r.v.d)}</td><td class="l"><button class="vlink">${esc(r.v.t)}${r.v.n ? ' · ' + esc(r.v.n) : ''}</button></td><td class="l nr">${esc(r.led)}</td>${icol.map(c => `<td class="${r.x[c[0]] < -0.5 ? 'neg' : ''}">${U.inr(r.x[c[0]])}</td>`).join('')}</tr>`).join('') || `<tr><td class="empty" colspan="${icol.length + 3}">No vouchers</td></tr>`}</tbody>
      <tfoot><tr><td>Total</td><td></td><td></td>${icol.map(c => `<td>${U.inr(rs.reduce((s, r) => s + r.x[c[0]], 0))}</td>`).join('')}</tr></tfoot></table>${rs.length > 500 ? `<p class="tfoot">Showing 500 of ${rs.length}: Excel has all of them.</p>` : ''}`;
    $('#pgi').querySelectorAll('tr[data-v]').forEach(t => t.onclick = () => U.drill({ kind: 'voucher', v: +t.dataset.v, title: 'Voucher', crumb: 'Voucher' })); };
  drawI(); $('#pgq').oninput = e => { PS.q = e.target.value; drawI(); };
  $('#pgx').onclick = () => U.excel([{ name: kind === 'ar' ? 'Invoices' : 'Bills', aoa: [['Date', 'Voucher type', 'Voucher no.', 'Ledger', 'State', ...icol.map(c => c[1])], ...inv.map(r => [r.v.d, r.v.t, r.v.n, r.led, PG.state(r.led).st, ...icol.map(c => +(+r.x[c[0]]).toFixed(2))])] }], `${key} ${kind === 'ar' ? 'invoices' : 'bills'} ${A.periodLabel()}`);
  /* transaction history with running balance */
  let run = balAt(a - 1); const hist = posts.map(p => { const v = M.V[M.P.v[p]]; const x = M.P.a[p]; run += x * sg; return { v, led: L(M.P.l[p]).n, dr: x > 0 ? x : 0, cr: x < 0 ? -x : 0, run }; });
  $('#pgt').innerHTML = `<table class="dt flat"><thead><tr><th>Date</th><th class="l">Voucher</th><th class="l">Ledger</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead><tbody><tr class="sub"><td>${U.date(M.months[a].from)}</td><td class="l" colspan="4">Opening balance</td><td>${inr0(balAt(a - 1))}</td></tr>${hist.slice(-500).map(h => `<tr class="go" data-v="${h.v.i}"><td>${U.date(h.v.d)}</td><td class="l"><button class="vlink">${esc(h.v.t)}${h.v.n ? ' · ' + esc(h.v.n) : ''}</button></td><td class="l nr">${esc(h.led)}</td><td>${h.dr ? U.inr(h.dr) : ''}</td><td>${h.cr ? U.inr(h.cr) : ''}</td><td>${inr0(h.run)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Closing</td><td></td><td></td><td>${U.inr(hist.reduce((s, h) => s + h.dr, 0))}</td><td>${U.inr(hist.reduce((s, h) => s + h.cr, 0))}</td><td>${inr0(close)}</td></tr></tfoot></table>${hist.length > 500 ? `<p class="tfoot">Showing the last 500 of ${hist.length} entries: Excel has all of them.</p>` : ''}`;
  $('#pgt').querySelectorAll('tr[data-v]').forEach(t => t.onclick = () => U.drill({ kind: 'voucher', v: +t.dataset.v, title: 'Voucher', crumb: 'Voucher' }));
  $('#pgh').onclick = () => U.excel([{ name: 'Transactions', aoa: [['Date', 'Voucher type', 'Voucher no.', 'Ledger', 'Debit', 'Credit', 'Balance'], ['', '', '', 'Opening balance', '', '', Math.round(balAt(a - 1))], ...hist.map(h => [h.v.d, h.v.t, h.v.n, h.led, +h.dr.toFixed(2), +h.cr.toFixed(2), +h.run.toFixed(2)])] }, { name: 'Ledgers', aoa: [['Ledger', 'Tally group', 'State', 'GSTIN', 'Opening', K.inv, K.cash, K.note, 'Adjustments', 'Closing'], ...ledRows.map(r => [r.n, L(r.i).parent || '', r.st, r.gstin, Math.round(r.open), Math.round(r.inv), Math.round(r.cash), Math.round(r.note), Math.round(r.adj), Math.round(r.close)])] }], `${key} transactions ${A.periodLabel()}`);
};
})();
