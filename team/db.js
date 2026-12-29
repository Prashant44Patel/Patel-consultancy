/* The shared database: one file (mis.db). A company is stored as separate values (its books, each setting, each
   compliance entry), and every value has a revision. A save names the revision it was based on; if someone else
   changed that value since, the save is refused, so nobody's work is overwritten unseen. */
'use strict';
const { DatabaseSync } = require('node:sqlite'); const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROLES = ['Super Admin', 'Finance Manager', 'Accountant', 'Management Viewer'];
const HIST = { 'co/cfg.hist': 5000, 'cmp/hist': 20000 };
class Refuse extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const pack = v => zlib.gzipSync(JSON.stringify(v), { level: 4 }), unpackS = b => zlib.gunzipSync(b).toString('utf8'), unpack = b => JSON.parse(unpackS(b));
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE COLLATE NOCASE, owner INT DEFAULT 0, pw TEXT, must INT DEFAULT 0, mustby INT DEFAULT 0, totp TEXT, totpon INT DEFAULT 0, step INT DEFAULT 0, codes TEXT DEFAULT '[]', off INT DEFAULT 0, fails INT DEFAULT 0, locked INT DEFAULT 0, at TEXT);
CREATE TABLE IF NOT EXISTS access(uid TEXT, co TEXT, role INT, PRIMARY KEY(uid, co));
CREATE TABLE IF NOT EXISTS sess(h TEXT PRIMARY KEY, uid TEXT, at INT, last INT, code INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS vals(s TEXT, id TEXT, k TEXT, co TEXT, rev INT, uid TEXT, by TEXT, at TEXT, info TEXT, gz BLOB, PRIMARY KEY(s, id, k));
CREATE INDEX IF NOT EXISTS vals_rev ON vals(rev);
CREATE TABLE IF NOT EXISTS gone(rev INTEGER PRIMARY KEY, s TEXT, id TEXT, k TEXT, co TEXT, uid TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS blobs(s TEXT, id TEXT, co TEXT, uid TEXT, name TEXT, type TEXT, data BLOB, PRIMARY KEY(s, id));
CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, uid TEXT, name TEXT, act TEXT, target TEXT, detail TEXT);`;

const open = (dir, now = Date.now) => {
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, 'mis.db'); let d;
  const start = () => { d = new DatabaseSync(file); d.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;'); d.exec(SCHEMA); const v = D.meta('version'); if (v && v !== '1') throw new Error('This data was made by a newer version of the app.'); if (!v) D.meta('version', '1'); };
  const all = (q, ...a) => d.prepare(q).all(...a), get = (q, ...a) => d.prepare(q).get(...a), run = (q, ...a) => d.prepare(q).run(...a);
  const tx = f => { d.exec('BEGIN IMMEDIATE'); try { const r = f(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } };
  const iso = () => new Date(now()).toISOString();
  const D = { all, get, run, tx, iso, dir, close: () => d.close(),
    meta: (k, v) => { if (v === undefined) { const r = get('SELECT v FROM meta WHERE k=?', k); return r && r.v; } run('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v)); },
    log: (u, act, target = '', detail = '') => { run('INSERT INTO audit(at,uid,name,act,target,detail) VALUES(?,?,?,?,?,?)', iso(), u ? u.id : '', u ? u.name : '', act, String(target).slice(0, 300), String(detail).slice(0, 1000)); } };
  const next = () => { const n = +(D.meta('rev') || 0) + 1; D.meta('rev', n); return n; };
  D.rev = () => +(D.meta('rev') || 0);

  /* ---------- who may see and change what ---------- */
  /* 0 Super Admin … 3 Management Viewer, 9 none. The owner is Super Admin everywhere */
  D.role = (u, co) => { if (u.owner) return 0; if (!co) return 9; const r = get('SELECT role FROM access WHERE uid=? AND co=?', u.id, co); return r ? r.role : 9; };
  D.canWork = u => u.owner || !!get('SELECT 1 FROM access WHERE uid=? AND role<=2', u.id);
  const exists = id => !!get("SELECT 1 FROM vals WHERE s='co' AND id=? LIMIT 1", id);
  const sees = (u, v) => u.owner || (v.id === '__global' && v.s === 'cmp') || (v.co ? D.role(u, v.co) <= 3 : v.uid === u.id);
  /* a value as this person may see it: the shared compliance history only shows their companies and their own actions */
  const text = (u, v) => { if (u.owner || v.s !== 'cmp' || v.id !== '__global' || v.k !== 'hist') return unpackS(v.gz); const mine = new Map(); return JSON.stringify(unpack(v.gz).filter(h => { if (!h.client) return h.uid === u.id; if (!mine.has(h.client)) mine.set(h.client, D.role(u, h.client) <= 3); return mine.get(h.client); })); };
  /* JSON text of values, without the Tally books (large; asked for when a company is opened) */
  const out = (u, rows) => '[' + rows.filter(v => sees(u, v)).map(v => `{"s":${JSON.stringify(v.s)},"id":${JSON.stringify(v.id)},"k":${JSON.stringify(v.k)},"rev":${v.rev},"by":${JSON.stringify(v.by)},${v.info ? `"info":${v.info}` : `"v":${text(u, v)}`}}`).join(',') + ']';
  D.everything = u => out(u, all('SELECT * FROM vals ORDER BY s, id'));
  D.some = (u, want) => out(u, want.slice(0, 2000).map(w => get('SELECT * FROM vals WHERE s=? AND id=? AND k=?', String(w.s), String(w.id), String(w.k))).filter(Boolean));
  D.books = (u, id) => { if (D.role(u, id) > 3) return null; const v = get("SELECT rev,gz FROM vals WHERE s='co' AND id=? AND k='ds'", id); return v; };
  D.changes = (u, since) => ({ list: all('SELECT s,id,k,co,rev,uid,by FROM vals WHERE rev>? ORDER BY rev', since).filter(v => sees(u, v)).map(({ s, id, k, rev, by }) => ({ s, id, k, rev, by })), gone: all('SELECT * FROM gone WHERE rev>? ORDER BY rev', since).filter(v => sees(u, v)).map(({ s, id, k, by }) => ({ s, id, k, by })) });
  D.people = u => { const p = {}; const us = all('SELECT id,name,owner FROM users WHERE off=0 ORDER BY owner DESC,name'), ac = all('SELECT * FROM access'); for (const { id } of all("SELECT DISTINCT id FROM vals WHERE s='co'")) if (D.role(u, id) <= 3) p[id] = us.map(x => { const a = ac.find(z => z.uid === x.id && z.co === id); return x.owner ? { id: x.id, name: x.name, role: ROLES[0] } : a && { id: x.id, name: x.name, role: ROLES[a.role] }; }).filter(Boolean); return p; };

  const empty = v => v == null || (typeof v === 'object' && !Object.keys(v).length);
  /* rules the server enforces for one value; `was` is what is stored now */
  const guard = (u, r, op, was) => {
    const no = m => { throw new Refuse(403, m); }; if (r > 2) no('Your role can look at this company but not change it.');
    if (op.s === 'co' && op.k === 'cfg.adj' && r > 1) { const ids = new Set((op.v || []).map(x => x && x.id)); if ((was || []).some(x => !ids.has(x.id))) no('Only a Super Admin or Finance Manager can delete adjustments.'); }
    if (op.s === 'cmp' && ['regs', 'assign'].includes(op.k) && r > 0 && !(empty(was) && empty(op.v))) no('Only a Super Admin can change registrations and who looks after them.');
    if (op.s === 'cmp' && op.k.startsWith('recs.')) { const a = was || {}, b = op.v || {}, ch = f => JSON.stringify(a[f] || null) !== JSON.stringify(b[f] || null); if (r > 1 && ((b.ver && ch('ver')) || (b.na && ch('na')))) no('Only a reviewer can verify an entry or mark it not applicable.'); if (r > 0 && ch('due')) no('Only a Super Admin can change due dates.'); }
  };
  const okId = s => typeof s === 'string' && s.length > 0 && s.length <= 200 && !/[\u0000-\u001f]/.test(s);
  /* save several values together: all or nothing. `imp`: the owner is bringing in a backup, so names in its history stay */
  D.save = (u, ops, imp) => tx(() => {
    if (!Array.isArray(ops) || !ops.length || ops.length > 5000) throw new Refuse(400, 'Nothing to save.'); const res = [], touched = new Map(), at = iso(); const born = new Set();
    for (const op of ops) {
      if (!op || !['co', 'cmp', 'docm'].includes(op.s) || !okId(op.id) || !okId(op.k) || /(^|\.)(__proto__|constructor|prototype)(\.|$)/.test(op.k)) throw new Refuse(400, 'This change could not be read.');
      const { s, id, k } = op, G = s === 'cmp' && id === '__global'; if (s === 'co' && (k === 'cfg.users' || k === 'id')) continue;
      const row = get('SELECT * FROM vals WHERE s=? AND id=? AND k=?', s, id, k); const was = row && k !== 'ds' ? unpack(row.gz) : undefined; let co = G ? '' : id;
      if (s === 'docm') { co = op.v && op.v.link && op.v.link.cid || ''; if (k !== 'v' || !op.v || op.v.id !== id) throw new Refuse(400, 'This document could not be read.'); if (row && !sees(u, row)) throw new Refuse(403, 'You have no access to this document.'); if (row && row.co && D.role(u, row.co) > 2) throw new Refuse(403, 'Your role cannot change this document.'); if (co ? D.role(u, co) > 2 : !D.canWork(u)) throw new Refuse(403, 'Your role cannot add or change documents here.'); if (JSON.stringify((was || {}).del || null) !== JSON.stringify(op.v.del || null) && !u.owner && (co ? D.role(u, co) > 1 : !get('SELECT 1 FROM access WHERE uid=? AND role<=1', u.id))) throw new Refuse(403, 'Only a reviewer can remove or restore documents.'); }
      else if (G) { if (k !== 'hist' && !u.owner) throw new Refuse(403, 'Only the owner can change compliance types and due dates: they apply to every company.'); }
      else {
        const r = D.role(u, id); if (!exists(id)) { if (!u.owner) throw new Refuse(403, s === 'co' ? 'Only the owner can add a company.' : 'You have no access to this company.'); if (s === 'co') born.add(id); } else if (r > 3) throw new Refuse(403, 'You have no access to this company.');
        guard(u, r, op, was);
      }
      const h = HIST[s + '/' + k];
      if (h) { /* history is only ever added to, under the name of the person signed in */
        if (!Array.isArray(op.add) || op.add.length > h) throw new Refuse(400, 'This change could not be read.'); const old = was || [], key = x => x.at + '|' + x.kind + '|' + x.target, seen = new Set(imp ? old.map(key) : []);
        const add = op.add.filter(x => x && typeof x === 'object' && !(G && !imp && x.client && D.role(u, x.client) > 3)).map(x => { const e = {}; ['at', 'kind', 'target', 'from', 'to', 'who', 'note', 'client'].forEach(f => { if (x[f] != null) e[f] = String(x[f]).slice(0, 2000); }); if (!imp) { e.at = Math.abs(Date.parse(e.at) - now()) < 864e5 ? e.at : at; e.who = `${u.name} (${ROLES[G ? (x.client ? D.role(u, x.client) : u.owner ? 0 : 3) : D.role(u, id)]})`; if (G && !x.client && !u.owner) e.who = u.name; e.uid = u.id; } return e; }).filter(e => !seen.has(key(e)));
        const list = old.concat(add); if (imp) list.sort((a, b) => a.at < b.at ? -1 : 1); const rev = next(); put(s, id, k, co, rev, u, at, null, list.slice(-h)); res.push({ s, id, k, rev, prev: row ? row.rev : 0, add }); if (!G) touched.set(s + ' ' + id, [...(touched.get(s + ' ' + id) || []), 'history']); continue;
      }
      if ((row ? row.rev : 0) !== (op.base || 0)) throw new Refuse(409, `${row ? row.by : 'Someone'} changed this just before you.`, { id, by: row ? row.by : '' });
      const rev = next();
      if (op.del) { run('DELETE FROM vals WHERE s=? AND id=? AND k=?', s, id, k); run('INSERT INTO gone VALUES(?,?,?,?,?,?,?)', rev, s, id, k, co, u.id, u.name); }
      else { if (op.v === undefined) throw new Refuse(400, 'This change could not be read.'); let info = null; if (k === 'ds') { const v = op.v; if (!v || !Array.isArray(v.months) || !v.months.length || !Array.isArray(v.vouchers)) throw new Refuse(400, 'These books could not be read.'); info = JSON.stringify({ months: [v.months[0], v.months[v.months.length - 1]], vouchers: v.vouchers.length }); } put(s, id, k, co, rev, u, at, info, op.v, row); }
      res.push({ s, id, k, rev }); touched.set(s + ' ' + id, [...(touched.get(s + ' ' + id) || []), k]);
    }
    for (const id of born) if (!get("SELECT 1 FROM vals WHERE s='co' AND id=? AND k='name'", id)) throw new Refuse(400, 'Give the company a name.');
    for (const [t, ks] of touched) D.log(u, imp ? 'Brought in' : 'Saved', t, ks.slice(0, 40).join(', ')); return res;
  });
  const put = (s, id, k, co, rev, u, at, info, v, row) => run('INSERT INTO vals VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(s,id,k) DO UPDATE SET co=excluded.co, rev=excluded.rev, by=excluded.by, at=excluded.at, info=excluded.info, gz=excluded.gz', s, id, k, co, rev, row ? row.uid : u.id, u.name, at, info, pack(v));
  D.removeCo = (u, id) => tx(() => { if (D.role(u, id) !== 0 || !exists(id)) throw new Refuse(403, 'Only a Super Admin of this company can remove it.'); run("DELETE FROM vals WHERE s='co' AND id=?", id); run("DELETE FROM blobs WHERE s='files' AND co=?", id); run('INSERT INTO gone VALUES(?,?,?,?,?,?,?)', next(), 'co', id, '', id, u.id, u.name); D.log(u, 'Company removed', id); run('DELETE FROM access WHERE co=?', id); });

  /* ---------- files: reference MIS files and compliance documents ---------- */
  const blobCo = (s, id, b) => { if (s === 'files') return b; const m = get("SELECT co,uid FROM vals WHERE s='docm' AND id=?", id); return m || b; };
  D.blob = (u, s, id) => { const b = get('SELECT * FROM blobs WHERE s=? AND id=?', s, id); return b && sees(u, { ...blobCo(s, id, b), s: '' }) ? b : null; };
  D.putBlob = (u, s, id, co, name, type, data) => tx(() => { if (!okId(id)) throw new Refuse(400, 'This file could not be read.'); if (s === 'files' ? D.role(u, co) > 2 : !D.canWork(u)) throw new Refuse(403, 'Your role cannot add files here.'); if (get('SELECT 1 FROM blobs WHERE s=? AND id=?', s, id)) throw new Refuse(409, 'This file is already here.'); run('INSERT INTO blobs VALUES(?,?,?,?,?,?,?)', s, id, s === 'files' ? co : '', u.id, name.slice(0, 300), type.slice(0, 100), data); D.log(u, 'File added', name, co); });
  D.delBlob = (u, s, id) => tx(() => { const b = get('SELECT s,id,co,uid,name FROM blobs WHERE s=? AND id=?', s, id); if (!b) return; const w = blobCo(s, id, b); if (s === 'files' ? D.role(u, b.co) > 2 : D.role(u, w.co) > 0) throw new Refuse(403, 'Your role cannot delete this file.'); run('DELETE FROM blobs WHERE s=? AND id=?', s, id); D.log(u, 'File deleted', b.name, b.co); });
  D.delDoc = (u, id) => tx(() => { const m = get("SELECT * FROM vals WHERE s='docm' AND id=?", id); if (!m) return; if (D.role(u, m.co) > 0) throw new Refuse(403, 'Only a Super Admin can delete a document permanently.'); run("DELETE FROM vals WHERE s='docm' AND id=?", id); run("DELETE FROM blobs WHERE s='docb' AND id=?", id); run('INSERT INTO gone VALUES(?,?,?,?,?,?,?)', next(), 'docm', id, 'v', m.co, m.uid, u.name); D.log(u, 'Document deleted', id, m.co); });

  /* ---------- backups: a complete, checked copy of the database file ---------- */
  const NAME = /^MIS team backup \d{4}-\d\d-\d\d\.misteam$/, KEEP = 30; const day = () => { const t = new Date(now()), p = n => String(n).padStart(2, '0'); return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`; };
  D.day = day;
  const verify = f => { const x = new DatabaseSync(f, { readOnly: true }); try { if (x.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('it is damaged'); if (x.prepare("SELECT v FROM meta WHERE k='version'").get().v !== '1') throw new Error('it was made by a newer version'); if (!x.prepare('SELECT 1 FROM users WHERE owner=1').get()) throw new Error('it has no owner'); return x.prepare('SELECT count(*) n FROM vals').get().n; } finally { x.close(); } };
  const trim = f => { fs.readdirSync(f).filter(n => NAME.test(n)).sort().slice(0, -KEEP).forEach(n => fs.unlinkSync(path.join(f, n))); };
  D.backup = () => {
    const own = path.join(dir, 'backups'), name = `MIS team backup ${day()}.misteam`, tmp = path.join(own, 'working.tmp'), to = D.meta('copyto'); const r = { at: iso(), name, ok: false, copied: false, msg: '' };
    try { fs.mkdirSync(own, { recursive: true }); fs.rmSync(tmp, { force: true }); d.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); verify(tmp); fs.renameSync(tmp, path.join(own, name)); trim(own); r.ok = true; } catch (e) { r.msg = 'The backup did not work: ' + e.message; }
    if (r.ok && to) try { const t = path.join(to, name + '.part'); fs.copyFileSync(path.join(own, name), t); verify(t); fs.renameSync(t, path.join(to, name)); trim(to); r.copied = true; } catch (e) { r.msg = 'The copy to the second folder did not work: ' + e.message; }
    D.meta('backup', JSON.stringify(r)); return r;
  };
  D.lastBackup = () => { const b = D.meta('backup'); return { ...(b ? JSON.parse(b) : {}), to: D.meta('copyto') || '' }; };
  /* bring back a backup into an empty installation */
  D.restore = f => { try { verify(f); } catch (e) { throw new Refuse(400, 'This backup file cannot be used: ' + e.message + '. Nothing was changed.'); } d.close(); ['-wal', '-shm'].forEach(x => fs.rmSync(file + x, { force: true })); fs.copyFileSync(f, file); start(); run('DELETE FROM sess'); run("DELETE FROM meta WHERE k IN ('copyto','backup')"); D.log(null, 'Backup restored'); };
  start(); return D;
};
module.exports = { open, Refuse, ROLES };
