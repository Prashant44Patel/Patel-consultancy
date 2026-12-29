/* The tool is called Patel Consultancy on screen. Nothing it produces may carry that name, or the tool's old one:
   not in the text, the file name or the hidden file properties. */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
import { start } from './harness.js';
const NM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../node_modules'); const JSZip = createRequire(import.meta.url)('jszip'); const NAME = /patel|consultancy|colonel/i;
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
const open = async () => { const p = await h.open('fx1'); for (const f of ['exceljs/dist/exceljs.min.js', 'pptxgenjs/dist/pptxgen.bundle.js', 'jszip/dist/jszip.min.js', 'jspdf/dist/jspdf.umd.min.js', 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js']) await p.addScriptTag({ path: path.join(NM, f) }); await p.evaluate(() => { window.__f = []; X.save = async (b, n) => { __f.push({ n, b: [...new Uint8Array(await b.arrayBuffer())] }); return true; }; }); return p; };
/* everything readable in an Excel, PowerPoint or ZIP file, including nested files and properties */
const inside = async buf => { const z = await JSZip.loadAsync(buf); let t = ''; for (const f of Object.values(z.files)) { t += f.name + '\n'; if (f.dir) continue; const b = await f.async('nodebuffer'); t += b[0] === 0x50 && b[1] === 0x4b ? await inside(b) : b.toString('utf8') + '\n'; } return t; };
/* a PDF's text pieces and properties, with compressed parts opened and both text encodings read */
const pdf = buf => { const s = buf.toString('latin1'); let t = s; for (const m of s.matchAll(/stream\r?\n([^]*?)\r?\nendstream/g)) { try { t += zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch (e) { } } return t + t.replace(/\0/g, ''); };

describe('names of people', () => {
  it('stay on screen but are in no export; dates, amounts and remarks stay', async () => {
    const p = await open(); await p.evaluate(async () => { const c = A.cfg(); c.users = [{ id: 'u1', name: 'Zubin Xerxes', role: 'Super Admin' }, { id: 'u2', name: 'Qadir', role: 'Accountant' }]; const mk = A.M.months.at(-1).key, by = 'Zubin Xerxes (Super Admin)', at = '2026-05-04T06:00:00.000Z';
      c.adj = [{ id: 1, mk, h: 'indexp', off: 'cash', amt: 1234, note: 'Remark stays', by, at, updBy: 'Qadir (Accountant)', updAt: at }]; if (!E.HEADS[c.adj[0].h]) c.adj[0].h = Object.keys(E.HEADS).find(h => E.HEADS[h].st === 'pl'); A.log('Stock update', 'April stock', '1', '2', 'Counted'); c.hist.push({ at, kind: 'Person added', target: 'Qadir', from: '', to: 'Accountant', who: by, note: '' }); c.hist.push({ at, kind: 'Stock update', target: 'Old line', from: '', to: '', who: 'Left Longago (Accountant)', note: '' }); c.view = { by: 'month' }; A.rebuild(true);
      await CM.load(); const C = CM.client(A.co.id); C.regs.push({ id: 'gstin:SYN', kind: 'gstin', no: 'SYN', on: {} }); CM.log('Document uploaded', 'c.pdf', '', '', '', A.co.id); CM.G.hist.push({ at, kind: 'Assignment changed', target: A.co.name + ' · GST', from: 'Unassigned', to: 'Qadir', who: by, note: '', client: A.co.id }); });
    await p.go('adjust/audit'); expect(await p.locator('#view').innerText()).toMatch(/Zubin Xerxes/); const PN = /zubin|xerxes|qadir|longago/i;
    for (const r of ['adjust/audit', 'adjust/entries', 'adjust/stock', 'comp/calendar', 'comp/setup/audit', 'comp/reports', 'pl']) { await p.go(r); for (const k of ['xlsx', 'pdf', 'pptx']) await p.evaluate(x => X.page(x), k); }
    await p.go('adjust/audit'); await p.locator('#aux').click(); await p.waitForTimeout(500); await p.go('comp/reports/register'); for (const b of ['#rxl', '#rpdf']) if (await p.locator(b).count()) { await p.locator(b).click(); await p.waitForTimeout(500); }
    await p.evaluate(() => U.excel([{ name: 'R', aoa: [['Sales by month', 'Entered by', 'Verified by', 'By', 'Amount'], ['Row', 'Zubin Xerxes (Super Admin)', 'Qadir (Accountant)', 'Qadir (Accountant) · 4 May', 77], ['Row 2', '', '', '', 78]] }], 'Reg')); const out = await p.evaluate(() => __f); expect(out.length).toBeGreaterThan(18); let all = '';
    for (const f of out) { const b = Buffer.from(f.b), t = f.n + (b[0] === 0x50 ? await inside(b) : pdf(b)); const hit = t.match(/.{0,60}(zubin|xerxes|qadir|longago).{0,30}/i); expect(hit && hit[0], f.n).toBe(null); all += t; }
    for (const keep of ['Sales by month', 'Remark stays', 'April stock', 'Old line', 'Person added', 'Counted', '4 May', '>Verified<', '>Yes<']) expect(all, keep).toContain(keep); expect(all).not.toMatch(/>(Who|Entered by|Verified by)</);
    const n = out.length; await p.go('settings/users'); await p.evaluate(() => X.page('xlsx')); expect(await p.evaluate(() => __f.length)).toBe(n); expect(await p.evaluate(() => A.cfg().hist.some(x => /Zubin/.test(x.who)))).toBe(true); expect(await p.errors()).toEqual([]); await p.context().close();
  }, 90000);
});

describe('name of the tool', () => {
  it('is Patel Consultancy on screen', async () => { const p = await h.open('fx1'); expect(await p.locator('.brand').innerText()).toMatch(/Patel Consultancy/); expect(await p.title()).toMatch(/Patel Consultancy/); expect(await p.evaluate(() => document.querySelector('.wmk').scrollWidth <= document.querySelector('.wmk').clientWidth + 1 && document.querySelector('.wmk').getBoundingClientRect().right < document.querySelector('.side').getBoundingClientRect().right)).toBe(true); for (const s of ['', 'p3/']) expect(fs.readFileSync(path.resolve(NM, s ? '../project3-shell/index.html' : '../books-app/index.html'), 'utf8')).not.toMatch(/colonel/i); await p.context().close(); });

  it('is on no report page, and printing uses the company and report name', async () => {
    const p = await h.open('fx1'); for (const r of ['', 'pl', 'bs', 'cfs', 'mis', 'bmis', 'bmis/channels', 'bmis/config', 'ue', 'sales', 'ar', 'ar/ageing', 'ap', 'ap/ageing', 'sku', 'adjust/stock', 'adjust/entries', 'adjust/audit', 'comp', 'comp/tracker', 'comp/reports', 'comp/setup', 'company/sources', 'settings/data', 'ai', 'backup']) { await p.go(r); expect(await p.locator('#view').evaluate(e => e.outerHTML), r).not.toMatch(NAME); }
    await p.go('pl'); const [co, during, side, after] = await p.evaluate(() => { dispatchEvent(new Event('beforeprint')); const d = document.title; dispatchEvent(new Event('afterprint')); return [A.co.name, d, 0, document.title]; }); expect(during).toBe(`${co} - Profit & Loss`); expect(after).toMatch(/Patel Consultancy/); await p.emulateMedia({ media: 'print' }); expect(await p.locator('.side').isVisible()).toBe(false); expect(await p.locator('header.top').isVisible()).toBe(false); await p.context().close();
  });

  it.concurrent.each(['xlsx', 'pptx', 'pdf'])('is nowhere inside exported %s files', async kind => {
    const p = await open(); const co = await p.evaluate(() => A.co.name); for (const r of ['', 'pl', 'bs', 'mis', 'bmis', 'sales', 'ar/ageing', 'comp', 'comp/setup']) { await p.go(r); await p.evaluate(k => X.page(k), kind); }
    const fs1 = await p.evaluate(() => __f); expect(fs1.length).toBeGreaterThanOrEqual(8); for (const f of fs1) { expect(f.n).not.toMatch(NAME); const b = Buffer.from(f.b); const t = kind === 'pdf' ? pdf(b) : await inside(b); expect(t.length).toBeGreaterThan(1000); const hit = t.match(/.{0,40}(patel|consultancy|colonel).{0,40}/i); expect(hit && hit[0], f.n).toBe(null); }
    const first = Buffer.from(fs1.find(f => /Profit/.test(f.n)).b); expect(kind === 'pdf' ? pdf(first) : await inside(first)).toContain(co.split(' ')[0]); expect(await p.errors()).toEqual([]); await p.context().close();
  }, 90000);

  it('is not in the other downloads: tables, reference format, compliance report and backup', async () => {
    const p = await open(); await p.evaluate(async () => { await U.excel([{ name: 'T', aoa: [['a', 'b'], ['x', 1]] }], 'Table'); await CM.load(); __f.push({ n: 'c.zip', b: [...new Uint8Array(await (await CM.backup()).arrayBuffer())] }); }); await p.go('company/sources'); await p.locator('#sxl').click(); await p.waitForFunction(() => __f.length >= 3); await p.go('comp/reports'); for (const b of ['#rxl', '#rpdf']) if (await p.locator(b).count()) { await p.locator(b).click(); await p.waitForTimeout(600); }
    for (const f of await p.evaluate(() => __f)) { const b = Buffer.from(f.b); expect(f.n + (b[0] === 0x50 ? await inside(b) : pdf(b))).not.toMatch(NAME); } await p.context().close();
  });
});
