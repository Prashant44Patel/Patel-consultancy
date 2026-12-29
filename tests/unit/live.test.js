/* Live Tally without a screen: the reader, the update logic and the local server's door. */
import { afterAll, beforeAll, beforeEach, afterEach, describe, it, expect } from 'vitest';
import http from 'http'; import path from 'path'; import { spawn } from 'child_process'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const req = createRequire(import.meta.url); const fake = req('../../fixtures/faketally.js'), { FX1 } = req('../../fixtures/definition.js'), R = req('../../tally-connector/src/live.js'), LV = req('../../books-app/live.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'); const today = '2026-06-30', from = '2025-04-01';
let S, live, calls; beforeEach(async () => { S = await fake(FX1); live = R.create({ host: '127.0.0.1', port: S.port, timeoutMs: 5000 }); calls = {}; }); afterEach(() => S.close());
const api = (op, a) => { calls[op] = (calls[op] || 0) + 1; return live.run(op, a); };
const sync = (o = {}) => LV.sync(api, { company: FX1.company, from, today, rest: 0, ...o }); const fails = async p => { try { await p; } catch (e) { return e; } throw new Error('should have failed'); };
const bal = (ds, n) => ds.vouchers.reduce((s, v) => s + v.l.reduce((z, x) => z + (x[0] === n ? x[1] : 0), 0), 0);

