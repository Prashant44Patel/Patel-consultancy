/* Team version: the same app with sign-in and one shared database, run on the office computer.
   It only listens on this computer (127.0.0.1). People at home reach it through a private network that passes
   requests on to it; it is never opened to the internet directly. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), os = require('os'), C = require('crypto');
const { open, Refuse, ROLES } = require('./db.js'); const AU = require('./auth.js');
const APP = path.join(__dirname, '../books-app'), VENDOR = path.join(__dirname, 'vendor');
const MIN = 6e4, HOUR = 36e5, IDLE = 2 * HOUR, LIFE = 12 * HOUR, TRIES = 5, LOCK = 15 * MIN, TEMP = 7 * 24 * HOUR;
const TYPES = { '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const within = (dir, rel) => { const f = path.join(dir, rel); return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
/* scripts may only come from this server and from the exact library files the app names */
const LIBS = [...new Set(['comp.js', 'export.js'].flatMap(f => fs.readFileSync(path.join(APP, f), 'utf8').match(/https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\/[\w./@-]+\.js/g) || []))].join(' ');
const CSP = `default-src 'none'; script-src 'self' ${LIBS}; worker-src blob: ${LIBS}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' blob: data:; frame-src blob:; object-src blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const HEAD = { 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin' };

const create = ({ dir, now = Date.now, preview = false } = {}) => {
  const D = open(dir, now); const bg = AU.hashPw(AU.token()); /* checked for unknown names, so both answers take equally long */
  const owner = () => D.get('SELECT * FROM users WHERE owner=1'); const user = id => D.get('SELECT * FROM users WHERE id=?', id);
  const local = q => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(q.socket.remoteAddress) && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(q.headers.host || '') && !Object.keys(q.headers).some(h => /^(x-forwarded|forwarded|tailscale|cf-|x-real-ip|via)/.test(h));
  const send = (q, r, status, body, type = 'application/json; charset=utf-8', extra = {}) => { let b = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)); const h = { ...HEAD, 'content-type': type, ...extra }; const go = x => { h['content-length'] = x.length; r.writeHead(status, h); r.end(x); }; if (b.length > 1400 && !h['content-encoding'] && /gzip/.test(q.headers['accept-encoding'] || '') && !/octet/.test(type)) { zlib.gzip(b, { level: 5 }, (e, z) => { if (e) return go(b); h['content-encoding'] = 'gzip'; go(z); }); } else go(b); };
  const body = (q, max) => new Promise((ok, no) => { const p = []; let n = 0; q.on('data', c => { n += c.length; if (n > max) { no(new Refuse(413, 'This is too large to save.')); q.destroy(); } else p.push(c); }); q.on('end', () => ok(Buffer.concat(p))); q.on('error', no); q.on('close', () => no(new Refuse(400, 'The connection was cut.'))); });
  const json = async (q, max = 65536) => { let b = await body(q, max); try { if (q.headers['content-encoding'] === 'gzip') b = await new Promise((ok, no) => zlib.gunzip(b, { maxOutputLength: max * 6 }, (e, x) => e ? no(e) : ok(x))); const o = JSON.parse(b.toString('utf8')); if (!o || typeof o !== 'object') throw 0; return o; } catch (e) { throw e instanceof Refuse ? e : new Refuse(400, 'This request could not be read.'); } };

  /* ---------- sessions ---------- */
  const cookie = (q, v, age) => { const tls = q.headers['x-forwarded-proto'] === 'https'; return `mis=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${tls ? '; Secure' : ''}`; };
  const session = q => { const m = /(?:^|; )mis=([\w-]{43})(?:;|$)/.exec(q.headers.cookie || ''); if (!m) return null; const h = AU.sha(m[1]), s = D.get('SELECT * FROM sess WHERE h=?', h); if (!s) return null; const t = now(), u = user(s.uid); if (!u || u.off || t - s.last > IDLE || t - s.at > LIFE || (!s.code && t - s.at > 15 * MIN)) { D.run('DELETE FROM sess WHERE h=?', h); return null; } return { ...s, u }; };
  const begin = (q, u, code) => { const t = AU.token(), n = now(); D.run('DELETE FROM sess WHERE last<? OR at<?', n - IDLE, n - LIFE); D.run('INSERT INTO sess VALUES(?,?,?,?,?)', AU.sha(t), u.id, n, n, code); return { 'set-cookie': cookie(q, t, LIFE / 1000) }; };
  /* what a signed-in browser has to do next. The code comes before anything else once the phone is linked */
  const stage = s => !s ? 'login' : s.u.totpon && !s.code ? 'code' : s.u.must ? 'password' : !s.u.totpon ? 'enroll' : 'ok';
  const me = u => ({ id: u.id, name: u.name, login: u.login, owner: !!u.owner, codes: JSON.parse(u.codes).length });
  const fail = u => { const n = u.fails + 1; D.run('UPDATE users SET fails=?, locked=? WHERE id=?', n >= TRIES ? 0 : n, n >= TRIES ? now() + LOCK : u.locked, u.id); D.log(u, 'Sign-in refused', '', n >= TRIES ? 'Locked for 15 minutes' : ''); };
  const locked = u => { if (u.locked > now()) throw new Refuse(429, 'Too many wrong tries. Wait 15 minutes, then try again.'); };
  const invite = async (u, by) => { const pw = AU.tempPw(); D.run('UPDATE users SET pw=?, must=1, mustby=?, fails=0, locked=0 WHERE id=?', await AU.hashPw(pw), now() + TEMP, u.id); D.run('DELETE FROM sess WHERE uid=?', u.id); D.log(by, 'Temporary password given', u.name); return pw; };
  const name = v => { v = String(v || '').trim(); if (!v || v.length > 80) throw new Refuse(400, 'Enter a name.'); if (/patel\s*consultancy/i.test(v)) throw new Refuse(400, 'Use the person\'s own name, not the firm\'s: it is shown on reports.'); return v; };
  const login = v => { v = String(v || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 200) throw new Refuse(400, 'Enter a full email address.'); if (D.get('SELECT 1 FROM users WHERE login=?', v)) throw new Refuse(400, 'Someone with this email is already here.'); return v; };

  const API = {
    ...require('./google')({ send, begin, locked, D }),
    'GET me': (q, r, s) => { const none = !owner(); send(q, r, 200, { stage: none ? 'setup' : stage(s), local: local(q), me: s && stage(s) === 'ok' ? me(s.u) : null }); },
    /* the first account can only be made at the office computer itself */
    'POST setup': async (q, r) => { if (!local(q)) throw new Refuse(403, 'Set this up on the office computer itself.'); const b = await json(q); const u = { name: name(b.name), login: login(b.login) }; const bad = AU.badPw(b.password, u); if (bad) throw new Refuse(400, bad); const pw = await AU.hashPw(b.password); if (owner()) throw new Refuse(403, 'This is already set up.'); const id = 'p' + AU.word(10); D.run('INSERT INTO users(id,name,login,owner,pw,at) VALUES(?,?,?,1,?,?)', id, u.name, u.login, pw, D.iso()); const o = user(id); D.save(o, [['types', []], ['ext', {}], ['esc', 7], ['seq', 0]].map(([k, v]) => ({ s: 'cmp', id: '__global', k, v })), true); D.log(o, 'Set up'); send(q, r, 200, {}, undefined, begin(q, o, 0)); },
    'POST restore': async (q, r) => { if (!local(q) || owner()) throw new Refuse(403, 'A backup can only be brought back at the office computer, before anything is set up.'); const f = path.join(dir, 'incoming.tmp'); await new Promise((ok, no) => { const w = fs.createWriteStream(f); q.pipe(w); w.on('finish', ok); w.on('error', no); q.on('aborted', () => no(new Refuse(400, 'The file did not arrive completely.'))); }); try { if (owner()) throw new Refuse(403, 'This is already set up.'); D.restore(f); } finally { fs.rmSync(f, { force: true }); } send(q, r, 200, {}); },
    'POST login': async (q, r) => { const b = await json(q); const u = D.get('SELECT * FROM users WHERE login=? AND off=0', String(b.login || '').trim()); if (u) locked(u); const ok = await AU.checkPw(b.password || '', u ? u.pw : await bg); const v = u && user(u.id); if (!u || !ok) { if (u) fail(v); else D.log(null, 'Sign-in refused', 'Unknown name'); throw new Refuse(401, 'The email or password is not right.'); } locked(v); if (v.must && v.mustby && v.mustby < now()) throw new Refuse(401, 'This temporary password has expired. Ask the owner for a new one.'); send(q, r, 200, {}, undefined, begin(q, v, 0)); },
    'POST logout': (q, r, s) => { if (s) { D.run('DELETE FROM sess WHERE h=?', s.h); D.log(s.u, 'Signed out'); } send(q, r, 200, {}, undefined, { 'set-cookie': cookie(q, '', 0) }); },
    'POST code': async (q, r, s) => { if (stage(s) !== 'code') throw new Refuse(401, 'Sign in again.'); const b = await json(q); const u = user(s.uid); locked(u); const c = String(b.code || '').replace(/[\s-]/g, '').toLowerCase(); const step = /^\d{6}$/.test(c) ? AU.checkCode(u.totp, c, u.step, now()) : 0; const left = JSON.parse(u.codes), i = left.indexOf(AU.sha(c)); if (!step && i < 0) { fail(u); throw new Refuse(401, 'This code is not right. Wait for the next one and try again.'); } if (!step) { left.splice(i, 1); D.log(u, 'Recovery code used', '', `${left.length} left`); } D.run('UPDATE users SET step=?, codes=?, fails=0 WHERE id=?', step || u.step, JSON.stringify(left), u.id); D.run('DELETE FROM sess WHERE h=?', s.h); D.log(u, 'Signed in'); send(q, r, 200, {}, undefined, begin(q, u, 1)); },
    'POST password': async (q, r, s) => { const st = stage(s); if (st !== 'password' && st !== 'ok') throw new Refuse(401, 'Sign in again.'); const b = await json(q), u = s.u; if (st === 'ok') { locked(user(u.id)); if (!await AU.checkPw(b.old || '', u.pw)) { fail(user(u.id)); throw new Refuse(400, 'Your present password is not right.'); } } const bad = AU.badPw(b.password, u) || (await AU.checkPw(b.password, u.pw) ? 'Choose a new password, not the present one.' : ''); if (bad) throw new Refuse(400, bad); D.run('UPDATE users SET pw=?, must=0, mustby=0 WHERE id=?', await AU.hashPw(b.password), u.id); D.run('DELETE FROM sess WHERE uid=?', u.id); D.log(u, 'Password changed'); send(q, r, 200, {}, undefined, begin(q, u, s.code)); },
    'GET enroll': (q, r, s) => { if (stage(s) !== 'enroll') throw new Refuse(401, 'Sign in again.'); let k = s.u.totp; if (!k) { k = AU.newSecret(); D.run('UPDATE users SET totp=? WHERE id=?', k, s.uid); } send(q, r, 200, { key: k, uri: `otpauth://totp/${encodeURIComponent('Patel Consultancy:' + s.u.login)}?secret=${k}&issuer=${encodeURIComponent('Patel Consultancy')}` }); },
    'POST enroll': async (q, r, s) => { if (stage(s) !== 'enroll' || !s.u.totp) throw new Refuse(401, 'Sign in again.'); const b = await json(q); const u = user(s.uid); locked(u); const step = AU.checkCode(u.totp, String(b.code || '').replace(/\s/g, ''), 0, now()); if (!step) { fail(u); throw new Refuse(400, 'This code is not right. Check that the phone shows the right time, and try the next code.'); } const codes = Array.from({ length: 8 }, () => AU.word(10)); D.run('UPDATE users SET totpon=1, step=?, codes=?, fails=0 WHERE id=?', step, JSON.stringify(codes.map(AU.sha)), u.id); D.run('DELETE FROM sess WHERE h=?', s.h); D.log(u, 'Phone linked'); D.log(u, 'Signed in'); send(q, r, 200, { codes }, undefined, begin(q, u, 1)); }
  };
  const need = (u, f = 'owner') => { if (!u[f]) throw new Refuse(403, 'Only the owner can do this.'); };
  /* everything below needs a complete sign-in */
  const IN = {
    'GET all': (q, r, u) => send(q, r, 200, `{"rev":${D.rev()},"people":${JSON.stringify(D.people(u))},"backup":${JSON.stringify(D.lastBackup())},"vals":${D.everything(u)}}`),
    'GET changes': (q, r, u, p) => send(q, r, 200, { rev: D.rev(), people: D.people(u), backup: D.lastBackup(), ...D.changes(u, +p.get('since') || 0) }),
    'POST vals': async (q, r, u) => send(q, r, 200, D.some(u, (await json(q, 1e6)).want || [])),
    'GET books': (q, r, u, p) => { const b = D.books(u, p.get('id')); if (!b) throw new Refuse(404, 'These books are not here.'); const h = { 'x-rev': String(b.rev) }; if (/gzip/.test(q.headers['accept-encoding'] || '')) send(q, r, 200, Buffer.from(b.gz), undefined, { ...h, 'content-encoding': 'gzip' }); else send(q, r, 200, zlib.gunzipSync(b.gz), undefined, h); },
    'POST save': async (q, r, u) => { const imp = q.headers['x-mis'] === 'import'; if (imp) need(u); send(q, r, 200, D.save(u, (await json(q, 8e7)).ops, imp)); },
    'POST remove': async (q, r, u) => { D.removeCo(u, String((await json(q)).id)); send(q, r, 200, {}); },
    'GET blob': (q, r, u, p) => { const b = D.blob(u, p.get('s'), p.get('id')); if (!b) throw new Refuse(404, 'This file is not here.'); send(q, r, 200, Buffer.from(b.data), 'application/octet-stream', { 'content-disposition': 'attachment', 'x-name': encodeURIComponent(b.name), 'x-co': encodeURIComponent(b.co), 'x-type': encodeURIComponent(b.type) }); },
    'POST blob': async (q, r, u, p) => { const s = p.get('s'); if (!['files', 'docb'].includes(s)) throw new Refuse(400, 'This file could not be read.'); D.putBlob(u, s, p.get('id') || '', p.get('co') || '', p.get('name') || 'file', p.get('type') || '', await body(q, 5e7)); send(q, r, 200, {}); },
    'POST blobdel': async (q, r, u) => { const b = await json(q); if (b.s === 'docm') D.delDoc(u, String(b.id)); else D.delBlob(u, String(b.s), String(b.id)); send(q, r, 200, {}); },
    'GET team': (q, r, u) => { need(u); send(q, r, 200, { local: local(q), users: D.all('SELECT * FROM users ORDER BY owner DESC, name').map(x => ({ id: x.id, name: x.name, login: x.login, owner: !!x.owner, off: !!x.off, waiting: !!x.must, phone: !!x.totpon, locked: x.locked > now(), last: (D.get("SELECT at FROM audit WHERE uid=? AND act='Signed in' ORDER BY n DESC LIMIT 1", x.id) || {}).at || null, access: Object.fromEntries(D.all('SELECT co,role FROM access WHERE uid=?', x.id).map(a => [a.co, a.role])) })), log: D.all('SELECT at,name,act,target,detail FROM audit ORDER BY n DESC LIMIT 200') }); },
    'POST person': async (q, r, u) => {
      need(u); const b = await json(q);
      if (b.act === 'add') { const x = { id: 'p' + AU.word(10), name: name(b.name), login: login(b.login) }; D.run('INSERT INTO users(id,name,login,pw,at) VALUES(?,?,?,?,?)', x.id, x.name, x.login, await bg, D.iso()); D.log(u, 'Person added', x.name); const pw = await invite(x, u); return send(q, r, 200, { id: x.id, password: pw }); }
      const x = user(String(b.id)); if (!x) throw new Refuse(404, 'This person is not here.'); if (x.owner) throw new Refuse(400, 'The owner\'s account cannot be changed here.');
      if (b.act === 'access') { const co = String(b.co), was = D.role(x, co); if (!D.get("SELECT 1 FROM vals WHERE s='co' AND id=? LIMIT 1", co)) throw new Refuse(404, 'This company is not here.'); if (b.role == null) D.run('DELETE FROM access WHERE uid=? AND co=?', x.id, co); else { if (![0, 1, 2, 3].includes(b.role)) throw new Refuse(400, 'Choose a role.'); D.run('INSERT INTO access VALUES(?,?,?) ON CONFLICT(uid,co) DO UPDATE SET role=excluded.role', x.id, co, b.role); } D.log(u, 'Access changed', `${x.name} · ${co}`, `${ROLES[was] || 'No access'} → ${ROLES[b.role] || 'No access'}`); return send(q, r, 200, {}); }
      if (b.act === 'password') return send(q, r, 200, { password: await invite(x, u) });
      if (b.act === 'phone') { D.run("UPDATE users SET totp=NULL, totpon=0, step=0, codes='[]' WHERE id=?", x.id); D.log(u, 'Phone unlinked', x.name); return send(q, r, 200, { password: await invite(x, u) }); }
      if (b.act === 'off') { D.run('UPDATE users SET off=? WHERE id=?', b.off ? 1 : 0, x.id); D.run('DELETE FROM sess WHERE uid=?', x.id); D.log(u, b.off ? 'Person switched off' : 'Person switched on', x.name); return send(q, r, 200, {}); }
      throw new Refuse(400, 'This request could not be read.');
    },
    'POST backup': async (q, r, u) => {
      need(u); const b = await json(q); if (b.to !== undefined) { if (!local(q)) throw new Refuse(403, 'Choose the backup folder at the office computer itself.'); const t = String(b.to).trim().replace(/^"|"$/g, ''); if (t) { if (!path.isAbsolute(t) || !fs.existsSync(t) || !fs.statSync(t).isDirectory()) throw new Refuse(400, 'This folder was not found. Copy its full path from File Explorer.'); if (path.resolve(t).toLowerCase().startsWith(path.resolve(dir).toLowerCase())) throw new Refuse(400, 'Choose a folder outside the app\'s own data folder.'); } D.meta('copyto', t); D.log(u, 'Backup folder changed', t || 'none'); }
      const x = D.backup(); D.log(u, 'Backup made', x.name, x.msg); send(q, r, 200, D.lastBackup());
    }
  };

  /* ---------- pages ---------- */
  const shell = () => fs.readFileSync(path.join(APP, 'index.html'), 'utf8').replace(/https:\/\/cdnjs[^"]*xlsx\.full\.min\.js/, 'vendor/xlsx.full.min.js');
  const page = () => shell().replace('<script src="backup.js"></script>', '<script src="backup.js"></script>\n<script src="vendor/qrcode.js"></script>\n<script src="team.js"></script>');
  const file = (q, r, rel) => {
    if (rel === '/dashboard.html' || rel === '/demo-data.js') {
      if (!preview) return send(q, r, 404, 'Not found', 'text/plain');
      const demo = require('./dashboard-preview');
      if (rel === '/dashboard.html') return send(q, r, 200, demo.page(shell()), TYPES['.html']);
      return send(q, r, 200, demo.data(), TYPES['.js']);
    }
    if (rel === '/') rel = '/index.html'; if (rel === '/index.html') return send(q, r, 200, page(), TYPES['.html']); const f = rel.startsWith('/vendor/') ? within(VENDOR, rel.slice(7)) : within(APP, rel); if (!f) return send(q, r, 404, 'Not found', 'text/plain'); send(q, r, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream'); };
  const srv = http.createServer(async (q, r) => {
    try {
      const url = new URL(q.url, 'http://x'), rel = decodeURIComponent(url.pathname); if (!rel.startsWith('/api/')) return q.method === 'GET' || q.method === 'HEAD' ? file(q, r, rel) : send(q, r, 405, 'Not allowed', 'text/plain');
      const key = q.method + ' ' + rel.slice(5);
      /* a change must come from this app's own page, never from another website */
      if (q.method !== 'GET') { let o = ''; try { o = new URL(q.headers.origin).host; } catch (e) { } if (q.method !== 'POST' || !q.headers['x-mis'] || o !== q.headers.host) throw new Refuse(403, 'This request was not made by the app.'); }
      const s = session(q); if (Object.hasOwn(API, key)) return await API[key](q, r, s, url.searchParams); if (!Object.hasOwn(IN, key)) throw new Refuse(404, 'Not found.');
      if (stage(s) !== 'ok') throw new Refuse(401, 'Sign in again.'); if (key !== 'GET changes') D.run('UPDATE sess SET last=? WHERE h=?', now(), s.h); /* the page's own background check does not keep someone signed in */
      await IN[key](q, r, s.u, url.searchParams);
    } catch (e) { if (r.headersSent) return r.destroy(); if (!(e instanceof Refuse)) console.error(new Date().toISOString(), q.method, String(q.url).split('?')[0], e.message); if (!q.complete) { q.resume(); r.setHeader('connection', 'close'); } send(q, r, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the office computer. Try again.', ...(e.extra || {}) }); }
  });
  srv.requestTimeout = 10 * MIN; srv.headersTimeout = 30000;
  /* one backup a day, made as soon as the app runs on a new day */
  const daily = () => { try { if (!owner()) return; const b = D.lastBackup(); if (!b.ok || new Date(b.at).toDateString() !== new Date(now()).toDateString() || (b.to && !b.copied && now() - Date.parse(b.at) > HOUR)) { const x = D.backup(); if (x.msg) console.error(x.msg); } } catch (e) { console.error('Backup:', e.message); } };
  const t = setInterval(daily, 10 * MIN); t.unref();
  return { srv, D, daily, resetOwner: async () => { const o = owner(); if (!o) throw new Error('Nothing is set up yet.'); D.run("UPDATE users SET totp=NULL, totpon=0, step=0, codes='[]' WHERE id=?", o.id); return { login: o.login, password: await invite(o, null) }; }, listen: port => new Promise((ok, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', () => { daily(); ok(srv.address().port); }); }), close: () => new Promise(ok => { clearInterval(t); srv.closeAllConnections(); srv.close(() => { D.close(); ok(); }); }) };
};
module.exports = { create };

if (require.main === module) {
  const preview = process.argv.includes('--preview');
  const dir = preview ? fs.mkdtempSync(path.join(os.tmpdir(), 'mis-preview-')) : process.env.MIS_DATA || path.join(__dirname, '../../MIS team data');
  const port = +process.env.PORT || 8090;
  (async () => {
    const T = create({ dir, preview });
    if (process.argv.includes('--reset-owner')) { const x = await T.resetOwner(); console.log(`\nSign in as ${x.login}\nTemporary password: ${x.password}\n\nYou will choose a new password and link your phone again.\n`); T.D.close(); return; }
    await T.listen(port);
    if (preview) console.log(`Sample dashboard: http://localhost:${port}/dashboard.html#/`);
    console.log(`\nThe team MIS is running. Keep this window open.\n\nOn this computer: http://localhost:${port}/\nData folder: ${path.resolve(dir)}\n`);
  })().catch(e => { console.error(e.code === 'EADDRINUSE' ? 'The team MIS is already running in another window.' : e.message); process.exitCode = 1; });
}
