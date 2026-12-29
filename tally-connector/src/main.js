/* Colonel Books Connector: reads Tally on this PC (or the LAN) and feeds Colonel Books.
   - Local web UI at http://127.0.0.1:7350 (settings, companies, sync status, log)
   - Serves Colonel Books itself at /books/, which loads the synced companies live
   - Also writes <Company>.colonel-books.json to a folder, for importing into the
     claude.ai copy of Colonel Books (Settings › Data › Import a connector file)
   Usage:  connector [app] [--no-open] [--dump]     run the app (default)
           connector test                         check Tally and list open companies
           connector sync ["Company"]             one sync now, then exit */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { exec } = require('child_process');
const { Tally, TallyError } = require('./tally');
const { sync, rangeFor, fyStartOf, today } = require('./build');

const VERSION = '1.0.0';
const APP = 'ColonelBooksConnector';
const HOME = process.env.CBC_HOME || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), APP);
const DATA = path.join(HOME, 'data'), LOGS = path.join(HOME, 'logs'), RAW = path.join(HOME, 'raw');
[HOME, DATA, LOGS].forEach(d => fs.mkdirSync(d, { recursive: true }));
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const cmd = (args.find(a => !a.startsWith('--')) || 'app').toLowerCase();

/* ---------- resources: embedded when packaged as one exe, else from disk ---------- */
let sea = null; try { sea = require('node:sea'); if (!sea.isSea()) sea = null; } catch (e) { sea = null; }
const ROOT = path.resolve(__dirname, '..');
const BOOKS_DIRS = [path.join(path.dirname(process.execPath), 'books'), path.join(ROOT, 'books'), path.join(ROOT, '..', 'books-app')];
const asset = (key) => {
  if (sea) { try { return Buffer.from(sea.getAsset(key)); } catch (e) { return null; } }
  const p = key.startsWith('books/') ? BOOKS_DIRS.map(d => path.join(d, key.slice(6))).find(f => fs.existsSync(f)) : path.join(ROOT, 'src', key);
  try { return p ? fs.readFileSync(p) : null; } catch (e) { return null; }
};

/* ---------- config + state ---------- */
const CFG_FILE = path.join(HOME, 'config.json'), STATE_FILE = path.join(HOME, 'state.json');
const DEFAULTS = { host: 'localhost', port: 9000, interval: 15, uiPort: 7350, timeoutSec: 600, exportDir: path.join(os.homedir(), 'Documents', 'Colonel Books'), autostart: false, companies: {} };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const writeJSON = (f, v) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); };
const cfg = Object.assign({}, DEFAULTS, readJSON(CFG_FILE, {}));
const state = readJSON(STATE_FILE, { companies: {} });
const saveCfg = () => writeJSON(CFG_FILE, cfg);
const saveState = () => writeJSON(STATE_FILE, state);
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'company';
const safeFile = s => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Company';

/* ---------- log ---------- */
const logBuf = [];
const log = (msg, lvl = 'info') => {
  const at = new Date(); const line = { at: at.toISOString(), lvl, msg: String(msg) };
  logBuf.push(line); if (logBuf.length > 400) logBuf.shift();
  const s = `${at.toLocaleString('en-IN')} ${lvl.toUpperCase().padEnd(5)} ${msg}`;
  if (cmd !== 'app' || flag('--foreground') || !sea) console.log(s);
  try { fs.appendFileSync(path.join(LOGS, at.toISOString().slice(0, 10) + '.log'), s + os.EOL); } catch (e) { }
};

const dumper = () => flag('--dump') ? (label, s) => { fs.mkdirSync(RAW, { recursive: true }); fs.writeFileSync(path.join(RAW, `${Date.now()}-${slug(label)}.xml`), s); } : null;
const tally = () => new Tally({ host: cfg.host, port: cfg.port, timeoutMs: cfg.timeoutSec * 1000, log, raw: dumper() });