describe('live Tally', () => {
  it('reads the whole books, agrees with every ledger balance and never writes', async () => {
    const { ds, report, checked } = await sync(); expect(ds.vouchers.length).toBe(FX1.vouchers.length); expect(ds.live.bad).toBe(0); expect(checked).toBeGreaterThan(300); expect(report.warnings).toEqual([]);
    expect(ds.special.openStock).toBe(FX1.openStock); expect(ds.special.closeStock).toEqual(S.X.stock); S.X.pl.forEach((p, k) => { if (k !== 12) expect(ds.recon.pl.netProfit[ds.recon.pl.periods.indexOf(FX1.monthsList[k].to)]).toBeCloseTo(p.pat, 1); });
    expect(ds.vouchers[0].nar).toMatch(/^Narration/); expect(ds.bills.ar.rows.length).toBe(S.X.bills.filter(b => b.kind === 'ar').length); expect(S.wrote).toBeUndefined();
  });
  it('an unchanged company costs four small requests', async () => { const a = await sync(); calls = {}; const b = await sync({ prev: a.ds }); expect(b.changed).toBe(0); expect(calls).toEqual({ status: 2, ids: 2, close: 1 }); expect(b.ds.vouchers).toEqual(a.ds.vouchers); });
  it('brings a new, a changed and a deleted entry', async () => {
    const a = await sync(); const c = FX1.chart[0][0], p = 'Office Rent'; const n = S.add({ d: '2026-06-15', t: 'Journal', n: 'LIVE-1', l: [[p, 500], ['Audit Fees', -500]] });
    let b = await sync({ prev: a.ds }); expect(b.changed).toBe(1); expect(calls.month).toBe(16); expect(b.ds.vouchers.some(v => v.n === 'LIVE-1')).toBe(true); expect(bal(b.ds, p) - bal(a.ds, p)).toBe(500);
    S.edit(n, { l: [[p, 800], ['Audit Fees', -800]] }); b = await sync({ prev: b.ds }); expect(bal(b.ds, p) - bal(a.ds, p)).toBe(800); S.del(n); b = await sync({ prev: b.ds }); expect(b.ds.vouchers.length).toBe(a.ds.vouchers.length); expect(b.ds.live.bad).toBe(0); expect(c).toBeTruthy();
  });
  it('finds a back-dated change from last year through the balances', async () => { const a = await sync(); S.add({ d: '2025-08-10', t: 'Journal', n: 'OLD', l: [['Salaries', 700], ['Provision for Expenses', -700]].map(x => S.chart.some(c => c[0] === x[0]) ? x : [S.chart.find(c => c[1].includes('Sundry Creditors'))[0], x[1]]) }); const b = await sync({ prev: a.ds }); expect(b.ds.vouchers.some(v => v.n === 'OLD')).toBe(true); expect(b.changed).toBe(1); });
  it('follows a renamed ledger, and leaves out cancelled, optional and memorandum entries', async () => {
    const a = await sync(); S.rename('Office Rent', 'Rent – Head Office'); let b = await sync({ prev: a.ds }); expect(bal(b.ds, 'Rent – Head Office')).toBe(bal(a.ds, 'Office Rent')); expect(b.ds.ledgers['Office Rent']).toBeUndefined(); expect(b.ds.live.bad).toBe(0);
    const l = [['Audit Fees', 9], ['Legal Fees', -9]]; S.add({ d: '2026-06-10', t: 'Journal', n: 'C', can: 1, l }); S.add({ d: '2026-06-10', t: 'Journal', n: 'O', opt: 1, l }); S.add({ d: '2026-06-10', t: 'Memo', n: 'M', l }); b = await sync({ prev: b.ds }); expect(b.ds.vouchers.length).toBe(a.ds.vouchers.length); expect(b.ds.live.bad).toBe(0);
  });
  it('puts a main group the company made itself where Tally says it belongs', async () => {
    S.chart.push(['Machine Hire', ['Plant Expenses'], 'dexp'], ['Scrap Sold', ['Job Incomes'], 'oinc']); S.altMst++; S.add({ d: '2026-06-15', t: 'Journal', n: 'OWN', l: [['Machine Hire', 900], ['Scrap Sold', -400], [S.chart.find(c => c[1].includes('Sundry Creditors'))[0], -500]] });
    const { ds } = await sync(); const E = req('../../books-app/engine.js'), M = E.model(ds); expect(['Machine Hire', 'Scrap Sold'].map(n => M.L[M.LI[n]].head)).toEqual(['dexp', 'oinc']); expect(M.unmapped).toEqual([]); expect(E.pl(M, 0, 14).pat).toBeCloseTo(S.X.pl.reduce((s, p) => s + p.pat, 0) - 500, 1); for (let k = 0; k < 15; k++) expect(Math.abs(E.bs(M, k).diff)).toBeLessThan(1); expect(E.checks(M).filter(c => !c.ok && !c.warn)).toEqual([]);
  });
  it('leaves branch transfers out of the MIS, and only there', async () => {
    const own = S.chart.filter(c => c[1].includes('Sales Accounts'))[0][0], cr = S.chart.find(c => c[1].includes('Sundry Creditors'))[0]; const E = req('../../books-app/engine.js'), BM = req('../../books-app/brandmis.js'); const base = E.model((await sync()).ds), k = 14, P0 = E.pl(base, k, k);
    expect(E.misModel(base)).toBe(base);
    S.chart.push(['Inter State Sales', ['Sales Accounts'], 'sales'], ['Inter State Purchase', ['Purchase Accounts'], 'purch'], ['Depot Punjab', ['Branch / Divisions'], 'ocl']); S.altMst++; const add = (t, l) => S.add({ d: '2026-06-15', t, n: 'T', l }); const gst = S.chart.find(c => /output/i.test(c[0]) && /gst/i.test(c[0]));
    add('Sales', [['Depot Punjab', 1180], ['Inter State Sales', -1000], [gst[0], -180]]); add('Purchase', [['Inter State Purchase', 1000], ['Depot Punjab', -1000]]); add('Sales', [['Depot Punjab', 200], [own, -200]]); add('Credit Note', [[own, 50], ['Depot Punjab', -50]]); add('Journal', [['Office Rent', 70], ['Depot Punjab', -70]]);
    add('Sales', [['Depot Punjab', 300], [own, -300]]); add('Purchase', [['Office Rent', 300], ['Depot Punjab', -300]]); /* one branch bills another for a cost */ add('Purchase', [[cr, -90], ['Depot Punjab', 40], ['Office Rent', 50]]); /* an outside bill shared with a branch */
    const { ds } = await sync(); expect(ds.live.bad).toBe(0); const F = E.model(ds), M = E.misModel(F), a = E.pl(F, k, k), m = E.pl(M, k, k); expect(a.rev - P0.rev).toBeCloseTo(1450, 2); expect(a.purch - P0.purch).toBeCloseTo(1000, 2);
    expect([m.rev, m.gross, m.cn, m.purch].map(Math.round)).toEqual([P0.rev, P0.gross, P0.cn, P0.purch].map(Math.round)); expect(m.rent - P0.rent).toBeCloseTo(120, 2); /* real expenses stay */
    expect([M.ict.sales(k, k), M.ict.purch(k, k), M.ict.n]).toEqual([1450, 1300, 6]); expect(a.pat - m.pat).toBeCloseTo(150, 2); expect(E.pl(F, k, k)).toEqual(a); expect(Math.abs(E.bs(F, k).diff)).toBeLessThan(1); expect(E.checks(F).filter(c => !c.ok && !c.warn)).toEqual([]);
    const tot = z => Object.values(BM.channels(z, BM.defaults()[0], k, k)).reduce((s, c) => [s[0] + c.net, s[1] + c.gst], [0, 0]).map(Math.round); expect(tot(M)).toEqual(tot(base));
    for (const T of BM.defaults().filter(t => t.kind !== 'bs' && t.recon)) expect(BM.run(M, T, [[0, k], [k, k]]).recon.every(r => Math.abs(r.diff) < 1), T.id).toBe(true);
    /* the user decides: keep one, always leave another out */
    const keep = E.misModel(E.model(ds, { ict: { 'Inter State Sales': false } })); expect(E.pl(keep, k, k).rev - m.rev).toBeCloseTo(1000, 2); const all = E.misModel(E.model(ds, { ict: { [own]: true } })); expect(all.byL[all.LI[own]].length).toBe(0);
  });
  it('keeps the last good figures when Tally\'s balances do not agree, or entries are still being made', async () => {
    const a = await sync(); S.add({ d: '2026-06-15', t: 'Journal', n: 'X', l: [['Office Rent', 5], ['Audit Fees', -5]] }); S.wrong = { 'Office Rent': 250 }; expect(await fails(sync({ prev: a.ds }))).toMatchObject({ kind: 'mismatch', message: expect.stringMatching(/Office Rent.*last figures that agreed/) });
    let n = 0; const busy = async (op, x) => { const r = await api(op, x); if (op === 'status' && n++) r.companies[0].altVch += 5; return r; }; expect((await fails(LV.sync(busy, { company: FX1.company, from, today, rest: 0, prev: a.ds }))).kind).toBe('moving');
    const f = await sync({ full: true }); expect(f.ds.live.bad).toBeGreaterThan(0); expect(f.report.warnings.join()).toMatch(/differ from Tally/); S.wrong = {}; const g = await sync({ prev: f.ds, dayMs: 0 }); expect(g.ds.live.bad).toBe(0);
  });
  it('Educational mode gives the same books as a licensed Tally, and never asks a date it does not take', async () => {
    const strip = ({ ds }) => { const { importedAt, live: l, bills, ...x } = ds; return { ...x, dig: l.dig, c: l.c, o: l.o, bad: l.bad }; }; const lic = await sync(); S.edu = true; live = R.create({ host: '127.0.0.1', port: S.port }); const edu = await sync();
    expect(S.swapped).toBeUndefined(); expect(strip(edu)).toEqual(strip(lic)); expect(edu.checked).toBe(lic.checked); expect(edu.report.warnings).toEqual([]);
    const E = req('../../books-app/engine.js'), ag = r => { const x = E.ageing(E.model(r.ds), 'ar', 14); return [x.asAt, x.buckets]; }; expect(ag(edu)).toEqual(ag(lic));
    S.add({ d: '2026-06-01', t: 'Journal', n: 'EDU-1', l: [['Office Rent', 500], ['Audit Fees', -500]] }); S.add({ d: '2025-09-30', t: 'Journal', n: 'EDU-2', l: [['Office Rent', 70], [S.chart.find(c => c[1].includes('Sundry Creditors'))[0], -70]] }); let b = await sync({ prev: edu.ds }); expect(b.ds.live.bad).toBe(0); expect(b.ds.vouchers.filter(v => /^EDU/.test(v.n)).length).toBe(2);
    /* licence switched on later: carries on from the same books */
    S.edu = false; b = await sync({ prev: b.ds }); expect(b.changed).toBe(0); expect(S.swapped).toBeUndefined();
  });
  it('refuses answers for another period', async () => { S.shift = true; expect(await fails(sync())).toMatchObject({ kind: 'dates' }); });
  it('explains a closed company, a closed Tally, and bills that cover too little', async () => {
    S.X.bills.splice(3); const a = await sync(); expect(a.ds.bills).toBeNull(); expect(a.report.warnings.join()).toMatch(/customers.*bill-by-bill/s); S.refuse = /Bills/; S.add({ d: '2026-06-15', t: 'Journal', n: 'B', l: [['Office Rent', 5], ['Audit Fees', -5]] }); expect((await sync({ prev: a.ds })).report.warnings.join()).toMatch(/bills could not be read/);
    S.open = false; expect(await fails(sync())).toMatchObject({ kind: 'closed' }); const off = R.create({ host: '127.0.0.1', port: 1 }); expect(await fails(off.run('status'))).toMatchObject({ kind: 'offline' }); expect(await fails(live.run('constructor'))).toMatchObject({ kind: 'bad' });
  });
});

