/* The team server, spoken to directly: what it must refuse even when the request does not come from the app's own screens. */
import { afterAll, describe, it, expect } from 'vitest';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http'; import { createRequire } from 'module';
const req = createRequire(import.meta.url); const { create } = req('../../team/server.js'), AU = req('../../team/auth.js');
const made = []; const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'misteam-')); made.push(d); return d; };
const PW = 'violet kettle orbit 71', PW2 = 'harbour lemon stair 48';
const boot = async (dir = tmp()) => { const clock = { t: Date.now() }; const T = create({ dir, now: () => clock.t }); const port = await T.listen(0); return { T, clock, port, dir }; };
/* one browser: keeps its own cookie */
const client = (S, head = {}) => { const c = { cookie: '' }; c.raw = (method, p, body, h = {}) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: S.port, method, path: '/api/' + p, headers: { host: 'localhost:' + S.port, cookie: c.cookie, ...(method === 'POST' ? { origin: 'http://localhost:' + S.port, 'x-mis': '1' } : {}), ...head, ...h } }, r => { const b = []; r.on('data', x => b.push(x)); r.on('end', () => { const s = r.headers['set-cookie']; if (s) c.cookie = s[0].split(';')[0]; const t = Buffer.concat(b).toString(); let j = t; try { j = JSON.parse(t); } catch (e) { } ok({ status: r.statusCode, body: j, headers: r.headers }); }); }); q.on('error', no); if (body != null) q.write(Buffer.isBuffer(body) ? body : JSON.stringify(body)); q.end(); }); c.get = p => c.raw('GET', p); c.post = (p, b, h) => c.raw('POST', p, b, h); return c; };
const link = async (S, c) => { const k = (await c.get('enroll')).body.key; const r = await c.post('enroll', { code: AU.code(k, Math.floor(S.clock.t / 30000)) }); expect(r.status).toBe(200); c.key = k; return r.body.codes; };
const signIn = async (S, c, login, pw) => { S.clock.t += 60000; expect((await c.post('login', { login, password: pw })).status).toBe(200); return c.post('code', { code: AU.code(c.key, Math.floor(S.clock.t / 30000)) }); };
const setup = async () => { const S = await boot(); const o = client(S); expect((await o.post('setup', { name: 'Olive Owner', login: 'owner@example.test', password: PW })).status).toBe(200); S.codes = await link(S, o); S.o = o; return S; };
const co = (id, extra = []) => [{ s: 'co', id, k: 'name', v: id.toUpperCase() }, { s: 'co', id, k: 'cfg.adj', v: [{ id: 1, amt: 5 }] }, { s: 'co', id, k: 'ds', v: { months: [{ key: '2025-04' }], vouchers: [1, 2], secret: 'ledger-' + id } }, ...extra];
const person = async (S, name, access) => { const login = name.toLowerCase() + '@example.test'; const r = await S.o.post('person', { act: 'add', name, login }); expect(r.status).toBe(200); for (const [c, role] of Object.entries(access)) expect((await S.o.post('person', { act: 'access', id: r.body.id, co: c, role })).status).toBe(200); const c = client(S); c.id = r.body.id; c.login = login; c.temp = r.body.password; expect((await c.post('login', { login, password: c.temp })).status).toBe(200); expect((await c.get('me')).body.stage).toBe('password'); expect((await c.post('password', { password: PW2 })).status).toBe(200); await link(S, c); expect((await c.get('me')).body.stage).toBe('ok'); return c; };
const revOf = async (c, s, id, k) => ((await c.post('vals', { want: [{ s, id, k }] })).body[0] || {}).rev;
afterAll(() => made.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } }));

