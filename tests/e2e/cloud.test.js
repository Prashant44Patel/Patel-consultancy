/* Tally on a cloud server: the real helper script and the real screen, with a stand-in for Tally. The exchange folder is a
   temporary one here; in use it is reached through the remote desktop (\\tsclient), which a test cannot reproduce. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process'; import { createRequire } from 'module'; import { start } from './harness.js';
const req = createRequire(import.meta.url); const fake = req('../../fixtures/faketally.js'), { FX1 } = req('../../fixtures/definition.js'), R = req('../../tally-connector/src/live.js'), K = req('../../tally-connector/src/cloud.js');
let S, h, dir, link, kids = [];
const helper = (args = ['-TestPort', String(S.port)]) => { const c = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'helper.ps1'), ...args]); c.out = ''; c.stdout.on('data', d => c.out += d); c.stderr.on('data', d => c.out += d); kids.push(c); return c; };
const until = async (f, ms = 20000) => { const end = Date.now() + ms; while (!await f()) { if (Date.now() > end) throw new Error('waited too long'); await new Promise(r => setTimeout(r, 100)); } };
const left = () => fs.readdirSync(dir).filter(n => /^[qrt]-/.test(n)); const fails = async p => { try { await p; } catch (e) { return e; } throw new Error('should have failed'); };
beforeAll(async () => { S = await fake(FX1); dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mis-cloud-')), 'Tally-Cloud-Link'); link = K.create({ dir, fresh: 9000 }); const door = R.handler(R.create({ host: '127.0.0.1', port: 1, timeoutMs: 3000 }), link); h = await start({ api: door }); }, 60000);
afterAll(async () => { kids.forEach(c => c.kill()); await h.close(); await S.close(); fs.rmSync(path.dirname(dir), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const shot = (p, n) => process.env.MIS_SHOTS ? p.screenshot({ path: path.join(process.env.MIS_SHOTS, `cloud-${n}.png`) }) : null; const box = p => p.locator('#lvbox').innerText();

it('connects to a cloud Tally, follows it, and says what to do when the helper is closed', async () => {
  const p = await h.open(null); await p.setViewportSize({ width: 1100, height: 600 }); await p.evaluate(() => A.newCompany('My Client', { biz: 'consumer' })); await p.go('settings/data'); await p.waitForSelector('#lvtry'); expect(await box(p)).toMatch(/Tally not found/);
  await p.locator('#lvvia [data-v=cloud]').click(); await p.waitForSelector('#lvsteps'); expect(await box(p)).toMatch(/Cloud not connected[\s\S]*File Explorer[\s\S]*Start in cloud/); expect(await p.locator('#lvpath').innerText()).toMatch(/^\\\\tsclient\\[A-Z]\\.*Tally-Cloud-Link$/); await shot(p, 'steps');
  const c = helper(); await until(() => link.state() === 'ready'); await p.evaluate(() => LV.poll()); await p.waitForSelector('#lvgo'); expect(await box(p)).toMatch(/Cloud Tally found/); await shot(p, 'found');
  await p.locator('#lvf').selectOption('2025-04-01'); await p.locator('#lvgo').click(); await p.waitForFunction(() => A.M && !LV.st.busy, null, { timeout: 90000 });
  const pat = () => p.evaluate(() => E.pl(A.M, 0, A.M.NM - 1).pat), want = S.X.pl.reduce((s, x) => s + x.pat, 0); expect(await pat()).toBeCloseTo(want, 1); expect(await p.evaluate(() => [A.co.ds.live.bad, A.co.live.via])).toEqual([0, 'cloud']); expect(await box(p)).toMatch(/on a cloud server[\s\S]*agree with Tally/); await until(() => !left().length); /* a routine look may be under way */ expect(S.wrote).toBeUndefined(); await shot(p, 'live');
  const cr = FX1.chart.find(x => x[1].includes('Sundry Creditors'))[0]; S.add({ d: '2026-06-20', t: 'Journal', n: 'CL-1', l: [['Office Rent', 1000], [cr, -1000]] }); await p.evaluate(async () => { await LV.poll(); await LV.poll(); }); await p.waitForFunction(() => !LV.st.busy, null, { timeout: 60000 }); expect(await pat()).toBeCloseTo(want - 1000, 1);
  c.kill(); await until(() => link.state() === 'off'); await p.evaluate(() => LV.poll()); expect(await p.locator('#lvp').textContent()).toMatch(/Cloud not connected/); expect(await box(p)).toMatch(/reports show the figures of[\s\S]*Start in cloud/); expect(await pat()).toBeCloseTo(want - 1000, 1); expect(await p.errors()).toEqual([]);
}, 150000);

it('the helper only reads, keeps to its own session, and a second one takes over', async () => {
  const a = helper(); await until(() => link.state() === 'ready');
  for (const x of ['<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER></ENVELOPE>', '<ENVELOPE><TALLYREQUEST>Export</TALLYREQUEST><TALLYREQUEST>Import</TALLYREQUEST></ENVELOPE>', '<ENVELOPE><TALLYREQUEST>Export</TALLYREQUEST><IMPORTDATA/></ENVELOPE>', '<ENVELOPE/>']) expect((await fails(link.post(x, 't'))).message).toBe('Only reading is allowed.');
  expect(S.wrote).toBeUndefined(); expect(left()).toEqual([]);
  const b = helper(); await until(() => a.exitCode !== null); expect(a.out).toMatch(/started again in another window/); await until(() => link.state() === 'ready'); expect((await R.create({ send: link.post }).op.status()).companies[0].name).toBe(FX1.company);
  /* Tally closed while the helper runs */
  const e = await (async () => { const port = S.port; await S.close(); const r = await fails(link.post('<ENVELOPE><TALLYREQUEST>Export</TALLYREQUEST></ENVELOPE>', 't')); await S.listen(port); return r; })(); expect([e.kind, /did not answer/.test(e.message)]).toEqual(['offline', true]); b.kill();
}, 90000);
