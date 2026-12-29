/* Known answers: the engine against the independent oracle, plus the reconciliation identities (08 §4, TC-06). */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('../../books-app/engine.js'), D = require('../../fixtures/definition.js'), oracle = require('../../fixtures/oracle.js');
const load = id => require(`../../fixtures/out/${id}.ds.json`);
const near = (a, b, m, tol = 1) => expect(Math.abs(a - b), `${m}: got ${a}, expected ${b}`).toBeLessThanOrEqual(tol);
const adj = [{ id: '001', mk: '2025-06', h: 'mkt', amt: 30000, off: 'prov', note: 'accrual', by: 't', at: 't' }];
const PL = ['gross', 'cn', 'disc', 'ret', 'rev', 'purch', 'dexp', 'dstock', 'cogs', 'gp', ...E.OPEX, 'opex', 'ebitda', 'oinc', 'dep', 'ebit', 'fin', 'pbt', 'tax', 'pat'];

describe.each([['FX1', 'fx1', D.FX1], ['FX2', 'fx2', D.FX2]])('%s against the oracle', (_, id, F) => {
  const M = E.model(load(id), D.CFG), X = oracle(F), N = F.months;
  it('has every month', () => expect(M.months.map(m => m.key)).toEqual(F.monthsList.map(m => m.key)));
  it('maps every ledger to its declared head and channel', () => F.chart.forEach(([n, , h, c]) => { const l = M.L[M.LI[n]]; if (!l) return; expect(l.head, n).toBe(h); if (['sales', 'disc', 'ret'].includes(h)) expect(l.chan, n).toBe(c); }));
  it('profit and loss, every line and month', () => { for (let k = 0; k < N; k++) { const R = E.pl(M, k, k); PL.forEach(l => near(R[l], X.pl[k][l], `${l} month ${k}`)); } });
  it('balance sheet, every head and month', () => { const gap = k => id === 'fx2' && k >= 2 ? 7000 : 0; for (let k = 0; k < N; k++) { const B = E.bs(M, k); Object.entries(X.bs[k]).forEach(([h, v]) => { if (h !== 'tallyTotal') near(B[h], v, `${h} month ${k}`); }); near(B.diff, -gap(k), `difference month ${k}`); } });
  it('channel net sales; channels add up to net revenue', () => { for (let k = 0; k < N; k++) { const c = E.byChannel(M, k, k); Object.entries(X.channels[k]).forEach(([n, v]) => near(c[n] || 0, v, `${n} month ${k}`)); near(Object.values(c).reduce((s, v) => s + v, 0), X.pl[k].rev, `sum ${k}`); } });
});

describe('FX1 identities', () => {
  const ds = load('fx1'), M = E.model(ds, D.CFG), X = oracle(D.FX1), N = M.NM;
  it('golden values of the base month', () => { const R = E.pl(M, 0, 0); expect([R.gross, R.rev, R.cogs, R.gp, R.opex, R.ebitda, R.ebit, R.pbt, R.pat]).toEqual([1200000, 1170000, 620000, 550000, 525000, 25000, 10000, 2000, 2000]); });
  it('a period equals the sum of its months', () => [[0, 14], [2, 4], [11, 13]].forEach(([a, b]) => { const R = E.pl(M, a, b), S = E.plMonths(M, a, b); PL.forEach(l => near(R[l], S.reduce((s, r) => s + r[l], 0), `${l} ${a}-${b}`)); }));
  it('month without closing stock carries the last value (M9), next month opens with it', () => { expect(E.pl(M, 9, 9).dstock).toBe(0); expect(E.pl(M, 10, 10).dstock).toBe(-20000); expect([8, 9, 10].map(M.stockSrc)).toEqual(['tally', 'carry', 'tally']); });
  it('all Tally checks pass', () => expect(E.checks(M).filter(c => !c.ok).map(c => c.k)).toEqual([]));
  it('cash flow: indirect ties to cash, direct equals indirect', () => { for (let a = 0; a < N; a++) for (const b of [a, N - 1]) { const C = E.cfs(M, a, b); near(C.diff, 0, `tie ${a}-${b}`); near(E.cfsDirect(M, a, b).tot, C.net, `direct ${a}-${b}`); near(C.close, X.bs[b].cash, 'closing cash'); } });
  it('party movement closes, and customers add up to net revenue', () => { ['ar', 'ap'].forEach(k => E.partiesOf(M, k).forEach(l => near(E.partyMove(M, l.i, k, 3, 9).close, E.bal(M, l.i, 9) * (k === 'ar' ? 1 : -1), l.n))); near(E.customerSales(M, 0, N - 1).reduce((s, r) => s + r.net, 0), E.pl(M, 0, N - 1).rev, 'customers'); });
  it('bill-wise ageing equals the oracle and the ledger balances', () => ['ar', 'ap'].forEach(k => { const g = E.ageing(M, k, N - 1); expect(g.src).toBe('bills'); g.buckets.forEach((v, i) => near(v, X.ageing[k][i], `${k} bucket ${i}`)); near(g.billTot, g.total, `${k} bills = balance`); }));
  it('KI-31: payable bills read the same whether the export shows them positive, negative or as Cr', () => { const T = require('../../books-app/tally.js'); const X1 = X.bills.filter(b => b.kind === 'ap'); const as = f => { const d = structuredClone(ds); d.bills.ap = T.parseBills({ rows: [['', '1-Apr-25 to 30-Jun-26'], ['1-Apr-25 to 30-Jun-26'], ['Date', 'Ref. No.', "Party's Name", 'Pending Amount', 'Due on', 'Overdue by days'], ...X1.map(b => ['12-Jun-26', b.ref, b.party, f(b.out), '12-Jul-26', ''])] }); return E.ageing(E.model(d, D.CFG), 'ap', N - 1); }; [v => v, v => -v, v => v.toFixed(2) + ' Cr'].forEach(f => { const g = as(f); near(g.buckets[0], X.ageing.ap[0], 'not due'); expect(g.adv).toBe(0); }); });
  it('the never-paid Zepto invoice sits in 180+ days', () => expect(E.ageing(M, 'ar', N - 1).rows.find(r => r.name === 'Zepto').buckets[5]).toBe(177000));
  it('without bills, ageing is off until the estimate is switched on', () => { const d2 = load('fx2'); expect(E.ageing(E.model(d2, D.CFG), 'ar', 5).src).toBe('none'); expect(E.ageing(E.model(d2, { ...D.CFG, estAge: true }), 'ar', 5).src).toBe('est'); });
});

