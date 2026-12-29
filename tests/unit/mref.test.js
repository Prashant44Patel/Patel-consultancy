/* Reference MIS and external data: months, file layouts, draft template and check against the printed figures.
   Expected amounts come from the fixture's books (doc 08 §3), not from the code under test. */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx'), E = require('../../books-app/engine.js'), BM = require('../../books-app/brandmis.js'), MR = require('../../books-app/mref.js'), D = require('../../fixtures/definition.js');
const wb = (sheets, type = 'xlsx') => { const b = XLSX.utils.book_new(); Object.entries(sheets).forEach(([n, a]) => XLSX.utils.book_append_sheet(b, Array.isArray(a) ? XLSX.utils.aoa_to_sheet(a) : a, n)); return new Uint8Array(XLSX.write(b, { type: 'array', bookType: type })); };
const M = () => E.model(require('../../fixtures/out/fx1.ds.json'), D.CFG);
const ext = files => ({ files: files.map(([name, sheets, m = 1]) => ({ name, m, ...MR.facts(wb(sheets), name) })) });
const line = (T, l) => T.lines.find(x => x.l === l);

describe('months and names', () => {
  it.each([['Apr-25', '2025-04'], ['April 2025', '2025-04'], ["Sept'25", '2025-09'], ['30-Apr-25', '2025-04'], ['01.04.2025', '2025-04'], ['04/2025', '2025-04'], ['2025-04', '2025-04'], ['1-Apr-25 to 30-Apr-25', '2025-04'], ['Payroll_Apr-25', '2025-04'],
    ['1-Apr-25 to 30-Jun-25', null], ['YTD Jun 25', null], ['Jun-25 Budget', null], ['Marketing', null], ['Total', null], ['2025-26', null], ['April', null], ['Mayor 25', null]])('%s → %s', (s, m) => expect(MR.month(s)).toBe(m));
  it('takes the year of a bare month from the financial year', () => { expect(MR.fy('MIS FY 2025-26')).toBe(2025); expect(MR.fy('FY26')).toBe(2025); expect(MR.fy('2025-06')).toBe(null); expect([MR.month('April', 2025), MR.month('Jan', 2025)]).toEqual(['2025-04', '2026-01']); });
  it('monthly copies of a file are one source', () => { expect(new Set(['Payroll Apr-25.xlsx', 'Payroll May-25 (1).xlsx', 'payroll_2025-06.csv', 'Payroll.xlsx'].map(MR.nameKey))).toEqual(new Set(['payroll'])); });
});

describe('external files', () => {
  const f = (s, n = 'x.xlsx') => MR.facts(wb(s), n);
  it('month columns, with typed amounts, dashes and repeated labels', () => { const r = f({ Pay: [['Payroll'], ['Head', 'Apr-25', 'May-25', 'Total'], ['Net pay', '1,20,000', '(500)', 9], ['PF', '-', 7], ['PF', 5, 6]] }); expect(r.facts.map(x => [x.l, x.m, x.v, x.c])).toEqual([['Net pay', '2025-04', 120000, 'B3'], ['Net pay', '2025-05', -500, 'C3'], ['PF', '2025-05', 7, 'C4'], ['PF (2)', '2025-04', 5, 'B5'], ['PF (2)', '2025-05', 6, 'C5']]); });
  it('takes Actual, not Budget, when a month has both', () => { const r = f({ S: [['Head', 'Apr-25', '', 'May-25', ''], ['', 'Budget', 'Actual', 'Budget', 'Actual'], ['Ads', 1, 2, 3, 4]] }); expect(r.facts.map(x => x.v)).toEqual([2, 4]); });
  it('a dated list is added up by month, day first', () => { const r = MR.facts(new TextEncoder().encode('Date,Item,Order No,Amount\n05/04/2025,Café,1,"1,000"\n25/04/2025,Café,2,500\n05/06/2025,Tea,3,20\n'), 'orders.csv'); const g = (l, m) => (r.facts.find(x => x.l === l && x.m === m) || {}).v; expect([g('Café', '2025-04'), g('Tea', '2025-06'), g('Total of Amount', '2025-04'), r.facts.some(x => /Order No/.test(x.l))]).toEqual([1500, 20, 1500, false]); });
  it('one month per file', () => { const r = f({ Sheet1: [['Particulars', 'Qty', 'Amount'], ['Rent', 1, 40000]] }, 'Costs Jun-25.xlsx'); expect(r.facts).toEqual([{ s: 'Sheet1', l: 'Rent', m: '2025-06', v: 40000, c: 'C2' }]); });
  it('says what is wrong instead of guessing a year', () => { const s = { Pay: [['Head', 'April', 'May'], ['Net', 1, 2]] }; expect(f(s)).toEqual({ facts: [], notes: [expect.stringMatching(/no year/)] }); expect(f(s, 'Payroll 2025-26.xlsx').facts.map(x => x.m)).toEqual(['2025-04', '2025-05']); expect(f({ A: [['a', 'b'], ['c', 1]] }).notes[0]).toMatch(/no months found/); });
  it('the newest file wins, and a clash is flagged', () => { const s = v => ({ S: [['Head', 'Apr-25'], ['Net', v]] }); const e = [...MR.index(ext([['Pay.xlsx', s(10), 5], ['Pay (1).xlsx', s(12), 9]])).values()]; expect(e.length).toBe(1); expect([e[0].m['2025-04'].v, e[0].m['2025-04'].clash]).toEqual([12, ['Pay.xlsx: 10']]); });
});

