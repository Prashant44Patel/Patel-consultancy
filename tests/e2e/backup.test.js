/* Losing the computer: back up in one browser, restore in a new, empty one. Each context has its own real storage. */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { start } from './harness.js';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/out/fx1');
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
const text = (p, s = '#view') => p.locator(s).innerText();
const setup = async p => {
  await p.go('companies/new'); await p.fill('#con', 'Alpha Works'); await p.locator('#cof button').click(); await p.waitForFunction(() => A.co); await p.go('settings/data');
  await p.locator('#files').setInputFiles(['DayBook', 'TrialBalance', 'LedgerMaster', 'BalanceSheet'].map(n => path.join(OUT, n + '.xlsx'))); await p.waitForFunction(() => A.M, null, { timeout: 20000 });
  await p.evaluate(async () => { A.co.ext = { name: 'F', at: 'x', files: [{ path: 'a.csv', name: 'a.csv', m: 1, z: 1, facts: [{ s: 'S', l: 'Team', m: '2025-04', v: 12, c: 'B2' }], notes: [] }] }; A.cfg().refs = [{ id: 'r1', name: 'Ours', file: 'ours.xlsx', sheets: [], sheet: '', know: 'नोट ₹' }]; await A.store.put('files', { id: 'r1', co: A.co.id, name: 'ours.xlsx', blob: new Blob([new Uint8Array([0, 255, 10, 13, 200])]) }); await A.saveCfg(); await CM.load(); CM.client(A.co.id).regs.push({ id: 'g', kind: 'gstin', no: 'SYNTHETIC-1' }); await CM.saveClient(A.co.id); await CM.addDoc(new File(['challan'], 'challan.pdf', { type: 'application/pdf' })); });
};
/* everything stored, with files as their bytes */
const dump = p => p.evaluate(async () => { const db = await A.idb(), o = {}; for (const s of ['co', 'cmp', 'docm', 'docb', 'files']) { const rs = await new Promise(ok => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); }); o[s] = await Promise.all(rs.map(async r => r.blob ? { ...r, blob: [r.blob.type, ...new Uint8Array(await r.blob.arrayBuffer())] } : r)); } return JSON.stringify(o); });
const download = async p => { await p.go('backup'); const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#bkdl').click()]); expect(d.suggestedFilename()).toMatch(/^MIS backup \d{4}-\d\d-\d\d\.misbackup$/); return fs.readFileSync(await d.path()); };
const give = (p, buffer) => p.locator('#bkin').setInputFiles({ name: 'b.misbackup', mimeType: 'application/octet-stream', buffer });

describe('backup', () => {
  it.concurrent('restores everything, byte for byte, on another computer', async () => {
    const p = await h.open(null); await p.waitForTimeout(100); expect(await text(p, '.sfoot')).toMatch(/No backup yet/); await setup(p); const was = await dump(p), pat = await p.evaluate(() => E.pl(A.M, 0, 14).pat); const file = await download(p); await p.waitForTimeout(200); expect(await text(p, '.sfoot')).toMatch(/Backed up today/);
    const q = await h.open(null); await q.go('backup'); await give(q, file); await q.waitForSelector('#modal .mlead'); expect(await text(q, '#modal')).toMatch(/1 company and 1 compliance document[\s\S]*Alpha Works[\s\S]*Will be added/); await Promise.all([q.waitForEvent('load'), q.locator('#modal button[type=submit]').click()]); await q.waitForFunction(() => window.A && A.M);
    expect(JSON.parse(await dump(q))).toEqual(JSON.parse(was)); expect(await q.evaluate(() => [E.pl(A.M, 0, 14).pat, A.co.name, A.M.ext.files.length])).toEqual([pat, 'Alpha Works', 1]); expect([...await p.errors(), ...await q.errors()]).toEqual([]); await p.context().close(); await q.context().close();
  }, 90000);

  it.concurrent('refuses damaged and foreign files; keeps or replaces a company as asked', async () => {
    const p = await h.open(null); await setup(p); const file = await download(p); const before = await dump(p); const lines = zlib.gunzipSync(file).toString().split('\n');
    for (const [b, re] of [[file.subarray(0, file.length - 200), /damaged or incomplete/], [zlib.gzipSync(lines.filter((_, i) => i !== 2).join('\n')), /damaged or incomplete/], [zlib.gzipSync('{"app":"other"}\n'), /not a backup of this app/], [Buffer.from('hello'), /not a backup of this app/]]) { await p.locator('#bkres').evaluate(e => { e.innerHTML = ''; }); await give(p, b); await p.waitForSelector('#bkres .bad'); expect(await text(p, '#bkres')).toMatch(re); } expect(await dump(p)).toBe(before);
    await p.evaluate(async () => { A.co.name = 'Changed here'; await A.dbPut(A.co); }); await give(p, file); await p.waitForSelector('#modal select[data-c]'); await Promise.all([p.waitForEvent('load'), p.locator('#modal button[type=submit]').click()]); await p.waitForFunction(() => window.A && A.M); expect(await p.evaluate(() => A.cos.map(c => c.name))).toEqual(['Changed here']);
    await p.go('backup'); await give(p, file); await p.selectOption('#modal select[data-c]', 'replace'); const [safety] = await Promise.all([p.waitForEvent('download'), p.waitForEvent('load'), p.locator('#modal button[type=submit]').click()]); expect(zlib.gunzipSync(fs.readFileSync(await safety.path())).toString()).toMatch(/Changed here/); await p.waitForFunction(() => window.A && A.M); expect(await p.evaluate(() => A.cos.map(c => c.name))).toEqual(['Alpha Works']); await p.context().close();
  }, 90000);

  it.concurrent('automatic backup: written, read back, old ones trimmed, other files left alone', async () => {
    const p = await h.open(null); await setup(p); await p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Backups', { create: true }); window.showDirectoryPicker = async () => d; for (let i = 1; i <= 31; i++) await d.getFileHandle(`MIS backup 2020-01-${String(i).padStart(2, '0')}.misbackup`, { create: true }); await d.getFileHandle('my own file.xlsx', { create: true }); });
    await p.go('backup'); await p.locator('#bkdir').click(); await p.waitForFunction(() => /Saved and checked/.test(document.querySelector('#toast').textContent)); const r = await p.evaluate(async () => { const d = await window.showDirectoryPicker(); const n = []; for await (const k of d.keys()) n.push(k); n.sort(); const f = await (await d.getFileHandle(n.filter(x => /^MIS/.test(x)).pop())).getFile(); return { n: n.filter(x => /^MIS/.test(x)).length, own: n.includes('my own file.xlsx'), first: n[0], cos: (await BK.read(f)).recs.co.map(c => c.name) }; });
    expect(r).toEqual({ n: 30, own: true, first: 'MIS backup 2020-01-03.misbackup', cos: ['Alpha Works'] });
    /* after a restart it carries on by itself: a change more than an hour after the last backup is saved */
    await p.reload(); await p.waitForFunction(() => window.A && A.M); await p.evaluate(async () => { await BK.ready; localStorage.setItem('cb-backup', JSON.stringify({ at: new Date(Date.now() - 2 * 36e5).toISOString() })); A.co.name = 'Later name'; await A.saveCo(A.co); await BK.auto(); }); expect(await p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Backups'); const n = []; for await (const k of d.keys()) if (/^MIS/.test(k)) n.push(k); return (await BK.read(await (await d.getFileHandle(n.sort().pop())).getFile())).recs.co[0].name; })).toBe('Later name'); expect(await p.errors()).toEqual([]); await p.context().close();
  }, 90000);
});
