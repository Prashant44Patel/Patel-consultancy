/* Several companies, each with its own reference MIS and connected data folder, through the screens and real browser storage.
   The folder is a real directory handle (the browser's private file system); only the operating system's picker is stood in for. */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { start } from './harness.js';
const XLSX = createRequire(import.meta.url)('xlsx'); const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/out');
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
const using = (co, f, o) => async () => { const p = await h.open(co, o); try { await f(p); expect(await p.errors()).toEqual([]); } finally { await p.context().close(); } };
const text = (p, s = '#view') => p.locator(s).innerText();
const file = (name, sheets) => { const b = XLSX.utils.book_new(); Object.entries(sheets).forEach(([n, a]) => XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(a), n)); return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(b, { type: 'buffer', bookType: 'xlsx' }) }; };
const add = async (p, name, biz) => { await p.go('companies/new'); await p.fill('#con', name); await p.selectOption('#cob', biz); await p.locator('#cof button').click(); await p.waitForFunction(n => A.co && A.co.name === n, name); };
const tally = async (p, fx) => { await p.go('settings/data'); await p.locator('#files').setInputFiles(['DayBook', 'TrialBalance', 'LedgerMaster', 'BalanceSheet'].filter(n => fx === 'fx1' || n !== 'BalanceSheet' && n !== 'LedgerMaster').map(n => path.join(OUT, fx, n + '.xlsx'))); await p.waitForFunction(() => A.M, null, { timeout: 20000 }); };
/* month 1 and 2 of the fixture; one line is only in the folder, one is wrong on purpose */
const REF = file('Our MIS 2025-26.xlsx', { MIS: [['Particulars', 'Apr', 'May', 'Remarks'], ['Income'], ['Turnover', 1170000, 1170000], ['People cost', 150000, 150000], ['Growth spend', 200000, 200000], ['Team size', 12, 13], ['Agency retainer', 7000, 9000], ['Mystery adjustment', 111, 222]] });
const FOLDER = { 'Agency Apr-25.csv': 'Particulars,Amount\nAgency retainer,7000\n', 'Agency May-25.csv': 'Particulars,Amount\nAgency retainer,9000\n', 'hr/HR FY 2025-26.csv': 'Head,Apr,May\nTeam size,12,13\n', 'notes.txt': 'x' };
const putFolder = (p, files) => p.evaluate(async files => { const r = await navigator.storage.getDirectory(); const d = await r.getDirectoryHandle('Company data', { create: true }); window.showDirectoryPicker = async () => d; for (const [n, s] of Object.entries(files)) { const ps = n.split('/'); let q = d; for (const x of ps.slice(0, -1)) q = await q.getDirectoryHandle(x, { create: true }); const w = await (await q.getFileHandle(ps.pop(), { create: true })).createWritable(); await w.write(s); await w.close(); } }, files);

