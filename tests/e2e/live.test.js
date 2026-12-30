/* Live Tally on screen, against a stand-in for TallyPrime holding the fictitious company. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import path from 'path'; import { createRequire } from 'module'; import { start } from './harness.js';
const req = createRequire(import.meta.url); const fake = req('../../fixtures/faketally.js'), { FX1 } = req('../../fixtures/definition.js'), R = req('../../tally-connector/src/live.js');
let S, h, live; beforeAll(async () => { S = await fake(FX1); live = R.create({ host: '127.0.0.1', port: S.port, timeoutMs: 5000 }); h = await start({ api: (q, r) => R.handler(live)(q, r) }); }, 60000); afterAll(async () => { await h.close(); await S.close(); });
const shot = (p, n) => process.env.MIS_SHOTS ? p.screenshot({ path: path.join(process.env.MIS_SHOTS, `live-${n}.png`) }) : null; const box = p => p.locator('#lvbox').innerText(); const pill = p => p.locator('#lvp').innerText();
const tick = async p => { await p.evaluate(async () => { await LV.poll(); await LV.poll(); }); await p.waitForFunction(() => !LV.st.busy, null, { timeout: 20000 }); };

it('connects, follows Tally by itself, and says when it cannot', async () => {
  const p = await h.open(null); await p.evaluate(() => A.newCompany('My Client', { biz: 'consumer' })); S.edu = true; await p.go('settings/data'); await p.waitForSelector('#lvgo'); expect(await box(p)).toMatch(/Educational mode/); await shot(p, 'edu'); expect(await box(p)).toContain(FX1.company); await p.locator('#lvf').selectOption('2025-04-01'); await shot(p, 'connect'); await p.locator('#lvgo').click(); await p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 20000 });
  expect(await pill(p)).toMatch(/^Live · /); expect(await box(p)).toMatch(/agree with Tally/); expect(await p.evaluate(() => [A.co.name, A.M.NM, A.checks().filter(c => !c.ok && !c.warn).length])).toEqual(['My Client', 15, 0]); expect(await p.locator('#files').isVisible()).toBe(false); await shot(p, 'settings');
  /* the same figures as the oracle */
  const want = S.X.pl.reduce((s, x) => s + x.pat, 0); const pat = () => p.evaluate(() => E.pl(A.M, 0, A.M.NM - 1).pat); expect(await pat()).toBeCloseTo(want, 1);

  /* an entry made in Tally reaches the open page; the chosen period and the scroll position stay */
  await p.go('pl'); await p.evaluate(() => { document.querySelector('#main').scrollTop = 300; }); const before = await p.evaluate(() => [A.st.a, A.st.b]); const cr = FX1.chart.find(c => c[1].includes('Sundry Creditors'))[0]; const n = S.add({ d: '2026-06-20', t: 'Journal', n: 'LIVE-9', nar: 'Rent for the store room', l: [['Office Rent', 1000], [cr, -1000]] });
  await tick(p); expect(await pat()).toBeCloseTo(want - 1000, 1); expect(await p.evaluate(() => [A.st.a, A.st.b, document.querySelector('#main').scrollTop])).toEqual([...before, 300]); await shot(p, 'pl');
  /* the voucher shows its narration */
  await p.evaluate(() => { const v = A.M.V.find(x => x.n === 'LIVE-9'); U.drill({ kind: 'voucher', v: v.i, title: 'V', crumb: 'V' }); }); expect(await p.locator('#drill').innerText()).toMatch(/Rent for the store room[\s\S]*read live/);
  /* someone looking into a figure is not interrupted: the update waits */
  S.edit(n, { l: [['Office Rent', 3000], [cr, -3000]] }); await tick(p); expect(await p.locator('#drill.open').count()).toBe(1); expect(await pat()).toBeCloseTo(want - 1000, 1); await p.evaluate(() => { U.closeDrill(); LV.poll(); }); await p.waitForTimeout(200); expect(await pat()).toBeCloseTo(want - 3000, 1);

  /* a wrong balance: the last good figures stay and the page says why */
  S.wrong = { 'Office Rent': 500 }; S.edit(n, { l: [['Office Rent', 4000], [cr, -4000]] }); await tick(p); expect(await pat()).toBeCloseTo(want - 3000, 1); await p.go('settings/data'); expect(await pill(p)).toMatch(/Not updating/); expect(await box(p)).toMatch(/last figures that agreed are still shown/); await shot(p, 'mismatch');
  S.wrong = {}; await p.locator('#lvnow').click(); await p.waitForFunction(() => /^Live/.test(document.querySelector('#lvp').innerText)); expect(await pat()).toBeCloseTo(want - 4000, 1);

  /* everything above ran in Educational mode; now the licence is on */
  expect(await box(p)).toMatch(/Educational mode/); expect(S.swapped).toBeUndefined(); S.edu = false; await p.evaluate(() => LV.poll()); expect(await box(p)).not.toMatch(/Educational/); expect(await pill(p)).toMatch(/^Live/);
  /* Tally closed and opened again; the figures survive a reload */
  const good = live; live = R.create({ host: '127.0.0.1', port: 1 }); await p.evaluate(() => LV.poll()); expect(await pill(p)).toMatch(/^Tally closed/); expect(await box(p)).toMatch(/reports show the figures of/); await shot(p, 'closed');
  /* one missed answer changes nothing; when Tally stays away the figures are hidden, in this tab and in a new one, but stay saved */
  expect(await pat()).toBeCloseTo(want - 4000, 1); const none = async q => { for (const r of ['', 'pl', 'reports', 'agents']) { await q.go(r); const t = await q.locator('#view').innerText(); expect(t, r).toMatch(/Tally is not connected/); expect(t, r).not.toMatch(/₹|TDS limit/); } expect(await q.evaluate(() => [A.M, !!A.co.ds, AGU.alerts().length])).toEqual([null, true, 0]); };
  await p.evaluate(async () => { LV.grace = 0; await LV.poll(); }); await none(p); await shot(p, 'hidden'); await p.go('settings/data'); expect(await box(p)).toMatch(/figures are hidden/);
  const p2 = await p.context().newPage(); await p2.goto(h.url);
  /* a new tab chooses no company by itself while that company is not open in Tally; the user can still select it */
  await p2.waitForSelector('#cosel'); expect(await p2.evaluate(() => [A.co, document.querySelector('#co').selectedOptions[0].text])).toEqual([null, 'Select a company']); await p2.waitForFunction(() => !A.waiting); expect(await p2.evaluate(() => A.co)).toBe(null); for (const r of ['settings/data', 'settings/mapping', 'company/reference', 'comp', 'ai', 'backup', 'companies']) { await p2.evaluate(x => { location.hash = '#/' + x; }, r); await p2.waitForTimeout(120); expect(await p2.locator('#view').innerText(), r).not.toMatch(/hit an error|undefined/); } await p2.evaluate(() => { location.hash = '#/'; }); await p2.locator('#co').selectOption({ label: 'My Client' }); await p2.waitForSelector('#lvaway'); p2.go = async r => { await p2.evaluate(x => { location.hash = x; }, '#/' + r); await p2.waitForTimeout(150); }; await p2.waitForFunction(() => /not connected/.test(document.querySelector('#lvaway').innerText)); await none(p2);
  /* Tally is back: the figures return without a click */
  live = good; await p2.go(''); await p2.evaluate(() => LV.poll()); await p2.waitForFunction(() => A.M && !document.querySelector('#lvaway')); expect(await p2.evaluate(() => E.pl(A.M.full || A.M, 0, A.M.NM - 1).pat)).toBeCloseTo(want - 4000, 1); await p2.close();
  await p.reload(); await p.waitForFunction(() => window.A && A.M); expect(await pat()).toBeCloseTo(want - 4000, 1); await p.evaluate(() => LV.poll()); expect(await pill(p)).toMatch(/^Live/);
  /* books taken with a difference are never called right */
  expect(await p.evaluate(() => { const L = A.co.ds.live; L.bad = 2; const s = LV.state(); L.bad = 0; return s[1] + s[2]; })).toMatch(/check2 balance\(s\) differ/);
  /* mapping and adjustments are the user's and stay through a full reading */
  await p.evaluate(() => { A.cfg().head = { 'Audit Fees': 'admin' }; A.saveCfg(); }); await p.go('settings/data'); await p.locator('#lvall').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForFunction(() => !LV.st.busy && !document.querySelector('#lvall').disabled, null, { timeout: 20000 }); expect(await p.evaluate(() => A.M.L[A.M.LI['Audit Fees']].head)).toBe('admin');
  /* every page opens; disconnecting removes the figures, keeps the user's own settings and brings the file import back */
  for (const r of ['', 'pl', 'bs', 'cfs', 'mis', 'bmis', 'sales', 'ar', 'ar/ageing', 'ap/ageing', 'sku/recon', 'ue', 'adjust/entries', 'settings/vouchers', 'settings/mapping', 'ai']) { await p.go(r); expect(await p.locator('#view').innerText(), r).not.toMatch(/This page hit an error|undefined|NaN/); }
  await p.go('settings/data'); await p.locator('#lvoff').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForSelector('#lvgo'); expect(await p.locator('#lvp').count()).toBe(0); await p.go('settings/data'); expect(await p.locator('#drop').isVisible()).toBe(true);
  const gone = async () => { expect(await p.evaluate(() => [A.M, A.co.ds, A.co.tax === undefined, A.cfg().head['Audit Fees']])).toEqual([null, null, true, 'admin']); for (const r of ['', 'pl', 'reports', 'agents']) { await p.go(r); expect(await p.locator('#view').innerText(), r).toMatch(/no books yet/); } }; await gone(); await shot(p, 'disconnected'); await p.reload(); await p.waitForSelector('#cosel'); expect(await p.evaluate(() => A.co)).toBe(null); await shot(p, 'select'); await p.locator('#cosel button').click(); await p.waitForFunction(() => A.co); await gone();
  /* connecting again brings them back */
  const connect = async () => { await p.go('settings/data'); await p.waitForSelector('#lvgo'); await p.locator('#lvf').selectOption('2025-04-01'); await p.locator('#lvgo').click(); await p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 20000 }); }; await connect(); expect(await pat()).toBeCloseTo(want - 4000, 1);
  /* a company disconnected before this rule still holds figures: they go when asked */
  await p.evaluate(async () => { A.co.live.on = false; await A.saveCo(A.co); }); await p.go(''); await p.go('settings/data'); await p.locator('#lvclr').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForFunction(() => !A.M); await gone(); await p.go('settings/data'); await p.waitForSelector('#lvgo'); expect(await p.locator('#lvclr').count()).toBe(0);
  /* books imported from files are not Tally's live figures and stay */
  await connect(); await p.evaluate(async () => { delete A.co.ds.live; }); await p.go('settings/data'); await p.evaluate(async () => { A.co.live.on = false; await LV.clear(A.co); }); expect(await p.evaluate(() => !!A.co.ds && !!A.M)).toBe(true); expect(await p.errors()).toEqual([]);
}, 90000);

