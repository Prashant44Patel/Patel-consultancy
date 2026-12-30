/* App shell: companies (stored only in this browser), navigation, period, routing, drill levels. */
(() => {
'use strict';
const A = window.A = { M: null, co: null, cos: [], st: { a: 0, b: 0 } };
const $ = U.$, esc = U.esc, I = U.ICON;

/* ---------- storage: IndexedDB in this browser only ---------- */
const DBN = 'colonel-books', STORE = 'co';
A.prefKey = name => A.accountId ? 'patel:' + A.accountId + ':' + name : name;
const databaseName = () => A.dashboardDemo ? 'patel-dashboard-demo' : A.prefKey(DBN);
/* v3 adds each company's reference files (files) and its connected data folder (dirs); v2 adds the compliance stores (records, document details, original documents) beside the companies */
let idbP = null;
const idb = async () => {
  if (A.authReady) await A.authReady;
  return idbP || (idbP = new Promise((res, rej) => { const r = indexedDB.open(databaseName(), 3); r.onupgradeneeded = () => { const d = r.result; [STORE, 'cmp', 'docm', 'docb', 'files', 'dirs'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); }); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); idbP = null; }; res(r.result); }; r.onerror = () => { idbP = null; rej(r.error); }; r.onblocked = () => { idbP = null; rej(new Error('Close other tabs of this app and reload')); }; }));
};
A.idb = idb;
const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const s = t.objectStore(STORE); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
A.dbAll = () => tx('readonly', s => s.getAll());
A.dbPut = rec => tx('readwrite', s => s.put(rec));
A.dbDel = id => tx('readwrite', s => s.delete(id));
/* small key-value stores beside the companies; kept in memory when this browser blocks storage */
const mem = { files: new Map(), dirs: new Map() };
A.store = { all: async n => { if (A.noDB || (A.co && A.co.test)) return [...mem[n].values()]; const d = await idb(); return new Promise((ok, no) => { const r = d.transaction(n).objectStore(n).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  get: async (n, id) => { if (A.noDB || (A.co && A.co.test)) return mem[n].get(id); const d = await idb(); return new Promise((ok, no) => { const r = d.transaction(n).objectStore(n).get(id); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  put: async (n, rec) => { if (A.noDB || (A.co && A.co.test)) { mem[n].set(rec.id, rec); return; } const d = await idb(); return new Promise((ok, no) => { const t = d.transaction(n, 'readwrite'); t.objectStore(n).put(rec); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); },
  del: async (n, id) => { mem[n].delete(id); if (A.noDB || (A.co && A.co.test)) return; const d = await idb(); return new Promise((ok, no) => { const t = d.transaction(n, 'readwrite'); t.objectStore(n).delete(id); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); } };
A.saveCo = async co => { if (co.test || A.noDB) return; try { await A.dbPut(co); } catch (e) { A.noDB = true; } };
A.saveCfg = async () => { if (!A.co) return; A.co.cfg = A.cfg(); if (!A.co.test && !A.noDB) { try { await A.dbPut(A.co); } catch (e) { A.noDB = true; } } };
A.cfg = () => A.co.cfg || (A.co.cfg = {});
A.slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/* ---------- company + model ---------- */
/* the period the user chose for a company stays until the user changes it; kept per company in this browser, by month */
A.keepPer = () => { try { localStorage.setItem(A.prefKey('cb-per-' + A.co.id), A.M.months[A.st.a].key + '|' + A.M.months[A.st.b].key); } catch (e) { } };
A.ownPer = () => { try { const [a, b] = (localStorage.getItem(A.prefKey('cb-per-' + A.co.id)) || '').split('|').map(k => A.M.months.findIndex(m => m.key === k)); return a >= 0 && b >= a ? [a, b] : null; } catch (e) { return null; } };
A.rebuild = (keepPeriod) => {
  if (!A.co.ds) { A.M = null; A._M0 = null; A.st.a = A.st.b = 0; return; } /* added, books not imported yet */
  const t0 = performance.now(); A.M = E.model(A.co.ds, A.cfg()); A.M.ext = A.co.ext || null; A.M.company = A.co.name || A.M.company; A._M0 = null; A.buildMs = performance.now() - t0;
  if (!keepPeriod) { const own = A.ownPer(); A.st.b = own ? own[1] : A.M.NM - 1; A.st.a = own ? own[0] : fyStart(A.st.b); }
  A.st.a = Math.min(A.st.a, A.M.NM - 1); A.st.b = Math.min(A.st.b, A.M.NM - 1);
};
/* Tally-only model (no manual stock values or adjustments): the "original" figures and the checks against Tally */
A.misM = () => { if (!A.M) return null; const F = A.M.full || A.M; return F._mis || (F._mis = E.misModel(F)); }; /* MIS pages: without branch transfers */
/* the dashboard shows either view; the choice is kept per company in this browser */
A.dashIct = () => { try { return localStorage.getItem(A.prefKey('cb-dash-bt-' + A.co.id)) === 'in' ? 'in' : 'out'; } catch (e) { return A._dashIct || 'out'; } };
A.setDashIct = v => { A._dashIct = v; try { localStorage.setItem(A.prefKey('cb-dash-bt-' + A.co.id), v); } catch (e) { } A.route(); };
A.ictText = (a, b) => { const x = A.misM().ict; if (!x) return ''; const s = x.sales(a, b), p = x.purch(a, b), d = p - s; if (Math.abs(s) < 0.5 && Math.abs(p) < 0.5) return ''; return `<b>Branch transfers are left out</b> of this report for ${esc(A.rangeLabel(a, b))}: sales ${U.cmp(s)}, purchases and costs ${U.cmp(p)}. The Profit & Loss page still includes them, as Tally does.${Math.abs(d) >= Math.max(100, Math.abs(s) / 1000) ? ` The two sides differ by ${U.inr(Math.abs(d))}, so profit here is ${d > 0 ? 'higher' : 'lower'} than in the Profit & Loss by that amount, before any stock effect (usually goods still on the way).` : ''}`; };
A.sysM = () => !A.M ? null : !A.M.overrides ? A.M.full || A.M : (A._M0 || (A._M0 = E.model(A.co.ds, A.cfg(), { system: true })));
A.checks = () => {
  const out = E.checks(A.sysM()); const M = A.M.full || A.M;
  if (M.overrides) {
    const M0 = A.sysM(); const bd = M.months.map((m, k) => ({ m: m.label, d: E.bs(M, k).diff - E.bs(M0, k).diff })).filter(x => Math.abs(x.d) > 1);
    out.push({ k: 'man', ok: false, warn: true, l: 'Manual stock values and adjustments are applied on top of Tally', d: `${M.nAdj} adjustment${M.nAdj === 1 ? '' : 's'} and ${M.overrides - M.nAdj} stock value${M.overrides - M.nAdj === 1 ? '' : 's'}. The checks above compare the Tally figures; reports show the adjusted figures.${bd.length ? ' The adjusted balance sheet does not balance in ' + bd.map(x => x.m).join(', ') + '.' : ' The adjusted balance sheet still balances every month.'}`, go: '#/adjust/entries' });
  }
  return out;
};
/* ---------- people and permissions (kept with the company in this browser) ---------- */
A.ROLES = ['Super Admin', 'Finance Manager', 'Accountant', 'Management Viewer'];
const PERM = { adjust: [0, 1, 2], stock: [0, 1, 2], delete: [0, 1], users: [0], mapping: [0, 1, 2] };
A.users = () => { const c = A.cfg(); if (!c.users || !c.users.length) c.users = [{ id: 'u1', name: 'Owner', role: 'Super Admin' }]; return c.users; };
A.user = () => { if (!A.co) return { id: 'u0', name: 'Guest', role: 'Management Viewer' }; const us = A.users(); let id = null; try { id = localStorage.getItem(A.prefKey('cb-user-' + A.co.id)); } catch (e) { } return us.find(u => u.id === id) || us[0]; };
A.setUser = id => { try { localStorage.setItem(A.prefKey('cb-user-' + A.co.id), id); } catch (e) { } A.uid = id; };
A.can = act => { const r = A.ROLES.indexOf(A.user().role); return (PERM[act] || []).includes(r); };
A.who = () => { const u = A.user(); return `${u.name} (${u.role})`; };
const fyStart = b => { const M = A.M; let a = b; while (a > 0 && M.months[a].m !== 3) a--; return a; };
A.fyStart = fyStart;
A.useCompany = async (id) => {
  let rec = A.cos.find(c => c.id === id); if (!rec) return;
  if (A.team) { rec = await A.team.open(id); if (!rec) return; } /* the shared books are fetched when a company is opened */
  A.co = rec; A.rebuild(); if (!A.dashboardDemo) { try { localStorage.setItem(A.prefKey('cb-last'), id); } catch (e) { } }
  shell(); route(); if (P.folderAuto) P.folderAuto();
};
const freeId = n => { const b = A.slug(n) || 'company'; let id = b, i = 2; while (A.cos.some(c => c.id === id)) id = b + '-' + i++; return id; };
/* a company can be set up before its books arrive: reference MIS, data folder and people come first or later */
A.newCompany = async (name, cfg = {}) => {
  name = String(name || '').trim(); if (!name) throw new Error('Give the company a name'); if (A.cos.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error('A company with this name is already here');
  const rec = { id: freeId(name), name, ds: null, cfg, syncs: [], createdAt: new Date().toISOString() };
  try { if (A.noDB) throw new Error('no storage'); await A.dbPut(rec); } catch (e) { if (A.team) throw e; A.noDB = true; U.toast('This browser blocks local storage here, so the company is kept only until the page closes'); }
  A.cos = A.cos.filter(c => c.id !== rec.id).concat([rec]); await A.useCompany(rec.id); return rec;
};
/* books go to the company that already holds this Tally company, else to the open company when it has none, else to a new one */
A.addCompany = async (ds, report) => {
  const tn = ds.company || 'Company'; const prev = A.cos.find(c => c.ds && (c.tally || c.name) === tn) || (A.co && !A.co.ds ? A.co : A.cos.find(c => !c.ds && c.name.toLowerCase() === tn.toLowerCase()));
  const id = prev ? prev.id : freeId(tn);
  const rec = { ...(prev || {}), id, name: prev ? prev.name : tn, tally: tn, ds, cfg: prev ? prev.cfg : {}, importedAt: ds.importedAt, report, syncs: [...(prev && prev.syncs || []), { at: ds.importedAt, kind: 'Manual import', files: ds.files.map(f => f.name), ok: true, months: ds.months.length, vouchers: ds.vouchers.length }].slice(-30) };
  try { if (A.noDB) throw new Error('no storage'); await A.dbPut(rec); A.cos = await A.dbAll(); }
  catch (e) { if (A.team) throw e; A.noDB = true; A.cos = A.cos.filter(c => c.id !== id).concat([rec]); U.toast('This browser blocks local storage here, so the company is kept only until the page closes'); }
  await A.useCompany(id);
};
A.removeCompany = async id => { try { if (!A.noDB) await A.dbDel(id); } catch (e) { } try { for (const f of await A.store.all('files')) if (f.co === id) await A.store.del('files', f.id); await A.store.del('dirs', id); } catch (e) { } A.cos = A.cos.filter(c => c.id !== id); if (A.co && A.co.id === id) { A.co = null; A.M = null; } if (A.cos.length) await A.useCompany(A.cos[0].id); else { shell(); route(); } };

/* ---------- period ---------- */
A.periodLabel = () => { const M = A.M; if (!M) return ''; const a = M.months[A.st.a], b = M.months[A.st.b]; return A.st.a === A.st.b ? b.long : `${a.label} – ${b.label}`; };
A.span = () => A.st.b - A.st.a + 1;
A.prevRange = () => { const n = A.span(), a = A.st.a - n, b = A.st.a - 1; return a >= 0 ? [a, b] : null; };

/* ---------- navigation ---------- */
const NAV = [
  { k: 'cos', l: 'Companies', i: I.cos, kids: [['coall', 'All companies', '#/companies'], ['coref', 'Reference MIS', '#/company/reference'], ['cosrc', 'Number sources', '#/company/sources'], ['cofold', 'Data folder', '#/company/folder'], ['cobk', 'Backup & restore', '#/backup']] },
  { k: 'dash', l: 'Dashboard', i: I.dash, h: '#/' },
  { k: 'agents', l: 'Agents', i: I.agent, h: '#/agents' },
  { k: 'reports', l: 'Tally Reports', i: I.fs, h: '#/reports' },
  { k: 'ai', l: 'AI Assistant', i: I.spark || I.chat, h: '#/ai' },
  { k: 'fs', l: 'Financial Statements', i: I.fs, kids: [['pl', 'Profit & Loss', '#/pl'], ['bs', 'Balance Sheet', '#/bs'], ['cfs', 'Cash Flow Statement', '#/cfs']] },
  { k: 'mis', l: 'MIS', i: I.mis, kids: [['mis', 'Standard MIS', '#/mis'], ['bmis', 'Company MIS', '#/bmis'], ['bmisch', 'Channel P&L', '#/bmis/channels'], ['ue', 'Unit Economics', '#/ue'], ['bmiscfg', 'Configure MIS', '#/bmis/config']] },
  { k: 'rep', l: 'Reports', i: I.rep, kids: [['sales', 'Customer-wise Sales', '#/sales']] },
  { k: 'inv', l: 'Inventory & SKU', i: I.box || I.rep, kids: [['skum', 'SKU Master', '#/sku'], ['skus', 'SKU-wise Sales & COGS', '#/sku/sales'], ['skur', 'SKU Reconciliation', '#/sku/recon'], ['skuu', 'Item-wise sales uploads', '#/sku/uploads'], ['skumap', 'Tally item mapping', '#/sku/map']] },
  { k: 'adjm', l: 'Adjustments', i: I.adj, kids: [['stock', 'Stock updates', '#/adjust/stock'], ['adje', 'Manual adjustments', '#/adjust/entries'], ['audit', 'Audit trail', '#/adjust/audit']] },
  { k: 'comp', l: 'GST & Tax Compliance', i: I.comp, kids: [['cdash', 'Compliance dashboard', '#/comp'], ['ctrack', 'Compliance tracker', '#/comp/tracker'], ['cup', 'Upload & verify', '#/comp/upload'], ['cdocs', 'Document repository', '#/comp/docs'], ['ccal', 'Calendar & alerts', '#/comp/calendar'], ['crep', 'Compliance reports', '#/comp/reports'], ['cset', 'Compliance setup', '#/comp/setup']] },
  { k: 'ar', l: 'Accounts Receivable', i: I.ar, kids: [['ar', 'Customer-wise Receivables', '#/ar'], ['arage', 'AR Ageing', '#/ar/ageing']] },
  { k: 'ap', l: 'Accounts Payable', i: I.ap, kids: [['ap', 'Vendor-wise Payables', '#/ap'], ['apage', 'AP Ageing', '#/ap/ageing']] },
  { k: 'close', l: 'Month-End Close', i: I.close, h: '#/close', soon: 'P3' },
  { k: 'set', l: 'Settings', i: I.gear, h: '#/settings' }
];
const SOON = {};
const curKey = () => { const r = (location.hash.replace(/^#\/?/, '') || '').split('/'); if (!r[0]) return 'dash'; if (r[0] === 'companies') return 'coall'; if (r[0] === 'backup') return 'cobk'; if (r[0] === 'company') return ({ sources: 'cosrc', folder: 'cofold' })[r[1]] || 'coref'; if (r[0] === 'chat') return 'ai'; if (r[0] === 'ar') return r[1] === 'ageing' ? 'arage' : 'ar'; if (r[0] === 'ap') return r[1] === 'ageing' ? 'apage' : 'ap'; if (r[0] === 'settings') return 'set'; if (r[0] === 'party') return r[1] === 'ap' ? 'ap' : 'ar'; if (r[0] === 'comp') return ({ tracker: 'ctrack', upload: 'cup', docs: 'cdocs', calendar: 'ccal', reports: 'crep', setup: 'cset', audit: 'cset' })[r[1]] || 'cdash'; if (r[0] === 'sku') return ({ sales: 'skus', recon: 'skur', uploads: 'skuu', map: 'skumap' })[r[1]] || 'skum'; if (r[0] === 'adjust') return r[1] === 'stock' ? 'stock' : r[1] === 'audit' ? 'audit' : 'adje'; if (r[0] === 'bmis') return r[1] === 'channels' ? 'bmisch' : r[1] === 'config' ? 'bmiscfg' : 'bmis'; return r[0]; };
const shell = () => {
  const k = curKey(); const M = A.M;
  /* sidebar dropdowns: the group of the page you are on opens; a group you open or close stays so until you move to another page */
  if (A.navK !== k) { A.navK = k; const g = NAV.find(n => n.kids && n.kids.some(c => c[0] === k)); A.navG = g ? g.k : null; }
  $('#nav').innerHTML = NAV.map(n => {
    if (!n.kids) return `<a class="ni${k === n.k ? ' on' : ''}" href="${n.h}">${n.i}<span>${n.l}</span>${n.soon ? `<i class="soon" title="Coming in phase ${n.soon.slice(1)}">${n.soon}</i>` : ''}</a>`;
    const on = n.kids.some(c => c[0] === k); const op = A.navG === n.k;
    return `<button type="button" class="ni grp${op ? ' open' : ''}${on ? ' has' : ''}" data-g="${n.k}" aria-expanded="${op}" title="${op ? 'Collapse' : 'Expand'} ${esc(n.l)}">${n.i}<span>${n.l}</span>${I.chev.replace('<svg', '<svg class="cv"')}</button><div class="sub"${op ? '' : ' hidden'}>${n.kids.map(c => `<a class="si${k === c[0] ? ' on' : ''}" href="${c[2]}">${c[1]}${SOON[c[0]] ? `<i class="soon" title="Coming in phase ${SOON[c[0]].slice(1)}">${SOON[c[0]]}</i>` : ''}</a>`).join('')}</div>`;
  }).join('');
  if (A.navS !== k) { A.navS = k; const o = $('#nav .on'), n = $('#nav'); n.scrollTop = 0; if (o) { const over = o.getBoundingClientRect().bottom - n.getBoundingClientRect().bottom; if (over > 0) n.scrollTop = over + 8; } }
  const sel = $('#co');
  sel.innerHTML = A.cos.length ? (A.co ? '' : '<option value="" selected disabled>Select a company</option>') + A.cos.map(c => `<option value="${esc(c.id)}"${A.co && c.id === A.co.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('') + '<option value="__add">+ Add company…</option>' : '<option>No company yet</option>';
  sel.title = A.co ? A.co.name : '';
  sel.onchange = () => { if (sel.value === '__add') { location.hash = '#/companies/new'; sel.value = A.co ? A.co.id : ''; return; } A.useCompany(sel.value); };
  const per = $('#per');
  if (M) {
    const opt = (v) => M.months.map((m, i) => `<option value="${i}"${i === v ? ' selected' : ''}>${m.label}</option>`).join('');
    const n = A.span(); const quick = A.st.a === A.st.b ? 'm' : A.st.a === fyStart(A.st.b) ? 'ytd' : n === 3 ? 'q' : '';
    per.innerHTML = `${I.cal}<select id="pa" aria-label="From month">${opt(A.st.a)}</select><span class="mut">to</span><select id="pb" aria-label="To month">${opt(A.st.b)}</select>${U.seg('pq', [['m', 'Month'], ['q', 'Quarter'], ['ytd', 'YTD']], quick)}`;
    $('#pa').onchange = e => { A.st.a = +e.target.value; if (A.st.a > A.st.b) A.st.b = A.st.a; A.keepPer(); shell(); route(); };
    $('#pb').onchange = e => { A.st.b = +e.target.value; if (A.st.b < A.st.a) A.st.a = A.st.b; A.keepPer(); shell(); route(); };
    U.bindSeg(per, 'pq', v => { const b = A.st.b; A.st.a = v === 'm' ? b : v === 'q' ? Math.max(fyStart(b), b - 2) : fyStart(b); A.keepPer(); shell(); route(); });
    const last = A.co.syncs && A.co.syncs[A.co.syncs.length - 1];
    $('#sync').innerHTML = `<i class="dot${A.co.test ? '' : ''}"></i><span>${esc(A.co.ds.source)} · ${last ? 'synced ' + new Date(last.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</span>`;
  } else { per.innerHTML = ''; $('#sync').innerHTML = ''; }
  if (window.BK) BK.badge(); if (window.AGU) AGU.badge();
  if (P.compBadge) P.compBadge();
  const uw = $('#who'); if (uw && A.team) A.team.who(uw); else if (uw) { if (A.co) { const u = A.user(); uw.hidden = false; uw.innerHTML = `<label class="usel" title="Who is working: roles decide who may change stock, adjustments and mapping"><span class="ua">${esc((u.name || '?').slice(0, 1).toUpperCase())}</span><select id="usel" aria-label="Current user">${A.users().map(x => `<option value="${esc(x.id)}"${x.id === u.id ? ' selected' : ''}>${esc(x.name)} · ${esc(x.role)}</option>`).join('')}</select></label>`; $('#usel').onchange = e => { A.setUser(e.target.value); shell(); route(); U.toast('Working as ' + A.who()); }; } else uw.hidden = true; }
};
A.shell = shell;

/* ---------- routing ---------- */
const route = () => {
  const r = (location.hash.replace(/^#\/?/, '') || '').split('/').map(decodeURIComponent);
  U.closeDrill(); document.body.classList.toggle('cmp', r[0] === 'comp'); shell();
  const el = $('#view'); el.innerHTML = ''; const inMis = r[0] === 'mis' || r[0] === 'ue' || (r[0] === 'bmis' && r[1] !== 'config');
  if (A.M) A.M = inMis || r[0] === 'company' || (r[0] === '' && A.dashIct() === 'out') ? A.misM() : A.M.full || A.M;
  $('#main').scrollTop = 0;
  if (!A.M && !['settings', 'companies', 'company', 'backup', 'account'].includes(r[0])) { P.welcome(el); return; }
  try {
    switch (r[0]) {
      case '': P.dashboard(el); break;
      case 'companies': P.companies(el, r[1]); break;
      case 'backup': P.backup(el); break;
      case 'account': P.account ? P.account(el) : P.dashboard(el); break;
      case 'company': P.company(el, r[1] || 'reference', r[2]); break;
      case 'agents': P.agents(el, r[1] || '', r[2]); break;
      case 'reports': P.reports(el, r[1] || ''); break;
      case 'pl': P.pl(el, r[1]); break;
      case 'bs': P.bs(el); break;
      case 'cfs': P.cfs(el); break;
      case 'bmis': P.bmis(el, r[1], r[2]); break;
      case 'mis': P.mis(el); break;
      case 'sales': P.custSales(el); break;
      case 'party': P.partyPage(el, r[1], r[2]); break;
      case 'sku': P.sku ? P.sku(el, r[1], r[2]) : P.dashboard(el); break;
      case 'ue': P.ue ? P.ue(el, r[1], r[2]) : P.dashboard(el); break;
      case 'comp': P.comp(el, r[1] || '', r[2], r[3]); break;
      case 'adjust': P.adjust(el, r[1] || 'entries', r[2]); break;
      case 'ar': r[1] === 'ageing' ? P.ageing(el, 'ar') : P.parties(el, 'ar'); break;
      case 'ap': r[1] === 'ageing' ? P.ageing(el, 'ap') : P.parties(el, 'ap'); break;
      case 'close': P.soon(el, 'close'); break;
      case 'ai': case 'chat': P.ai ? P.ai(el, r[1]) : P.dashboard(el); break;
      case 'settings': P.settings(el, r[1] || (A.M ? 'data' : 'data')); break;
      default: P.dashboard(el);
    }
    if (r[0] !== '' && P._dEdit) P._dEdit = null;
    if (inMis && A.M && A.M.ict) { const b = A.st.b, t = A.ictText(r[0] === 'mis' || (r[0] === 'bmis' && !r[1]) ? fyStart(b) : A.st.a, b), at = el.querySelector('.view > .phx'); if (t && at) { const n = document.createElement('div'); n.className = 'notice acc ovn keep ict'; n.innerHTML = t + ' <a class="lnk" href="#/bmis/config/transfers">Change</a>'; at.after(n); } }
    if (P.after) P.after(r); if (window.AGU) AGU.extra();
  } catch (e) { console.error(e); el.innerHTML = `<div class="view"><div class="notice bad">This page hit an error: ${esc(e.message)}</div></div>`; if (window.__err) __err.push(e.message + ' ' + (e.stack || '').split('\n')[1]); }
  document.title = `${A.M ? A.M.company + ' · ' : ''}AccuPilot`;
};
A.route = route;

/* ---------- frozen report title and column headers ----------
   One page scroll: a compact bar with the report name and period appears once the page title scrolls away,
   and each table's header row is moved down so it stays under that bar until its table ends. */
const fixHead = (th, top) => { const t = th.parentElement.getBoundingClientRect(); const off = Math.max(0, Math.min(top - t.top, t.height - th.offsetHeight - 34)); th.style.transform = off > 0 ? `translateY(${off}px)` : ''; th.classList.toggle('stuck', off > 0); };
const stick = () => {
  const main = $('#main'), bar = $('#rbar'); if (!main || !bar) return;
  const mt = main.getBoundingClientRect().top; const ph = document.querySelector('#view .ph');
  const show = !!ph && ph.getBoundingClientRect().bottom < mt + 2;
  if (show) { const h = ph.querySelector('h1'), p = ph.querySelector('p'); const t = h ? h.textContent : '', s = p ? p.textContent : ''; if (bar.dataset.t !== t + s) { bar.dataset.t = t + s; bar.querySelector('b').textContent = t; bar.querySelector('span').textContent = s; } }
  bar.classList.toggle('on', show);
  const top = mt + (show ? bar.firstElementChild.offsetHeight : 0);
  document.querySelectorAll('#view table > thead').forEach(th => fixHead(th, top));
  const db = document.querySelector('#drill.open .db'); if (db) { const t2 = db.getBoundingClientRect().top; db.querySelectorAll('table > thead').forEach(th => fixHead(th, t2)); }
};
let stickQ = 0; const stickSoon = () => { if (!stickQ) stickQ = requestAnimationFrame(() => { stickQ = 0; stick(); }); };
A.stick = stickSoon; A.stickNow = stick;
document.addEventListener('scroll', stickSoon, true); window.addEventListener('resize', stickSoon);
new MutationObserver(stickSoon).observe(document.body, { childList: true, subtree: true });
window.addEventListener('hashchange', route);
/* a browser prints the tab's title on every page and offers it as the PDF name: use the company and report instead */
let tabName = ''; window.addEventListener('beforeprint', () => { tabName = document.title; const h = document.querySelector('#view h1'); document.title = [A.co ? A.co.name : '', h ? h.textContent : ''].filter(Boolean).join(' - ') || 'Report'; }); window.addEventListener('afterprint', () => { if (tabName) document.title = tabName; });

/* ---------- drill levels (shared by every page) ---------- */
/* ledger statement: opening, entries with running balance, closing */
A.ledgerLevel = (i, a = A.st.a, b = A.st.b) => {
  const M = A.M, l = M.L[i]; const pl = E.HEADS[l.head].st === 'pl';
  const opening = pl ? 0 : E.bal(M, i, a - 1);
  return { kind: 'list', title: l.n, crumb: l.n, sub: `${l.path.join(' › ') || 'No group'} · ${E.HEADS[l.head].l} · ${M.months[a].label}${a !== b ? ' – ' + M.months[b].label : ''}`,
    posts: E.postings(M, { ledgers: [i], a, b }), running: opening, runFrom: M.months[a].from,
    note: l.src === 'tb-group' ? 'This line holds the opening balance of ledgers that the Tally Trial Balance showed only as a group total. Export the Trial Balance with every ledger shown to split it by ledger.' : (pl ? '' : '') };
};
/* group postings by a key into a summary level; click a row for its entries */
A.groupLevel = ({ title, crumb, sub, posts, by, sign = 1, note, word, col }) => {
  const M = A.M; const g = new Map();
  const keyOf = p => { const v = M.V[M.P.v[p]]; switch (by) { case 'ledger': return M.L[M.P.l[p]].n; case 'month': return M.months[M.P.m[p]].label; case 'vendor': return window.PG ? PG.key('ap', E.vendorOf(M, v)) : E.vendorOf(M, v); case 'customer': return window.PG ? PG.key('ar', E.customerOf(M, v)) : E.customerOf(M, v); case 'channel': return M.L[M.P.l[p]].chan || 'Other'; case 'group': return M.L[M.P.l[p]].parent || '–'; default: return v.t; } };
  posts.forEach(p => { const k = keyOf(p); const e = g.get(k) || { l: k, v: 0, n: 0, ps: [] }; e.v += M.P.a[p] * sign; e.n++; e.ps.push(p); g.set(k, e); });
  let rows = [...g.values()]; if (by === 'month') rows.sort((x, y) => M.P.m[x.ps[0]] - M.P.m[y.ps[0]]); else rows.sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  rows.forEach(r => { r.go = () => by === 'ledger' && r.ps.length ? Object.assign(A.ledgerLevel(M.P.l[r.ps[0]]), { posts: r.ps, running: null, crumb: r.l, sub: `${M.L[M.P.l[r.ps[0]]].path.join(' › ')} · ${sub || ''}` }) : { kind: 'list', title: r.l, crumb: r.l, sub: title, posts: r.ps }; });
  return { kind: 'list', title, crumb: crumb || title, sub, rows, note, word: word || ({ ledger: 'Ledgers', vendor: 'Vendors', customer: 'Customers', month: 'Months', channel: 'Channels' }[by] || 'Lines'), col: col || ({ ledger: 'Ledger', vendor: 'Vendor', customer: 'Customer', month: 'Month', channel: 'Channel', group: 'Group' }[by] || 'Name') };
};
A.rangeLabel = (a, b) => { const M = A.M; return a === b ? M.months[a].long : `${M.months[a].label} – ${M.months[b].label}`; };

/* ---------- boot ---------- */
const boot = async () => {
  if (A.authReady) await A.authReady;
  /* menu button: on a phone it opens the drawer; on a wider screen it hides or shows the sidebar (remembered in this browser) */
  const navHide = h => { document.body.classList.toggle('navhide', h); const b = $('#menu'); b.setAttribute('aria-expanded', String(!h)); b.setAttribute('aria-label', h ? 'Show menu' : 'Hide menu'); b.title = h ? 'Show menu' : 'Hide menu'; window.dispatchEvent(new Event('resize')); };
  let nh = false; try { nh = localStorage.getItem(A.prefKey('cb-navhide')) === '1'; } catch (e) { } navHide(nh);
  $('#menu').onclick = () => {
    if (matchMedia('(max-width:900px)').matches) { document.body.classList.toggle('navopen'); return; }
    const h = !document.body.classList.contains('navhide'); navHide(h); try { localStorage.setItem(A.prefKey('cb-navhide'), h ? '1' : '0'); } catch (e) { }
  };
  $('#nav').addEventListener('click', e => {
    if (e.target.closest('a')) { document.body.classList.remove('navopen'); return; }
    const g = e.target.closest('button.grp'); if (!g) return;
    A.navG = A.navG === g.dataset.g ? null : g.dataset.g;
    $('#nav').querySelectorAll('button.grp').forEach(b => { const op = b.dataset.g === A.navG; b.classList.toggle('open', op); b.setAttribute('aria-expanded', String(op)); b.title = (op ? 'Collapse ' : 'Expand ') + b.textContent.trim(); const s = b.nextElementSibling; if (s) s.hidden = !op; });
  });
  /* the ☰ beside the logo hides the sidebar (on a phone it closes the drawer); the top-bar ☰ brings it back */
  $('#navx').onclick = () => { if (matchMedia('(max-width:900px)').matches) { document.body.classList.remove('navopen'); return; } navHide(true); try { localStorage.setItem(A.prefKey('cb-navhide'), '1'); } catch (e) { } };
  $('#dim').onclick = U.closeDrill;
  /* the downloads capability answers asynchronously: ask early so a later click saves at once */
  try { if (window.claude && window.claude.use) A.dlP = window.claude.use('downloads'); } catch (e) { }
  $('#xbtn').onclick = e => { e.stopPropagation(); X.menu(); };
  if (A.team) A.cos = await A.dbAll(); else if (!window.__BOOT_DS) { try { A.cos = await Promise.race([A.dbAll(), new Promise((_, rej) => setTimeout(() => rej(new Error('storage timeout')), 4000))]); } catch (e) { A.cos = []; A.noDB = true; } }
  if (window.__BOOT_DS) { const ds = window.__BOOT_DS; A.cos = [{ id: A.slug(ds.company), name: ds.company, ds, cfg: {}, test: true, syncs: [{ at: ds.importedAt, kind: 'Manual import', ok: true, files: ds.files.map(f => f.name), months: ds.months.length, vouchers: ds.vouchers.length }], report: window.__BOOT_REPORT || null }]; }
  let last = null; try { last = localStorage.getItem(A.prefKey('cb-last')); } catch (e) { }
  /* the company used last opens by itself only when its books can be shown: from files at once, from live Tally when that company is open there
     (LV.poll looks once). Otherwise no company is chosen until the user selects one. The team version keeps opening the last one */
  const rec = A.cos.find(c => c.id === last) || (A.cos.length === 1 || A.team ? A.cos[0] : null), far = !A.team && rec && rec.live && rec.live.on;
  if (rec && (A.team || rec.ds && !far)) await A.useCompany(rec.id); else { if (rec && rec.ds && window.LV) A.waiting = rec; shell(); route(); }
  A.ready = true; /* the saved companies are known */ if (A.waiting) LV.poll();
};
window.addEventListener('DOMContentLoaded', boot);
})();