describe('companies', () => {
  it.concurrent('two companies set up before their books, kept apart, reloaded and removed', using(null, async p => {
    expect(await text(p)).toMatch(/Add each company you look after/); await add(p, 'Alpha Works', 'manufacturing'); expect(await text(p)).toMatch(/Import the Tally|Choose or drop MIS files/i); await tally(p, 'fx1');
    expect(await p.evaluate(() => [A.co.name, A.M.company, A.cos.length, A.tpls().active.pl])).toEqual(['Alpha Works', 'Alpha Works', 1, 'manufacturing']);
    await add(p, 'Beta Services', 'services'); expect(await p.evaluate(() => [A.M, A.cfg().refs || []])).toEqual([null, []]); for (const r of ['', 'pl', 'company/sources', 'company/folder', 'settings/mapping', 'settings/companies', 'comp']) { await p.go(r); expect(await text(p), r).not.toMatch(/hit an error|undefined/); } await tally(p, 'fx2');
    expect(await p.evaluate(() => [A.co.name, A.M.NM, A.tpls().active.pl])).toEqual(['Beta Services', 6, 'services']); await p.go('bmis'); expect(await text(p)).toMatch(/Cost of delivery/i);
    await p.go('settings/data'); await p.locator('#files').setInputFiles(['DayBook', 'TrialBalance', 'LedgerMaster'].map(n => path.join(OUT, 'fx1', n + '.xlsx'))); await p.waitForFunction(() => A.co.name === 'Alpha Works', null, { timeout: 20000 }); expect(await p.evaluate(() => A.cos.length)).toBe(2);
    await p.reload(); await p.waitForFunction(() => window.A && A.M); expect(await p.evaluate(() => A.cos.map(c => c.name).sort())).toEqual(['Alpha Works', 'Beta Services']);
    await p.go('companies'); await p.locator('[data-del="beta-services"]').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForFunction(() => A.cos.length === 1); expect(await p.evaluate(async () => (await A.dbAll()).map(c => c.name))).toEqual(['Alpha Works']);
  }), 90000);

  it.concurrent('reference MIS and data folder: same lines, sources found, checked, refreshed', using(null, async p => {
    await add(p, 'Gamma Traders', 'trading'); await tally(p, 'fx1'); await putFolder(p, FOLDER); await p.go('company/folder'); await p.locator('#fcon').click(); await p.waitForFunction(() => A.co.ext && A.co.ext.files.length === 4); await p.waitForTimeout(200); expect(await text(p)).toMatch(/Connected/); expect(await text(p)).toMatch(/Not an Excel or CSV file/);
    await p.go('company/reference'); await p.locator('#rfile').setInputFiles(REF); await p.waitForSelector('#rbuild'); expect(await text(p, '#rmsg')).toMatch(/7 lines on sheet MIS/); await p.fill('#rno', 'Turnover is net of returns'); await p.locator('#rno').blur(); await p.locator('#rbuild').click(); await p.waitForSelector('.srct');
    const src = () => p.evaluate(() => [...document.querySelectorAll('.srct [data-s]')].map(i => i.value)); expect(await src()).toEqual(['head: Gross Sales; head: Sales Discounts; head: Sales Returns', 'head: Employee Expenses', 'head: Marketing Expenses', 'file: HR FY 2025-26 › Sheet1 › Team size', 'file: Agency May-25 › Sheet1 › Agency retainer', '']);
    expect(await text(p)).toMatch(/5 of 6 lines match/); expect(await text(p)).toMatch(/1 line needs your answer/);
    /* knowledge in plain words fills an open line; a wrong source is refused with a reason */
    await p.fill('[data-n=mysteryadjustm]', 'This is the Office Rent ledger'); await p.locator('[data-n=mysteryadjustm]').blur(); await p.waitForTimeout(200); expect((await src())[5]).toBe('ledger: Office Rent'); expect(await text(p)).toMatch(/file ₹111, here ₹40,000/);
    await p.fill('[data-s=mysteryadjustm]', 'ledger: No such'); await p.locator('[data-s=mysteryadjustm]').blur(); await p.waitForTimeout(200); expect(await text(p, '#toast')).toMatch(/no ledger/i); expect(await p.evaluate(() => A.tpls().list.find(t => t.ref).lmap)).toEqual({ 'Office Rent': 'mysteryadjustm' });
    /* the report uses the company's format; external figures are tagged and traceable */
    await p.evaluate(() => { A.st.a = 0; A.st.b = 1; }); await p.go('bmis'); expect(await text(p)).toMatch(/Our MIS 2025-26/); expect(await text(p)).toMatch(/Agency retainer\s*external file/); await p.locator('#bmt tr', { hasText: 'Agency retainer' }).locator('.amt, [role=button]').first().click(); await p.waitForTimeout(200); expect(await text(p, '#drill')).toMatch(/Agency Apr-25\.csv/);
    /* a changed file and a new month are picked up; the books do not move */
    const pat = await p.evaluate(() => E.pl(A.M, 0, 14).pat); await putFolder(p, { 'Agency May-25.csv': 'Particulars,Amount\nAgency retainer,9500\n', 'Agency Jun-25.csv': 'Particulars,Amount\nAgency retainer,100\n' }); await p.evaluate(() => P.folderRefresh());
    const T = () => p.evaluate(() => { const t = A.tpls().list.find(x => x.ref); return BM.run(A.M, t, [[1, 1], [2, 2], [0, 2]]).vals.agencyretainer; }); expect(await T()).toEqual([9500, 100, 16600]); expect(await p.evaluate(() => E.pl(A.M, 0, 14).pat)).toBe(pat);
    /* all of it survives a reload, and the folder reconnects by itself */
    await p.reload(); await p.waitForFunction(() => window.A && A.M && A.M.ext); expect(await T()).toEqual([9500, 100, 16600]); expect(await p.evaluate(() => A.cfg().refs[0].know)).toBe('Turnover is net of returns'); await p.evaluate(() => { location.hash = '#/company/folder'; }); await p.waitForTimeout(500); expect(await text(p)).toMatch(/Connected/);
    /* export keeps the order and wording */
    const aoa = await p.evaluate(async () => { let got; const x = U.excel; U.excel = s => { got = s; }; A.st.a = 0; A.st.b = 1; P.refExcel(A.tpls().list.find(t => t.ref), A.cfg().refs[0]); U.excel = x; return got; }); expect(aoa[0].aoa).toEqual([['Particulars', 'Apr 25', 'May 25', 'Total'], ['Income'], ['Turnover', 1170000, 1170000, 2340000], ['People cost', 150000, 150000, 300000], ['Growth spend', 200000, 200000, 400000], ['Team size', 12, 13, 13], ['Agency retainer', 7000, 9500, 16500], ['Mystery adjustment', 40000, 40000, 80000]]);
    await p.locator('#fdis').click(); await p.locator('#modal button[type=submit]').click(); await p.waitForFunction(() => !A.co.ext); expect(await T()).toEqual([null, null, null]);
  }), 90000);

  it.concurrent('a viewer can look but not change, and hostile names stay text', using('fx1', async p => {
    await p.go('company/reference'); await p.locator('#rfile').setInputFiles(file('x.xlsx', { S: [['Particulars', 'Apr-25'], ['<img src=x onerror="window.__xss=1">', 5], ['Rent', 40000]] })); await p.waitForSelector('#rbuild'); await p.locator('#rbuild').click(); await p.waitForSelector('.srct'); await p.go('bmis'); expect(await p.evaluate(() => window.__xss)).toBeUndefined();
    await p.as('u4'); const n = await p.evaluate(() => JSON.stringify(A.cfg().tpl)); await p.go('company/sources'); await p.locator('[data-s]').nth(1).fill('typed in'); await p.locator('[data-s]').nth(1).blur(); await p.waitForTimeout(150); expect(await text(p, '#toast')).toMatch(/role cannot/); expect(await p.evaluate(() => JSON.stringify(A.cfg().tpl))).toBe(n);
  }), 60000);
});