/* ---------- Tally status ---------- */
const live = { tally: { ok: false, err: 'Not checked yet', companies: [], at: null }, busy: null, progress: null, next: null };
async function checkTally(probe = false) {
  const tryPort = async (port) => { const t = new Tally({ host: cfg.host, port, timeoutMs: 15000 }); return t.companies(); };
  try {
    let cos;
    try { cos = await tryPort(cfg.port); }
    catch (e) {
      if (!probe || !(e instanceof TallyError) || e.kind !== 'offline') throw e;
      let found = null;
      for (const p of [9000, 9002, 9999].filter(p => p !== +cfg.port)) { try { cos = await tryPort(p); found = p; break; } catch (x) { } }
      if (!found) throw e;
      log(`Tally found on port ${found} (was set to ${cfg.port}); settings updated.`); cfg.port = found; saveCfg();
    }
    live.tally = { ok: true, err: null, companies: cos, at: new Date().toISOString() };
    cos.forEach(c => { if (!cfg.companies[c.name]) { cfg.companies[c.name] = { on: true, from: fyStartOf(today()) }; saveCfg(); log(`New company in Tally: ${c.name} (sync switched on, from ${cfg.companies[c.name].from}).`); } });
    if (!cos.length) live.tally.err = 'Tally is running but no company is open. Open the company in Tally: it only shares companies that are loaded.';
  } catch (e) {
    live.tally = { ok: false, err: e.message, companies: [], at: new Date().toISOString() };
  }
  return live.tally;
}

/* ---------- sync ---------- */
const dsFile = name => path.join(DATA, slug(name) + '.json');
async function syncCompany(co, force) {
  const conf = cfg.companies[co.name] || { on: true, from: fyStartOf(today()) };
  const st = state.companies[co.name] = state.companies[co.name] || {};
  const range = rangeFor(co, { from: conf.from });
  const same = st.altVch === co.altVch && st.altMst === co.altMst && st.from === range.from && st.lastMonth === range.months[range.months.length - 1].key && st.day === today() && fs.existsSync(dsFile(co.name));
  if (same && !force && st.status === 'ok') { st.checkedAt = new Date().toISOString(); saveState(); return { skipped: true }; }
  live.busy = co.name; live.progress = { done: 0, total: 1, msg: 'Starting' };
  log(`Sync started: ${co.name} (${range.from} to ${range.to})`);
  try {
    const { ds, meta } = await sync(tally(), co, { from: conf.from, onStep: p => { live.progress = p; } });
    const json = JSON.stringify(ds);
    fs.writeFileSync(dsFile(co.name) + '.tmp', json); fs.renameSync(dsFile(co.name) + '.tmp', dsFile(co.name));
    let exported = null;
    try { fs.mkdirSync(cfg.exportDir, { recursive: true }); exported = path.join(cfg.exportDir, safeFile(co.name) + '.colonel-books.json'); fs.writeFileSync(exported + '.tmp', json); fs.renameSync(exported + '.tmp', exported); }
    catch (e) { log(`Could not write the export file to ${cfg.exportDir}: ${e.message}`, 'warn'); exported = null; }
    Object.assign(st, { status: 'ok', error: null, syncedAt: meta.syncedAt, checkedAt: meta.syncedAt, altVch: co.altVch, altMst: co.altMst, from: range.from, lastMonth: range.months[range.months.length - 1].key, day: today(), meta, exported, size: json.length });
    (st.history = st.history || []).push({ at: meta.syncedAt, ok: true, vouchers: meta.vouchers, ms: meta.ms }); st.history = st.history.slice(-30);
    log(`Sync done: ${co.name}: ${meta.vouchers} vouchers, ${meta.ledgers} ledgers, ${meta.months} months in ${(meta.ms / 1000).toFixed(1)} s${meta.warnings.length ? ` · ${meta.warnings.length} note(s)` : ''}`);
    meta.warnings.forEach(w => log(`${co.name}: ${w}`, 'warn'));
    return { ok: true, meta };
  } catch (e) {
    Object.assign(st, { status: 'error', error: e.message, checkedAt: new Date().toISOString() });
    (st.history = st.history || []).push({ at: new Date().toISOString(), ok: false, error: e.message }); st.history = st.history.slice(-30);
    log(`Sync failed: ${co.name}: ${e.message}`, 'error');
    return { ok: false, error: e.message };
  } finally { live.busy = null; live.progress = null; saveState(); }
}

let running = null;
async function syncAll({ force = false, only = null } = {}) {
  if (running) return running;
  running = (async () => {
    const t = await checkTally(true);
    if (!t.ok) { log(t.err, 'warn'); return; }
    for (const co of t.companies) {
      if (only && co.name !== only) continue;
      if (!only && cfg.companies[co.name] && cfg.companies[co.name].on === false) continue;
      await syncCompany(co, force || !!only);
    }
  })().finally(() => { running = null; });
  return running;
}

