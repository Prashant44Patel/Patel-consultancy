/* Live Tally: keeps a company's books equal to the company open in TallyPrime on this computer.
   Top part (LV.sync, LV.build, LV.verify) has no screen and also runs in Node for tests; the rest is the screen.
   How an update works: the company's change counter is read every 20 seconds (a very small request). When it moves and then
   rests, the newest two months are compared with Tally by fingerprint, changed months are read again, and every ledger
   balance is compared with Tally. If a balance differs, the older months are compared too. Figures that do not agree
   with Tally never replace figures that did. Only the Tally books (co.ds) change: mapping, MIS formats, adjustments stay. */
(function (root) {
'use strict';
const LV = {};
const r2 = v => Math.round(v * 100) / 100, pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const prevDay = s => new Date(Date.parse(s + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
LV.fyOf = s => `${+s.slice(5, 7) >= 4 ? +s.slice(0, 4) : +s.slice(0, 4) - 1}-04-01`;
LV.months = (from, to) => { const o = []; let y = +from.slice(0, 4), m = +from.slice(5, 7); while (`${y}-${pad(m)}` <= to.slice(0, 7)) { const k = `${y}-${pad(m)}`; o.push({ key: k, from: k + '-01', to: `${k}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` }); if (++m > 12) { m = 1; y++; } } return o; };
const NOACC = /^(memorandum|reversing journal|delivery note|receipt note|rejections in|rejections out|sales order|purchase order|physical stock|stock journal|job work (in|out) order|material (in|out)|attendance|payroll attendance)$/i;
const PLA = /^profit\s*&\s*loss\s*a\/c$/i;
const climb = (map, x) => { const seen = new Set(); while (map[x] && !seen.has(x)) { seen.add(x); x = map[x]; } return x; };

/* what each ledger is, from Tally's own groups */
const tree = S => { const up = {}; Object.entries(S.groups).forEach(([n, g]) => up[n] = g.parent); const memo = {}; const info = g => memo[g] || (memo[g] = (() => { let p = g, stock = false; const seen = new Set(); while (p && !seen.has(p)) { seen.add(p); if (p === 'Stock-in-Hand') stock = true; if (!up[p]) break; p = up[p]; } const G = S.groups[p]; return { pl: !!(G && G.rev), stock }; })());
  return n => { const g = S.ledgers[n]; return g ? info(g) : { pl: false, stock: false }; }; };

/* S: { company, groups, ledgers:{n:parent}, vtypes, months, v:[[voucher]], dig:[], c:[{led,stock}|null], o:{led,stock}, bills, ... } */
/* every ledger at every month-end read, ours against Tally's. P&L ledgers start at zero each financial year in Tally */
LV.verify = S => {
  const of = tree(S), cum = {}, bad = []; let ok = 0, fy = null;
  S.months.forEach((m, k) => {
    const f = LV.fyOf(m.to); if (f !== fy) { fy = f; Object.keys(cum).forEach(n => { if (of(n).pl) cum[n] = 0; }); }
    S.v[k].forEach(v => v.l.forEach(([n, a]) => { cum[n] = (cum[n] || 0) + a; }));
    const C = S.c[k]; if (!C) return; new Set([...Object.keys(cum), ...Object.keys(C.led), ...Object.keys(S.o.led)]).forEach(n => { const t = of(n); if (PLA.test(n) || t.stock) return; const mine = (t.pl ? 0 : S.o.led[n] || 0) + (cum[n] || 0); const d = Math.abs(mine - (C.led[n] || 0)); if (d > 1) bad.push({ n, k, d }); else ok++; });
  });
  return { bad, ok };
};

LV.build = S => {
  const of = tree(S); let N = S.months.length; while (N > 1 && !S.v[N - 1].length) N--; /* months not begun yet are left out */
  const months = S.months.slice(0, N), ledgers = {}, groups = {}; Object.entries(S.groups).forEach(([n, g]) => groups[n] = { parent: g.parent, ...(g.as && { as: g.as }) }); Object.entries(S.ledgers).forEach(([n, p]) => { if (!PLA.test(n)) ledgers[n] = { parent: p, src: 'tally' }; });
  const warn = S.warn.slice(), vouchers = []; let unk = 0; for (let k = 0; k < N; k++) S.v[k].forEach(v => { vouchers.push(v); v.l.forEach(([n]) => { if (!ledgers[n]) { ledgers[n] = { parent: null, src: 'none' }; if (!PLA.test(n)) unk++; } }); });
  if (unk) warn.push(`${unk} voucher line(s) use a ledger that is not in Tally's ledger list.`);
  const open = {}; let sum = 0; Object.entries(S.o.led).forEach(([n, v]) => { const t = of(n); if (PLA.test(n) || t.pl || t.stock || !ledgers[n]) return; open[n] = v; sum += v; });
  const openStock = S.o.stock || 0, plOpen = r2(-(sum + openStock)); const tp = Object.entries(S.o.led).find(([n]) => PLA.test(n)), diff = r2(plOpen - (tp ? tp[1] : 0));
  if (S.books && Math.abs(diff) > 1) warn.push(`The opening balances in Tally do not balance: Tally's Balance Sheet shows a “Difference in opening balances” of ₹${Math.abs(diff).toLocaleString('en-IN')}. It is shown here inside Reserves and Surplus. Correct the opening balances in Tally.`);
  const tbClose = {}; for (let k = 0; k < N; k++) { const C = S.c[k]; if (!C) continue; const p = k && LV.fyOf(months[k].to) === LV.fyOf(months[k - 1].to) ? S.c[k - 1] : null; Object.entries(C.led).forEach(([n]) => { if (ledgers[n] && !PLA.test(n) && !of(n).stock) tbClose[n] = tbClose[n] || new Array(N).fill(0); }); Object.keys(tbClose).forEach(n => { tbClose[n][k] = of(n).pl ? r2((C.led[n] || 0) - (p ? p.led[n] || 0 : 0)) : C.led[n] || 0; }); }
  /* Tally's own profit for a month: the movement of its Profit & Loss A/c inside a financial year */
  const pa = k => S.c[k] ? (Object.entries(S.c[k].led).find(([n]) => PLA.test(n)) || [0, 0])[1] : null, net = []; months.forEach((m, k) => { const b = k ? (LV.fyOf(m.to) === LV.fyOf(months[k - 1].to) ? pa(k - 1) : null) : S.books ? (tp ? tp[1] : 0) : null; if (pa(k) != null && b != null) net.push([m.to, r2(b - pa(k))]); });
  const close = months.map((_, k) => S.c[k] && S.c[k].stock ? S.c[k].stock.c : null), has = close.some(x => x);
  if (S.bad.length) warn.push(`${new Set(S.bad.map(b => b.n)).size} ledger(s) differ from Tally's balance: ${[...new Set(S.bad.map(b => b.n))].slice(0, 5).join(', ')}.`);
  const vt = {}; Object.keys(S.vtypes).forEach(t => vt[t] = climb(S.vtypes, t)); const at = new Date().toISOString();
  const ds = { v: 1, company: S.company, source: 'Live Tally', importedAt: at, files: [{ name: 'TallyPrime (live)', kind: 'live', rows: vouchers.length, records: vouchers.length, sheet: '' }], months, groups, ledgers, open, tbClose, collapsed: [], vtypes: vt,
    special: { openStock, plOpen, closeStock: has || openStock ? close : null }, vouchers, recon: net.length ? { pl: { periods: net.map(x => x[0]), netProfit: net.map(x => x[1]) } } : {}, mismap: null, bills: S.bills,
    coverage: { live: true, narration: true, billRefs: !!S.bills, costCentres: false, master: true, pl: true, bs: true, stock: has, stockMoves: close.some((x, k) => x != null && Math.abs(x - (k ? close[k - 1] || 0 : openStock)) > 1), collapsed: 0, dup: 0, failed: 0, billsAr: !!(S.bills && S.bills.ar), billsAp: !!(S.bills && S.bills.ap) },
    live: { from: S.from, books: S.books, altVch: S.altVch, altMst: S.altMst, months: S.months, dig: S.dig, c: S.c, o: S.o, bad: S.bad.length, warn: S.warn, scanAt: S.scanAt, rev: Object.fromEntries(Object.entries(S.groups).map(([n, g]) => [n, g.rev ? 1 : 0])), vt: S.vtypes, tail: S.v.slice(N) } };
  return { ds, report: { files: ds.files, warnings: warn, errors: [] } };
};
/* the working state back from saved books */
const revive = ds => { const L = ds.live, v = L.months.map(() => []); const at = {}; L.months.forEach((m, k) => at[m.key] = k); const ix = d => at[d.slice(0, 7)] ?? L.months.findIndex(m => d >= m.from && d <= m.to); ds.vouchers.forEach(x => v[ix(x.d)].push(x));
  return { company: ds.company, from: L.from, books: L.books, groups: Object.fromEntries(Object.entries(ds.groups).map(([n, g]) => [n, { ...g, rev: !!L.rev[n] }])), ledgers: Object.fromEntries(Object.entries(ds.ledgers).filter(([, l]) => l.src === 'tally').map(([n, l]) => [n, l.parent])), vtypes: L.vt, months: L.months.slice(), v, dig: L.dig.slice(), c: L.c.slice(), o: L.o, bills: ds.bills, warn: L.warn || [], altVch: L.altVch, altMst: L.altMst, scanAt: L.scanAt, bad: L.bad ? new Array(L.bad).fill({ n: '' }) : [] }; };

const err = (msg, kind) => Object.assign(new Error(msg), { kind });
/* api(op, args) → answer. prev: the saved books when they came from the same live company. Returns { ds, report, changed } */
LV.sync = async (api, { company, from, prev, full, today = iso(new Date()), months: ML, step = () => { }, rest = 60, dayMs = 72e6 }) => {
  const ask = async (op, a, msg) => { step(msg); const r = await api(op, { company, ...a }); if (rest) await new Promise(z => setTimeout(z, rest)); return r; }; /* a short rest lets Tally's own screen breathe */
  const co = (await api('status')).companies.find(c => c.name === company); if (!co) throw err(`“${company}” is not open in Tally. Open it there to update the figures.`, 'closed');
  from = from < LV.fyOf(co.booksFrom || from) ? LV.fyOf(co.booksFrom) : from; const books = !!co.booksFrom && from <= co.booksFrom; const months = ML || LV.months(from, today), N = months.length;
  let S = !full && prev && prev.live && prev.company === company && prev.live.from === from ? revive(prev) : null; const wasGood = !!S && !S.bad.length, was = S ? S.bad.length : 0; const read = new Set(); let did = false;
  if (S && (S.months.length > N || S.months.some((m, k) => m.key !== months[k].key))) S = null;
  if (S) for (let k = S.months.length; k < N; k++) { S.v.push([]); S.dig.push(null); S.c.push(null); }
  const fresh = !S; if (fresh) S = { company, from, books, v: months.map(() => []), dig: months.map(() => null), c: months.map(() => null), bills: null, warn: [], bad: [] }; S.months = months; S.books = books;
  let masters = false; if (fresh || S.altMst !== co.altMst) { const old = S.ledgers; Object.assign(S, await ask('masters', {}, 'Reading ledgers and groups')); masters = true; if (old && Object.keys(old).some(n => !(n in S.ledgers))) S.dig.fill(null); /* renamed or removed ledger: vouchers carry the new name */ }
  const opening = async () => { if (books) { const o = await ask('opening', { from, to: months[0].to }, 'Reading opening balances'); const c = S.c[0] || (S.c[0] = await ask('close', { from, to: months[0].to }, 'Reading opening balances')); S.o = { led: o.led, stock: c.stock ? c.stock.o : 0 }; } else { const d = prevDay(from); const c = await ask('close', { from: LV.fyOf(d), to: d }, 'Reading opening balances'); S.o = { led: c.led, stock: c.stock ? c.stock.c : 0 }; } };
  const month = async k => { const m = months[k]; const r = await ask('month', { from: m.from, to: m.to }, `Reading vouchers ${read.size + 1}${fresh ? ' of ' + N : ''} · ${m.key}`); S.v[k] = r.vouchers.filter(v => !v.c && !v.o && v.l.length && !NOACC.test(climb(S.vtypes, v.t))).map(v => { const x = { r: v.r, d: v.d, t: v.t, n: v.n, l: v.l, f: 0 }; if (v.nar) x.nar = v.nar; return x; }); S.dig[k] = r.dig; read.add(k); };
  const scan = async ks => { for (const k of ks) { if (read.has(k)) continue; if (S.dig[k]) { const q = await ask('ids', { from: months[k].from, to: months[k].to }, `Looking for changes · ${months[k].key}`); if (q.dig === S.dig[k]) continue; } await month(k); } };
  const closes = async lo => { for (let k = lo; k < N; k++) S.c[k] = await ask('close', { from: LV.fyOf(months[k].to), to: months[k].to }, `Checking balances with Tally · ${months[k].key}`); };
  const down = months.map((_, k) => N - 1 - k), last = Math.max(0, S.v.reduce((z, v, k) => v.length ? k : z, 0)); const daily = !S.scanAt || Date.now() - Date.parse(S.scanAt) > dayMs;
  if (fresh || !S.o) await opening(); if (masters && !fresh) await opening();
  const whole = async () => { did = true; await scan(down); S.scanAt = new Date().toISOString(); await closes(0); };
  if (fresh || S.dig.some(d => !d) || daily) await whole(); else { await scan(down.filter(k => k >= last - 1)); await closes(read.size ? Math.min(...read) : Math.max(0, last)); }
  let V = LV.verify(S); if (V.bad.length > was && !did) { await opening(); await whole(); V = LV.verify(S); }
  const now = (await api('status')).companies.find(c => c.name === company);
  if (V.bad.length && now && now.altVch !== co.altVch) throw err('Entries are being made in Tally. The figures will update when they pause.', 'moving');
  if (V.bad.length && wasGood) throw err(`After this update ${new Set(V.bad.map(b => b.n)).size} ledger(s) would not agree with Tally (${[...new Set(V.bad.map(b => b.n))].slice(0, 3).join(', ')}), so the last figures that agreed are still shown.`, 'mismatch');
  S.bad = V.bad; S.altVch = co.altVch; S.altMst = co.altMst;
  if (fresh || read.size) { S.warn = []; const L = months[Math.max(0, S.v.reduce((z, v, k) => v.length ? k : z, 0))].to, at = L > today && !ML ? today : L; /* bills are used for ageing only when they explain most of the balance: a few bills would be a misleading report */
    const end = S.c.slice().reverse().find(Boolean), most = (x, g, who, what) => { let bal = 0; Object.entries(end ? end.led : {}).forEach(([n, v]) => { let p = S.ledgers[n], i = 0; while (p && p !== g && i++ < 40) p = S.groups[p] && S.groups[p].parent; if (p === g) bal += v; }); if (Math.abs(bal) < 1) return x; const q = x ? x.rows.reduce((z, y) => z + y.amt, 0) / bal : 0; if (Math.abs(q) > 0.8 && Math.abs(q) < 1.25) return x; S.warn.push(`Ageing of ${what} is not shown from bills: Tally's bills cover ${Math.round(Math.min(Math.abs(q), 9) * 100)}% of the balance of ${who}. Turn on “Maintain balances bill-by-bill” for them in Tally to get it.`); return null; };
    try { const b = await ask('bills', { to: at }, 'Reading outstanding bills'); const mk = l => l && l.length ? { asAt: at, rows: l.map((x, i) => ({ row: i + 1, party: x.party, ref: x.ref, d: x.d, due: x.due, amt: r2(x.amt), od: x.od })) } : null; const ar = most(mk(b.ar), 'Sundry Debtors', 'customers', 'receivables'), ap = most(mk(b.ap), 'Sundry Creditors', 'vendors', 'payables'); S.bills = ar || ap ? { ...(ar && { ar }), ...(ap && { ap }) } : null; } catch (e) { S.bills = null; S.warn = [`Outstanding bills could not be read (${e.message}), so ageing is not shown.`]; } }
  return { ...LV.build(S), changed: read.size, checked: V.ok };
};
if (typeof module !== 'undefined' && module.exports) { module.exports = LV; return; }

/* ================= screen ================= */
root.LV = LV; const $ = U.$, esc = U.esc; const Q = LV.st = { via: 'pc', cloud: null, api: null, s: null, err: null, kind: null, busy: null, msg: '', seen: null, wait: 0, fails: 0 };
const api = LV.api = async (op, a = {}, via = viaOf()) => { let r; try { r = await fetch('api/tally', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mis': '1' }, body: JSON.stringify({ op, ...a, ...(via === 'cloud' && { via }) }) }); } catch (e) { throw err('The tool\'s own window is closed. Start it again with start.cmd.', 'local'); } if (r.status === 404 || r.status === 405) throw err('', 'none'); const b = await r.json().catch(() => ({})); if (!r.ok) throw err(b.error || 'Tally did not answer', b.kind); return b; };
const time = t => new Date(t).toLocaleString('en-IN', { ...(iso(new Date(t)) !== iso(new Date()) && { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
const cfgOf = co => co && co.live && co.live.on ? co.live : null;
/* where this company's Tally runs: on this computer, or on a cloud server */
const viaOf = (co = A.co) => { const c = cfgOf(co); return c ? (c.via === 'cloud' ? 'cloud' : 'pc') : Q.via; };
const usable = () => !A.team && !(A.co && A.co.test && !LV.testing);
LV.state = () => { const co = A.co, c = cfgOf(co); if (!c) return null; if (Q.busy === co.id) return ['work', 'Updating', Q.msg || 'Reading Tally']; const e = c.err || Q.err; if (e) return ['off', Q.kind === 'cloud' ? 'Cloud not connected' : Q.kind === 'off' ? 'Tally connection off' : Q.kind === 'closed' ? 'Company not open' : Q.kind === 'offline' || Q.kind === 'local' ? 'Tally closed' : 'Not updating', e]; if (!co.ds) return ['work', 'Waiting', 'Not read yet']; if (LV.hidden(co)) return ['work', 'Looking for Tally', 'The figures appear when Tally answers']; const n = co.ds.live ? co.ds.live.bad : 0; return n ? ['off', 'Live, check', `${n} balance(s) differ from Tally: see Reconciliation with Tally on this page`] : ['on', 'Live', 'The figures agree with Tally']; };

/* a connected company shows its figures only while its Tally answers. They stay saved and return by themselves. A new tab starts hidden
   until Tally has answered once; an open page allows a short silence (LV.grace), because a busy Tally may miss one question */
let sure = null, down = 0; LV.grace = 15000;
LV.hidden = co => { const c = cfgOf(co); if (!c || !co.ds || !co.ds.live || Q.api === false || A.team || (co.test && !LV.testing)) return false; return sure !== co.id && !(Q.s && Q.sv === viaOf(co) && Q.s.companies.some(x => x.name === c.name)); };
const heard = (co, yes) => { if (!cfgOf(co)) return; if (yes) { sure = co.id; down = 0; } else { down = down || Date.now(); if (Date.now() - down >= LV.grace) sure = null; } if (co === A.co && co.ds && LV.hidden(co) === !!A.M) { due = co; show(); } };
const rb = A.rebuild; A.rebuild = k => { if (LV.hidden(A.co)) { A.M = null; A._M0 = null; A.st.a = A.st.b = 0; return; } rb(k); };
const uc = A.useCompany; A.useCompany = async id => { await uc(id); if (cfgOf(A.co)) LV.poll(); };
const away = () => { const t = $('#lvawt'); if (t) t.innerHTML = A.co && !A.co.ds ? (Q.err ? `<b>Tally is not connected.</b> ${esc(Q.err)}` : `<b>Bringing the books from Tally.</b> ${esc(Q.msg || 'Reading Tally')}…<br><br>The first reading of a large company takes a few minutes. The dashboard opens by itself when it is done.`) : Q.err ? `<b>Tally is not connected.</b> ${esc(Q.err)}<br><br>The figures are hidden until then and come back by themselves.` : 'Looking for Tally…'; };
const wl = P.welcome; P.welcome = el => { if (!LV.hidden(A.co) && !(cfgOf(A.co) && !A.co.ds && usable() && Q.api !== false)) { wl(el); return; } el.innerHTML = `<div class="view" id="lvaway"><div class="phx"><div class="ph"><h1>${esc(A.co.name)}</h1></div></div><div class="panel"><div class="bd" style="padding:22px 24px"><p id="lvawt" style="margin:0 0 14px;max-width:70ch"></p><div class="ctrls"><button class="btn pri" id="lvagain">Look again</button><a class="btn" href="#/settings/data">Open Data & sync</a></div></div></div></div>`; away(); $('#lvagain').onclick = () => { Q.err = null; away(); LV.poll(); }; };

/* put new figures on screen without disturbing someone who is typing or looking into a figure */
const calm = () => { const f = document.activeElement; return $('#modal').hidden && !$('#drill').classList.contains('open') && !(f && $('#view').contains(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) && !(window.P && P._dEdit); };
let due = null; const show = () => { if (!due) return; if (due !== A.co || !calm()) { if (due !== A.co) due = null; return; } due = null; const M = A.M, end = !M || A.st.b === M.NM - 1, ytd = !M || A.st.a === A.fyStart(A.st.b), had = !!M, top = $('#main').scrollTop; A.rebuild(had); if (had && end && A.M && !A.ownPer()) { A.st.b = A.M.NM - 1; if (ytd) A.st.a = A.fyStart(A.st.b); else A.st.a = Math.min(A.st.a, A.st.b); } A.route(); $('#main').scrollTop = top; };
const pill = () => { let el = $('#lvp'); const s = LV.state(); if (!s) { if (el) el.remove(); return; } if (!el) { el = document.createElement('a'); el.id = 'lvp'; el.href = '#/settings/data'; $('.xwrap').before(el); } const at = A.co.ds && A.co.importedAt; const h = `<i></i><span>${esc(s[1])}${s[0] !== 'work' && at ? ' · ' + esc(time(at)) : ''}</span>`; el.className = 'lvp ' + s[0]; el.title = s[2]; if (el.innerHTML !== h) el.innerHTML = h; };
LV.paint = () => { pill(); away(); const b = $('#lvbox'); if (b) panel(b); offer(); };

/* a company open in Tally that the tool does not have yet: offered on every page, added and connected with one click */
const clean = n => n.replace(/\s*-\s*\(from[^)]*\)\s*$/i, '').trim() || n; /* Tally adds “- (From 1-Apr-25)” to the name of split books */
const fys = x => { const now = LV.fyOf(iso(new Date())), lo = LV.fyOf((x && x.booksFrom) || now), o = []; for (let y = +now.slice(0, 4); y >= Math.max(+lo.slice(0, 4), +now.slice(0, 4) - 4); y--) o.push(y); return o.length ? o : [+lo.slice(0, 4)]; };
const from1 = x => { const l = fys(x); return `${l[1] || l[0]}-04-01`; };
const mayAdd = () => !!A.ready && usable() && !A.dashboardDemo && !A.noDB && (!A.co || A.can('adjust'));
const NO = () => A.prefKey('cb-tally-no'); const declined = () => { try { return JSON.parse(localStorage.getItem(NO())) || []; } catch (e) { return Q.no || []; } };
/* not offered: connected or disconnected by the user before, already here with books from files, or declined */
const fresh1 = () => !Q.s || !mayAdd() ? [] : Q.s.companies.filter(x => !A.cos.some(z => (z.live && z.live.name === x.name) || (z.ds && [z.tally, z.name].includes(x.name))) && !declined().includes(x.name));
const offer = () => { let el = $('#lvnew'); const x = $('#lvgo') ? null : fresh1()[0]; if (!x) { if (el) el.remove(); return; } if (!el) { el = document.createElement('div'); el.id = 'lvnew'; el.className = 'notice acc lvnew'; $('#view').before(el); }
  const h = `<span><b>${esc(clean(x.name))}</b> is open in Tally and is not in this tool yet. Connect adds it and brings its books from 1 April ${from1(x).slice(0, 4)}.</span><button class="btn sm pri" id="lvadd">Connect</button><button class="btn sm" id="lvskip">Not now</button>`; if (el._h === h) return; el._h = h; el.innerHTML = h;
  $('#lvadd').onclick = async e => { e.target.disabled = true; if (await LV.add(x.name, from1(x))) location.hash = '#/'; else el._h = null; offer(); };
  $('#lvskip').onclick = () => { Q.no = declined().concat([x.name]); try { localStorage.setItem(NO(), JSON.stringify(Q.no)); } catch (e) { } offer(); U.toast('You can still connect it in Settings › Data & sync'); }; };
const link = async (co, n, from, via) => { co.live = { on: true, name: n, from, ...(via === 'cloud' && { via }) }; A.log('Live Tally', 'Connected', '', n); await A.saveCo(co); LV.update(co).then(() => { if (!co.ds && co === A.co) LV.poll(); }); };
const known = n => A.cos.find(z => !z.ds && !cfgOf(z) && (z.tally ? z.tally === n : [n, clean(n)].some(s => s.toLowerCase() === z.name.toLowerCase())));
/* finds or makes the company for this Tally company, opens it and connects it */
LV.add = async (n, from) => { const via = viaOf(); try {
  if (!A.noDB) (await A.dbAll()).forEach(r => { if (!A.cos.some(z => z.id === r.id)) A.cos.push(r); }); /* added in another tab meanwhile */
  const o = A.cos.find(z => cfgOf(z) && z.live.name === n && viaOf(z) === via); if (o) { await A.useCompany(o.id); U.toast(`${o.name} is already connected to this Tally company`); return true; }
  Q.via = via; let co = known(n); const file = !co && A.cos.find(z => z.ds && !cfgOf(z) && [z.tally, z.name].includes(n)); if (file) { U.toast(`${file.name} is already here with books from files. Select it at the top first, then connect it`); return false; }
  if (co) await A.useCompany(co.id); else { const has = s => A.cos.some(z => z.name.toLowerCase() === s.toLowerCase()); co = await A.newCompany(has(clean(n)) ? n : clean(n)); U.toast(`${co.name} added`); }
  await link(co, n, from, via); A.route(); return true; } catch (e) { U.toast(e.message); return false; } };

let going = null;
LV.update = (co, o = {}) => going || (going = (async () => {
  const c = cfgOf(co); if (!c) return; Q.busy = co.id; Q.msg = 'Reading Tally'; LV.paint();
  try {
    const via = viaOf(co); const r = await LV.sync((op, a) => api(op, a, via), { company: c.name, from: c.from, prev: co.ds, full: o.full, step: m => { Q.msg = m; LV.paint(); } }); if (cfgOf(co) !== c || !A.cos.includes(co)) return;
    co.ds = r.ds; co.tally = r.ds.company; co.importedAt = r.ds.importedAt; co.report = r.report; c.err = null; Q.err = Q.kind = null; Q.fails = 0; c.checked = r.checked;
    const l = (co.syncs = co.syncs || [])[co.syncs.length - 1], e = { at: r.ds.importedAt, kind: 'Live Tally', files: ['TallyPrime'], ok: true, months: r.ds.months.length, vouchers: r.ds.vouchers.length }; if (l && l.kind === e.kind && l.at.slice(0, 10) === e.at.slice(0, 10)) co.syncs[co.syncs.length - 1] = e; else co.syncs = co.syncs.concat([e]).slice(-30);
    await A.saveCo(co); if (co === A.co) due = co;
  } catch (e) { Q.kind = e.kind; if (e.kind === 'moving') { Q.seen = null; } else if (e.kind === 'mismatch') { c.err = e.message; c.skip = Q.s && (Q.s.companies.find(x => x.name === c.name) || {}).altVch; } else { Q.err = e.message; Q.wait = Date.now() + 6e4 * Math.min(++Q.fails, 15); } }
  finally { Q.busy = null; going = null; show(); LV.paint(); }
})());

/* every 20 seconds: a very small question. Update once entries have paused for one round, or after 3 minutes of steady work */
let first = 0; LV.poll = async () => {
  if (Q.api === false || !usable() || Q.busy) return; show(); const co = A.co, c = cfgOf(co); const w = !co && A.waiting; if (!c && !$('#lvbox') && !mayAdd() && !w) return; if (w && w.live.via === 'cloud') Q.via = 'cloud';
  /* at the start: the company used last, if its Tally company is open (or if there is no live Tally at this address) */
  const start = ok => { A.waiting = null; if (ok && w && !A.co && A.cos.includes(w)) { A.useCompany(w.id); return true; } return false; };
  const via = viaOf(); if (Q.sv !== via) { Q.s = Q.err = Q.kind = null; Q.sv = via; }
  try { if (via === 'cloud') Q.cloud = await api('cloud', {}, via); const s = await api('status', {}, via); if (via !== viaOf()) return; if (Q.away) { Q.away = false; Q.wait = 0; Q.fails = 0; } Q.s = s; Q.api = true; Q.err = Q.kind = null; } catch (e) { if (via !== viaOf()) return; Q.s = null; Q.away = true; if (e.kind === 'none') { Q.api = false; if (start(true)) return; heard(co, false); LV.paint(); return; } start(false); Q.api = true; Q.err = e.message; Q.kind = e.kind; heard(co, false); LV.paint(); return; }
  if (start(!!w && Q.s.companies.some(x => x.name === w.live.name))) return;
  if (c && co === A.co) { const t = Q.s.companies.find(x => x.name === c.name); if (!t) { const o = Q.s.companies.map(x => `“${x.name}”`).join(', '); Q.err = `“${c.name}” is not open in Tally. ${o ? `Open there now: ${o}. ` : ''}Open “${c.name}” in the same Tally window to update the figures.`; Q.kind = 'closed'; Q.away = true; heard(co, false); }
    else { heard(co, true); const L = co.ds && co.ds.live, sig = t.altVch + ':' + t.altMst; const want = c.from < LV.fyOf(t.booksFrom || c.from) ? LV.fyOf(t.booksFrom) : c.from; const need = !L || co.ds.company !== c.name || L.altVch !== t.altVch || L.altMst !== t.altMst || L.from !== want || (Date.now() - Date.parse(L.scanAt || 0) > 72e6);
      if (need && c.skip !== t.altVch && Date.now() > Q.wait) { if (!first) first = Date.now(); const ready = !L || Q.seen === co.id + sig || Date.now() - first > 18e4; Q.seen = co.id + sig; if (ready) { first = 0; LV.update(co); return; } } else first = 0; } }
  LV.paint();
};

/* disconnected: the books read from Tally leave the company, so no page shows them. Books imported from files stay, and so do mapping, MIS formats and adjustments */
const held = co => !!(co && !cfgOf(co) && co.ds && co.ds.live);
LV.clear = async co => { if (held(co)) { co.ds = null; delete co.tax; delete co.importedAt; delete co.report; if (due === co) due = null; } await A.saveCo(co); if (co === A.co) { A.rebuild(); A.route(); } };

/* Settings › Data & sync */
const panel = el => {
  const co = A.co, c = cfgOf(co), can = !co || A.can('adjust'), s = Q.s; const box = (p, b) => { const h = `<div class="panel"><div class="hd"><h2>Live Tally</h2>${p}</div><div class="bd">${b}</div></div>`; if (el._h === h) return false; el._h = h; el.innerHTML = h; return true; }; const edu = s && s.edu ? `<p class="hint" id="lvedu" style="margin:0 0 10px;max-width:84ch">${esc(s.eduText)}</p>` : ''; const P_ = t => `<p style="margin:0 0 10px;max-width:84ch">${t}</p>`;
  if (Q.api === false || !usable()) { box('<span class="pill p-mute">Not available here</span>', P_('Live Tally works when the tool is opened with start.cmd on the computer where TallyPrime runs. Use the import below instead.')); return; }
  const far = viaOf() === 'cloud', k = Q.cloud;
  const old = held(co) ? `<div class="notice" id="lvold" style="margin:0 0 14px">This company is disconnected from Tally but still shows the figures read earlier. <button class="btn sm" id="lvclr"${can ? '' : ' disabled'}>Remove these figures</button></div>` : '';
  const where = c ? '' : old + `<div style="margin:0 0 14px"><b style="margin-right:10px">Where is Tally?</b>${U.seg('lvvia', [['pc', 'On this computer'], ['cloud', 'On a cloud server']], Q.via)}</div>`; const seg = () => { const x = $('#lvclr'); if (x) x.onclick = async () => { if (!await U.modal({ title: 'Remove the Tally figures?', ok: 'Remove', body: '<p>The figures read from Tally are removed from this company. Your mapping, MIS formats and adjustments stay. Connect to Tally again to bring the figures back.</p>' })) return; A.log('Live Tally', 'Figures removed', co.tally || co.name, ''); await LV.clear(co); }; if (!c) U.bindSeg(el, 'lvvia', v => { if (Q.via === v) return; Q.via = v; Q.s = Q.err = Q.kind = null; Q.wait = 0; LV.paint(); LV.poll(); }); };
  const steps = k && k.state !== 'ready' ? `<div id="lvsteps"><p style="margin:0 0 8px;max-width:84ch"><b>${esc(k.text)}</b></p>${k.state === 'off' ? `<ol style="margin:0 0 12px;padding-left:20px;max-width:84ch;line-height:1.7"><li>Open your cloud desktop (Webtel or similar) as usual, and open Tally and the company in it.</li><li>Inside the cloud desktop open <b>File Explorer</b>, click its address bar, paste this and press Enter:<br><code id="lvpath">${esc(k.path)}</code> <button class="btn sm" id="lvcopy">Copy</button></li><li>Double-click <b>Start in cloud</b> there. If Windows asks, choose Run. Keep the black window that opens.</li></ol><p class="hint" style="margin:0 0 10px;max-width:84ch">If the folder in step 2 cannot be found, the cloud desktop is not allowed to see this computer's drives. Ask your cloud provider to turn on “local drive redirection” for your login. The helper only reads from Tally and needs no installation.</p>` : ''}</div>` : '';
  const copy = () => { const x = $('#lvcopy'); if (x) x.onclick = async () => { try { await navigator.clipboard.writeText(k.path); U.toast('Copied. Paste it inside the cloud desktop.'); } catch (e) { getSelection().selectAllChildren($('#lvpath')); U.toast('Press Ctrl+C to copy'); } }; };
  if (c) { const t = LV.state(), at = co.ds && co.importedAt; if (!box(`<span class="pill ${t[0] === 'on' ? 'p-good' : t[0] === 'work' ? 'p-acc' : 'p-bad'}">${esc(t[1])}</span>`, `<dl class="kv"><dt>Tally company</dt><dd>${esc(c.name)}${far ? ' · on a cloud server' : ''}</dd><dt>Books from</dt><dd>${esc(new Date(((co.ds && co.ds.live && co.ds.live.from) || c.from) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))}</dd><dt>Last updated</dt><dd>${at ? esc(time(at)) + ' · ' + U.num(co.ds.vouchers.length) + ' vouchers' : 'Not yet'}</dd><dt>Now</dt><dd>${esc(t[2])}</dd></dl>
    ${LV.hidden(co) ? P_('The figures are hidden until Tally is connected.') : t[0] === 'off' && at ? P_(`The reports show the figures of <b>${esc(time(at))}</b>.`) : ''}${far ? steps + P_('While the cloud desktop, its Tally and the helper window are open, entries appear here a minute or two after you save them. Tally is only read, never changed.') : P_('While this tool and Tally are both open, entries in Tally appear here about a minute after you save them. Tally is only read, never changed.')}${edu}
    <button class="btn" id="lvnow"${Q.busy || !can ? ' disabled' : ''}>Update now</button> <button class="btn" id="lvall"${Q.busy || !can ? ' disabled' : ''}>Read everything again</button> <button class="btn" id="lvoff"${Q.busy || !can ? ' disabled' : ''}>Disconnect</button>`)) return; copy();
    $('#lvnow').onclick = () => { c.skip = null; c.err = null; Q.err = null; LV.update(co); }; $('#lvall').onclick = async () => { if (await U.modal({ title: 'Read everything again?', ok: 'Read again', body: '<p>All months are read from Tally again. On a large company this takes a few minutes, and Tally may feel slow meanwhile.</p>' })) { c.skip = null; c.err = null; Q.err = null; LV.update(co, { full: true }); } };
    $('#lvoff').onclick = async () => { if (!await U.modal({ title: 'Disconnect from Tally?', ok: 'Disconnect', body: '<p>The figures read from Tally are removed from the dashboard and all reports. Your mapping, MIS formats and adjustments stay. Nothing changes in Tally; connect again to bring the figures back.</p>' })) return; co.live = { ...c, on: false }; Q.via = c.via === 'cloud' ? 'cloud' : 'pc'; Q.err = null; A.log('Live Tally', 'Disconnected', c.name, ''); await LV.clear(co); }; return; }
  if (!s) { if (!Q.err) { if (box('<span class="pill p-mute">Looking for Tally…</span>', where + P_('One moment.'))) seg(); return; }
    if (far) { if (box('<span class="pill p-mute">Cloud not connected</span>', where + (steps || P_(esc(Q.err))) + '<button class="btn" id="lvtry">Look again</button>')) { seg(); copy(); $('#lvtry').onclick = () => { Q.err = null; LV.paint(); LV.poll(); }; } return; }
    if (box(`<span class="pill ${Q.kind === 'off' ? 'p-bad">Tally connection off' : 'p-mute">Tally not found'}</span>`, where + P_(Q.kind === 'off' ? esc(Q.err) : 'Open TallyPrime on this computer and open the company in it. If Tally is open and this message stays, turn its connection on once: in Tally press <b>F1 (Help) › Settings › Connectivity › Client/Server configuration</b>, set <b>TallyPrime acts as</b> to <b>Both</b> and <b>Port</b> to <b>9000</b>, then restart Tally.') + '<button class="btn" id="lvtry">Look again</button>')) { seg(); $('#lvtry').onclick = () => { Q.err = null; LV.paint(); LV.poll(); }; } return; }
  if (!s.companies.length) { if (box('<span class="pill p-mute">No company open</span>', where + P_('Tally is running, but no company is open in it. Open the company there and it will be listed here.'))) seg(); return; }
  /* the open company takes this Tally company when it is its own, or when it is still empty; any other one is added as a new company */
  const mine = n => !!co && (n === co.tally || n === co.name || clean(n) === co.name || !co.ds && !co.tally && !co.live);
  const opt = n => fys(s.companies.find(z => z.name === n)).map((y, i) => `<option value="${y}-04-01"${i === 1 ? ' selected' : ''}>1 April ${y}</option>`).join(''); const same = co && s.companies.find(x => x.name === co.tally || x.name === co.name) || s.companies[0];
  const what = n => mine(n) ? `Connect <b>${esc(co.name)}</b> to a company open in Tally. The figures then update by themselves.${co.ds ? ' They replace the Tally files imported earlier; your mapping, MIS formats and adjustments stay.' : ''}` : known(n) ? `Connect <b>${esc(known(n).name)}</b> to this Tally company. The figures then update by themselves.` : A.cos.some(z => cfgOf(z) && z.live.name === n) ? `<b>${esc(clean(n))}</b> is already connected. Connect opens it.` : `<b>${esc(clean(n))}</b> is added to this tool as its own company when you press Connect, and its figures then update by themselves.${co ? ` <button type="button" class="lnk" id="lvuse"${can ? '' : ' disabled'}>Use it for ${esc(co.name)} instead</button>` : ''}`;
  if (!box(`<span class="pill p-good">${far ? 'Cloud Tally found' : 'Tally found'}</span>`, where + `<p id="lvwhat" style="margin:0 0 10px;max-width:84ch">${what(same.name)}</p>` + edu + `<div class="cform row"><label>Company in Tally<select id="lvc"${can ? '' : ' disabled'}>${s.companies.map(x => `<option${x === same ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>Bring books from<select id="lvf"${can ? '' : ' disabled'}>${opt(same.name)}</select></label></div><button class="btn pri" id="lvgo"${can ? '' : ' disabled'}>Connect</button><p class="hint" style="margin-top:10px">The first reading of a large company takes a few minutes, and Tally may feel slow until it is done. Start it when you are not busy in Tally.</p>`)) return;
  const use = () => { const u = $('#lvuse'); if (u) u.onclick = () => here(); }; seg(); use(); $('#lvc').onchange = () => { const n = $('#lvc').value; $('#lvf').innerHTML = opt(n); $('#lvwhat').innerHTML = what(n); use(); };
  $('#lvgo').onclick = async e => { const n = $('#lvc').value; if (mine(n)) { here(); return; } e.target.disabled = true; if (!await LV.add(n, $('#lvf').value)) e.target.disabled = false; };
  const here = async () => { const n = $('#lvc').value, f = $('#lvf').value; const o = A.cos.find(z => z !== co && cfgOf(z) && z.live.name === n && viaOf(z) === Q.via); if (o) { U.toast(`${o.name} is already connected to this Tally company`); return; } if (co.ds && n !== (co.tally || co.name) && !await U.modal({ title: 'Different company?', ok: 'Connect anyway', body: `<p><b>${esc(co.name)}</b> now holds the books of <b>${esc(co.tally || co.name)}</b>. They will be replaced with the books of <b>${esc(n)}</b>.</p>` })) return; await link(co, n, f, Q.via); };
};
LV.mount = () => { const b = $('#lvbox'); if (!b) return; b._h = null; LV.paint(); if (!Q.busy) LV.poll(); };
const sh = A.shell; A.shell = () => { sh(); pill(); }; const ro = A.route; A.route = () => { ro(); LV.mount(); offer(); };
window.addEventListener('hashchange', () => { LV.mount(); offer(); }); setInterval(() => LV.poll(), 20000); window.addEventListener('focus', () => LV.poll()); window.addEventListener('DOMContentLoaded', () => setTimeout(() => LV.poll(), 1500));
})(typeof window !== 'undefined' ? window : globalThis);
