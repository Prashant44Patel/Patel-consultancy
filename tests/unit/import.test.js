/* Tally Excel import: good files, bad files and their messages (08 §3.5, TC-03). */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const T = require('../../books-app/tally.js'), E = require('../../books-app/engine.js'), D = require('../../fixtures/definition.js');
const OUT = path.join(__dirname, '../../fixtures/out');
const file = p => ({ name: path.basename(p), buf: new Uint8Array(fs.readFileSync(path.join(OUT, p))) });
const build = (...ps) => T.build(ps.map(file));
const DB = 'fx1/DayBook.xlsx', TB = 'fx1/TrialBalance.xlsx', MST = 'fx1/LedgerMaster.xlsx', BS = 'fx1/BalanceSheet.xlsx', PLX = 'fx1/ProfitLoss.xlsx';
const lines = ds => ds.vouchers.reduce((s, v) => s + v.l.length, 0);

describe('good files', () => {
  const { ds, report } = build(DB, TB, MST, BS, PLX, 'fx1/BillsReceivable.xlsx', 'fx1/BillsPayable.xlsx');
  it('imports every voucher and line with no warnings', () => { expect(report.errors).toEqual([]); expect(report.warnings).toEqual([]); expect(ds.vouchers.length).toBe(D.FX1.vouchers.length); expect(lines(ds)).toBe(D.FX1.vouchers.reduce((s, v) => s + v.l.length, 0)); });
  it('openings come from the Trial Balance; P&L ledgers have none', () => expect(ds.open).toEqual(D.FX1.opening));
  it('a blank closing stock stays blank', () => expect(ds.special.closeStock).toEqual(D.FX1.closeStock));
});

describe('bad files', () => {
  it('Day Book only', () => { const { ds, report } = build(DB); expect(ds).toBeNull(); expect(report.errors.join()).toMatch(/Trial Balance .* is required/); });
  it('Trial Balance only', () => expect(build(TB).report.errors.join()).toMatch(/Day Book is required/));
  it('missing column', () => expect(build('bad/DayBook-missing-columns.xlsx', TB).report.errors.join()).toMatch(/missing column\(s\) Vch Type/));
  it('no month columns', () => expect(build(DB, 'bad/TrialBalance-no-months.xlsx').report.errors.join()).toMatch(/no month columns found/));
  it('not an Excel file', () => { const { ds, report } = build('bad/not-excel.xlsx', DB, TB); expect(ds && report.errors.length === 0, JSON.stringify(report.errors)).toBeFalsy(); expect(report.errors.join()).toMatch(/not-excel\.xlsx: not a readable Excel file/); });
  it('overlapping Day Books are counted once', () => { const a = build(DB, TB, MST, BS).ds, r = build('bad/DayBook-first-half.xlsx', 'bad/DayBook-second-half-overlap.xlsx', TB, MST, BS); expect(r.ds.vouchers.length).toBe(a.vouchers.length); expect(r.report.warnings.join()).toMatch(/appear in more than one Day Book file/); expect(E.pl(E.model(r.ds, D.CFG), 0, 14)).toEqual(E.pl(E.model(a, D.CFG), 0, 14)); });
  it('files of two companies', () => expect(build(DB, 'fx2/TrialBalance.xlsx').report.warnings.join()).toMatch(/different companies/));
  it('collapsed group keeps its total and says so', () => { const { ds, report } = build(DB, 'bad/TrialBalance-collapsed.xlsx', MST, BS); expect(report.warnings.join()).toMatch(/appear in the Trial Balance as one line/); expect(E.checks(E.model(ds, D.CFG)).filter(c => !c.ok).map(c => c.k)).toEqual([]); });
  it('Balance Sheet without closing stock', () => expect(build(DB, TB, MST, 'bad/BalanceSheet-no-stock.xlsx').report.warnings.join()).toMatch(/Closing stock is not in the vouchers/));
});

describe('fixed issues', () => {
  it('KI-07: "Nett Loss" months are checked, as negative profit', () => { const { ds } = build(DB, TB, MST, BS, 'bad/ProfitLoss-nett-loss.xlsx'); expect(ds.recon.pl.netProfit[6]).toBeLessThan(0); expect(E.checks(E.model(ds, D.CFG)).find(c => c.k === 'pl').ok).toBe(true); });
  it('KI-06: an .xls Day Book and Balance Sheet give the same figures as .xlsx', () => { const a = build(DB, TB, MST, BS).ds, b = build('bad/DayBook.xls', TB, MST, 'bad/BalanceSheet.xls').ds; expect(E.pl(E.model(b, D.CFG), 0, 14)).toEqual(E.pl(E.model(a, D.CFG), 0, 14)); });
  it('KI-06: an .xls Trial Balance is refused with what to do, not misread', () => { const { ds, report } = build('bad/DayBook.xls', 'bad/TrialBalance.xls'); expect(ds).toBeNull(); expect(report.errors).toHaveLength(1); expect(report.errors[0]).toMatch(/TrialBalance\.xls: old \.xls files .* as \.xlsx/); });
  it('KI-30: a Day Book row that ends at the debit column keeps its line', () => { const p = T.parseDayBook({ rows: [['Date', 'Particulars', '', 'Vch Type', 'Vch No.', 'Debit Amount', 'Credit Amount'], ['1-Apr-25', 'Rent', '', 'Payment', '1', 100], ['', 'Bank', '', '', '', '', 100]] }); expect(p.vouchers[0].l).toEqual([['Rent', 100], ['Bank', -100]]); expect(p.failed).toEqual([]); });
  it('KI-30: a statement row that ends early is blank, not zero', () => { const s = T.parseStatement({ rows: [['Co'], [''], ['Balance Sheet'], [''], [''], ['Particulars', 'as at 30-Apr-25', '', 'as at 31-May-25', ''], ['Closing Stock', '', 500], ['Total', '', 9, '', 9]] }, 'bs'); expect(s.closingStock).toEqual([500, null]); });
});