describe('sign-in', () => {
  it('codes follow the published standard (RFC 6238)', () => { const k = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; expect([59, 1111111109, 1234567890, 20000000000].map(t => AU.code(k, Math.floor(t / 30)))).toEqual(['287082', '081804', '005924', '353130']); });

  it('nothing is served before both steps are complete', async () => {
    const S = await setup(); await S.o.post('save', { ops: co('alpha') }); const c = client(S); c.key = S.o.key;
    const closed = async () => { for (const p of ['all', 'changes?since=0', 'books?id=alpha', 'team', 'blob?s=files&id=x']) expect((await c.get(p)).status).toBe(401); for (const p of ['save', 'vals', 'person', 'backup', 'remove', 'blobdel']) expect((await c.post(p, {})).status).toBe(401); };
    await closed(); expect((await c.post('login', { login: 'owner@example.test', password: PW })).status).toBe(200); expect((await c.get('me')).body).toMatchObject({ stage: 'code', me: null }); await closed(); expect((await c.post('password', { old: PW, password: PW2 })).status).toBe(401); expect((await c.get('enroll')).status).toBe(401);
    S.clock.t += 60000; const code = AU.code(c.key, Math.floor(S.clock.t / 30000)); const half = c.cookie; expect((await c.post('code', { code })).status).toBe(200); expect(c.cookie).not.toBe(half); expect((await c.get('books?id=alpha')).status).toBe(200);
    const d = client(S); await d.post('login', { login: 'owner@example.test', password: PW }); expect((await d.post('code', { code })).status).toBe(401); /* a code works once */
    expect((await d.post('code', { code: S.codes[0] })).status).toBe(200); const e = client(S); await e.post('login', { login: 'owner@example.test', password: PW }); expect((await e.post('code', { code: S.codes[0] })).status).toBe(401); await S.T.close();
  });

  it('locks after five wrong tries, signs out when idle or after 12 hours, and setup only works at the office computer', async () => {
    const S = await boot(); for (const h of [{ 'x-forwarded-for': '1.2.3.4' }, { host: 'office.example.test', origin: 'http://office.example.test' }]) expect((await client(S, h).post('setup', { name: 'Mallory', login: 'm@example.test', password: PW })).status).toBe(403);
    const o = client(S); expect((await o.post('setup', { name: 'Olive', login: 'owner@example.test', password: 'short' })).status).toBe(400); await o.post('setup', { name: 'Olive', login: 'owner@example.test', password: PW }); await link(S, o); expect((await client(S).post('setup', { name: 'Mallory', login: 'm@example.test', password: PW })).status).toBe(403);
    for (let i = 0; i < 5; i++) { S.clock.t += 60 * 60000; expect((await o.get('all')).status).toBe(200); } S.clock.t += 100 * 60000; await o.get('changes?since=0'); S.clock.t += 30 * 60000; expect((await o.get('all')).status).toBe(401);
    expect((await signIn(S, o, 'owner@example.test', PW)).status).toBe(200); for (let i = 0; i < 12; i++) { S.clock.t += 61 * 60000; await o.get('all'); } expect((await o.get('all')).status).toBe(401);
    const c = client(S); for (let i = 0; i < 5; i++) expect((await c.post('login', { login: 'owner@example.test', password: 'wrong wrong wrong' })).status).toBe(401); expect((await c.post('login', { login: 'owner@example.test', password: PW })).status).toBe(429); S.clock.t += 16 * 60000; expect((await c.post('login', { login: 'owner@example.test', password: PW })).status).toBe(200); await S.T.close();
  });

  it('refuses requests made by another website; cookie is out of reach of scripts', async () => {
    const S = await setup(); for (const h of [{ origin: 'http://evil.example' }, { origin: '' }, { 'x-mis': '' }]) expect((await S.o.post('save', { ops: co('alpha') }, h)).status).toBe(403);
    const c = client(S, { 'x-forwarded-proto': 'https' }); const r = await c.post('login', { login: 'owner@example.test', password: PW }); expect(r.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/); expect(r.headers['content-security-policy']).toMatch(/script-src 'self' https/); expect(r.headers['content-security-policy']).not.toMatch(/script-src[^;]*unsafe/); expect(S.T.srv.address().address).toBe('127.0.0.1'); await S.T.close();
  });
});

