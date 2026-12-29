/* Writes the synthetic fixtures: Tally-format Excel exports, the imported datasets and the expected values.
   Run: npm run fixtures. Output goes to fixtures/out (deterministic; safe to delete and rebuild). */
'use strict';
const fs = require('fs'), path = require('path');
const ExcelJS = require('exceljs');
const D = require('./definition.js'), oracle = require('./oracle.js');
const OUT = path.join(__dirname, 'out');

const tally = iso => { const [y, m, d] = iso.split('-'); return `${+d}-${D.MON[+m - 1]}-${y.slice(2)}`; };
const serial = iso => Date.parse(iso + 'T00:00:00Z') / 864e5 + 25569;
const r2 = v => Math.round(v * 100) / 100;
/* rows: arrays; a row may carry .s = {bold, italic, size} for column A, which Tally uses to mark groups and ledgers */
const book = async (rows, name = 'Sheet1') => {
  const wb = new ExcelJS.Workbook(); wb.created = wb.modified = new Date(Date.UTC(2026, 6, 1)); const ws = wb.addWorksheet(name);
  rows.forEach((r, i) => { r.forEach((v, j) => { if (v !== '' && v != null) ws.getCell(i + 1, j + 1).value = v; }); if (r.s) ws.getCell(i + 1, 1).font = { name: 'Arial', size: 10, ...r.s }; });
  return Buffer.from(await wb.xlsx.writeBuffer());
};
const top = (F, title) => [[F.company], ['Synthetic test data'], [title], [`${tally(F.monthsList[0].from)} to ${tally(F.monthsList[F.months - 1].to)}`], ['']];
const st = (row, s) => Object.assign(row, { s });

const dayBook = (F, keep = () => true) => {
  const rows = top(F, 'Day Book'); rows.push(['Date', 'Particulars', '', 'Vch Type', 'Vch No.', 'Debit Amount', 'Credit Amount']);
  F.vouchers.filter(keep).forEach(v => v.l.forEach(([n, a], i) => rows.push([i ? '' : serial(v.d), n, '', i ? '' : v.t, i ? '' : v.n, a > 0 ? r2(a) : '', a < 0 ? r2(-a) : ''])));
  return rows;
};
const trialBalance = (F, X, o = {}) => {
  const rows = top(F, 'Trial Balance'); const N = F.months;
  const h = ['Particulars', '', '']; F.monthsList.forEach(m => h.push(`${tally(m.from)} to ${tally(m.to)}`, '')); if (o.noMonths) h.length = 3;
  rows.push(h, ['', '', '', ...F.monthsList.flatMap(() => ['Closing Balance', ''])], ['', '', '', ...F.monthsList.flatMap(() => ['Debit', 'Credit'])]);
  const node = { kids: {}, led: [] }; /* tree: primary group first */
  F.chart.forEach(([n, p]) => { let at = node; p.slice().reverse().forEach(g => at = at.kids[g] = at.kids[g] || { kids: {}, led: [] }); const v = X.isPL(n) ? X.mv[n] : X.close[n]; if (v.some(x => Math.abs(x) > 0.004)) at.led.push([n, v]); });
  const cells = v => v.flatMap(x => [x > 0.004 ? r2(x) : '', x < -0.004 ? r2(-x) : '']);
  const pair = (a, b) => a.map((x, i) => r2((x || 0) + (b[i] || 0)));
  const emit = (name, g, depth) => {
    const body = []; let tot = new Array(N * 2).fill(0); const add = r => { tot = pair(tot, r.slice(3)); };
    if (name === 'Current Assets') { const r = ['Opening Stock', '', '', ...cells(new Array(N).fill(F.openStock))]; body.push(r); add(r); }
    g.led.forEach(([n, v]) => { const r = st([n, '', '', ...cells(v)], { italic: true }); body.push(r); add(r); });
    Object.entries(g.kids).forEach(([k, x]) => { const sub = emit(k, x, depth + 1); if (!sub.length) return; body.push(...sub); add(sub[0]); });
    if (!body.length) return [];
    const collapsed = o.collapse === name; return [st([name, '', '', ...tot.map(x => x || '')], depth ? {} : { bold: true }), ...(collapsed ? [] : body)];
  };
  let gt = new Array(N * 2).fill(0);
  Object.entries(node.kids).forEach(([k, x]) => { const s = emit(k, x, 0); if (s.length) { gt = pair(gt, s[0].slice(3)); rows.push(...s); } });
  rows.push(st(['Grand Total', '', '', ...gt], { bold: true })); return rows;
};
const statement = (F, title, head, lines) => { const rows = top(F, title); rows.push(['Particulars', ...F.monthsList.flatMap(m => [head(m), ''])], ['']); lines.forEach(([n, v]) => rows.push([n, ...v.flatMap(x => ['', x == null ? '' : r2(x)])])); return rows; };
/* split: a loss is printed as a positive "Nett Loss", a profit as "Nett Profit", each blank in the other's months */
const profitLoss = (F, X, split) => statement(F, 'Profit & Loss A/c', m => `${tally(m.from)} to ${tally(m.to)}`, [['Sales Accounts', X.pl.map(p => p.rev)], ...(split ? [['Nett Loss', X.pl.map(p => p.pat < 0 ? -p.pat : null)], ['Nett Profit', X.pl.map(p => p.pat >= 0 ? p.pat : null)]] : [['Nett Profit', X.pl.map(p => p.pat)]])]);
const balanceSheet = (F, X, o = {}) => statement(F, 'Balance Sheet', m => `as at ${tally(m.to)}`, [['Fixed Assets', X.bs.map(b => b.fa)], ...(o.noStock ? [] : [['Closing Stock', F.closeStock]]), ['Total', X.bs.map(b => b.tallyTotal)]]);
const billsOut = (F, X, kind) => {
  const rows = top(F, kind === 'ar' ? 'Bills Receivable' : 'Bills Payable'); rows.push(['Date', 'Ref. No.', "Party's Name", 'Pending Amount', 'Due on', 'Overdue by days']);
  X.bills.filter(b => b.kind === kind).forEach(b => rows.push([serial(b.d), b.ref, b.party, r2(b.out), serial(b.d) + b.days, Math.max(0, b.od) || ''])); return rows;
};
const ledgerMaster = F => [['Ledger Name', 'Group Path'], ...F.chart.map(([n, p]) => [n, p.slice().reverse().join(' > ')])];