it('adds a company found in Tally with one click, on any page, and never twice', async () => {
  const T = await fake(FX1), L = R.create({ host: '127.0.0.1', port: T.port, timeoutMs: 5000 }), g = await start({ api: (q, r) => R.handler(L)(q, r) }); const ONE = 'Fixture One Pvt Ltd', TWO = 'Fixture Two Pvt Ltd';
  try { T.names = [ONE + ' - (From-1-Apr-25)']; const p = await g.open(null); const bar = () => p.locator('#lvnew'), cos = () => p.evaluate(() => A.cos.map(c => [c.name, c.live && c.live.on, !!c.ds])), read = () => p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 20000 });
    /* nothing in the tool: the first visit offers it by itself, and Connect opens its dashboard */
    await bar().waitFor(); expect(await bar().innerText()).toMatch(/Fixture One Pvt Ltd is open in Tally and is not in this tool yet/); await shot(p, 'found'); await p.locator('#lvadd').click(); await read(); expect(await cos()).toEqual([[ONE, true, true]]); expect(await bar().count()).toBe(0); await p.waitForFunction(() => document.querySelector('.dhero, #dco')); expect(await p.evaluate(() => [location.hash, A.co.live.name, A.co.live.from.slice(4)])).toEqual(['#/', ONE + ' - (From-1-Apr-25)', '-04-01']);
    /* another company is opened in Tally while a report is on screen; the first one stays as it is */
    T.names.push(TWO); await p.go('pl'); await p.evaluate(() => LV.poll()); await bar().waitFor(); expect(await bar().innerText()).toContain(TWO); await p.locator('#lvadd').click(); await p.waitForFunction(n => A.co.name === n, TWO); await read(); expect(await cos()).toEqual([[ONE, true, true], [TWO, true, true]]);
    /* disconnecting is the user's wish: it is not offered again, also after a reload. "Not now" is kept too */
    await p.go('settings/data'); await p.locator('#lvoff').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForSelector('#lvgo'); await p.go(''); await p.evaluate(() => LV.poll()); expect(await bar().count()).toBe(0);
    T.names.push('Third Co'); await p.evaluate(() => LV.poll()); await bar().waitFor(); await p.locator('#lvskip').click(); expect(await bar().count()).toBe(0); await p.reload(); await p.waitForFunction(() => window.A && A.ready); expect(await p.evaluate(() => A.co)).toBe(null); await p.evaluate(() => LV.poll()); expect(await bar().count()).toBe(0); await p.locator('#co').selectOption({ label: TWO }); await p.waitForFunction(() => A.co);
    /* in Settings: its own Tally company comes back to it; another one becomes a new company, not a replacement */
    await p.go('settings/data'); await p.waitForSelector('#lvgo'); expect(await p.locator('#lvc').inputValue()).toBe(TWO); expect(await p.locator('#lvwhat').innerText()).toMatch(/^Connect Fixture Two/); await p.locator('#lvc').selectOption('Third Co'); expect(await p.locator('#lvwhat').innerText()).toMatch(/Third Co is added to this tool as its own company[\s\S]*Use it for Fixture Two Pvt Ltd instead/); await shot(p, 'new'); await p.locator('#lvgo').click(); await p.waitForFunction(() => A.co.name === 'Third Co'); await read(); expect(await cos()).toEqual([[ONE, true, true], [TWO, false, false], ['Third Co', true, true]]);
    expect(await p.errors()).toEqual([]);
  } finally { await g.close(); await T.close(); }
}, 90000);

