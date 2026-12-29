/* Customer-wise Sales: a customer with one ledger per GST registration is one row that opens to its ledgers. Names are fictitious. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import path from 'path'; import { start } from './harness.js';
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(async () => { await h.close(); });
const shot = (p, n) => process.env.MIS_SHOTS ? p.screenshot({ path: path.join(process.env.MIS_SHOTS, `cust-${n}.png`) }) : null;
const LED = { 'Northwind Retail Private Limited': ['Northwind Retail Pvt Ltd (Gujarat)', 'Northwind Retail Pvt Ltd (Haryana)', 'Northwind Retail Pvt Ltd (Karnataka)'], 'Kestrel Debtors': ['Kestrel Assam', 'Kestrel Bihar', 'Kestrel Goa'], 'Kestrel B2B': ['Kestrel India Limited (MH)', 'Kestrel India Limited (UP)'], 'Kestrel Trade': ['Applegate Stores', 'Marigold Agencies', 'Zenith Mart', 'Orchid Foods'], 'Webshop': ['Webshop Assam', 'Webshop Goa', 'PayQuick Collection (Webshop)', 'ParcelGo Collection (Webshop)', 'CardWave Collection (Webshop)', 'Star Traders'], 'Export Debtors': ['Falcon Imports', 'Harbour Trading', 'Lotus GmbH', 'Pine Limited'] };
const open = async () => { const p = await h.open('fx1'); await p.setViewportSize({ width: 1100, height: 600 });
  await p.evaluate(L => { const d = A.co.ds, ms = d.months.slice(-2); Object.keys(L).forEach(g => d.groups[g] = { parent: /^Kestrel (B2B|Trade)/.test(g) ? 'Kestrel Debtors' : 'Sundry Debtors' }); let r = 9000;
    const rev = A.M.L.find(l => l.head === 'sales').n; Object.entries(L).forEach(([g, ls]) => ls.forEach((n, i) => { d.ledgers[n] = { parent: g, src: 'tally' }; ms.forEach((m, j) => { if (j === 0 && i === 1) return; d.vouchers.push({ d: m.to, t: 'Sales', n: 'C-' + ++r, f: 0, r, l: [[n, 1000 * (i + 1) + j], [rev, -1000 * (i + 1) - j]] }); }); }));
    A.rebuild(true); A.st.a = A.st.b; A.shell(); }, LED); await p.go('sales'); return p; };
const names = p => p.locator('#cst tbody tr:not(.kid)').evaluateAll(x => x.map(t => t.dataset.c)); const kids = p => p.locator('#cst tbody tr.kid').evaluateAll(x => x.map(t => t.dataset.k));
const group = (p, n) => p.locator(`#cst tr.cgrp[data-c="${n}"]`); const foot = p => p.locator('#cst tfoot tr').first().innerText();

it('shows one row per customer, opens its ledgers, and keeps unrelated customers apart', async () => {
  const p = await open(); const N = 'Northwind Retail Private Limited'; let ns = await names(p);
  expect(ns).toContain(N); expect(ns).toContain('Kestrel'); expect(ns).toContain('Webshop'); expect(await group(p, 'Webshop').innerText()).toMatch(/6 ledgers with sales/); for (const n of [...LED['Kestrel Trade'], ...LED['Export Debtors']]) expect(ns, n).toContain(n); for (const n of [...LED[N], ...LED['Kestrel Debtors'], 'Export Debtors', 'Kestrel Trade']) expect(ns, n).not.toContain(n);
  expect(await kids(p)).toEqual([]); expect(await group(p, N).innerText()).toMatch(/3 ledgers with sales/); expect(await group(p, 'Kestrel').innerText()).toMatch(/5 ledgers with sales/); const total = await foot(p); await p.locator('#cst').scrollIntoViewIfNeeded(); await shot(p, 'closed');
  await group(p, N).click(); expect((await kids(p)).sort()).toEqual(LED[N]); expect(await p.locator('#drill .db').count() && await p.locator('#drill .db').isVisible()).toBeFalsy(); expect(await foot(p)).toBe(total); await shot(p, 'open');
  const col = await p.evaluate(n => { const i = [...document.querySelectorAll('#cst thead th')].findIndex(t => /Net sales/.test(t.textContent)); const v = t => +t.cells[i].textContent.replace(/[^\d.-]/g, ''); return [v(document.querySelector(`#cst tr.cgrp[data-c="${n}"]`)), [...document.querySelectorAll('#cst tr.kid')].reduce((s, t) => s + v(t), 0)]; }, N); expect(col[0]).toBe(col[1]); expect(col[0]).toBe(6003);
  expect(await p.evaluate(() => { const t = X.scrape().tables[0]; return JSON.stringify(t).includes('all invoices'); })).toBe(false);
  expect(await p.evaluate(() => X.scrape().tables[0].rows.filter(r => r.lvl === 1).length)).toBe(3); await p.locator('#cst tr.kid').first().click(); await p.locator('#drill .db').waitFor(); expect(await p.locator('#drill').innerText()).toMatch(/Northwind Retail Pvt Ltd \(Karnataka\)[\s\S]*Invoices and credit notes/i); await p.evaluate(() => U.closeDrill ? U.closeDrill() : document.querySelector('#drill .x, #drill [aria-label=Close]').click()); await p.go('sales');
  expect((await kids(p)).length).toBe(3); await group(p, N).locator('.tg').click(); expect(await kids(p)).toEqual([]);
  await group(p, 'Kestrel').locator('[data-all]').click(); await p.locator('#drill .db').waitFor(); expect(await p.locator('#drill').innerText()).toMatch(/Kestrel[\s\S]*5 vouchers/i); expect(await p.errors()).toEqual([]);
}, 60000);

it('does the same in the other views, in search and in Excel; a group set in Settings comes first', async () => {
  const p = await open(); const N = 'Northwind Retail Private Limited';
  await p.locator('#csq').fill('haryana'); expect(await names(p)).toContain(N); expect(await kids(p)).toEqual([LED[N][1]]); await p.locator('#csq').fill('northwind'); expect(await kids(p)).toEqual([]); await p.locator('#csq').fill('');
  await p.evaluate(() => { A.st.a = A.st.b - 1; A.shell(); A.route(); }); await p.locator('#csv [data-v=mom]').click(); await group(p, N).locator('.cn').click(); expect((await kids(p)).length).toBe(3); expect(await p.locator('#cst .plrec').innerText()).not.toMatch(/≠/); await p.locator('#cst').scrollIntoViewIfNeeded(); await shot(p, 'months');
  await p.locator('#cst tr.kid .amt').first().click(); await p.locator('#drill .db').waitFor(); expect(await p.locator('#drill').innerText()).toMatch(/1 voucher\n/i);
  await p.evaluate(() => { A.st.a = A.st.b; A.shell(); }); await p.go('sales'); await p.locator('#csv [data-v=cmp]').click(); expect((await kids(p)).length).toBe(3); expect(await p.locator(`#cst tr.kid[data-k="${LED[N][1]}"]`).innerText()).toMatch(/New/); await shot(p, 'compare');
  await p.evaluate(() => { U._x = U.excel; U.excel = s => { window.__x = s; }; }); await p.locator('#xl').click(); const x = await p.evaluate(() => __x.map(s => [s.name, s.aoa])); await p.locator('#csv [data-v=sum]').click(); await p.locator('#xl').click(); const y = await p.evaluate(() => __x.map(s => [s.name, s.aoa]));
  expect(x.map(s => s[0])).toEqual(['vs previous period', 'vs previous period ledgers', 'Summary', 'Invoices']); expect(y.map(s => s[0])).toEqual(['Summary', 'Ledgers', 'Invoices']); expect(y[1][1].filter(r => r[0] === N).map(r => r[1]).sort()).toEqual(LED[N]); expect(y[0][1].some(r => r[0] === N)).toBe(true);
  /* every ledger on its own, and back */
  await p.locator('.pgv [data-v=led]').click(); let ns = await names(p); expect(ns).toContain(LED[N][0]); expect(ns).not.toContain(N); await p.locator('.pgv [data-v=cons]').click();
  /* the user's own group wins over Tally's; the rest of Tally's group stays together */
  await p.evaluate(l => { A.cfg().pgrp = { ar: { g: { 'My Group': {} }, m: { [l]: 'My Group', 'Falcon Imports': 'My Group' } } }; }, LED[N][0]); await p.go('sales'); ns = await names(p); expect(ns).toContain('My Group'); expect(ns).not.toContain('Falcon Imports'); expect(await group(p, N).innerText()).toMatch(/2 ledgers with sales/);
  await group(p, 'My Group').locator('[data-all]').click(); await p.waitForFunction(() => /#\/party\/ar\/My/.test(location.hash)); expect(await p.locator('#view').innerText()).not.toMatch(/This page hit an error|undefined|NaN/); expect(await p.errors()).toEqual([]);
}, 60000);