describe('who sees and changes what', () => {
  it('a person gets only their own companies, whatever they ask for', async () => {
    const S = await setup(); expect((await S.o.post('person', { act: 'add', name: 'Patel Consultancy', login: 'x@example.test' })).status).toBe(400); expect((await S.o.post('person', { act: 'add', name: 'AccuPilot', login: 'x@example.test' })).status).toBe(400); await S.o.post('save', { ops: [...co('alpha'), ...co('beta')] }); await S.o.post('blob?s=files&id=rb&co=beta&name=b.xlsx', Buffer.from('beta file')); const a = await person(S, 'Asha', { alpha: 2 });
    await S.o.post('blob?s=docb&id=D1&name=c.pdf', Buffer.from('beta challan')); await S.o.post('save', { ops: [{ s: 'docm', id: 'D1', k: 'v', v: { id: 'D1', name: 'beta challan', link: { cid: 'beta', id: 'x' } } }, { s: 'cmp', id: '__global', k: 'hist', add: [{ at: new Date(S.clock.t).toISOString(), kind: 'Verified', target: 'beta thing', client: 'beta' }, { at: new Date(S.clock.t).toISOString(), kind: 'Verified', target: 'alpha thing', client: 'alpha' }] }] });
    const all = JSON.stringify((await a.get('all')).body) + JSON.stringify((await a.get('changes?since=0')).body) + JSON.stringify((await a.post('vals', { want: [['co', 'beta', 'name'], ['co', 'beta', 'ds'], ['docm', 'D1', 'v'], ['cmp', '__global', 'hist']].map(([s, id, k]) => ({ s, id, k })) })).body); expect(all).toMatch(/ALPHA/); expect(all).toMatch(/alpha thing/); expect(all).not.toMatch(/beta/i); expect(all).not.toMatch(/ledger-/);
    expect((await a.get('books?id=beta')).status).toBe(404); expect((await a.get('blob?s=files&id=rb')).status).toBe(404); expect((await a.get('blob?s=docb&id=D1')).status).toBe(404); expect((await a.get('books?id=alpha')).body.secret).toBe('ledger-alpha');
    for (const [p, b] of [['save', { ops: [{ s: 'co', id: 'beta', k: 'name', v: 'X', base: await revOf(S.o, 'co', 'beta', 'name') }] }], ['save', { ops: co('gamma') }], ['save', { ops: [{ s: 'docm', id: 'D1', k: 'v', v: { id: 'D1', link: { cid: 'alpha' } } }] }], ['blob?s=files&id=z&co=beta', Buffer.from('x')], ['blobdel', { s: 'files', id: 'rb' }], ['remove', { id: 'alpha' }], ['person', { act: 'access', id: a.id, co: 'beta', role: 0 }], ['backup', {}]]) expect((await a.post(p, b)).status, p).toBe(403);
    expect((await a.post('save', { ops: [{ s: 'co', id: 'alpha', k: 'cfg.x', v: 1 }] }, { 'x-mis': 'import' })).status).toBe(403); expect((await a.get('team')).status).toBe(403); expect((await S.o.get('blob?s=docb&id=D1')).status).toBe(200);
    await S.o.post('person', { act: 'access', id: a.id, co: 'alpha', role: null }); expect((await a.get('books?id=alpha')).status).toBe(404); await S.o.post('person', { act: 'off', id: a.id, off: true }); expect((await a.get('all')).status).toBe(401); expect((await a.post('login', { login: a.login, password: PW2 })).status).toBe(401); await S.T.close();
  });

  it('roles hold on the server: viewer, accountant, manager', async () => {
    const S = await setup(); await S.o.post('save', { ops: co('alpha', [{ s: 'cmp', id: 'alpha', k: 'regs', v: [{ id: 'g' }] }]) }); const v = await person(S, 'Vikram', { alpha: 3 }), a = await person(S, 'Asha', { alpha: 2 }), m = await person(S, 'Meera', { alpha: 1 });
    const op = async (s, k, val) => ({ ops: [{ s, id: 'alpha', k, v: val, base: await revOf(S.o, s, 'alpha', k) }] }); const st = async (c, ...x) => (await c.post('save', await op(...x))).status;
    expect(await st(v, 'co', 'cfg.note', 'x')).toBe(403); expect(await st(a, 'co', 'cfg.note', 'x')).toBe(200); expect(await st(a, 'co', 'cfg.adj', [{ id: 1, amt: 6 }, { id: 2 }])).toBe(200); expect(await st(a, 'co', 'cfg.adj', [{ id: 2 }])).toBe(403); expect(await st(m, 'co', 'cfg.adj', [{ id: 2 }])).toBe(200);
    expect(await st(a, 'cmp', 'recs.x|y', { status: 'filed' })).toBe(200); expect(await st(a, 'cmp', 'recs.x|y', { status: 'filed', ver: { by: 'Asha' } })).toBe(403); expect(await st(m, 'cmp', 'recs.x|y', { status: 'filed', ver: { by: 'Meera' } })).toBe(200); expect(await st(m, 'cmp', 'recs.x|y', { ver: { by: 'Meera' }, due: '2026-01-01' })).toBe(403); expect(await st(m, 'cmp', 'regs', [])).toBe(403); expect(await st(a, 'co', 'cfg.__proto__', { x: 1 })).toBe(400);
    /* history carries the name of the person signed in, whatever the request claims, and cannot be rewritten */
    const h = await a.post('save', { ops: [{ s: 'co', id: 'alpha', k: 'cfg.hist', add: [{ at: new Date(S.clock.t).toISOString(), kind: 'K', target: 'T', who: 'Olive Owner (Super Admin)' }] }] }); expect(h.body[0].add[0].who).toBe('Asha (Accountant)'); expect((await a.post('save', { ops: [{ s: 'co', id: 'alpha', k: 'cfg.hist', v: [] }] })).status).toBe(400); expect((await a.post('save', { ops: [{ s: 'cmp', id: '__global', k: 'types', v: [] }] })).status).toBe(403); await S.T.close();
  });

  it('a save based on an old version is refused, and nothing of it is kept', async () => {
    const S = await setup(); await S.o.post('save', { ops: co('alpha') }); const a = await person(S, 'Asha', { alpha: 2 }); const base = await revOf(a, 'co', 'alpha', 'name'); expect((await S.o.post('save', { ops: [{ s: 'co', id: 'alpha', k: 'name', v: 'New', base }] })).status).toBe(200);
    const r = await a.post('save', { ops: [{ s: 'co', id: 'alpha', k: 'cfg.other', v: 1 }, { s: 'co', id: 'alpha', k: 'name', v: 'Mine', base }] }); expect(r.status).toBe(409); expect(r.body.error).toMatch(/Olive Owner/); const x = (await a.post('vals', { want: [{ s: 'co', id: 'alpha', k: 'name' }, { s: 'co', id: 'alpha', k: 'cfg.other' }] })).body; expect(x.map(z => z.v)).toEqual(['New']); await S.T.close();
  });
});

