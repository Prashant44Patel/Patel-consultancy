/* Branch transfers on screen: out of the MIS pages, still in the Profit & Loss; and the reading order of a report. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import path from 'path'; import { start } from './harness.js';
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(async () => { await h.close(); });
const shot = (p, n) => process.env.MIS_SHOTS ? p.screenshot({ path: path.join(process.env.MIS_SHOTS, `br-${n}.png`) }) : null;

it('leaves branch transfers out of MIS pages only, says so, and lets the user change it', async () => {
  const p = await h.open('fx1'); await p.setViewportSize({ width: 1100, height: 600 }); const rev = () => p.evaluate(() => E.pl(A.M, A.st.b, A.st.b).rev);
  /* a company without branch transfers has the switch too; its figures are the same in both */
  await p.go(''); const r0 = await rev(); expect(await p.locator('.ph p').innerText()).toMatch(/no branch transfers found/); for (const v of ['in', 'out']) { await p.locator(`#dbt [data-v=${v}]`).click(); expect(await p.locator(`#dbt [data-v=${v}]`).getAttribute('class')).toMatch(/on/); expect(await rev()).toBe(r0); }
  await p.go('pl'); const before = await rev();
  await p.evaluate(() => { const d = A.co.ds, to = d.months[d.months.length - 1].to; d.groups['Branch / Divisions'] = { parent: null }; d.ledgers['Branch Sales Out'] = { parent: 'Sales Accounts', src: 'tally' }; d.ledgers['Branch Purchase In'] = { parent: 'Purchase Accounts', src: 'tally' }; d.ledgers['Depot Punjab'] = { parent: 'Branch / Divisions', src: 'tally' };
    d.vouchers.push({ d: to, t: 'Sales', n: 'BT-1', f: 0, r: 9001, l: [['Depot Punjab', 200000], ['Branch Sales Out', -200000]] }, { d: to, t: 'Purchase', n: 'BT-2', f: 0, r: 9002, l: [['Branch Purchase In', 200000], ['Depot Punjab', -200000]] }); A.rebuild(true); A.route(); });
  expect(await rev()).toBeCloseTo(before + 200000, 1); expect(await p.locator('.notice.ict').count()).toBe(0);
  for (const r of ['mis', 'bmis', 'bmis/channels', 'ue']) { await p.go(r); expect(await rev(), r).toBeCloseTo(before, 1); expect(await p.locator('.notice.ict').innerText(), r).toMatch(/Branch transfers are left out[\s\S]*sales ₹2\.00 L, purchases and costs ₹2\.00 L/); expect(await p.locator('#view').innerText(), r).not.toMatch(/This page hit an error|undefined|NaN|Branch Sales Out/); if (r !== 'ue') await shot(p, r.replace('/', '-')); }
  await p.go('mis'); expect(await p.evaluate(() => X.scrape().notes.join(' '))).toMatch(/Branch transfers are left out/);
  for (const r of ['pl', 'bs', 'sales', 'settings/data']) { await p.go(r); expect(await rev(), r).toBeCloseTo(before + 200000, 1); } expect(await p.evaluate(() => A.M.full === undefined)).toBe(true);
  /* the dashboard offers both views and remembers the choice */
  await p.go(''); const card = () => p.locator('#dgrid .tile').first(); const sub = () => p.locator('.ph p').innerText(); const bal = () => p.evaluate(() => [E.bs(A.M, A.st.b).assets, E.bs(A.M, A.st.b).diff].map(Math.round)); await p.evaluate(() => { A.st.a = A.st.b; A.shell(); A.route(); });
  expect(await rev()).toBeCloseTo(before, 1); expect(await sub()).toMatch(/without branch transfers/); expect(await card().getAttribute('href')).toBe('#/mis'); const low = await card().innerText(), b0 = await bal(), msg = await p.locator('.view > .notice').first().innerText(); await shot(p, 'dash-without');
  await p.locator('#dbt [data-v=in]').click(); expect(await rev()).toBeCloseTo(before + 200000, 1); expect(await sub()).toMatch(/with branch transfers/); expect(await card().getAttribute('href')).toBe('#/pl'); expect(await card().innerText()).not.toBe(low); expect(await bal()).toEqual(b0); expect(await p.locator('.view > .notice').first().innerText()).toBe(msg); /* the check against Tally is the same in both */ await shot(p, 'dash-with');
  await p.go('mis'); expect(await rev()).toBeCloseTo(before, 1); await p.go(''); expect(await rev()).toBeCloseTo(before + 200000, 1); expect(await p.evaluate(() => X.scrape().sub)).toMatch(/with branch transfers/); await p.locator('#dbt [data-v=out]').click(); expect(await card().innerText()).toBe(low);
  /* balance-sheet format of the company MIS keeps every balance */
  await p.go('bmis'); const bsId = await p.evaluate(() => (A.tpls().list.find(t => t.kind === 'bs') || {}).id); if (bsId) { await p.locator('#tsel').selectOption(bsId); expect(await p.evaluate(() => A.M.full === undefined)).toBe(true); await p.locator('#tsel').selectOption(await p.evaluate(() => A.tplActive('pl').id)); }
  await p.go('bmis/config/transfers'); await shot(p, 'config'); await p.locator('select.ict[data-n="Branch Sales Out"]').selectOption('0'); await p.waitForTimeout(200); await p.go('mis'); expect(await rev()).toBeCloseTo(before + 200000, 1); expect(await p.locator('.notice.ict').innerText()).toMatch(/two sides differ by ₹2,00,000/);
  expect(await p.errors()).toEqual([]);
});

it('shows key figures, then the table, then the charts, on a laptop screen', async () => {
  const p = await h.open('fx1'); await p.setViewportSize({ width: 1100, height: 600 });
  for (const r of ['pl', 'bs', 'mis', 'bmis', 'ar']) { await p.go(r); const y = await p.evaluate(() => { const t = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; }; return { k: t('.rv .dw.k-kpi'), t: t('.view > .panel table, .view > .tpanel table, .view table'), c: t('.rvch') }; }); expect(y.k, r).toBeLessThan(y.t); expect(y.t, r).toBeLessThan(600); expect(y.c, r).toBeGreaterThan(y.t); }
  await p.go('pl'); expect(await p.locator('#pq').isVisible()).toBe(true); await p.locator('[data-jump]').click(); await p.waitForFunction(() => { const y = document.querySelector('.rvch').getBoundingClientRect().top; return y > 0 && y < 200; }); await p.waitForTimeout(400); await shot(p, 'charts'); await p.locator('[data-top]').click(); await p.waitForFunction(() => document.querySelector('#main').scrollTop < 5);
  expect(await p.evaluate(() => { const s = X.scrape(); return [s.kpis.length > 3, s.tables.length > 0, s.charts.length > 0]; })).toEqual([true, true, true]); expect(await p.errors()).toEqual([]);
});