/* base month of the fixture: net sales 1,170,000 · COGS 620,000 · opex 525,000 · PAT 2,000 */
const REF = [['Synthetic MIS'], ['Particulars', 'Apr-25', 'May-25', 'Source'], ['Income'], ['Turnover', 1170000, 1170000], ['Cost of sales', 620000, 620000, ''], ['Margin after cost of sales', 550000, 550000], ['Margin %', 0.47009, 0.47009], ['Overheads'], ['People', 150000, 150000], ['Growth spend', 200000, 200000], ['Deliveries', 80000, 80000], ['Premises', 40000, 40000], ['Total overheads listed', 470000, 470000], ['Agency retainers', 7000, 9000, 'Agency tracker file'], ['Headcount', 12, 13]];
const AG = ['Agency tracker 2025-26.xlsx', { S: [['Head', 'Apr', 'May'], ['Agency retainers', 7000, 9000], ['Headcount', 12, 13]] }];
const doRef = (aoa, e, name = 'mis.xlsx') => { const t = MR.reference(wb({ MIS: aoa }), name)[0].table; const m = M(); m.ext = e; return { t, m, T: MR.draft({ id: 'r1', name: 'Ours', file: name }, t, m, e) }; };

describe('reference MIS → template', () => {
  const { t, m, T } = doRef(REF, ext([AG]));
  it('keeps the lines and their order', () => { expect(T.lines.map(x => x.l)).toEqual(REF.slice(2).map(r => r[0])); expect(T.lines.filter(x => x.t === 'sec').map(x => x.l)).toEqual(['Income', 'Overheads']); });
  it('finds each source by its figures, not its name', () => { expect(line(T, 'Turnover').rules.map(r => r.h)).toEqual(['sales', 'disc', 'ret']); expect(line(T, 'Turnover').sign).toBe(-1); expect(line(T, 'People').rules).toEqual([{ h: 'emp' }]); expect(line(T, 'Growth spend').rules).toEqual([{ h: 'mkt' }]); expect(line(T, 'Premises').rules).toEqual([{ h: 'rent' }]); });
  it('works out totals and percentages', () => { expect(line(T, 'Total overheads listed').f).toBe('people + growthspend + deliveries + premises'); expect(line(T, 'Margin after cost of sales').f).toBe('turnover - costofsales'); expect(line(T, 'Margin %').f).toBe('marginaftercos / turnover'); });
  it('takes external figures from the folder, by note and by value', () => { expect(line(T, 'Agency retainers').ext.id).toBe('agency tracker|s|agency retainers'); expect(line(T, 'Headcount').ext.agg).toBe('last'); });
  it('leaves what it cannot place open, and the check says so', () => { const x = line(T, 'Cost of sales'); expect(x.todo).toBe(true); const C = MR.compare(m, T, t); expect(C.lines[x.k].st).toBe('diff'); ['Turnover', 'People', 'Total overheads listed', 'Agency retainers', 'Headcount'].forEach(l => expect(C.lines[line(T, l).k].st, l).toBe('ok')); });
  it('a period adds flows and takes the last count; a missing month is reported', () => { const r = BM.run(m, T, [[0, 1], [0, 2]]); const a = r.vals[line(T, 'Agency retainers').k], hc = r.vals[line(T, 'Headcount').k]; expect([a[0], hc[0], hc[1]]).toEqual([16000, 13, null]); expect(BM.extIssues(m, T, 0, 2).map(z => [z.l, z.miss])).toEqual([['Agency retainers', ['Jun 25']], ['Headcount', ['Jun 25']]]); });
  it('does not change the books', () => { expect(E.pl(m, 0, 0).pat).toBe(2000); expect(BM.unmapped(m, T, 0, 0).length).toBeGreaterThan(0); });

  it('reads Excel formulas, lakhs and the profit line', () => {
    const ws = XLSX.utils.aoa_to_sheet([['MIS (Rs. in lakhs)'], ['Particulars', 'Apr-25'], ['Net sales', 11.7], ['Purchases', 6], ['Direct expenses', 0.3], ['Opening stock', 5], ['Closing stock', 5.1], ['Gross profit', 5.5], ['GP %', 0.47], ['All overheads', 5.25], ['Other income', 0.05], ['Depreciation', 0.2], ['Finance cost', 0.08], ['Net profit', 0.02]]);
    ws.B8.f = 'B3-SUM(B4:B6)+B7'; ws.B9.f = 'IFERROR($B$8/B3,0)'; ws.B9.z = '0.0%'; ws.B14.f = 'B8-B10+B11-B12-B13'; const tb = MR.reference(wb({ P: ws }), 'm.xlsx')[0].table; expect([tb.scale, tb.kind]).toEqual([100000, 'pl']); const mm = M(); const TT = MR.draft({ id: 'r', name: 'n', file: 'f' }, tb, mm, null);
    expect(line(TT, 'Gross profit').f).toBe('netsales-(purchases + directexpenses + openingstock)+closingstock'); expect(TT.recon).toBe('pat'); expect(line(TT, 'All overheads').todo).toBe(true);
    line(TT, 'All overheads').t = 'map'; line(TT, 'All overheads').rules = E.OPEX.map(h => ({ h })); const C = MR.compare(mm, TT, tb); expect(Object.values(C.lines).map(z => z.st)).toEqual(Array(12).fill('ok')); expect(BM.run(mm, TT, [[0, 0], [2, 2], [0, 14]]).recon.map(z => Math.round(z.diff))).toEqual([0, 0, 0]);
  });
  it('equal amounts alone do not decide: the name must, or the line stays open', () => { const { T: Q } = doRef([['Particulars', 'Apr-25', 'May-25'], ['Interest income', 5000, 5000], ['Odd line', 5000, 5000]], null); expect(line(Q, 'Interest income')).toMatchObject({ t: 'map', rules: [{ h: 'oinc' }], sign: -1 }); expect(line(Q, 'Odd line')).toMatchObject({ t: 'manual', todo: true, why: expect.stringMatching(/More than one Tally figure/) }); });
  it('a blank layout with no figures still becomes a template', () => { const { T: B } = doRef([['Particulars', 'Remarks'], ['Net sales', ''], ['Rent', 'ledger Office Rent'], ['Royalty', '']], null); expect(B.lines.map(x => [x.l, x.t, !!x.todo])).toEqual([['Net sales', 'map', false], ['Rent', 'map', false], ['Royalty', 'manual', true]]); expect(B.lmap).toEqual({ 'Office Rent': 'rent' }); });
});

describe('any kind of company', () => {
  it('built-in templates name no company, and each ties to the statutory profit', () => { const m = M(); BM.defaults().forEach(T => { expect(BM.validate(T), T.name).toEqual([]); const r = BM.run(m, T, [[0, 0], [0, 14]]); r.recon.forEach(z => expect(Math.abs(z.diff), T.name).toBeLessThan(1)); }); expect(JSON.stringify(BM.defaults())).not.toMatch(/drips|stroom|shark/i); });
  it('every business type starts with a P&L and a balance sheet', () => Object.keys(BM.BIZ).forEach(b => { const s = BM.startSet(b); expect([s.list.some(T => T.id === s.active.pl), s.list.some(T => T.id === s.active.bs && T.kind === 'bs')], b).toEqual([true, true]); }));
});