let timer = null;
const schedule = () => {
  clearTimeout(timer); const ms = Math.max(1, +cfg.interval || 15) * 60000;
  live.next = new Date(Date.now() + ms).toISOString();
  timer = setTimeout(async () => { await syncAll().catch(e => log(e.message, 'error')); schedule(); }, ms);
};

/* ---------- start with Windows ---------- */
const STARTUP = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Colonel Books Connector.vbs');
const setAutostart = (on) => {
  if (process.platform !== 'win32') return false;
  try {
    if (!on) { if (fs.existsSync(STARTUP)) fs.unlinkSync(STARTUP); return true; }
    const exe = sea ? `""${process.execPath}"" app --no-open` : `""${process.execPath}"" ""${path.join(ROOT, 'src', 'main.js')}"" app --no-open`;
    fs.writeFileSync(STARTUP, `CreateObject("WScript.Shell").Run "${exe}", 0, False\r\n`); return true;
  } catch (e) { log(`Could not change start-with-Windows: ${e.message}`, 'warn'); return false; }
};

/* ---------- HTTP ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const send = (req, res, code, body, type = 'application/json; charset=utf-8') => {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const h = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  if (buf.length > 2048 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { buf = zlib.gzipSync(buf); h['Content-Encoding'] = 'gzip'; }
  res.writeHead(code, h); res.end(buf);
};
const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { no(e); } }); });

const publicStatus = () => ({
  version: VERSION, home: HOME,
  cfg: { host: cfg.host, port: cfg.port, interval: cfg.interval, timeoutSec: cfg.timeoutSec, exportDir: cfg.exportDir, autostart: fs.existsSync(STARTUP), uiPort: cfg.uiPort },
  tally: live.tally, busy: live.busy, progress: live.progress, next: live.next, running: !!running,
  companies: Object.keys(Object.assign({}, cfg.companies, ...live.tally.companies.map(c => ({ [c.name]: 1 })))).map(name => {
    const c = cfg.companies[name] || { on: true, from: fyStartOf(today()) }; const s = state.companies[name] || {}; const t = live.tally.companies.find(x => x.name === name);
    return { name, on: c.on !== false, from: c.from, open: !!t, fyFrom: t ? t.fyFrom : null, booksFrom: t ? t.booksFrom : null, status: s.status || null, error: s.error || null, syncedAt: s.syncedAt || null, checkedAt: s.checkedAt || null, meta: s.meta || null, exported: s.exported || null, size: s.size || 0, history: (s.history || []).slice(-8), id: slug(name), hasData: fs.existsSync(dsFile(name)) };
  }),
  log: logBuf.slice(-120)
});

const handler = async (req, res) => {
  const u = new URL(req.url, 'http://x'); const p = decodeURIComponent(u.pathname);
  /* only this PC: refuse other Host headers (DNS rebinding) and cross-site posts */
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (!['127.0.0.1', 'localhost'].includes(host)) return send(req, res, 403, { error: 'local only' });
  if (req.method === 'POST' && req.headers['x-colonel'] !== '1') return send(req, res, 403, { error: 'missing header' });
  try {
    if (p === '/api/status') return send(req, res, 200, publicStatus());
    if (p === '/api/datasets') return send(req, res, 200, Object.keys(state.companies).filter(n => fs.existsSync(dsFile(n))).map(n => ({ id: slug(n), name: n, syncedAt: state.companies[n].syncedAt, vouchers: state.companies[n].meta ? state.companies[n].meta.vouchers : null })));
    if (p.startsWith('/api/dataset/')) {
      const id = p.slice(13); const n = Object.keys(state.companies).find(x => slug(x) === id);
      if (!n || !fs.existsSync(dsFile(n))) return send(req, res, 404, { error: 'no data for this company yet' });
      return send(req, res, 200, fs.readFileSync(dsFile(n)));
    }
    if (req.method === 'POST' && p === '/api/test') { const t = await checkTally(true); return send(req, res, 200, t); }
    if (req.method === 'POST' && p === '/api/config') {
      const b = await body(req);
      if (b.host != null) cfg.host = String(b.host).trim() || 'localhost';
      if (b.port != null) { const n = parseInt(b.port, 10); if (n > 0 && n < 65536) cfg.port = n; }
      if (b.interval != null) { const n = parseInt(b.interval, 10); if (n >= 1 && n <= 1440) cfg.interval = n; }
      if (b.timeoutSec != null) { const n = parseInt(b.timeoutSec, 10); if (n >= 30 && n <= 7200) cfg.timeoutSec = n; }
      if (b.exportDir != null && String(b.exportDir).trim()) cfg.exportDir = String(b.exportDir).trim();
      if (b.autostart != null) setAutostart(!!b.autostart);
      saveCfg(); schedule(); log('Settings saved.');
      return send(req, res, 200, publicStatus());
    }
    if (req.method === 'POST' && p === '/api/company') {
      const b = await body(req); if (!b.name) return send(req, res, 400, { error: 'name' });
      const c = cfg.companies[b.name] = cfg.companies[b.name] || { on: true, from: fyStartOf(today()) };
      if (b.on != null) c.on = !!b.on;
      if (b.from && /^\d{4}-04-01$/.test(b.from)) c.from = b.from;
      saveCfg(); log(`${b.name}: sync ${c.on ? 'on' : 'off'}, from ${c.from}.`);
      return send(req, res, 200, publicStatus());
    }
    if (req.method === 'POST' && p === '/api/sync') {
      const b = await body(req); if (running) return send(req, res, 409, { error: 'A sync is already running.' });
      syncAll({ force: true, only: b.name || null }).catch(e => log(e.message, 'error'));
      return send(req, res, 202, { started: true });
    }
    if (req.method === 'POST' && p === '/api/open-folder') {
      fs.mkdirSync(cfg.exportDir, { recursive: true });
      if (process.platform === 'win32') exec(`explorer "${cfg.exportDir.replace(/"/g, '')}"`);
      return send(req, res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/quit') { send(req, res, 200, { ok: true }); log('Connector stopped from the window.'); setTimeout(() => process.exit(0), 200); return; }
    /* static */
    if (p === '/' || p === '/index.html') { const b = res_ui(); return b ? send(req, res, 200, b, TYPES['.html']) : send(req, res, 500, 'UI missing', 'text/plain'); }
    if (p === '/books') { res.writeHead(302, { Location: '/books/' }); return res.end(); }
    if (p.startsWith('/books/')) {
      const f = p === '/books/' ? 'index.html' : p.slice(7);
      if (f.includes('..') || !/^[\w.\-/]+$/.test(f)) return send(req, res, 400, 'bad path', 'text/plain');
      const b = asset('books/' + f); if (!b) return send(req, res, 404, 'not found', 'text/plain');
      return send(req, res, 200, b, TYPES[path.extname(f)] || 'application/octet-stream');
    }
    return send(req, res, 404, { error: 'not found' });
  } catch (e) { log(`Request ${p} failed: ${e.message}`, 'error'); return send(req, res, 500, { error: e.message }); }
};
const res_ui = () => asset('ui/index.html');

const openBrowser = url => { if (process.platform === 'win32') exec(`start "" "${url}"`); else if (process.platform === 'darwin') exec(`open "${url}"`); else exec(`xdg-open "${url}"`); };

/* ---------- commands ---------- */
async function main() {
  if (cmd === 'test') {
    const t = await checkTally(true);
    if (!t.ok) { console.log('Tally: NOT connected\n  ' + t.err); process.exit(2); }
    console.log(`Tally: connected at ${cfg.host}:${cfg.port}`);
    t.companies.forEach(c => console.log(`  ${c.name}  (FY from ${c.fyFrom}, books from ${c.booksFrom}, vouchers alter id ${c.altVch})`));
    if (!t.companies.length) console.log('  ' + t.err);
    return;
  }
  if (cmd === 'sync') {
    const name = args.filter(a => !a.startsWith('--'))[1] || null;
    await syncAll({ force: true, only: name });
    const bad = Object.values(state.companies).some(s => s.status === 'error');
    process.exit(live.tally.ok && !bad ? 0 : 1);
  }
  /* app */
  const url = `http://127.0.0.1:${cfg.uiPort}/`;
  const srv = http.createServer(handler);
  srv.on('error', e => {
    if (e.code === 'EADDRINUSE') { console.log(`Connector is already running: opening ${url}`); if (!flag('--no-open')) openBrowser(url); setTimeout(() => process.exit(0), 300); }
    else { console.error(e); process.exit(1); }
  });
  srv.listen(cfg.uiPort, '127.0.0.1', async () => {
    log(`Colonel Books Connector ${VERSION} running at ${url} (settings in ${HOME})`);
    if (!flag('--no-open')) openBrowser(url);
    schedule();
    await syncAll().catch(e => log(e.message, 'error'));
  });
}
main().catch(e => { log(e.stack || e.message, 'error'); process.exit(1); });