it('offers nothing to a viewer, and one company set up by hand is used, not doubled', async () => {
  const p = await h.open(null); await p.evaluate(async n => { await A.newCompany('Other Co'); await A.newCompany(n); await A.useCompany(A.cos[0].id); await LV.poll(); }, FX1.company); await p.locator('#lvnew').waitFor(); await p.evaluate(() => { A.cfg().users = [{ id: 'v', name: 'V', role: 'Management Viewer' }]; A.route(); }); expect(await p.locator('#lvnew').count()).toBe(0); await p.evaluate(() => { A.cfg().users = null; A.route(); });
  await p.locator('#lvadd').click(); await p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 20000 }); expect(await p.evaluate(() => [A.cos.length, A.co.name])).toEqual([2, FX1.company]); expect(await p.errors()).toEqual([]); await p.context().close();
}, 60000);

it('says when Tally is open with its connection off, or with another company, and reads at once when it is back', async () => {
  let up = false; const T = await fake(FX1), good = R.create({ host: '127.0.0.1', port: T.port, timeoutMs: 5000 }), none = R.create({ host: '127.0.0.1', port: 1 }); let seen = 1; const g = await start({ api: (q, r) => R.handler(up ? good : none, null, async () => seen)(q, r) });
  try { const p = await g.open(null); await p.evaluate(() => A.newCompany('My Client', {})); await p.go('settings/data'); await p.evaluate(() => LV.poll()); expect(await box(p)).toMatch(/Tally connection off[\s\S]*acts as” to Both/); seen = 0; await p.evaluate(() => LV.poll()); expect(await box(p)).toMatch(/Tally not found/); seen = 1;
    up = true; await p.evaluate(() => LV.poll()); await p.waitForSelector('#lvgo'); await p.locator('#lvf').selectOption('2025-04-01'); await p.locator('#lvgo').click(); await p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 20000 }); expect(await pill(p)).toMatch(/^Live/);
    up = false; await p.evaluate(() => LV.poll()); expect(await pill(p)).toMatch(/^Tally connection off/); await p.evaluate(() => { LV.st.wait = Date.now() + 9e5; LV.st.fails = 9; }); T.add({ d: '2026-06-21', t: 'Journal', n: 'BACK-1', l: [['Office Rent', 100], ['Audit Fees', -100]] }); up = true; await tick(p); expect(await p.evaluate(() => A.M.V.some(v => v.n === 'BACK-1'))).toBe(true);
    await p.evaluate(() => { A.co.live.name = 'Some Other Co'; }); await p.evaluate(() => LV.poll()); expect(await pill(p)).toMatch(/^Company not open/); expect(await box(p)).toContain('Open there now: “' + FX1.company + '”'); await p.evaluate(async () => { LV.grace = 0; await LV.poll(); }); await p.go(''); expect(await p.evaluate(() => A.M)).toBe(null); expect(await p.locator('#lvaway').innerText()).toMatch(/is not open in Tally/); expect(await p.errors()).toEqual([]);
  } finally { await g.close(); await T.close(); }
}, 60000);
