/* Runs the real, unmodified app files in headless Edge (or Chrome) with a synthetic company loaded.
   Outside requests are blocked: SheetJS comes from node_modules, so the suites need no internet. */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const OUT = path.join(ROOT, 'fixtures/out'); const read = f => fs.readFileSync(path.join(OUT, f), 'utf8');

export const start = async ({ api } = {}) => { /* api: handler for the tool's own local server (live Tally) */
  const base = path.join(ROOT, 'books-app');
  const srv = http.createServer((q, r) => { const rel = decodeURIComponent(q.url.split('?')[0]); if (api && rel === '/api/tally') { api(q, r); return; } const f = rel === '/p3/' ? path.join(ROOT, 'project3-shell/index.html') : path.join(base, rel.replace(/^\/p3/, '').replace(/^\/$/, '/index.html')); if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch({ channel: process.env.MIS_BROWSER || 'msedge', headless: true });
  /* open a page; company: 'fx1' | 'fx2' | null (no company, real storage) */
  const open = async (company = 'fx1', { cfg = {}, shell = false } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }); const page = await ctx.newPage();
    await page.route(u => !u.href.startsWith(url), r => /xlsx\.full\.min\.js/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'node_modules/xlsx/dist/xlsx.full.min.js')) }) : r.abort());
    await page.addInitScript(`window.__err=[];window.addEventListener('error',e=>{if(e.message)__err.push(e.message+' @'+String(e.filename).split('/').pop()+':'+e.lineno)});window.addEventListener('unhandledrejection',e=>__err.push('rejection '+(e.reason&&e.reason.message)));${company ? `window.__BOOT_DS=${read(company + '.ds.json')};` : ''}`);
    await page.goto(url + (shell ? 'p3/' : '')); await page.waitForFunction(() => document.querySelector('#nav a'));
    if (company) await page.evaluate(c => { Object.assign(A.cfg(), c); delete A.cfg().tpl; A.setUser('u1'); A.rebuild(); A.shell(); A.route(); }, { biz: 'consumer', ...JSON.parse(read('cfg.json')), ...cfg });
    page.go = async h => { await page.evaluate(x => { if (location.hash === x) A.route(); else location.hash = x; }, '#/' + h); await page.waitForTimeout(150); };
    page.errors = () => page.evaluate(() => window.__err);
    page.as = id => page.evaluate(u => { A.setUser(u); A.shell(); A.route(); }, id);
    return page;
  };
  return { open, url, close: async () => { await browser.close(); srv.close(); } };
};
/* a ported suite: returns its result lines */
export const legacy = async (page, name) => {
  const src = fs.readFileSync(path.join(ROOT, 'tests/e2e/legacy', name + '.js'), 'utf8'); const global = (src.match(/^window\.(__\w+) =/m) || [])[1];
  if (global) { await page.addScriptTag({ content: src }); return page.evaluate(g => window[g], global); }
  return page.evaluate(async s => { const n = __err.length; await (0, eval)(`(async()=>{const W8=ms=>new Promise(r=>setTimeout(r,ms));${s}\n})()`); return __err.splice(n).flatMap(x => x.split(' || ')); }, src);
};