it('is one debtor on every other page too: dashboard, receivables, ageing, profile', async () => {
  const p = await open(); const N = 'Northwind Retail Private Limited'; const total = await p.evaluate(() => E.ageing(A.M, 'ar', A.st.b).total);
  await p.go(''); const dash = await p.evaluate(() => Object.keys(PG.sumBy('ar', E.byCustomer(A.M, A.st.a, A.st.b)))); expect(dash).toContain(N); for (const n of [...LED[N], ...LED['Kestrel Debtors']]) expect(dash, n).not.toContain(n); expect(dash).toContain('Falcon Imports');
  if (await p.locator('#tcust tr[data-i]').count()) expect(await p.locator('#tcust').innerText()).not.toMatch(/Northwind Retail Pvt Ltd \(|Webshop (Assam|Goa)/);
  for (const [r, sel] of [['ar', '#ptab'], ['ar/ageing', '#agt']]) { await p.go(r); const t = await p.locator(sel).innerText(); expect(t, r).toContain(N); expect(t, r).toMatch(/3 ledgers consolidated/); for (const n of LED[N]) expect(t, r).not.toContain(n); }
  expect(await p.evaluate(() => PG.agRows('ar', E.ageing(A.M, 'ar', A.st.b).rows).reduce((s, r) => s + r.bal, 0))).toBeCloseTo(await p.evaluate(() => E.ageing(A.M, 'ar', A.st.b).rows.reduce((s, r) => s + r.bal, 0)), 2); expect(total).toBeGreaterThan(0);
  await p.locator(`#agt tr[data-k="${N}"]`).click(); await p.waitForFunction(() => /#\/party\/ar\//.test(location.hash)); const v = await p.locator('#view').innerText(); expect(v).toMatch(/3 Tally ledgers consolidated/); for (const n of LED[N]) expect(v).toContain(n);
  /* ledgers outside a group in Tally that share a PAN in their GSTIN */
  await p.evaluate(() => { A.cfg().pmeta = { 'Zenith Mart': { gstin: '27ABCDE1234F1Z5' }, 'Falcon Imports': { gstin: '24ABCDE1234F1ZX' }, 'Lotus GmbH': { gstin: '24ZZZDE1234F1ZX' } }; A.rebuild(true); }); expect(await p.evaluate(() => [PG.key('ar', 'Zenith Mart') === PG.key('ar', 'Falcon Imports'), PG.key('ar', 'Lotus GmbH')])).toEqual([true, 'Lotus GmbH']);
  await p.go('ar'); await p.locator('.pgv [data-v=led]').click(); expect(await p.locator('#ptab').innerText()).toContain(LED[N][0]); expect(await p.errors()).toEqual([]);
}, 60000);
