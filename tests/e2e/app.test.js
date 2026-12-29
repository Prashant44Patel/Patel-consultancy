/* New suites: upload path, roles, adjustments, compliance rules (KI-13) and the Phase 1 fixes. */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { start } from './harness.js';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/out');
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
const T = 90000; const N1 = createRequire(import.meta.url)('../../fixtures/definition.js').FX1.vouchers.length;
const using = (co, f, o) => async () => { const p = await h.open(co, o); try { await f(p); expect(await p.errors()).toEqual([]); } finally { await p.context().close(); } };
const text = (p, s = '#view') => p.locator(s).innerText();

describe('app', () => {
  it.concurrent('uploads Tally files through the screen, keeps the company after a reload', using(null, async p => {
    await p.go('settings/data');
    await p.locator('input[type=file]').first().setInputFiles(['DayBook', 'TrialBalance', 'LedgerMaster', 'BalanceSheet', 'ProfitLoss', 'BillsReceivable', 'BillsPayable'].map(n => path.join(OUT, 'fx1', n + '.xlsx')));
    await p.waitForFunction(() => A.M && A.M.V.length, null, { timeout: 20000 });
    expect(await p.evaluate(() => A.M.V.length)).toBe(N1);
    await p.reload(); await p.waitForFunction(() => window.A && A.M); expect(await p.evaluate(() => [A.co.name, E.pl(A.M, 0, 0).rev])).toEqual(['Fixture Foods Pvt Ltd (SYNTHETIC)', 1170000]);
  }), T);

  it.concurrent('degraded company (FX2) opens every main report', using('fx2', async p => { for (const r of ['', 'pl', 'bs', 'cfs', 'mis', 'bmis', 'bmis/channels', 'sales', 'ar', 'ar/ageing', 'ap/ageing', 'ue', 'ue/products', 'sku']) { await p.go(r); expect(await text(p), r).not.toMatch(/NaN|undefined|hit an error/); } }), T);

  it.concurrent('roles: who may change what (TC-19)', using('fx1', async p => {
    const want = { u1: [1, 1, 1, 1, 1, 1, 1, 1], u2: [1, 1, 1, 0, 1, 1, 0, 0], u3: [1, 1, 0, 0, 1, 0, 0, 0], u4: [0, 0, 0, 0, 0, 0, 0, 0] };
    for (const [u, w] of Object.entries(want)) { await p.as(u); expect(await p.evaluate(() => [A.can('mapping'), A.can('adjust'), A.can('delete'), A.can('users'), CM.can('edit'), CM.can('verify'), CM.can('admin'), CM.can('purge')].map(Number)), u).toEqual(w); }
    await p.go('settings/mapping'); expect(await p.evaluate(() => [...document.querySelectorAll('#setb select, #setb input')].filter(x => x.dataset.l != null && !x.disabled).length)).toBe(0);
  }), T);

  it.concurrent('post, edit and delete an adjustment on screen; audited, Tally data untouched (TC-18)', using('fx1', async p => {
    const ds0 = await p.evaluate(() => JSON.stringify(A.co.ds)); const pat = () => p.evaluate(() => E.pl(A.M, 2, 2).pat); const p0 = await pat();
    await p.go('adjust/entries');
    const submit = async () => { await p.locator('#modal button[type=submit]').click(); await p.waitForTimeout(150); };
    await p.locator('#adjb button', { hasText: /new|add/i }).first().click();
    await p.selectOption('#am', '2025-06'); await p.fill('#aa', '0'); await p.fill('#an', 'Accrued campaign cost'); await submit(); expect(await text(p, '#modal .merr')).toMatch(/other than zero/);
    await p.fill('#aa', '30000'); await submit(); expect(await text(p, '#modal')).toMatch(/balance sheet still balances/); await submit();
    expect(await pat() - p0).toBe(-30000); expect(await p.evaluate(() => A.co.cfg.adj.map(x => [x.id, x.by]))).toEqual([['001', 'SA User (Super Admin)']]);
    await p.evaluate(() => { A.st.a = 0; A.st.b = 2; }); await p.go('pl'); expect(await p.locator('#view').textContent()).toMatch(/Includes 1 manual adjustment for this period, not in Tally/); /* in the Notes tray */
    await p.as('u3'); await p.go('adjust/entries/001'); expect(await p.locator('#adjb button', { hasText: /delete/i }).count()).toBe(0);
    await p.as('u2'); await p.go('adjust/entries/001'); await p.locator('#view button, #drill button', { hasText: /delete/i }).first().click(); await p.fill('#dn', 'Booked in Tally'); await submit();
    expect(await pat()).toBe(p0); expect(await p.evaluate(() => A.co.cfg.hist.slice(-2).map(x => [x.kind, x.who]))).toEqual([['Manual adjustment added', 'SA User (Super Admin)'], ['Manual adjustment deleted', 'FM User (Finance Manager)']]);
    expect(await p.evaluate(() => JSON.stringify(A.co.ds))).toBe(ds0);
  }), T);

  it.concurrent('compliance: entries, due dates and statuses at fixed dates (TC-22)', using('fx1', async p => {
    const r = await p.evaluate(async () => {
      await CM.load(); const cid = A.co.id, C = CM.client(cid); C.regs = [{ id: 'g', kind: 'gstin', no: 'SYNTHETIC-1' }, { id: 'q', kind: 'gstin', no: 'SYNTHETIC-2', scheme: 'qrmp' }, { id: 't', kind: 'tan', no: 'SYNTHETIC-3' }, { id: 'p', kind: 'pf', no: 'SYNTHETIC-4', from: '2025-10' }];
      const its = CM.items(2025, { client: cid }); const n = (c, reg) => its.filter(i => i.t.c === c && i.reg.id === reg).length; const o = { count: [n('GSTR3B', 'g'), n('GSTR3B', 'q'), n('GSTR3BQ', 'q'), n('PMT06', 'q'), n('TDSPAY', 't'), n('26Q', 't'), n('PFECR', 'p')] };
      const find = (c, k) => CM.findItem(cid, `${c}|${c === 'GSTR3B' ? 'g' : 't'}|${k}`); o.due = [find('GSTR3B', 'm:2025-04').due, find('TDSPAY', 'm:2025-05').due, find('TDSPAY', 'm:2026-03').due, find('26Q', 'q:2025:4').due];
      const it = () => find('GSTR3B', 'm:2025-04'); const at = d => CM.status(it(), d).st; o.st = [at('2025-05-01'), at('2025-05-05'), at('2025-05-20'), at('2025-05-21')]; o.esc = ['2025-05-27', '2025-05-28'].map(d => CM.status(it(), d).esc);
      CM.G.ext['GSTR3B|m:2025-04'] = '2025-05-25'; o.ext = it().due; await CM.setRec(it(), { due: '2025-05-30' }, 'test'); o.own = it().due; await CM.setRec(it(), { due: '' }, 'test'); delete CM.G.ext['GSTR3B|m:2025-04'];
      await CM.setRec(it(), { filedOn: '2025-05-19', ack: 'SYNTHETIC' }, ''); o.filed = it().st; await CM.setRec(it(), { ver: { by: A.who() } }, '', 'Verified'); o.ver = it().st;
      await CM.setRec(it(), { filedOn: '2025-05-22' }, 'corrected'); o.changed = [it().st, !!it().rec.ver, CM.G.hist.some(x => x.kind === 'Verification cleared')]; await CM.setRec(it(), { ver: { by: A.who() } }, '', 'Verified'); o.late = [it().st, it().delay]; await CM.setRec(it(), { na: true }, 'x'); o.na = it().st; return o; });
    expect(r).toEqual({ count: [12, 0, 4, 8, 12, 4, 6], due: ['2025-05-20', '2025-06-07', '2026-04-30', '2026-05-31'], st: ['open', 'due', 'due', 'overdue'], esc: [false, true], ext: '2025-05-25', own: '2025-05-30', filed: 'verify', ver: 'ontime', changed: ['verify', false, true], late: ['late', 2], na: 'na' });
  }), T);

  it.concurrent('KI-09: a renamed person keeps their compliance work; old name-based records still match', using('fx1', async p => {
    await p.evaluate(() => CM.load()); await p.go('comp/setup/assign'); const cid = await p.evaluate(() => A.co.id);
    const sel = p.locator(`select[data-as="${cid}|GST"]`); await sel.selectOption({ label: 'ACC User' }); await p.waitForTimeout(200);
    const r = await p.evaluate(cid => { const stored = CM.client(cid).assign.GST; A.setUser('u3'); const a = CM.isMine(cid, 'GST'); A.users().find(u => u.id === 'u3').name = 'Renamed User'; const b = CM.isMine(cid, 'GST'), nm = CM.assignee(cid, 'GST').name; CM.client(cid).assign.TDS = 'FM User'; A.setUser('u2'); return [stored, a, b, nm, CM.isMine(cid, 'TDS'), CM.isMine(cid, 'GST')]; }, cid);
    expect(r).toEqual(['id:u3', true, true, 'Renamed User', true, false]);
  }), T);

  it.concurrent('KI-22: a viewer cannot switch the ageing estimate', using('fx2', async p => {
    await p.as('u4'); await p.go('ar'); expect(await p.locator('[data-eston]').count()).toBe(0);
    await p.evaluate(() => { const b = document.createElement('button'); b.dataset.eston = '1'; document.body.appendChild(b); b.click(); b.remove(); }); expect(await p.evaluate(() => !!A.cfg().estAge)).toBe(false);
    await p.as('u3'); await p.go('ar'); await p.locator('[data-eston]').first().click(); expect(await p.evaluate(() => A.cfg().estAge)).toBe(true); expect(await p.locator('#view').textContent()).toMatch(/Estimated ageing/); /* the warning sits in the Notes tray */
  }), T);

  it.concurrent('KI-02 and KI-03: product unit economics and SKU chart units from uploaded item sales', using('fx1', async p => {
    await p.go('ue/products'); expect(await text(p)).toMatch(/data not available/);
    const r = await p.evaluate(async () => { const S = SK.cfg(); const h = (mrp, cost) => [{ f: '2025-04-01', t: '', mrp, cost, at: 'x' }]; S.m = { 'FX-1': { c: 'FX-1', n: 'Alpha', cat: 'Snacks', h: h(100, 40) }, 'FX-2': { c: 'FX-2', n: 'Beta', cat: 'Drinks', h: h(50, 45) } }; S.ups = [{ id: 'a', file: 'x', at: 'x', by: 'x', n: 2 }];
      S.lines = [{ u: 'a', d: '2026-06-10', ch: 'Amazon', it: 'FX-1', q: 10, a: 800, ref: '1' }, { u: 'a', d: '2026-06-10', ch: 'Amazon', it: 'FX-2', q: 20, a: 700, ref: '2' }]; SK.bump(); A.rebuild(true); const u = m => LB.chartData({ dim: 'skud', ty: 'bar', mm: m, per: 'all' }); return [u('mrp').unit, u('q').unit, u('q').series[0].values]; });
    expect(r).toEqual(['amt', 'n', [20, 10]]); await p.go('ue/products'); const rows = await p.locator('#view table.dt').first().locator('tbody tr').allInnerTexts();
    expect(rows.map(x => x.replace(/\s+/g, ' '))).toEqual([expect.stringMatching(/^FX-1 ?Alpha 10 .*800 .*400 .*400 .*50(\.0)?% .*80.* .*40.* .*40/), expect.stringMatching(/^FX-2 ?Beta 20 .*700 .*900 .*200/), expect.stringMatching(/^Total 30 .*1,500 .*1,300 .*200/)]);
  }), T);

  it.concurrent('KI-25, KI-27, KI-29: AI trace, stock source label, new KPIs', using('fx1', async p => {
    const r = await p.evaluate(() => { const v = id => LB.value(id, 'sel'); A.st.a = A.st.b = 9; const s9 = v('cs').s; A.st.a = A.st.b = 14; return { s9, s14: v('cs').s, cff: v('ffcf').v - E.cfs(A.M, 14, 14).cff, ap90: v('ap90').v, arp: v('arodp').v, exp: E.ageing(A.M, 'ar', 14) }; });
    expect(r.s9).toMatch(/carried from an earlier month/); expect(r.s14).toBe('From Tally'); expect(r.cff).toBe(0); expect(r.ap90).toBe(0); expect(r.arp).toBeCloseTo(r.exp.overdue / r.exp.buckets.reduce((s, v) => s + v, 0) * 100, 6);
    await p.evaluate(() => { window.claude = { use: async n => n === 'sample' ? async (m, o) => { await o.tools.find(t => t.name === 'expense_ledgers').execute({ search: 'courier' }); return { text: 'Done' }; } : null }; }); await p.go('ai'); await p.fill('#aiq', 'Find courier'); await p.locator('#aisend').click(); await p.waitForTimeout(500); expect(await p.locator('.aitr').innerHTML()).toMatch(/courier/);
  }), T);
});
