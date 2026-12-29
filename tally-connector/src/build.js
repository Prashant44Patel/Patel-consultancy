/* One sync: read a company from Tally and build the Colonel Books dataset
   (the same shape books-app/tally.js builds from Excel exports, version 1). */
'use strict';
const { TallyError } = require('./tally');

const pad = n => String(n).padStart(2, '0');
const r2 = v => Math.round(v * 100) / 100;
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();      // m 0-based
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fyStartOf = iso => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7); return `${m >= 4 ? y : y - 1}-04-01`; };

/* months from `from` (a 1st) up to and including the month of `to` */
const monthsBetween = (from, to) => {
  const out = []; let y = +from.slice(0, 4), m = +from.slice(5, 7) - 1;
  const ey = +to.slice(0, 4), em = +to.slice(5, 7) - 1;
  while (y < ey || (y === ey && m <= em)) {
    out.push({ key: `${y}-${pad(m + 1)}`, from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(lastDay(y, m))}` });
    if (++m > 11) { m = 0; y++; }
  }
  return out;
};

const PL_PRIMARY = new Set(['Sales Accounts', 'Direct Incomes', 'Indirect Incomes', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses']);
/* voucher types that never touch the books */
const NON_ACCOUNTING = new Set(['memorandum', 'reversing journal', 'delivery note', 'receipt note', 'rejections in', 'rejections out', 'sales order', 'purchase order',
  'physical stock', 'job work in order', 'job work out order', 'material in', 'material out', 'attendance']);
const PL_LEDGER = /^profit\s*&\s*loss\s*a\/c$/i;

/* which sync range: FY start chosen in settings, never before the FY the books begin in */
const rangeFor = (co, opt = {}) => {
  const t = today();
  let from = opt.from || fyStartOf(t);
  if (co.booksFrom && from < fyStartOf(co.booksFrom)) from = fyStartOf(co.booksFrom);
  const to = opt.to || t;
  return { from, to, months: monthsBetween(from, to) };
};

/* run: tally = Tally instance, co = company row from tally.companies() */
async function sync(tally, co, opt = {}) {
  const t0 = Date.now(); const warnings = []; const step = opt.onStep || (() => {});
  const { from, to, months } = rangeFor(co, opt);
  const NM = months.length;
  const c = co.name;
  const total = 5 + NM * 4 + 2; let done = 0;
  const tick = msg => step({ done: ++done, total, msg });

  tick('Reading voucher types'); const vtParent = await tally.voucherTypes(c);
  tick('Reading groups'); const G = await tally.groups(c);
  tick('Reading ledgers'); const LM = await tally.ledgers(c);
  if (!Object.keys(LM).length) throw new TallyError(`Tally returned no ledgers for “${c}”. Is the company open in Tally?`, 'empty');

  /* group helpers */
  const chain = g => { const o = []; const seen = new Set(); while (g && !seen.has(g)) { seen.add(g); o.push(g); g = G[g] ? G[g].parent : null; } return o; };
  const primaryOf = g => { const ch = chain(g); return ch[ch.length - 1] || null; };
  const isPLGroup = g => { const p = primaryOf(g); return !!p && (PL_PRIMARY.has(p) || (G[p] && G[p].rev)); };
  const isPLLedger = n => LM[n] && LM[n].parent ? isPLGroup(LM[n].parent) : false;
  const nature = g => { const p = G[primaryOf(g)] || G[g]; if (!p) return null; return p.rev ? (p.dp ? 'E' : 'I') : (p.dp ? 'A' : 'L'); };

  /* base voucher type: climb Parent to a predefined type */
  const baseType = t => { let x = t; const seen = new Set(); while (vtParent[x] && vtParent[x] !== x && !seen.has(x)) { seen.add(x); x = vtParent[x]; } return x || t; };

  /* opening balances at `from` (Dr positive) */
  tick('Reading opening balances');
  const fromBooks = co.booksFrom && from <= co.booksFrom;
  let openRaw;
  if (fromBooks) { openRaw = {}; Object.entries(LM).forEach(([n, l]) => openRaw[n] = l.ob); }
  else openRaw = await tally.balances(c, 'Ledger', fyStartOf(addDays(from, -1)), addDays(from, -1));
  let openStock = 0;
  try { const sv = await tally.stockValue(c, fyStartOf(addDays(from, -1)), addDays(from, -1)); openStock = sv == null ? 0 : -sv; }
  catch (e) { warnings.push(`Opening stock value could not be read (${e.message}).`); }

  const groups = {}; Object.entries(G).forEach(([n, g]) => groups[n] = { parent: g.parent, nature: nature(n) });
  const ledgers = {}; Object.entries(LM).forEach(([n, l]) => { if (!PL_LEDGER.test(n)) ledgers[n] = { parent: l.parent, src: 'tally' }; });
  const open = {}; let sumOpen = 0;
  Object.entries(openRaw).forEach(([n, v]) => {
    if (PL_LEDGER.test(n) || !LM[n] || isPLLedger(n)) return;
    const a = r2(-v); if (Math.abs(a) >= 0.005) { open[n] = a; sumOpen += a; }
  });
  /* P&L A/c brought forward balances the opening trial balance (Tally computes it from prior years' profit) */
  const plOpen = r2(-(sumOpen + openStock));

  /* month-end balances from Tally, for the reconciliation checks */
  const ledClose = {}, grpClose = {}; const closeStock = []; let stockKnown = false;
  for (let k = 0; k < NM; k++) {
    const m = months[k]; const fy = fyStartOf(m.to);
    tick(`Ledger balances ${m.key}`); const lb = await tally.balances(c, 'Ledger', fy, m.to);
    tick(`Group balances ${m.key}`); const gb = await tally.balances(c, 'Group', fy, m.to);
    Object.entries(lb).forEach(([n, v]) => { (ledClose[n] = ledClose[n] || new Array(NM).fill(0))[k] = -v; });
    Object.entries(gb).forEach(([n, v]) => { (grpClose[n] = grpClose[n] || new Array(NM).fill(0))[k] = -v; });
    tick(`Stock value ${m.key}`);
    try { const sv = await tally.stockValue(c, fy, m.to); if (sv == null) closeStock.push(null); else { closeStock.push(r2(-sv)); stockKnown = true; } }
    catch (e) { closeStock.push(null); if (k === 0) warnings.push(`Closing stock could not be read (${e.message}).`); }
  }
  /* Books convention: balance-sheet items carry the closing balance; P&L items the month's movement
     (Tally's P&L ledgers start every financial year at zero) */
  const toTB = (arr, pl) => arr.map((v, k) => r2(pl ? v - (k && months[k].key.slice(5) !== '04' ? arr[k - 1] : 0) : v));
  const tbClose = {}; Object.entries(ledClose).forEach(([n, arr]) => { if (!ledgers[n]) return; tbClose[n] = toTB(arr, isPLLedger(n)); });
  /* Tally rolls stock and the P&L A/c into these totals differently from a trial balance: leave them out of the group check */
  const SKIP_G = new Set(['Current Assets', 'Stock-in-Hand']);
  const tbGroups = {}; Object.entries(grpClose).forEach(([g, arr]) => { if (SKIP_G.has(g) || chain(g).includes('Stock-in-Hand') || arr.every(v => Math.abs(v) < 0.005)) return; tbGroups[g] = toTB(arr, isPLGroup(g)); });

  /* vouchers, a month at a time */
  const vouchers = []; const skipped = { cancelled: 0, optional: 0, nonAcc: 0, postDated: 0, outside: 0, empty: 0 }; let unbalanced = 0;
  const unknown = new Set(); const vtypes = {};
  const tday = today();
  for (let k = 0; k < NM; k++) {
    const m = months[k]; const vto = m.to < to ? m.to : to;
    tick(`Vouchers ${m.key}`);
    const list = await tally.dayBook(c, m.from, vto);
    for (const v of list) {
      if (v.cancelled || v.deleted) { skipped.cancelled++; continue; }
      if (v.optional) { skipped.optional++; continue; }
      const bt = baseType(v.t); vtypes[v.t] = bt;
      if (NON_ACCOUNTING.has(String(bt).toLowerCase())) { skipped.nonAcc++; continue; }
      if (!v.d || v.d < m.from || v.d > vto) { skipped.outside++; continue; }
      if (v.postDated && v.d > tday) { skipped.postDated++; continue; }
      if (!v.l.length) { skipped.empty++; continue; }
      const s = v.l.reduce((x, l) => x + l[1], 0); if (Math.abs(s) > 0.05) unbalanced++;
      v.l.forEach(([n]) => { if (!ledgers[n]) { if (PL_LEDGER.test(n)) ledgers[n] = { parent: null, src: 'tally' }; else { ledgers[n] = { parent: null, src: 'none' }; unknown.add(n); } } });
      vouchers.push({ r: v.id || vouchers.length + 1, d: v.d, t: v.t, n: v.n, l: v.l.map(([n, a]) => [n, r2(a)]), f: 0, nar: v.nar || undefined, g: v.guid || undefined });
    }
  }
  if (unbalanced) warnings.push(`${unbalanced} voucher(s) from Tally do not balance in the export (debits ≠ credits). Open them in Tally to check.`);
  if (unknown.size) warnings.push(`${unknown.size} ledger(s) used in vouchers are not in Tally's ledger list: ${[...unknown].slice(0, 5).join(', ')}.`);
  if (skipped.outside) warnings.push(`${skipped.outside} voucher(s) came back dated outside the month asked for and were left out.`);

  /* bill-wise outstandings for ageing */
  let bills = null; const asAt = to < months[NM - 1].to ? to : months[NM - 1].to;
  for (const kind of ['ar', 'ap']) {
    tick(kind === 'ar' ? 'Bills receivable' : 'Bills payable');
    try {
      const rows = await tally.bills(c, kind, asAt);
      if (rows.length) (bills = bills || {})[kind] = { asAt, rows: rows.map((b, i) => ({ row: i + 1, party: b.party, ref: b.ref, d: b.d, due: b.due, amt: r2(b.amt), od: b.od })) };
    } catch (e) { warnings.push(`${kind === 'ar' ? 'Bills receivable' : 'Bills payable'} could not be read (${e.message}). Ageing falls back to balances.`); }
  }

  const importedAt = new Date().toISOString();
  const host = tally.url.replace(/^http:\/\//, '');
  const ds = {
    v: 1, company: c, source: 'Tally live', importedAt,
    files: [{ name: `Tally ${host}`, kind: 'tally-xml', rows: vouchers.length, records: vouchers.length, sheet: '' }],
    months, groups, ledgers, open, tbClose, tbGroups, collapsed: [],
    special: { openStock: r2(openStock), plOpen, closeStock: stockKnown ? closeStock : null },
    vouchers, recon: {}, mismap: null, bills,
    coverage: { narration: true, billRefs: !!bills, costCentres: false, master: true, pl: false, bs: false, stock: stockKnown, stockMoves: stockKnown && closeStock.some((x, k) => x != null && Math.abs(x - (k ? closeStock[k - 1] : openStock)) > 1), collapsed: 0, dup: 0, failed: 0, live: true },
    tally: { guid: co.guid, altVch: co.altVch, altMst: co.altMst, fyFrom: co.fyFrom, booksFrom: co.booksFrom, from, to, vtypes }
  };
  if (!stockKnown) warnings.push('No stock items in Tally (or stock value unreadable): closing stock is taken as equal to opening stock.');
  const meta = { company: c, syncedAt: importedAt, ms: Date.now() - t0, bytes: tally.bytes, from, to, months: NM, vouchers: vouchers.length, ledgers: Object.keys(ledgers).length, groups: Object.keys(groups).length, skipped, bills: bills ? { ar: bills.ar ? bills.ar.rows.length : 0, ap: bills.ap ? bills.ap.rows.length : 0 } : null, warnings };
  return { ds, meta };
}

module.exports = { sync, rangeFor, monthsBetween, fyStartOf, today };