const files = async () => {
  const X1 = oracle(D.FX1), X2 = oracle(D.FX2), F1 = D.FX1, F2 = D.FX2;
  const f = {
    'fx1/DayBook.xlsx': dayBook(F1), 'fx1/TrialBalance.xlsx': trialBalance(F1, X1), 'fx1/ProfitLoss.xlsx': profitLoss(F1, X1), 'fx1/BalanceSheet.xlsx': balanceSheet(F1, X1),
    'fx1/BillsReceivable.xlsx': billsOut(F1, X1, 'ar'), 'fx1/BillsPayable.xlsx': billsOut(F1, X1, 'ap'), 'fx1/LedgerMaster.xlsx': ledgerMaster(F1),
    'fx2/DayBook.xlsx': dayBook(F2), 'fx2/TrialBalance.xlsx': trialBalance(F2, X2),
    'bad/DayBook-missing-columns.xlsx': dayBook(F1).map((r, i) => i === 5 ? r.map(c => c === 'Vch Type' ? 'Kind' : c) : r),
    'bad/TrialBalance-no-months.xlsx': trialBalance(F1, X1, { noMonths: true }), 'bad/TrialBalance-collapsed.xlsx': trialBalance(F1, X1, { collapse: 'Sundry Creditors' }),
    'bad/DayBook-first-half.xlsx': dayBook(F1, v => v.k <= 7), 'bad/DayBook-second-half-overlap.xlsx': dayBook(F1, v => v.k >= 7),
    'bad/BalanceSheet-no-stock.xlsx': balanceSheet(F1, X1, { noStock: true }), 'bad/ProfitLoss-nett-loss.xlsx': profitLoss(F1, X1, true)
  };
  const out = {}; await Promise.all(Object.entries(f).map(async ([n, rows]) => { out[n] = await book(rows); }));
  /* the same reports as old binary .xls files (KI-06) */
  const XLSX = require('xlsx'); const xls = rows => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows.map(r => [...r])), 'Sheet1'); return XLSX.write(wb, { type: 'buffer', bookType: 'biff8' }); };
  out['bad/DayBook.xls'] = xls(dayBook(F1)); out['bad/TrialBalance.xls'] = xls(trialBalance(F1, X1)); out['bad/BalanceSheet.xls'] = xls(balanceSheet(F1, X1));
  out['bad/not-excel.xlsx'] = Buffer.from('This is a text file, not a workbook.\n');
  return { out, X1, X2 };
};

const main = async () => {
  const { out, X1, X2 } = await files(); const T = require('../books-app/tally.js');
  ['fx1', 'fx2', 'bad'].forEach(d => fs.mkdirSync(path.join(OUT, d), { recursive: true }));
  Object.entries(out).forEach(([n, b]) => fs.writeFileSync(path.join(OUT, n), b));
  for (const [id, X] of [['fx1', X1], ['fx2', X2]]) {
    const { ds, report } = T.build(Object.entries(out).filter(([n]) => n.startsWith(id + '/')).map(([n, b]) => ({ name: path.basename(n), buf: new Uint8Array(b) })));
    if (!ds) throw new Error(`${id}: ${report.errors.join('; ')}`); ds.importedAt = '2026-07-01T00:00:00.000Z';
    fs.writeFileSync(path.join(OUT, `${id}.ds.json`), JSON.stringify(ds)); fs.writeFileSync(path.join(OUT, `${id}.expected.json`), JSON.stringify({ pl: X.pl, bs: X.bs, channels: X.channels, ageing: X.ageing }, null, 1));
    console.log(`${id}: ${ds.months.length} months, ${ds.vouchers.length} vouchers, ${Object.keys(ds.ledgers).length} ledgers; ${report.warnings.length} warning(s)`); report.warnings.forEach(w => console.log('  - ' + w));
  }
  fs.writeFileSync(path.join(OUT, 'cfg.json'), JSON.stringify(D.CFG, null, 1));
};
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
