/* Team version, browser side. Loaded only by team/server.js. It replaces where the app keeps its data (the shared
   database on the office computer instead of this browser) and who is working (the person signed in).
   Reports, calculations and screens are the same code as in the single-computer version. */
(() => {
'use strict';
const $ = U.$, esc = U.esc; const T = A.team = { me: { owner: false }, people: {}, bk: {} }; const TS = window.TM = {};
const when = d => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
const V = new Map(); /* store|id|key → { rev, t } : the revision this browser has, and the value as it was saved */
const R = { co: new Map(), cmp: new Map(), docm: new Map() }; let rev = 0, waiting = 0; const vk = (s, id, k) => s + '|' + id + '|' + k;
const HK = (s, id, k) => (s === 'co' && k === 'cfg.hist') || (s === 'cmp' && id === '__global' && k === 'hist');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- requests: signed out → sign in and carry on; no connection → keep trying, and say so ---------- */
const bar = m => { let b = $('#tnet'); if (!b) { b = document.createElement('div'); b.id = 'tnet'; b.setAttribute('role', 'alert'); document.body.appendChild(b); } b.hidden = !m; b.textContent = m || ''; };
const gz = async s => new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const err = (m, o = {}) => Object.assign(new Error(m), { team: 1 }, o);
const raw = async (method, p, body, o = {}) => {
  const h = { ...(method === 'POST' ? { 'x-mis': o.imp ? 'import' : '1' } : {}) }; let b = body; if (body != null && !(body instanceof Blob)) { b = JSON.stringify(body); if (b.length > 5000) { b = await gz(b); h['content-encoding'] = 'gzip'; } }
  let r; try { r = await fetch('api/' + p, { method, headers: h, body: b, credentials: 'same-origin' }); } catch (e) { throw err('The office computer cannot be reached.', { net: 1 }); }
  if (r.status >= 502 && r.status <= 504) throw err('The office computer cannot be reached.', { net: 1 }); if (!r.ok) { let j = {}; try { j = await r.json(); } catch (e) { } throw err(j.error || 'Something went wrong.', { status: r.status, info: j }); } return r;
};
const api = async (method, p, body, o = {}) => { for (let n = 0; ; n++) { try { const r = await raw(method, p, body, o); if (n) bar(''); return o.res ? r : await r.json(); } catch (e) { if (e.status === 401 && !o.quiet) { await signIn(); continue; } if (!e.net || o.quiet) throw e; bar('No connection to the office computer. Your last change is not saved yet; trying again…'); await wait(Math.min(15000, 1000 * 2 ** n)); } } };

/* ---------- records ↔ separate values ---------- */
const parts = (s, r) => { const m = new Map(); if (s === 'docm') { m.set('v', r); return m; } const sub = s === 'co' ? 'cfg' : r.id === '__global' ? null : 'recs'; for (const [k, v] of Object.entries(r)) { if (k === 'id' || v === undefined) continue; if (k === sub) { for (const [q, w] of Object.entries(v || {})) if (w !== undefined && !(s === 'co' && q === 'users')) m.set(sub + '.' + q, w); } else m.set(k, v); } return m; };
const setPart = (s, r, k, v) => { if (s === 'docm') { Object.keys(r).forEach(x => delete r[x]); Object.assign(r, v); return; } const m = /^(cfg|recs)\.([^]*)$/.exec(k); const o = m ? r[m[1]] || (r[m[1]] = {}) : r, q = m ? m[2] : k; if (v === undefined) delete o[q]; else o[q] = v; };
const blank = (s, id) => s === 'co' ? { id, name: id, ds: null, cfg: {}, syncs: [] } : s === 'cmp' ? (id === '__global' ? { id, types: [], ext: {}, hist: [], esc: 7, seq: 0 } : { id, regs: [], recs: {}, assign: {} }) : { id };
/* take values that came from the server into the records in memory */
const ingest = list => { for (const x of list) { let r = R[x.s].get(x.id); if (!r) R[x.s].set(x.id, r = blank(x.s, x.id)); if (x.k === 'ds' && x.s === 'co') { r.ds = { stub: 1, ...x.info, vouchers: { length: x.info.vouchers } }; V.set(vk(x.s, x.id, x.k), { rev: x.rev, t: r.ds }); continue; } setPart(x.s, r, x.k, x.v); V.set(vk(x.s, x.id, x.k), { rev: x.rev, t: HK(x.s, x.id, x.k) ? x.v.length : JSON.stringify(x.v) }); } sync(); };
const drop = (s, id, k) => { if (k && s !== 'docm') { const r = R[s].get(id); if (r) setPart(s, r, k, undefined); V.delete(vk(s, id, k)); } else { R[s].delete(id); [...V.keys()].filter(x => x.startsWith(vk(s, id, ''))).forEach(x => V.delete(x)); } sync(); };
const sync = () => { A.cos = [...R.co.values()]; if (CM.G) fillCM(); };
/* what changed in a record since it was last saved here */
const diff = (s, r) => {
  const ops = [], now = parts(s, r), id = r.id;
  for (const [k, v] of now) { const o = V.get(vk(s, id, k)), base = o ? o.rev : 0; if (k === 'ds' && s === 'co') { if (v && !v.stub && (!o || o.t !== v)) ops.push({ s, id, k, base, v, t: v }); continue; } if (HK(s, id, k)) { const add = v.filter(h => !sent.has(h)).slice(-5000); if (add.length) ops.push({ s, id, k, add }); continue; } const t = JSON.stringify(v); if (!o || o.t !== t) ops.push({ s, id, k, base, v: JSON.parse(t), t }); }
  const pre = vk(s, id, ''); for (const [q, o] of V) if (q.startsWith(pre)) { const k = q.slice(pre.length); if (!now.has(k) && !(k === 'ds' && s === 'co') && !HK(s, id, k)) ops.push({ s, id, k, base: o.rev, del: true }); } return ops;
};
const sent = new WeakSet(); /* history lines that are already in the shared database */
const mark = list => list.forEach(x => { if (HK(x.s, x.id, x.k)) x.v.forEach(h => sent.add(h)); });

/* ---------- saving: one after another per record; each promise settles only when the office computer has answered ---------- */
const Q = new Map();
const save = (s, r) => { const k = s + '|' + r.id; const p = (Q.get(k) || Promise.resolve()).catch(() => { }).then(() => push(s, r)); Q.set(k, p); p.catch(() => { }).then(() => { if (Q.get(k) === p) Q.delete(k); }); return p; };
const push = async (s, r) => {
  const ops = diff(s, r); if (!ops.length) return; waiting++;
  try {
    const res = await api('POST', 'save', { ops: ops.map(({ t, ...o }) => o) }); if (!R[s].has(r.id)) { R[s].set(r.id, r); }
    const by = new Map(ops.map(o => [o.k, o])); for (const x of res) { const o = by.get(x.k), q = vk(s, r.id, x.k); if (o.del) V.delete(q); else if (o.add) { o.add.forEach((h, i) => { Object.assign(h, x.add[i]); sent.add(h); }); const was = V.get(q); if ((was ? was.rev : 0) === x.prev) V.set(q, { rev: x.rev, t: 0 }); } else V.set(q, { rev: x.rev, t: o.t }); }
  } catch (e) { if (e.status) { await reload(s, r, ops); notSaved(e); } throw e; } finally { waiting--; }
};
/* refused: show what is really stored, so the screen never displays a change that was not saved */
const reload = async (s, r, ops) => {
  const list = await api('POST', 'vals', { want: ops.map(o => ({ s, id: r.id, k: o.k })) }); const have = new Set(list.map(x => x.k)); const stored = R[s].get(r.id);
  if (!stored) { sync(); return; } if (stored !== r) R[s].set(r.id, r); ops.forEach(o => { if (!have.has(o.k)) { if (HK(s, r.id, o.k)) setPart(s, r, o.k, []); else setPart(s, r, o.k, undefined); V.delete(vk(s, r.id, o.k)); } }); mark(list); ingest(list);
  if (s === 'co' && A.co && A.co.id === r.id) { if (A.co !== r) A.co = r; await books(r); A.rebuild(true); }
};
let told = 0; const notSaved = e => { if (Date.now() - told < 1500) return; told = Date.now(); setTimeout(async () => { A.route(); U.toast('Not saved'); await U.modal({ title: 'Your last change was not saved', ok: 'OK', cancel: 'Close', body: `<p class="mlead">${esc(e.message)}${e.status === 409 ? ' The page now shows the latest version. Check it, then make your change again.' : ' The page shows what is stored.'}</p>` }); }, 50); };
window.addEventListener('unhandledrejection', e => { if (e.reason && e.reason.team) e.preventDefault(); });
window.addEventListener('beforeunload', e => { if (waiting) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- the app's storage functions ---------- */
let ready, go; ready = new Promise(r => go = r);
const loadAll = async () => { const x = await api('GET', 'all'); rev = x.rev; T.people = x.people; T.bk = x.backup; mark(x.vals); ingest(x.vals); };
A.dbAll = async () => { await ready; return A.cos = [...R.co.values()]; };
A.dbPut = async rec => { if (!R.co.has(rec.id) && !T.me.owner) throw err('Only the owner can add a company. Ask them to add it and give you access.'); await save('co', rec); R.co.set(rec.id, rec); if (!T.people[rec.id]) T.people[rec.id] = [{ id: T.me.id, name: T.me.name, role: A.ROLES[0] }]; };
A.saveCo = co => save('co', co); A.saveCfg = async () => { if (A.co) { A.co.cfg = A.cfg(); await save('co', A.co); } };
A.removeCompany = async id => { try { await api('POST', 'remove', { id }); } catch (e) { if (e.status) { U.toast(e.message); return; } throw e; } drop('co', id); if (A.co && A.co.id === id) { A.co = null; A.M = null; } if (A.cos.length) await A.useCompany(A.cos[0].id); else { A.shell(); A.route(); } };
const books = async co => { if (!co.ds || !co.ds.stub) return; const r = await api('GET', 'books?id=' + encodeURIComponent(co.id), null, { res: true }); const ds = await r.json(); co.ds = ds; V.set(vk('co', co.id, 'ds'), { rev: +r.headers.get('x-rev'), t: ds }); };
let opening = 0; T.open = async id => { const n = ++opening, co = R.co.get(id); if (!co) return null; if (co.ds && co.ds.stub) U.toast('Opening ' + co.name + '…'); await books(co); return n === opening ? co : null; };
const own = { ...A.store }; const blob = async (s, id) => { let r; try { r = await api('GET', `blob?s=${s}&id=${encodeURIComponent(id)}`, null, { res: true }); } catch (e) { if (e.status === 404) return null; throw e; } const g = h => decodeURIComponent(r.headers.get(h) || ''); return { id, co: g('x-co'), name: g('x-name'), blob: new Blob([await r.arrayBuffer()], { type: g('x-type') }) }; };
const putBlob = (s, rec, name = '') => api('POST', `blob?s=${s}&id=${encodeURIComponent(rec.id)}&co=${encodeURIComponent(rec.co || '')}&name=${encodeURIComponent(name || rec.name || '')}&type=${encodeURIComponent(rec.blob.type || '')}`, rec.blob.slice(0, rec.blob.size, ''));
/* connections to folders belong to a person's own computer and stay in their browser; files are shared */
A.store = { all: n => n === 'files' ? Promise.resolve([]) : own.all(n), get: (n, id) => n === 'files' ? blob('files', id) : own.get(n, id), put: (n, r) => n === 'files' ? putBlob('files', r) : own.put(n, r), del: (n, id) => n === 'files' ? api('POST', 'blobdel', { s: 'files', id }) : own.del(n, id) };
const fillCM = () => { CM.G = R.cmp.get('__global') || blank('cmp', '__global'); R.cmp.set('__global', CM.G); CM.S.cmp.clear(); R.cmp.forEach((r, id) => CM.S.cmp.set(id, r)); CM.C = {}; R.cmp.forEach((r, id) => { if (id !== '__global') CM.C[id] = r; }); CM.S.docm.clear(); R.docm.forEach((r, id) => CM.S.docm.set(id, r)); CM.D = Object.fromEntries(R.docm); };
CM.load = () => CM.ready || (CM.ready = ready.then(fillCM));
CM.put = async (s, rec) => { if (s === 'docb') { await putBlob('docb', rec, rec.blob.name); CM.S.docb.set(rec.id, rec); return; } CM.S[s].set(rec.id, rec); await save(s, rec); };
CM.del = async (s, id) => { await api('POST', 'blobdel', { s, id }); CM.S[s].delete(id); if (s === 'docm') drop('docm', id); };
CM.blob = async id => { const m = CM.S.docb.get(id); if (m) return m.blob; const b = await blob('docb', id); if (b) CM.S.docb.set(id, b); return b && b.blob; };
CM.people = cid => T.people[cid] || [{ id: T.me.id, name: T.me.name }];

/* ---------- who is working ---------- */
A.users = () => A.co && T.people[A.co.id] || [{ id: T.me.id, name: T.me.name, role: T.me.owner ? A.ROLES[0] : A.ROLES[3] }];
A.user = () => A.users().find(u => u.id === T.me.id) || { id: T.me.id, name: T.me.name || 'Guest', role: A.ROLES[T.me.owner ? 0 : 3] };
A.setUser = () => { }; T.role = id => { const p = (T.people[id] || []).find(u => u.id === T.me.id); return p ? A.ROLES.indexOf(p.role) : T.me.owner ? 0 : 3; };
T.who = el => { const u = A.user(); el.hidden = !T.me.id; el.innerHTML = `<a class="tme" href="#/account" title="Your account"><span class="ua">${esc((T.me.name || '?').slice(0, 1).toUpperCase())}</span><span>${esc(T.me.name)}${A.co ? ' · ' + esc(u.role) : ''}</span></a>`; };

/* ---------- changes made by others ---------- */
const typing = () => { const a = document.activeElement; return !$('#modal').hidden || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#view')) || !!document.querySelector('#drill.open'); };
let polling = false; TS.poll = async () => {
  if (polling || waiting || !T.me.id || typing() || ($('#team') && !$('#team').hidden)) return; polling = true;
  try {
    const x = await raw('GET', 'changes?since=' + rev).then(r => r.json()); if (waiting || typing()) return; bar('');
    const mine = p => JSON.stringify(Object.entries(p).map(([c, l]) => [c, (l.find(u => u.id === T.me.id) || {}).role]).sort()); if (mine(x.people) !== mine(T.people)) { location.reload(); return; }
    const want = x.list.filter(c => (V.get(vk(c.s, c.id, c.k)) || { rev: 0 }).rev < c.rev); const gone = x.gone.filter(g => g.k ? V.has(vk(g.s, g.id, g.k)) : R[g.s].has(g.id)).filter(g => !g.k || !x.list.some(c => c.s === g.s && c.id === g.id && c.k === g.k)); T.people = x.people; T.bk = x.backup;
    let list = []; for (let i = 0; i < want.length; i += 2000) list = list.concat(await raw('POST', 'vals', { want: want.slice(i, i + 2000) }).then(r => r.json())); if (waiting || typing()) return;
    gone.forEach(g => drop(g.s, g.id, g.k)); mark(list); ingest(list); rev = x.rev; BK.badge(); const real = [...list.filter(c => !HK(c.s, c.id, c.k)), ...gone]; if (!real.length) return;
    if (A.co && !R.co.has(A.co.id)) { U.toast('This company was removed'); location.reload(); return; }
    const here = A.co && real.filter(c => c.s === 'co' && c.id === A.co.id); if (here && here.length) { await books(A.co); A.rebuild(true); } const m = $('#main').scrollTop; A.route(); $('#main').scrollTop = m; const by = [...new Set(real.map(c => c.by))].filter(n => n && n !== T.me.name); if (by.length) U.toast(`Updated with changes by ${by.join(', ')}`);
  } catch (e) { if (e.status === 401) signIn(); else if (e.net) bar('No connection to the office computer. You can look at this page, but changes are not saved until it is back.'); } finally { polling = false; }
};
setInterval(() => { if (document.visibilityState === 'visible') TS.poll(); }, 10000); window.addEventListener('focus', () => TS.poll());

/* ---------- sign-in screens ---------- */
const box = html => { let t = $('#team'); if (!t) { t = document.createElement('div'); t.id = 'team'; document.body.appendChild(t); } t.hidden = false; t.innerHTML = `<div class="tbox"><div class="tbrand">Patel Consultancy</div>${html}</div>`; document.querySelector('.app').inert = true; const f = t.querySelector('input'); if (f) f.focus(); return t; };
const form = (t, f) => t.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); const b = t.querySelector('form .btn.pri'), er = t.querySelector('.err'); er.textContent = ''; b.disabled = true; try { await f(k => t.querySelector('#' + k).value); } catch (x) { er.textContent = x.message; b.disabled = false; } });
const inp = (id, l, type = 'text', more = '') => `<label for="${id}">${l}<input id="${id}" type="${type}" required ${more}></label>`; const end = b => `<p class="err" role="alert"></p><button class="btn pri">${b}</button>`; const post = (p, b) => raw('POST', p, b).then(r => r.json()); const out = '<p style="margin-top:16px"><button type="button" class="lnk" id="tout">Sign in as someone else</button></p>'; const bindOut = t => { const b = t.querySelector('#tout'); if (b) b.onclick = async () => { await post('logout', {}); location.reload(); }; };
const codesPage = (codes, next) => { const t = box(`<h1>Save your recovery codes</h1><p>If you lose your phone, each code lets you sign in once. Write them down or print them, and keep them away from your computer. They are shown only now.</p><div class="codes">${codes.map(c => `<span>${esc(c)}</span>`).join('')}</div><button class="btn pri" id="tok">I have saved them</button>`); t.querySelector('#tok').onclick = next; };
const paths = {
  person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 5 0 0 1 16 0v2',
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  plant:'M12 22V9 M12 14Q1 14 2 4Q12 4 12 14 M12 11Q12 2 22 2Q22 11 12 11 M5 21Q12 17 19 21'
};
const icon = name => `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
const field = (id, label, type, autocomplete, glyph) => `<label class="entry">${icon(glyph)}
  <input required id="${id}" type="${type}" placeholder="${label}" aria-label="${label}" autocomplete="${autocomplete}">
  ${type === 'password' ? `<button type="button" aria-label="Show password" class="reveal">${icon('eye')}</button>` : ''}</label>`;
function accessPage(x,next,register) {
  const setup = x.stage === 'setup';
  const show = mode => accessPage(x,next,mode);
  const t = box(`<header class="accessNav"><strong>${icon('plant')} Patel Consultancy</strong>
    <button id="explore">Explore</button><button id="signin" aria-label="Sign in">${icon('person')} Sign in</button></header>
    <div class="canopy">${icon('plant')}<svg class="wave" viewBox="0 0 400 70" preserveAspectRatio="none"><path fill="white" d="M0 43Q80 99 230 41T400 0V70H0Z"/></svg></div>
    <div class="accessBody">
    <h1>${register ? 'Register' : 'Welcome back'}</h1>
    <p>${register ? (setup ? 'Create your team owner account' : 'Join your team by invitation') : 'Sign in to your account'}</p>
    <form>
    ${register ? (setup ? field('tn','Full name','text','name','person') : '<p>Ask your team owner for a temporary password, then sign in to finish registration.</p>') : ''}
    ${!register || setup ? field('tl','Email address','email','username','mail') + field('tp',register?'Password (12+ characters)':'Password','password',register?'new-password':'current-password','lock') : ''}
    ${register ? (setup ? field('tp2','Confirm password','password','new-password','lock') : '') : '<button type="button" id="forgot">Forgot password?</button>'}
    ${end(register && setup ? 'Sign up' : 'Sign in')}</form>
    <div class="divide">or</div>
    <button id="google"><svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.95a5.1 5.1 0 0 1-2.21 3.34v2.77h3.57c2.09-1.93 3.29-4.77 3.29-8.12Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77C12 20 7 18 5.73 14H2v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.73 14a7 7 0 0 1 0-4V7H2a11 11 0 0 0 0 10Z"/><path fill="#EA4335" d="M5.73 10C7 6 12 4 16.2 7.13l3.15-3.15A11 11 0 0 0 2 7Z"/></svg>Continue with Google</button>
    <footer>${register ? 'Already have an account?' : 'Don’t have an account?'} <button id="switchMode">${register ? 'Sign in' : 'Sign up'}</button></footer>
    ${setup && register ? '<label class="restore">Restore a team backup<input type="file" id="tbk" accept=".misteam" hidden></label>' : ''}
    <dialog><h1>Explore Patel Consultancy</h1><p>Connect Tally books, prepare financial statements and review management reports with your team.</p><button>Close</button></dialog></div>`);
  const message = text => t.querySelector('.err').textContent = text;
  if (location.search === '?google=failed') {
    message('Google sign-in failed. Use your activated team email or sign in with your password.');
    history.replaceState(null,'',location.pathname + location.hash);
  }
  $('#signin').onclick = () => show(false);
  $('#switchMode').onclick = () => show(!register);
  const dialog = t.querySelector('dialog');
  $('#explore').onclick = () => dialog.showModal();
  dialog.querySelector('button').onclick = () => dialog.close();
  t.querySelectorAll('.reveal').forEach(b => b.onclick = () => {
    const input = b.previousElementSibling;
    input.type = input.type === 'password' ? 'text' : 'password';
    b.ariaLabel = input.type === 'password' ? 'Show password' : 'Hide password';
  });
  if (!register) $('#forgot').onclick = () => message('Ask your team owner for a temporary password. Owners can run reset-owner.cmd on the office computer.');
  $('#google').onclick = async () => {
    try {
      const result = await raw('GET','google').then(r => r.json());
      if (result.url) location.assign(result.url);
      else message(result.error);
    } catch (e) { message(e.message); }
  };
  form(t, async v => {
    if (register && !setup) return show(false);
    if (register && v('tp') !== v('tp2')) throw new Error('The two passwords are not the same.');
    await post(register ? 'setup' : 'login', { name:register ? v('tn') : undefined, login:v('tl'), password:v('tp') });
    next();
  });
  if (register && setup) $('#tbk').onchange = async e => {
    if (!e.target.files.length) return;
    try { await raw('POST','restore',e.target.files[0]); next(); } catch (e) { message(e.message); }
  };
}
const SC = {
  setup: (x,next) => x.local ? accessPage(x,next,true) : box('<h1>Not set up yet</h1><p>Open this page on the office computer itself to set it up.</p>'),
  login: (x,next) => accessPage(x,next,false),
  code: (x, next) => { const t = box(`<h1>Enter the code from your phone</h1><p>Open your authenticator app and type the 6 digits shown for Patel Consultancy. Without your phone, use one of your recovery codes.</p><form>${inp('tc', 'Code', 'text', 'autocomplete="one-time-code" maxlength="20"')}${end('Continue')}</form>${out}`); form(t, async v => { await post('code', { code: v('tc') }); next(); }); bindOut(t); },
  password: (x, next) => { const t = box(`<h1>Choose your own password</h1><p>It replaces the temporary one. Use at least 12 characters, such as three or four unrelated words.</p><form>${inp('tp', 'New password', 'password', 'autocomplete="new-password"')}${inp('tp2', 'The same password again', 'password', 'autocomplete="new-password"')}${end('Continue')}</form>${out}`); form(t, async v => { if (v('tp') !== v('tp2')) throw new Error('The two passwords are not the same.'); await post('password', { password: v('tp') }); next(); }); bindOut(t); },
  enroll: async (x, next) => { const k = await raw('GET', 'enroll').then(r => r.json()); const q = qrcode(0, 'M'); q.addData(k.uri); q.make(); const t = box(`<h1>Link your phone</h1><p>Install Google Authenticator or Microsoft Authenticator on your phone, choose to add an account, and scan this picture. From then on, signing in needs your password and a code from the phone.</p><div class="qr">${q.createSvgTag({ scalable: true, cellSize: 2, margin: 8 })}</div><p>Cannot scan? Type this key into the app: <code>${esc(k.key.match(/.{4}/g).join(' '))}</code></p><form>${inp('tc', 'The 6 digits the phone shows', 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="8"')}${end('Link phone')}</form>${out}`); form(t, async v => { const r = await post('enroll', { code: v('tc') }); codesPage(r.codes, next); }); bindOut(t); }
};
let signing = null; const signIn = () => signing || (signing = new Promise(done => {
  const next = async () => { let x; try { x = await raw('GET', 'me').then(r => r.json()); } catch (e) { box('<h1>The office computer cannot be reached</h1><p>It may be switched off or without internet. This page keeps trying.</p>'); setTimeout(next, 5000); return; }
    if (x.stage !== 'ok') { try { await SC[x.stage](x, next); } catch (e) { setTimeout(next, 2000); } return; } if (T.me.id && T.me.id !== x.me.id) { waiting = 0; location.reload(); return; } T.me = x.me; const t = $('#team'); if (t) t.hidden = true; document.querySelector('.app').inert = false; signing = null; done(); }; next();
}));
window.addEventListener('DOMContentLoaded', async () => { await signIn(); await loadAll(); go(); });

/* ---------- my account ---------- */
P.account = el => {
  el.innerHTML = `<div class="view"><div class="phx"><div class="ph"><h1>Your account</h1><p>${esc(T.me.name)} · ${esc(T.me.login)}</p></div><button class="btn" id="tso">Sign out</button></div>
   <div class="panel"><div class="hd"><h2>Change password</h2></div><div class="bd"><form id="tpf" class="cform"><label>Present password<input class="cli" id="po" type="password" autocomplete="current-password" required></label><label>New password, at least 12 characters<input class="cli" id="pn" type="password" autocomplete="new-password" required></label><label>New password again<input class="cli" id="pn2" type="password" autocomplete="new-password" required></label><div class="ctrls"><button class="btn pri">Change password</button></div></form><p class="hint">Other computers where you are signed in are signed out.</p></div></div>
   <div class="panel"><div class="hd"><h2>Second step</h2></div><div class="bd"><p style="margin:0">Your phone is linked. Recovery codes left: ${T.me.codes}. ${T.me.owner ? 'If you lose the phone and the codes, run <b>reset-owner.cmd</b> on the office computer.' : 'If you lose your phone, the owner can unlink it so that you link a new one.'}</p></div></div></div>`;
  $('#tso').onclick = async () => { try { await post('logout', {}); } catch (e) { U.toast(e.message); return; } location.hash = '#/'; location.reload(); };
  $('#tpf').onsubmit = async e => { e.preventDefault(); if ($('#pn').value !== $('#pn2').value) return U.toast('The two new passwords are not the same'); try { await api('POST', 'password', { old: $('#po').value, password: $('#pn').value }); P.account(el); U.toast('Password changed'); } catch (x) { U.toast(x.message); } };
};

/* ---------- people: who may sign in, and which companies they see ---------- */
P.setUsers = async el => {
  if (!T.me.owner) { el.innerHTML = `<div class="panel tpanel"><div class="tbar"><b class="tt">People with access to this company</b></div><table class="dt flat"><tbody>${A.users().map(u => `<tr><td class="nm">${esc(u.name)}</td><td class="l">${esc(u.role)}</td></tr>`).join('')}</tbody></table><div class="tfoot">The owner adds people and sets their roles.</div></div>`; return; }
  let x; try { x = await api('GET', 'team'); } catch (e) { el.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; return; } if (!el.isConnected) return;
  const st = u => u.off ? '<span class="pill p-mute">Switched off</span>' : u.locked ? '<span class="pill p-bad">Locked for 15 minutes</span>' : u.waiting ? '<span class="pill p-mute">Has a temporary password</span>' : u.phone ? '<span class="pill p-good">Active</span>' : '<span class="pill p-mute">Phone not linked</span>';
  el.innerHTML = `<div class="panel tpanel"><div class="tbar"><b class="tt">People</b><span class="sp"></span><button class="btn sm pri" id="uadd">+ Add person</button></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Person</th><th class="l">Status</th><th class="l">Last sign-in</th><th class="l">Companies and roles</th><th class="l"></th></tr></thead><tbody>${x.users.map(u => `<tr><td class="nm">${esc(u.name)}<small class="mut">${esc(u.login)}</small></td><td class="l nr">${st(u)}</td><td class="l nr">${esc(when(u.last))}</td><td class="l" style="white-space:normal">${u.owner ? 'Owner: every company' : `<div class="tacc">${A.cos.map(c => `<label>${esc(c.name)}<select class="sm" data-ac="${esc(u.id)}" data-c="${esc(c.id)}" aria-label="${esc(u.name)} in ${esc(c.name)}"><option value="">No access</option>${A.ROLES.map((r, i) => `<option value="${i}"${u.access[c.id] === i ? ' selected' : ''}>${r}</option>`).join('')}</select></label>`).join('') || 'Add a company first'}</div>`}</td><td class="l nr">${u.owner ? '' : `<button class="lnk" data-p="password" data-u="${esc(u.id)}">New password</button> <button class="lnk" data-p="phone" data-u="${esc(u.id)}">Lost phone</button> <button class="lnk bad" data-p="off" data-u="${esc(u.id)}">${u.off ? 'Switch on' : 'Switch off'}</button>`}</td></tr>`).join('')}</tbody></table></div>
    <div class="tfoot"><b>Super Admin:</b> everything in that company. <b>Finance Manager:</b> also deletes adjustments and verifies filings. <b>Accountant:</b> enters and maps. <b>Management Viewer:</b> only looks.</div></div>
   <details class="panel rmv"><summary class="hd"><h2>Recent activity</h2></summary><div class="tscroll" style="max-height:420px"><table class="dt flat"><tbody>${x.log.map(l => `<tr><td class="l nr">${esc(when(l.at))}</td><td class="l">${esc(l.name || '–')}</td><td class="l">${esc(l.act)}</td><td class="l">${esc(l.target)}</td><td class="l" style="white-space:normal">${esc(l.detail)}</td></tr>`).join('')}</tbody></table></div></details>`;
  const again = () => P.setUsers(el); const person = async b => { try { return await api('POST', 'person', b); } catch (e) { U.toast(e.message); return null; } };
  const show = (n, l, pw) => U.modal({ title: `Temporary password for ${n}`, ok: '', cancel: 'Done', body: `<p class="mlead">Give this to ${esc(n)} by phone or in person, not in the same message as the web address. It works for 7 days, is shown only now, and is replaced at the first sign-in.</p><p>Email: <b>${esc(l)}</b></p><p class="tpw">${esc(pw)}</p>` });
  $('#uadd').onclick = async () => { const f = await U.modal({ title: 'Add person', ok: 'Add', body: '<label class="fl" for="un"><span>Name</span><input id="un" class="in" autocomplete="off"></label><label class="fl" for="ue"><span>Email (used to sign in)</span><input id="ue" class="in" type="email" autocomplete="off"></label>', submit: b => { const n = b.querySelector('#un').value.trim(), e = b.querySelector('#ue').value.trim(); return !n ? 'Enter a name.' : !/^\S+@\S+\.\S+$/.test(e) ? 'Enter a full email address.' : { n, e }; } }); if (!f) return; const r = await person({ act: 'add', name: f.n, login: f.e }); if (!r) return; await show(f.n, f.e, r.password); await again(); U.toast('Now choose which companies ' + f.n + ' may see'); };
  el.querySelectorAll('[data-ac]').forEach(s => s.onchange = async () => { const r = await person({ act: 'access', id: s.dataset.ac, co: s.dataset.c, role: s.value === '' ? null : +s.value }); if (r) U.toast('Access saved'); again(); });
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { const u = x.users.find(z => z.id === b.dataset.u), a = b.dataset.p; const t = a === 'password' ? ['Give a new temporary password?', `${u.name}'s present password stops working and they are signed out.`] : a === 'phone' ? ['Unlink the lost phone?', `Make sure it is really ${u.name} who asks. They get a temporary password, choose a new one and link their new phone.`] : u.off ? ['Switch this person on?', `${u.name} can sign in again, with the same access.`] : ['Switch this person off?', `${u.name} is signed out at once and cannot sign in. What they did stays in the history.`]; if (!await U.modal({ title: t[0], ok: 'Continue', danger: a !== 'password' && !u.off, body: `<p class="mlead">${esc(t[1])}</p>` })) return; const r = await person({ act: a, id: u.id, off: !u.off }); if (r && r.password) await show(u.name, u.login, r.password); again(); });
};

/* ---------- backup of the shared database, and bringing in companies from the single-computer version ---------- */
BK.auto = async () => null;
BK.badge = () => { const s = document.querySelector('.sfoot'); if (!s || !T.me.id) return; const b = T.bk, d = b.at ? Math.floor((Date.now() - Date.parse(b.at)) / 864e5) : null; const late = T.me.owner && (!b.ok || d > 2 || !b.to || !b.copied); s.innerHTML = `<a class="lnk bkl${late ? ' late' : ''}" href="#/backup">${!b.at ? 'No backup yet' : !b.ok ? 'Backup problem' : late && d <= 2 ? 'Backup needs a second folder' : d < 1 ? 'Backed up today' : `Last backup ${d} day${d > 1 ? 's' : ''} ago`}</a>`; };
/* old profile names become this version's people where the name is the same, else stay as plain names */
const bring = async B => {
  let n = 0; const skipped = []; const send = async ops => { if (ops.length) await api('POST', 'save', { ops }, { imp: true }); }; const opsOf = (s, r) => [...parts(s, r)].map(([k, v]) => HK(s, r.id, k) ? { s, id: r.id, k, add: v } : { s, id: r.id, k, v }); const file = async (s, r, name) => { try { await putBlob(s, r, name); } catch (e) { if (e.status !== 409) throw e; } };
  const done = new Set(); for (const c of B.recs.co) { if (R.co.has(c.id)) { skipped.push(c.name); continue; } for (const f of B.recs.files.filter(f => f.co === c.id)) await file('files', f); const p = parts('co', c); if (!c.ds) p.delete('ds'); await send([...p].map(([k, v]) => HK('co', c.id, k) ? { s: 'co', id: c.id, k, add: v } : { s: 'co', id: c.id, k, v }));
    const m = B.recs.cmp.find(z => z.id === c.id); if (m && !R.cmp.has(c.id)) { const us = (c.cfg && c.cfg.users) || []; Object.entries(m.assign || {}).forEach(([k, v]) => { const o = us.find(u => 'id:' + u.id === v); if (o) m.assign[k] = o.name === T.me.name ? 'id:' + T.me.id : o.name; }); await send(opsOf('cmp', m)); } done.add(c.id); n++; }
  const G = B.recs.cmp.find(z => z.id === '__global'); if (G && done.size) { const g = R.cmp.get('__global') || blank('cmp', '__global'), has = new Set(g.types.map(t => t.c)); const ops = [{ k: 'types', v: [...g.types, ...(G.types || []).filter(t => !has.has(t.c))] }, { k: 'ext', v: { ...G.ext, ...g.ext } }].map(o => ({ s: 'cmp', id: '__global', base: (V.get(vk('cmp', '__global', o.k)) || { rev: 0 }).rev, ...o })); const hist = (G.hist || []).filter(h => !h.client || done.has(h.client)); if (hist.length) ops.push({ s: 'cmp', id: '__global', k: 'hist', add: hist }); await send(ops); }
  for (const d of B.recs.docm) { if (R.docm.has(d.id) || (d.link && !done.has(d.link.cid))) continue; const b = B.recs.docb.find(z => z.id === d.id); if (b) await file('docb', b, d.name); await send([{ s: 'docm', id: d.id, k: 'v', v: d }]); } return { n, skipped };
};
P.backup = async el => {
  const b = T.bk; const line = b.at ? `${b.ok ? 'Last backup' : 'Last try'} ${esc(when(b.at))}` : 'No backup yet'; const hd = `<div class="phx"><div class="ph"><h1>Backup</h1><p>${line}</p></div></div>`;
  if (!T.me.owner) { el.innerHTML = `<div class="view">${hd}<div class="help">Everything is stored on the office computer, which makes a backup every day. The owner looks after it.</div></div>`; return; }
  let x; try { x = await api('GET', 'me'); } catch (e) { x = {}; } if (!el.isConnected) return;
  el.innerHTML = `<div class="view">${hd}${b.msg ? `<div class="notice bad">${esc(b.msg)}</div>` : ''}
   <div class="panel"><div class="hd"><h2>Daily backup</h2>${b.ok && b.copied ? '<span class="pill p-good">On</span>' : '<span class="pill p-bad">Not safe yet</span>'}</div><div class="bd"><p style="margin:0 0 12px;max-width:80ch">The office computer makes one checked backup a day and keeps the last 30. ${b.to ? `A copy goes to <b>${esc(b.to)}</b>.` : 'They are only on that computer. Add a second folder that is copied off it, such as a synced Google Drive or OneDrive folder, or a damaged computer would take the backups with it.'}</p>
    ${x.local ? `<form id="bkf" class="cform"><label>Second folder (full path, from File Explorer)<input class="cli" id="bkto" value="${esc(b.to || '')}" placeholder="C:\\Users\\…\\Google Drive\\MIS backup"></label><div class="ctrls"><button class="btn">Save folder and back up</button></div></form>` : '<p class="hint">The second folder can only be chosen at the office computer itself.</p>'}<div class="ctrls" style="margin-top:12px"><button class="btn pri" id="bknow">Back up now</button></div><p class="hint">Backup files hold every company's accounts and are not password-protected. Keep them where only you can open them.</p></div></div>
   <div class="panel"><div class="hd"><h2>If the office computer is damaged</h2></div><div class="bd"><p style="margin:0;max-width:80ch">Copy the project folder to the new computer, start the team MIS there, and choose “Bring back a team backup” on its first page. Everyone signs in as before.</p></div></div>
   <div class="panel"><div class="hd"><h2>Bring in companies from the single-computer version</h2></div><div class="bd"><p style="margin:0 0 12px;max-width:80ch">In that version, open Backup & restore and download a backup file. Choose it here. Companies that are already here are left as they are.</p><label class="btn">Choose backup file<input type="file" id="bkin" accept=".misbackup" hidden></label><div id="bkres"></div></div></div></div>`;
  const go = async to => { try { T.bk = await api('POST', 'backup', to === undefined ? {} : { to }); U.toast(T.bk.msg || 'Backup made and checked'); BK.badge(); } catch (e) { U.toast(e.message); return; } P.backup(el); };
  $('#bknow').onclick = () => go(); if ($('#bkf')) $('#bkf').onsubmit = e => { e.preventDefault(); go($('#bkto').value); };
  $('#bkin').onchange = async e => { const f = e.target.files[0], o = $('#bkres'); e.target.value = ''; if (!f) return; o.innerHTML = '<div class="notice">Reading the backup…</div>'; try { const B = await BK.read(f); o.innerHTML = ''; if (!await U.modal({ title: 'Bring in these companies?', ok: 'Bring in', body: `<table class="dt flat"><tbody>${B.recs.co.map(c => `<tr><td class="l"><b>${esc(c.name)}</b></td><td class="l">${R.co.has(c.id) ? 'Already here: left as it is' : 'Will be added'}</td></tr>`).join('')}</tbody></table><p class="hint">Only you see them until you give others access under Settings › Users & roles.</p>` })) return; o.innerHTML = '<div class="notice">Saving on the office computer…</div>'; const r = await bring(B); sessionStorage.setItem('cb-restored', String(r.n)); location.hash = '#/companies'; location.reload(); } catch (x) { o.innerHTML = `<div class="notice bad">${esc(x.message)}</div>`; } };
};
})();
