/* The tool's own address on this computer: the real server and a real browser, with a stand-in for the hosts file. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process'; import { createRequire } from 'module'; import { fileURLToPath } from 'url'; import { chromium } from 'playwright-core';
const AD = createRequire(import.meta.url)('../../tally-connector/src/address.js'), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'); const PORT = 18431, OWN = `http://${AD.NAME}:${PORT}/`;
let dir, hosts, srv, br, out = '';
const run = () => { const c = spawn(process.execPath, ['serve.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), TALLY_PORT: '1', MIS_HOSTS: hosts } }); c.stdout.on('data', d => out += d); return c; };
const said = async rx => { for (let i = 0; i < 100 && !rx.test(out); i++) await new Promise(r => setTimeout(r, 100)); expect(out).toMatch(rx); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mis-address-')); hosts = path.join(dir, 'hosts'); fs.writeFileSync(hosts, `127.0.0.1 ${AD.NAME}\r\n`); srv = run(); await said(/MIS app/); br = await chromium.launch({ channel: process.env.MIS_BROWSER || 'msedge', headless: true, args: [`--host-resolver-rules=MAP ${AD.NAME} 127.0.0.1`] }); }, 60000);
afterAll(async () => { if (br) await br.close(); if (srv) srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

it('counts the name only when it points to this computer', () => {
  const n = AD.NAME; expect([`127.0.0.1 ${n}`, `127.0.0.1\tother.test ${n.toUpperCase()} # mine`, `# x\r\n127.0.0.1 ${n}`].map(AD.points)).toEqual([true, true, true]);
  expect(['', `# 127.0.0.1 ${n}`, `10.0.0.5 ${n}`, `10.0.0.5 ${n}\n127.0.0.1 ${n}`, `127.0.0.1 not${n}`, `127.0.0.1 ${n}.evil.test`].map(AD.points)).toEqual([false, false, false, false, false, false]);
});

it('opens there, may talk to Tally there, and stops trusting the name when the line is gone', async () => {
  expect(out).toContain(OWN); const ask = p => p.evaluate(async () => (await fetch('api/tally', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mis': '1' }, body: '{"op":"status"}' })).status);
  for (const u of [`http://localhost:${PORT}/`, OWN]) {
    const p = await br.newPage(); await p.goto(u); await p.waitForFunction(() => document.querySelector('#nav a')); expect(await p.title(), u).toMatch(/Patel Consultancy/); expect(await ask(p), u).toBe(502); /* allowed; there is no Tally on that port */
    await p.evaluate(() => A.newCompany('My Client', {})); for (const r of ['backup', 'companies', 'company/folder', 'settings/data']) { await p.evaluate(x => { location.hash = '#/' + x; }, r); await p.waitForTimeout(150); expect(await p.locator('#view').innerText(), r).not.toMatch(/hit an error/); }
    if (u === OWN) { fs.writeFileSync(hosts, ''); expect(await ask(p)).toBe(403); } await p.close();
  }
  /* a second start does not fail: it says so and names the address in use */
  out = ''; const c = run(); await said(/already running[\s\S]*http:\/\/localhost:/); c.kill();
});