describe('manual layers never touch the Tally layer', () => {
  const ds = load('fx1'), before = JSON.stringify(ds), M0 = E.model(ds, D.CFG);
  it('an adjustment moves its head once and the balance sheet still balances', () => { const M = E.model(ds, { ...D.CFG, adj }); near(E.pl(M, 2, 2).mkt - E.pl(M0, 2, 2).mkt, 30000, 'mkt'); near(E.pl(M, 2, 2).pat - E.pl(M0, 2, 2).pat, -30000, 'pat'); for (let k = 0; k < M.NM; k++) near(E.bs(M, k).diff, 0, `bs ${k}`); });
  it('entered stock: opening moves reserves, a gap month is filled, the balance sheet balances', () => { const M = E.model(ds, { ...D.CFG, stock: { open0: { v: 550000 }, close: { '2026-01': { v: 640000 } } } }); expect(M.stockSrc(9)).toBe('man'); near(E.pl(M, 9, 9).dstock, 590000 - 640000, 'M9'); near(E.pl(M, 10, 10).dstock, 640000 - 610000, 'M10'); near(E.bs(M, 0).res - E.bs(M0, 0).res, 0, 'reserves: +50,000 opening, −50,000 profit'); for (let k = 0; k < M.NM; k++) near(E.bs(M, k).diff, 0, `bs ${k}`); });
  it('the system model ignores them, the dataset is unchanged', () => { const S = E.model(ds, { ...D.CFG, adj, stock: { open0: { v: 1 } } }, { system: true }); expect(E.pl(S, 0, 14)).toEqual(E.pl(M0, 0, 14)); expect(JSON.stringify(ds)).toBe(before); });
  it('KI-28: an adjustment to cash is its own line in the bank tie-out', () => { const M = E.model(ds, { ...D.CFG, adj: [{ id: '002', mk: '2025-06', h: 'cash', amt: 9000, off: 'ocl' }] }); const S = E.bankSummary(M, 5); expect([S.adj, S.cashTie]).toEqual([9000, 0]); });
});

describe('checks fail when they should', () => {
  const broken = f => { const d = structuredClone(load('fx1')); f(d); return E.checks(E.model(d, D.CFG)).filter(c => !c.ok).map(c => c.k); };
  it('changed Trial Balance value', () => expect(broken(d => { d.tbClose['Office Rent'][3] += 500; })).toEqual(['tb']));
  it('unbalanced voucher', () => expect(broken(d => { d.vouchers[0].l[0][1] += 5000; })).toContain('vch'));
  it('changed Tally net profit', () => expect(broken(d => { d.recon.pl.netProfit[4] += 10; })).toEqual(['pl']));
  it('changed Tally balance-sheet total', () => expect(broken(d => { d.recon.bs.total[4] += 10; })).toEqual(['bs']));
  it('ledger without a head', () => expect(E.checks(E.model(load('fx2'), D.CFG)).find(c => c.k === 'map').ok).toBe(false));
});

describe('Brand MIS in Node (KI-21)', () => { it('loads without a browser window', () => { const BM = require('../../books-app/brandmis.js'); expect(typeof BM.channels).toBe('function'); }); });