describe('losing the office computer', () => {
  it('daily backup, copy to a second folder, and bringing it back on another computer', async () => {
    const S = await setup(); await S.o.post('save', { ops: co('alpha') }); await S.o.post('blob?s=files&id=r1&co=alpha&name=ours.xlsx', Buffer.from([0, 255, 10, 13])); const drive = tmp(); for (let i = 1; i <= 31; i++) fs.writeFileSync(path.join(drive, `MIS team backup 2020-01-${String(i).padStart(2, '0')}.misteam`), ''); fs.writeFileSync(path.join(drive, 'mine.txt'), 'x');
    expect((await client(S, {}).raw('POST', 'backup', { to: drive }, { cookie: S.o.cookie, 'x-forwarded-for': '9.9.9.9' })).status).toBe(403); expect((await S.o.post('backup', { to: path.join(drive, 'nowhere') })).status).toBe(400); const b = await S.o.post('backup', { to: drive }); expect(b.body).toMatchObject({ ok: true, copied: true, msg: '' }); const left = fs.readdirSync(drive); expect(left.length).toBe(31); expect(left).toContain('mine.txt'); const file = left.filter(n => /^MIS/.test(n)).sort().pop(); expect(file).toMatch(/20[23]\d-/); expect(file).not.toMatch(/2020/);
    S.clock.t += 24 * 36e5; S.T.daily(); expect(fs.readdirSync(path.join(S.dir, 'backups')).length).toBe(2); await S.T.close();
    const N = await boot(); const bytes = fs.readFileSync(path.join(drive, file)); const c = client(N); expect((await c.post('restore', bytes.subarray(0, bytes.length / 2))).status).toBe(400); expect((await c.post('restore', Buffer.from('hello'))).status).toBe(400); expect((await c.get('me')).body.stage).toBe('setup'); expect((await client(N, { 'x-forwarded-for': '9.9.9.9' }).post('restore', bytes)).status).toBe(403);
    expect((await c.post('restore', bytes)).status).toBe(200); c.key = S.o.key; N.clock.t += 120000; expect((await signIn(N, c, 'owner@example.test', PW)).status).toBe(200); expect((await c.get('books?id=alpha')).body.secret).toBe('ledger-alpha'); expect((await c.get('blob?s=files&id=r1')).headers['content-length']).toBe('4'); expect((await c.post('restore', bytes)).status).toBe(403);
    const x = await N.T.resetOwner(); expect((await c.get('all')).status).toBe(401); expect((await c.post('login', { login: x.login, password: x.password })).status).toBe(200); expect((await c.get('me')).body.stage).toBe('password'); await N.T.close();
  });
});

it('keeps the sample dashboard opt-in and links it to the team sign-in screen', async () => {
  for (const preview of [false, true]) {
    const team = create({ dir: tmp(), preview });
    try {
      const base = 'http://127.0.0.1:' + await team.listen(0);
      const page = await fetch(base + '/dashboard.html');
      const data = await fetch(base + '/demo-data.js');
      expect(page.status).toBe(preview ? 200 : 404);
      expect(data.status).toBe(preview ? 200 : 404);
      if (preview) {
        const html = await page.text();
        expect(html).toContain('href="/" aria-label="Sign in"');
        expect(html).not.toContain('src="team.js"');
        expect(await data.text()).toContain('SYNTHETIC');
        expect(await (await fetch(base + '/')).text()).toContain('src="team.js"');
        expect((await fetch(base + '/api/all')).status).toBe(401);
      }
    } finally { await team.close(); }
  }
});