describe('the local server', () => {
  let srv, port, T; const post = (h = {}, b = { op: 'status' }) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port, path: '/api/tally', method: 'POST', headers: { host: `localhost:${port}`, 'x-mis': '1', ...h } }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => ok([r.statusCode, JSON.parse(s)])); }); q.on('error', no); q.end(typeof b === 'string' ? b : JSON.stringify(b)); });
  beforeAll(async () => { T = await fake(FX1); port = 20000 + Math.floor(Math.random() * 20000); srv = spawn(process.execPath, ['serve.js'], { cwd: ROOT, env: { ...process.env, PORT: port, TALLY_PORT: T.port } }); await new Promise((ok, no) => { srv.stdout.once('data', ok); srv.once('exit', () => no(new Error('server stopped'))); }); }, 20000); afterAll(async () => { srv.kill(); await T.close(); });
  it('answers its own page only', async () => {
    expect((await post())[1].companies[0].name).toBe(FX1.company); expect((await post({ origin: `http://localhost:${port}` }))[0]).toBe(200);
    for (const h of [{ origin: 'http://evil.example' }, { host: 'evil.example' }, { 'x-mis': '0' }]) expect((await post(h))[0]).toBe(403); expect((await post({}, '{'))[0]).toBe(400); expect((await post({}, { op: 'month', company: 'x', from: '<b>', to: '2026-01-01' }))[0]).toBe(400); expect((await post({}, { op: 'nothing' }))[0]).toBe(502);
  });
});
