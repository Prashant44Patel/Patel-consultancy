/* GST & Tax Compliance: registrations, the statutory calendar, filing records, documents and the audit trail.
   Clients are the companies already in this app (no second client list). Everything is kept in this
   browser's IndexedDB in its own stores (cmp, docm, docb), apart from the Tally data, which it never touches.
   A compliance entry is not stored until someone works on it: entries are generated from each client's
   registrations, the compliance types switched on for them and the financial year. */
(() => {
'use strict';
const CM = window.CM = { G: null, C: {}, D: {}, ready: null };

/* ---------- categories and the statutory catalogue ---------- */
CM.CATS = [['GST', 'GST'], ['TDS', 'TDS & Income Tax'], ['PT', 'Professional Tax'], ['PF', 'Provident Fund'], ['ESIC', 'ESIC'], ['OTH', 'Other statutory']];
CM.CATL = Object.fromEntries(CM.CATS);
CM.REGS = { gstin: 'GSTIN', tan: 'TAN', pan: 'PAN (income tax)', pt: 'Professional tax registration', pf: 'PF establishment', esic: 'ESIC employer code', co: 'Company (MCA / ROC and others)' };
CM.REGCAT = { gstin: 'GST', tan: 'TDS', pan: 'TDS', pt: 'PT', pf: 'PF', esic: 'ESIC', co: 'OTH' };
const ym = mi => `${Math.floor(mi / 12)}-${String(mi % 12 + 1).padStart(2, '0')}`;
const mlen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/* date in the month n months after the period's last month; day 'L' = last day */
const dueIn = (mi, day) => { const y = Math.floor(mi / 12), m = mi % 12 + 1; const d = day === 'L' ? mlen(y, m) : Math.min(+day, mlen(y, m)); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const aft = (p, n, day) => dueIn(p.b + n, day);
const T = [
  /* GST */
  { c: 'GSTR1', cat: 'GST', n: 'GSTR-1', reg: 'gstin', f: 'M', need: ['filed'], ref: 'ARN', due: p => aft(p, 1, 11), on: r => r.scheme !== 'qrmp' && r.scheme !== 'comp', base: 'GSTR1' },
  { c: 'GSTR1Q', cat: 'GST', n: 'GSTR-1 (QRMP, quarterly)', reg: 'gstin', f: 'Q', need: ['filed'], ref: 'ARN', due: p => aft(p, 1, 13), on: r => r.scheme === 'qrmp', base: 'GSTR1' },
  { c: 'GSTR3B', cat: 'GST', n: 'GSTR-3B', reg: 'gstin', f: 'M', need: ['filed'], pay: true, ref: 'ARN', due: p => aft(p, 1, 20), on: r => r.scheme !== 'qrmp' && r.scheme !== 'comp', base: 'GSTR3B' },
  { c: 'GSTR3BQ', cat: 'GST', n: 'GSTR-3B (QRMP, quarterly)', reg: 'gstin', f: 'Q', need: ['filed'], pay: true, ref: 'ARN', due: p => aft(p, 1, 22), on: r => r.scheme === 'qrmp', base: 'GSTR3B', hint: '22nd or 24th of the month after the quarter, by state; change the due date if your state is on the 24th' },
  { c: 'PMT06', cat: 'GST', n: 'GST PMT-06 (QRMP monthly payment)', reg: 'gstin', f: 'M', need: ['paid'], ref: 'CPIN / CIN', due: p => aft(p, 1, 25), on: r => r.scheme === 'qrmp', skip: p => p.b % 12 === 5 || p.b % 12 === 8 || p.b % 12 === 11 || p.b % 12 === 2 },
  { c: 'CMP08', cat: 'GST', n: 'CMP-08', reg: 'gstin', f: 'Q', need: ['filed'], pay: true, ref: 'ARN', due: p => aft(p, 1, 18), on: r => r.scheme === 'comp' },
  { c: 'GSTR4', cat: 'GST', n: 'GSTR-4 (annual, composition)', reg: 'gstin', f: 'Y', need: ['filed'], ref: 'ARN', due: p => aft(p, 1, 30), on: r => r.scheme === 'comp' },
  { c: 'GSTR9', cat: 'GST', n: 'GSTR-9 (annual return)', reg: 'gstin', f: 'Y', need: ['filed'], ref: 'ARN', due: p => aft(p, 9, 31), on: r => r.scheme !== 'comp', opt: 1 },
  { c: 'GSTR9C', cat: 'GST', n: 'GSTR-9C (reconciliation statement)', reg: 'gstin', f: 'Y', need: ['filed'], ref: 'ARN', due: p => aft(p, 9, 31), on: r => r.scheme !== 'comp', opt: 0, hint: 'Applies when turnover is above ₹5 crore' },
  { c: 'LUT', cat: 'GST', n: 'LUT (RFD-11) for exports', reg: 'gstin', f: 'Y', need: ['filed'], ref: 'ARN', due: p => dueIn(p.a - 1, 'L'), opt: 0, hint: 'Filed before the year starts' },
  /* TDS and income tax */
  { c: 'TDSPAY', cat: 'TDS', n: 'TDS payment (Challan ITNS 281)', reg: 'tan', f: 'M', need: ['paid'], ref: 'CIN', due: p => p.b % 12 === 2 ? aft(p, 1, 30) : aft(p, 1, 7) },
  { c: '24Q', cat: 'TDS', n: 'Form 24Q (TDS on salary)', reg: 'tan', f: 'Q', need: ['filed'], ref: 'Token / acknowledgement no.', due: p => p.b % 12 === 2 ? aft(p, 2, 31) : aft(p, 1, 31), opt: 1 },
  { c: '26Q', cat: 'TDS', n: 'Form 26Q (TDS other than salary)', reg: 'tan', f: 'Q', need: ['filed'], ref: 'Token / acknowledgement no.', due: p => p.b % 12 === 2 ? aft(p, 2, 31) : aft(p, 1, 31), opt: 1 },
  { c: '27Q', cat: 'TDS', n: 'Form 27Q (TDS on non-residents)', reg: 'tan', f: 'Q', need: ['filed'], ref: 'Token / acknowledgement no.', due: p => p.b % 12 === 2 ? aft(p, 2, 31) : aft(p, 1, 31), opt: 0 },
  { c: '27EQ', cat: 'TDS', n: 'Form 27EQ (TCS)', reg: 'tan', f: 'Q', need: ['filed'], ref: 'Token / acknowledgement no.', due: p => aft(p, 1, 15), opt: 0 },
  { c: '26QB', cat: 'TDS', n: 'Form 26QB / 26QC / 26QD (challan-cum-statement)', reg: 'pan', f: 'E', need: ['paid'], ref: 'Acknowledgement no.', due: p => aft(p, 1, 30), opt: 0, hint: 'Added when a deduction happens: due 30 days from the end of the month of deduction' },
  { c: 'ADVTAX', cat: 'TDS', n: 'Advance tax instalment (Challan ITNS 280)', reg: 'pan', f: 'Q', need: ['paid'], ref: 'CIN', due: p => aft(p, 0, 15), opt: 1 },
  { c: 'ITR', cat: 'TDS', n: 'Income tax return', reg: 'pan', f: 'Y', need: ['filed'], ref: 'Acknowledgement no.', due: (p, r) => aft(p, r && r.audit === 'tp' ? 8 : r && r.audit === 'audit' ? 7 : 4, r && r.audit === 'tp' ? 30 : 31), opt: 1, ay: 1 },
  { c: 'TAR', cat: 'TDS', n: 'Tax audit report (Form 3CA/3CB-3CD)', reg: 'pan', f: 'Y', need: ['filed'], ref: 'Acknowledgement no.', due: p => aft(p, 6, 30), on: r => r.audit === 'audit' || r.audit === 'tp', opt: 1, ay: 1 },
  /* professional tax: the state's rule is kept on the registration */
  { c: 'PTPAY', cat: 'PT', n: 'Professional tax payment', reg: 'pt', f: 'R', need: ['paid'], ref: 'Challan no.', due: (p, r) => aft(p, +(r && r.n != null ? r.n : 1), r && r.day || 15) },
  { c: 'PTRET', cat: 'PT', n: 'Professional tax return', reg: 'pt', f: 'Y', need: ['filed'], ref: 'Acknowledgement no.', due: (p, r) => aft(p, +(r && r.rn != null ? r.rn : 1), r && r.rday || 30), opt: 0 },
  { c: 'PTREG', cat: 'PT', n: 'PT registration / renewal', reg: 'pt', f: 'E', need: ['filed'], ref: 'Certificate no.', due: p => aft(p, 0, 'L'), opt: 0 },
  /* PF and ESIC */
  { c: 'PFECR', cat: 'PF', n: 'PF ECR and payment', reg: 'pf', f: 'M', need: ['filed', 'paid'], ref: 'TRRN', due: p => aft(p, 1, 15) },
  { c: 'ESIC', cat: 'ESIC', n: 'ESIC contribution', reg: 'esic', f: 'M', need: ['paid'], ref: 'Challan no.', due: p => aft(p, 1, 15) },
  /* other statutory (company level) */
  { c: 'AOC4', cat: 'OTH', n: 'MCA AOC-4 (financial statements)', reg: 'co', f: 'Y', need: ['filed'], ref: 'SRN', due: p => aft(p, 7, 30), opt: 0, hint: '30 days from the AGM; the default assumes an AGM on 30 September' },
  { c: 'MGT7', cat: 'OTH', n: 'MCA MGT-7 / 7A (annual return)', reg: 'co', f: 'Y', need: ['filed'], ref: 'SRN', due: p => aft(p, 8, 29), opt: 0, hint: '60 days from the AGM' },
  { c: 'DIR3', cat: 'OTH', n: 'DIR-3 KYC (directors)', reg: 'co', f: 'Y', need: ['filed'], ref: 'SRN', due: p => aft(p, 6, 30), opt: 0 },
  { c: 'DPT3', cat: 'OTH', n: 'MCA DPT-3 (return of deposits)', reg: 'co', f: 'Y', need: ['filed'], ref: 'SRN', due: p => aft(p, 3, 30), opt: 0 },
  { c: 'MSME1', cat: 'OTH', n: 'MSME Form I (half-yearly)', reg: 'co', f: 'H', need: ['filed'], ref: 'SRN', due: p => aft(p, 1, 'L'), opt: 0 }
];
/* professional tax rules for a few states (payment frequency, months after period, day); always editable */
CM.PT_STATES = {
  Maharashtra: { f: 'M', n: 0, day: 'L', note: 'Monthly by the last day of the month (yearly by 30 June for smaller employers)' },
  Karnataka: { f: 'M', n: 1, day: 20 }, 'West Bengal': { f: 'M', n: 1, day: 21 }, Telangana: { f: 'M', n: 1, day: 10 }, 'Andhra Pradesh': { f: 'M', n: 1, day: 10 },
  Gujarat: { f: 'M', n: 1, day: 15 }, 'Madhya Pradesh': { f: 'M', n: 1, day: 10 }, Odisha: { f: 'M', n: 1, day: 10 }, Assam: { f: 'M', n: 1, day: 28 },
  'Tamil Nadu': { f: 'H', n: 0, day: 'L', note: 'Half-yearly, by 30 September and 31 March' }, Kerala: { f: 'H', n: 0, day: 'L' }, Other: { f: 'M', n: 1, day: 15 }
};
CM.types = () => T.concat(((CM.G && CM.G.types) || []).filter(t => !t.off).map(t => Object.assign({ cat: 'OTH', reg: 'co', need: [t.paid ? 'paid' : 'filed'], ref: t.ref || 'Reference no.', due: p => aft(p, +t.mo || 0, t.day || 'L'), custom: 1, opt: 1 }, t)));
CM.type = c => CM.types().find(t => t.c === c);
CM.defOn = (t, r) => t.custom ? true : (t.on ? t.on(r) : true) && t.opt !== 0;

/* ---------- financial years and periods ---------- */
CM.fyOf = d => { const y = d.getFullYear(), m = d.getMonth(); return m >= 3 ? y : y - 1; };
CM.fyLabel = y0 => `${y0}-${String((y0 + 1) % 100).padStart(2, '0')}`;
CM.ayLabel = y0 => CM.fyLabel(y0 + 1);
CM.today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
CM.MON = MON; CM.MONL = MONL;
CM.mLabel = mi => `${MON[mi % 12]} ${Math.floor(mi / 12)}`;
CM.mLong = mi => `${MONL[mi % 12]} ${Math.floor(mi / 12)}`;
/* period keys: m:2026-04 · q:2026:1 · h:2026:1 · y:2026 (FY start year) */
CM.period = pk => {
  const [f, x, n] = pk.split(':');
  if (f === 'm') { const [y, m] = x.split('-').map(Number); const mi = y * 12 + m - 1; return { k: pk, f: 'M', a: mi, b: mi, fy: m >= 4 ? y : y - 1, l: CM.mLabel(mi), ll: CM.mLong(mi) }; }
  const y0 = +x, s = y0 * 12 + 3;
  if (f === 'q') { const a = s + (n - 1) * 3; return { k: pk, f: 'Q', a, b: a + 2, fy: y0, q: +n, l: `Q${n} ${CM.fyLabel(y0)}`, ll: `Q${n} (${MON[a % 12]}–${MON[(a + 2) % 12]} ${Math.floor((a + 2) / 12)})` }; }
  if (f === 'h') { const a = s + (n - 1) * 6; return { k: pk, f: 'H', a, b: a + 5, fy: y0, h: +n, l: `H${n} ${CM.fyLabel(y0)}`, ll: `H${n} (${MON[a % 12]}–${MON[(a + 5) % 12]} ${Math.floor((a + 5) / 12)})` }; }
  return { k: pk, f: 'Y', a: s, b: s + 11, fy: y0, l: `FY ${CM.fyLabel(y0)}`, ll: `FY ${CM.fyLabel(y0)}` };
};
CM.pkOf = (f, mi) => { const fy = mi % 12 >= 3 ? Math.floor(mi / 12) : Math.floor(mi / 12) - 1; const o = mi - (fy * 12 + 3);
  return f === 'M' || f === 'E' ? `m:${ym(mi)}` : f === 'Q' ? `q:${fy}:${Math.floor(o / 3) + 1}` : f === 'H' ? `h:${fy}:${Math.floor(o / 6) + 1}` : `y:${fy}`; };
CM.periodsIn = (f, y0) => { const s = y0 * 12 + 3; const n = { M: 12, Q: 4, H: 2, Y: 1 }[f] || 0, st = { M: 1, Q: 3, H: 6, Y: 12 }[f]; return Array.from({ length: n }, (_, i) => CM.period(CM.pkOf(f, s + i * st))); };
CM.freqOf = (t, r) => t.f === 'R' ? (r && r.f) || 'M' : t.f;
CM.FREQL = { M: 'Monthly', Q: 'Quarterly', H: 'Half-yearly', Y: 'Yearly', E: 'When it occurs' };

/* ---------- dates ---------- */
CM.days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
CM.fmtD = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${+d} ${MON[+m - 1]} ${y}`; };
CM.validD = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z'));

/* ---------- storage (own IndexedDB stores; kept in memory when the browser refuses) ---------- */
const S = { cmp: new Map(), docm: new Map(), docb: new Map() }; CM.S = S;
const tx = async (store, mode, fn) => { if (CM.mem) return null; const db = await A.idb(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const out = fn(t.objectStore(store)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
CM.put = async (store, rec) => { S[store].set(rec.id, rec); try { await tx(store, 'readwrite', s => s.put(rec)); } catch (e) { CM.mem = true; CM.memWhy = e && e.name === 'QuotaExceededError' ? 'This browser has no more room for documents.' : 'This browser blocks storage here.'; } };
CM.del = async (store, id) => { S[store].delete(id); try { await tx(store, 'readwrite', s => s.delete(id)); } catch (e) { } };
CM.blob = async id => { if (S.docb.has(id)) return S.docb.get(id).blob; try { const r = await tx('docb', 'readonly', s => s.get(id)); return r && r.blob; } catch (e) { return null; } };
CM.load = () => CM.ready || (CM.ready = (async () => {
  let cmp = [], docm = [];
  try { if (A.co && A.co.test) throw new Error('test'); cmp = await tx('cmp', 'readonly', s => s.getAll()) || []; docm = await tx('docm', 'readonly', s => s.getAll()) || []; } catch (e) { CM.mem = true; }
  cmp.forEach(r => S.cmp.set(r.id, r)); docm.forEach(r => S.docm.set(r.id, r));
  CM.G = S.cmp.get('__global') || { id: '__global', types: [], ext: {}, hist: [], esc: 7, seq: 0 };
  CM.C = {}; S.cmp.forEach((r, id) => { if (id !== '__global') CM.C[id] = r; });
  CM.D = Object.fromEntries([...S.docm.values()].map(d => [d.id, d]));
})());
CM.client = id => CM.C[id] || (CM.C[id] = { id, regs: [], recs: {}, assign: {} });
/* people of a client, and who looks after a category there. Assignments are stored as "id:<person id>";
   older records hold the name and are matched by name. Ids are unique only within one client. */
CM.people = cid => { const co = A.cos.find(c => c.id === cid); const us = co && co.cfg && co.cfg.users; return us && us.length ? us : [{ id: 'u1', name: 'Owner' }]; };
CM.assignee = (cid, cat) => { const v = (CM.client(cid).assign || {})[cat]; if (!v) return null; const id = /^id:/.test(v) ? v.slice(3) : null; const p = CM.people(cid).find(u => id ? u.id === id : u.name === v); return p ? { id: p.id, name: p.name, v } : { id: null, name: id ? 'Person removed' : v, v }; };
CM.isMine = (cid, cat) => { const p = CM.assignee(cid, cat), u = A.user(); return !!p && (A.co && cid === A.co.id && p.id ? p.id === u.id : p.name === u.name); };
CM.saveClient = id => CM.put('cmp', CM.client(id));
CM.saveG = () => CM.put('cmp', CM.G);
CM.clients = () => A.cos.map(c => ({ id: c.id, name: c.name }));
CM.cname = id => (A.cos.find(c => c.id === id) || {}).name || id;

/* ---------- permissions (people and roles come from the client open in this app) ---------- */
const CPERM = { upload: [0, 1, 2], edit: [0, 1, 2], verify: [0, 1], admin: [0], remove: [0, 1], purge: [0] };
CM.can = act => (CPERM[act] || []).includes(A.ROLES.indexOf(A.user().role));
CM.ROLEDESC = { 'Super Admin': 'Admin: compliance types, due dates, registrations and applicability, people; everything below', 'Finance Manager': 'Reviewer / manager: verifies documents and approves extracted details; marks records not applicable; removes documents', 'Accountant': 'Uploads documents and updates compliance records', 'Management Viewer': 'Founder / management: sees status and history, downloads documents and reports' };

/* ---------- audit trail ---------- */
CM.log = (kind, target, from, to, note, client) => { const h = CM.G.hist || (CM.G.hist = []); h.push({ at: new Date().toISOString(), kind, target, from: from == null ? '' : String(from), to: to == null ? '' : String(to), who: A.who(), note: note || '', client: client || '' }); if (h.length > 20000) h.splice(0, h.length - 20000); };

/* ---------- registrations ---------- */
CM.regLabel = r => r.kind === 'co' ? 'Company' + (r.no ? ' · ' + r.no : '') : `${r.no || '—'}${r.label ? ' · ' + r.label : ''}${r.kind === 'pt' && r.state ? ' · ' + r.state : ''}`;
CM.regIdOf = (kind, no) => kind + ':' + String(no || 'company').toUpperCase().replace(/\s+/g, '');
CM.regActive = (r, p) => { const a = r.from ? (+r.from.slice(0, 4)) * 12 + (+r.from.slice(5, 7)) - 1 : -Infinity, b = r.to ? (+r.to.slice(0, 4)) * 12 + (+r.to.slice(5, 7)) - 1 : Infinity; return p.b >= a && p.a <= b; };
CM.isOn = (r, t) => r.on && r.on[t.c] != null ? !!r.on[t.c] : CM.defOn(t, r);

/* ---------- entries: generated from registrations × types × periods, plus stored records ---------- */
CM.recId = (c, regId, pk) => `${c}|${regId}|${pk}`;
CM.items = (y0, o = {}) => {
  const out = []; const today = CM.today(); const types = CM.types();
  const cls = o.client ? [o.client] : CM.clients().map(c => c.id);
  cls.forEach(cid => {
    const C = CM.client(cid);
    (C.regs || []).filter(r => !r.off).forEach(r => {
      types.filter(t => t.reg === r.kind && CM.isOn(r, t)).forEach(t => {
        const f = CM.freqOf(t, r);
        let ps = f === 'E' ? Object.keys(C.recs).filter(id => id.startsWith(t.c + '|' + r.id + '|')).map(id => CM.period(id.split('|')[2])).filter(p => p.fy === y0) : CM.periodsIn(f, y0);
        ps = ps.filter(p => CM.regActive(r, p) && !(t.skip && t.skip(p)));
        ps.forEach(p => out.push(CM.item(cid, r, t, p, today)));
      });
    });
  });
  return out;
};
CM.item = (cid, r, t, p, today = CM.today()) => {
  const C = CM.client(cid); const id = CM.recId(t.c, r.id, p.k); const rec = C.recs[id] || {};
  const ext = CM.G.ext && CM.G.ext[t.c + '|' + p.k];
  const dueStd = t.due(p, r); const due = rec.due || ext || dueStd;
  const it = { id, cid, client: CM.cname(cid), reg: r, t, p, rec, due, dueStd, dueWhy: rec.due ? (rec.dueNote || 'changed for this entry') : ext ? 'extended for everyone' : '' };
  it.docs = (rec.docs || []).map(d => CM.D[d]).filter(d => d && !d.del);
  Object.assign(it, CM.status(it, today));
  return it;
};
CM.status = (it, today = CM.today()) => {
  const r = it.rec, t = it.t;
  if (r.na) return { st: 'na', delay: null };
  const dates = t.need.map(k => r[k + 'On']); const done = dates.every(Boolean);
  if (done) { const last = dates.slice().sort().pop(); const delay = CM.days(it.due, last); return { st: r.ver ? (delay > 0 ? 'late' : 'ontime') : 'verify', delay, late: delay > 0, doneOn: last }; }
  const left = CM.days(today, it.due);
  if (left < 0) return { st: 'overdue', delay: -left, esc: -left > (CM.G.esc || 7) };
  return { st: left <= 15 ? 'due' : 'open', delay: null, left };
};
CM.ST = { ontime: ['Filed on time', 'good'], late: ['Filed late', 'bad'], verify: ['Pending verification', 'warn'], overdue: ['Overdue', 'bad'], due: ['Due soon', 'warn'], open: ['Pending', 'mute'], na: ['Not applicable', 'grey'] };
CM.kpis = items => {
  const n = s => items.filter(i => s.includes(i.st)).length; const today = CM.today();
  const app = items.filter(i => i.st !== 'na'); const filed = n(['ontime', 'late']); const ot = n(['ontime']);
  return { total: app.length, filed, pending: app.length - filed, upcoming: items.filter(i => ['due', 'open'].includes(i.st) && CM.days(today, i.due) <= 30).length, overdue: n(['overdue']), late: n(['late']), verify: n(['verify']), pct: filed ? ot / filed * 100 : null, na: n(['na']) };
};

/* ---------- record changes (every one logged) ---------- */
CM.FIELDS = [['filedOn', 'Filing date', 'date'], ['paidOn', 'Payment date', 'date'], ['amount', 'Amount paid', 'amt'], ['ack', 'Acknowledgement / ARN / token no.', 'text'], ['challan', 'Challan no. / CPIN / TRRN', 'text'], ['cin', 'CIN', 'text'], ['bsr', 'BSR code', 'text'], ['serial', 'Challan serial no.', 'text'], ['note', 'Remarks', 'text']];
CM.FL = Object.fromEntries(CM.FIELDS.map(f => [f[0], f[1]]));
CM.setRec = (it, patch, why, kind = 'Record updated') => {
  const C = CM.client(it.cid); const rec = C.recs[it.id] || (C.recs[it.id] = {});
  const st0 = CM.ST[it.st][0]; const ch = [];
  Object.entries(patch).forEach(([k, v]) => { const old = rec[k]; if (String(old ?? '') === String(v ?? '')) return; ch.push([k, old, v]); if (v === '' || v == null) delete rec[k]; else rec[k] = v; });
  const fieldsChanged = ch.some(([k]) => CM.FL[k] || k === 'due'); if (rec.ver && fieldsChanged && kind !== 'Verified') { CM.log('Verification cleared', label(it), 'Verified by ' + rec.ver.by, 'Pending verification', 'Details changed after verification', it.cid); delete rec.ver; }
  rec.upd = { by: A.who(), at: new Date().toISOString() };
  ch.forEach(([k, a, b]) => CM.log(kind, label(it) + ' · ' + (CM.FL[k] || ({ due: 'Due date', na: 'Not applicable', ver: 'Verification', docs: 'Documents' }[k] || k)), fmtv(k, a), fmtv(k, b), why, it.cid));
  const it2 = CM.item(it.cid, it.reg, it.t, it.p); if (CM.ST[it2.st][0] !== st0) CM.log('Status changed', label(it), st0, CM.ST[it2.st][0], why, it.cid);
  return CM.saveClient(it.cid).then(CM.saveG).then(() => it2);
};
const fmtv = (k, v) => v == null || v === '' ? '' : k === 'ver' ? (v.by ? 'Verified by ' + v.by : '') : k === 'docs' ? v.length + ' document(s)' : k === 'na' ? (v ? 'Yes' : 'No') : /On$|^due$/.test(k) ? CM.fmtD(v) : k === 'amount' ? '₹' + new Intl.NumberFormat('en-IN').format(v) : String(v);
const label = it => `${it.client} · ${it.t.n} · ${it.p.l} · ${CM.regLabel(it.reg)}`;
CM.label = label;
CM.findItem = (cid, id) => { const [c, regId, pk] = id.split('|'); const C = CM.client(cid); const r = (C.regs || []).find(x => x.id === regId); const t = CM.type(c); if (!r || !t) return null; return CM.item(cid, r, t, CM.period(pk)); };

/* ---------- documents: originals kept byte for byte, with a SHA-256 fingerprint and versions ---------- */
CM.sha = async blob => { try { const b = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } };
CM.addDoc = async file => {
  const id = 'D' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const sha = await CM.sha(file);
  const dup = sha && Object.values(CM.D).find(d => d.sha === sha && !d.del);
  const m = { id, name: file.name || 'document', type: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : ''), size: file.size, sha, at: new Date().toISOString(), by: A.who(), state: 'inbox', dup: dup ? dup.id : '' };
  await CM.put('docb', { id, blob: file }); await CM.put('docm', m); CM.D[id] = m;
  CM.log('Document uploaded', m.name, '', '', dup ? 'Same file as ' + dup.name + ' (uploaded ' + new Date(dup.at).toLocaleDateString('en-IN') + ')' : '', '');
  await CM.saveG(); return m;
};
CM.saveDoc = m => { CM.D[m.id] = m; return CM.put('docm', m); };
CM.docPath = d => { if (!d.link) return null; const it = CM.findItem(d.link.cid, d.link.id); if (!it) return null; return { it, path: [it.client, CM.CATL[it.t.cat], 'FY ' + CM.fyLabel(it.p.fy), it.p.f === 'M' ? CM.mLong(it.p.a) : it.p.ll, it.t.n] }; };
CM.docName = (d, it) => { const ext = (d.name.match(/\.[a-z0-9]{2,5}$/i) || ['.pdf'])[0]; return `${it.t.n.replace(/\s*\(.*\)/, '')} ${d.role === 'challan' ? 'Challan' : d.role === 'support' ? 'Supporting' : 'Acknowledgement'}${d.ver > 1 ? ' v' + d.ver : ''}${ext}`.replace(/[\\/:*?"<>|]+/g, '-'); };

/* ---------- reading documents: text from the PDF, then rules; Claude only when asked ---------- */
const LIB = { pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', pdfw: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', zip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', at: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js' };
const got = {};
const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('A library could not load (' + src.split('/').pop() + '). Check the connection and try again.')); document.head.appendChild(s); });
CM.lib = k => got[k] || (got[k] = (async () => {
  if (k === 'pdf') { if (!window.pdfjsLib) await script(LIB.pdf); if (!window.pdfjsWorker) await script(LIB.pdfw); window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.pdfw; return window.pdfjsLib; }
  if (k === 'zip') { if (!window.JSZip) await script(LIB.zip); return window.JSZip; }
  if (k === 'jspdf') { if (!window.jspdf) await script(LIB.jspdf); if (!(window.jspdf.jsPDF.API || {}).autoTable) await script(LIB.at); return window.jspdf.jsPDF; }
})().catch(e => { got[k] = null; throw e; }));
CM.pdfDoc = async blob => { const lib = await CM.lib('pdf'); return lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; };
CM.pdfText = async blob => {
  const pdf = await CM.pdfDoc(blob); let out = '';
  for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) {
    const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); let lastY = null, line = [];
    const lines = [];
    tc.items.forEach(it => { const y = Math.round(it.transform[5]); if (lastY != null && Math.abs(y - lastY) > 3) { lines.push(line.join(' ')); line = []; } line.push(it.str); lastY = y; });
    if (line.length) lines.push(line.join(' ')); out += lines.join('\n') + '\n';
  }
  return { text: out.replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').trim(), pages: pdf.numPages };
};
CM.pdfImages = async (blob, n = 2, scale = 1.6) => {
  const pdf = await CM.pdfDoc(blob); const out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, n); i++) { const pg = await pdf.getPage(i); const vp = pg.getViewport({ scale }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; out.push(await new Promise(r => cv.toBlob(r, 'image/png'))); }
  return out;
};

/* rules */
const RE = {
  gstin: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, tan: /\b[A-Z]{4}\d{5}[A-Z]\b/g, pan: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g,
  arn: /\b[AZ][A-Z]\d{2}(?:0[1-9]|1[0-2])\d{2}\d{6}[0-9A-Z]\b/, pfest: /\b[A-Z]{5}\d{10}\b/, esic: /\b\d{17}\b/,
  date: /\b(\d{1,2})[\/\-. ](\d{1,2}|[A-Za-z]{3,9})[\/\-., ]{1,2}(\d{4}|\d{2})\b|\b(\d{4})-(\d{2})-(\d{2})\b|\b([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})\b/,
  num: /(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.\d{1,2})?|[0-9]+(?:\.\d{1,2})?)\b/
};
const MI = s => { const i = MON.findIndex(m => s.slice(0, 3).toLowerCase() === m.toLowerCase()); return i; };
CM.parseDate = s => {
  const m = String(s || '').match(RE.date); if (!m) return null;
  let y, mo, d;
  if (m[4]) { y = +m[4]; mo = +m[5]; d = +m[6]; }
  else if (m[7]) { mo = MI(m[7]) + 1; d = +m[8]; y = +m[9]; }
  else { d = +m[1]; mo = /\d/.test(m[2]) ? +m[2] : MI(m[2]) + 1; y = +m[3]; if (y < 100) y += 2000; }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 2000 && y < 2100)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
const after = (txt, labels, re, span = 90) => { for (const l of labels) { const rx = new RegExp(l, 'ig'); let m; while ((m = rx.exec(txt))) { const seg = txt.slice(m.index + m[0].length, m.index + m[0].length + span); const v = seg.match(re); if (v) return v; } } return null; };
const dateAfter = (txt, labels) => { const v = after(txt, labels, RE.date, 60); return v ? CM.parseDate(v[0]) : null; };
const amtOf = s => { const n = +String(s).replace(/,/g, ''); return isFinite(n) && n > 0 ? n : null; };
/* document types: base code, label and what proves it */
const DT = [
  { c: 'GSTR9C', l: 'GSTR-9C acknowledgement', re: /GSTR[- ]?9C/i },
  { c: 'GSTR9', l: 'GSTR-9 acknowledgement', re: /GSTR[- ]?9(?![0-9C])/i },
  { c: 'GSTR3B', l: 'GSTR-3B acknowledgement', re: /GSTR[- ]?3B/i },
  { c: 'GSTR1', l: 'GSTR-1 acknowledgement', re: /GSTR[- ]?1(?![0-9])|\bIFF\b/i },
  { c: 'CMP08', l: 'CMP-08 acknowledgement', re: /CMP[- ]?08/i },
  { c: 'GSTR4', l: 'GSTR-4 acknowledgement', re: /GSTR[- ]?4(?![0-9A])/i },
  { c: 'LUT', l: 'LUT acknowledgement', re: /Letter of Undertaking|RFD[- ]?11|\bLUT\b/i },
  { c: 'PMT06', l: 'GST payment challan (PMT-06)', re: /PMT[- ]?06|\bCPIN\b/i },
  { c: '26QB', l: 'Form 26QB / 26QC / 26QD', re: /26Q[BCD]\b/i },
  { c: '24Q', l: 'Form 24Q return acknowledgement', re: /\b24Q\b/i, ret: 1 }, { c: '27EQ', l: 'Form 27EQ return acknowledgement', re: /\b27EQ\b/i, ret: 1 },
  { c: '27Q', l: 'Form 27Q return acknowledgement', re: /\b27Q\b/i, ret: 1 }, { c: '26Q', l: 'Form 26Q return acknowledgement', re: /\b26Q\b/i, ret: 1 },
  { c: 'TAR', l: 'Tax audit report acknowledgement', re: /3CD\b|Tax Audit Report/i },
  { c: 'ITR', l: 'Income tax return acknowledgement', re: /INCOME TAX RETURN|ITR[- ]?V\b|ITR[- ]?[1-7]\b/i },
  { c: 'ADVTAX', l: 'Advance tax challan (ITNS 280)', re: /Advance Tax|\(100\)/i, and: /280|Income[- ]?tax|Challan/i },
  { c: 'TDSPAY', l: 'TDS payment challan (ITNS 281)', re: /ITNS\s*(No\.?)?\s*:?\s*281|\b281\b.*TDS|TDS\/TCS|Tax Deducted at Source/i, and: /Challan|BSR|CIN/i },
  { c: 'PFECR', l: 'PF ECR / payment', re: /Electronic Challan cum Return|\bTRRN\b|Provident Fund|EPFO|\bECR\b/i },
  { c: 'ESIC', l: 'ESIC challan', re: /Employees'? State Insurance|\bESIC\b/i },
  { c: 'PTRET', l: 'Professional tax return', re: /Profession(al)? Tax/i, and: /Return/i },
  { c: 'PTPAY', l: 'Professional tax challan', re: /Profession(al)? Tax/i },
  { c: 'AOC4', l: 'MCA AOC-4', re: /AOC[- ]?4/i }, { c: 'MGT7', l: 'MCA MGT-7', re: /MGT[- ]?7/i }, { c: 'DIR3', l: 'DIR-3 KYC', re: /DIR[- ]?3/i }, { c: 'DPT3', l: 'DPT-3', re: /DPT[- ]?3/i }, { c: 'MSME1', l: 'MSME Form I', re: /MSME[- ]?(Form)?[- ]?I\b|MSME-1/i }
];
CM.DT = DT;
const PAYDOC = /challan|payment|paid|deposit|tender|transaction|CPIN|CRN|PMT-06|e-?Pay/i;
CM.extract = (text, fname = '') => {
  const t = text || ''; const T0 = t.toUpperCase(); const x = { f: {}, c: {}, notes: [] };
  const set = (k, v, c) => { if (v != null && v !== '' && x.f[k] == null) { x.f[k] = v; x.c[k] = c; } };
  /* type */
  const hits = DT.filter(d => d.re.test(t) && (!d.and || d.and.test(t)));
  const custom = ((CM.G && CM.G.types) || []).filter(ct => !ct.off && ct.kw && ct.kw.split(',').map(s => s.trim()).filter(Boolean).some(k => t.toLowerCase().includes(k.toLowerCase())));
  if (custom.length) { x.type = custom[0].c; x.tconf = 'med'; x.tl = custom[0].n; }
  else if (hits.length) { x.type = hits[0].c; x.tl = hits[0].l; x.tconf = hits.length === 1 || hits[0].c.startsWith('GSTR') ? 'high' : 'med'; if (hits.length > 1) x.notes.push('Also mentions ' + hits.slice(1, 3).map(h => h.l).join(', ')); }
  else { x.tconf = 'none'; x.notes.push('The document type was not recognised.'); }
  /* identifiers */
  const g = [...new Set(T0.match(RE.gstin) || [])]; const gl = after(T0, ['GSTIN', 'GST ?IN'], RE.gstin.source ? new RegExp(RE.gstin.source) : RE.gstin, 40);
  if (gl) set('gstin', gl[0], 'high'); else if (g.length === 1) set('gstin', g[0], 'med'); else if (g.length > 1) { set('gstin', g[0], 'low'); x.notes.push(g.length + ' GSTINs appear in the document.'); }
  const tl = after(T0, ['TAN'], new RegExp(RE.tan.source), 30); const tans = [...new Set(T0.match(RE.tan) || [])].filter(v => !/^[A-Z]{3}[ABCFGHLJPT]/.test(v) || tl && tl[0] === v);
  if (tl) set('tan', tl[0], 'high'); else if (tans.length === 1) set('tan', tans[0], 'med');
  const pl = after(T0, ['PAN'], new RegExp(RE.pan.source), 30); const pans = [...new Set((T0.replace(RE.gstin, ' ').match(RE.pan) || []))];
  if (pl) set('pan', pl[0], 'high'); else if (pans.length === 1) set('pan', pans[0], 'med');
  const pf = after(T0, ['ESTABLISHMENT (ID|CODE)', 'ESTT\\.? ?(ID|CODE)'], new RegExp(RE.pfest.source), 40) || T0.match(RE.pfest); if (pf) set('pf', pf[0], /ESTABLISHMENT|ESTT/.test(T0) ? 'high' : 'med');
  const es = after(T0, ['EMPLOYER CODE', 'CODE NO', 'EMPLOYER\'S CODE'], new RegExp(RE.esic.source), 40); if (es) set('esic', es[0], 'high');
  const nm = after(t, ['Legal Name( of (the )?(Registered Person|Taxpayer|Business))?', 'Trade Name', 'Name of (the )?(Taxpayer|Deductor|Collector|Assessee|Establishment|Employer)', 'Establishment Name', 'Employer Name', 'Name of Company'], /^[\s:.\-]*([^\n]{3,80})/, 100);
  if (nm) set('name', nm[1].replace(/\s+(GSTIN|PAN|TAN|Address).*$/i, '').trim(), 'med');
  /* references */
  const arnL = after(T0, ['\\bARN\\b'], RE.arn, 40); const arn = arnL || T0.match(RE.arn); if (arn) set('ack', arn[0], arnL || /ACKNOWLEDGEMENT/.test(T0) ? 'high' : 'med');
  else if (/\(C\)\.? ?ARN\b|\bARN\b ?:/.test(T0)) x.notes.push(/\bDRAFT\b/.test(T0) ? 'This is a DRAFT copy from the portal, so it has no ARN. Upload the copy downloaded after filing.' : 'The ARN field on this document is blank. It may be a draft or preview download rather than the filed copy: check that the return was filed.');
  const trrn = after(T0, ['TRRN( NO\\.?| NUMBER)?'], /\b\d{13}\b/, 40); if (trrn) set('challan', trrn[0], 'high');
  const tok = after(T0, ['TOKEN (NO\\.?|NUMBER)', 'PROVISIONAL RECEIPT (NO\\.?|NUMBER)', 'RECEIPT NUMBER'], /\b\d{15}\b/, 50); if (tok) set('ack', tok[0], 'high');
  const ack = after(T0, ['ACKNOWLEDGE?MENT (NO\\.?|NUMBER)', 'ACK\\.? NO\\.?', 'SRN'], /\b[A-Z]?\d{9,17}\b/, 50); if (ack) set('ack', ack[0], 'high');
  const cpin = after(T0, ['CPIN'], /\b\d{14}\b/, 30); if (cpin) set('challan', cpin[0], 'high');
  const cin = after(T0, ['\\bCIN\\b'], /\b[0-9A-Z]{17,25}\b/, 40); if (cin) set('cin', cin[0], 'high');
  const bsr = after(T0, ['BSR CODE', 'BSR'], /\b\d{7}\b/, 30); if (bsr) set('bsr', bsr[0], 'high');
  const ser = after(T0, ['CHALLAN SERIAL (NO\\.?|NUMBER)', 'CHALLAN NO\\.?(?! ?\\/)', 'SERIAL NO\\.?'], /\b\d{5}\b/, 30); if (ser) set('serial', ser[0], 'high');
  const chn = after(T0, ['CHALLAN (NO\\.?|NUMBER)', 'TRANSACTION (ID|NO\\.?|NUMBER)', '\\bCRN\\b', 'GRN( NO\\.?)?', 'REFERENCE (NO\\.?|NUMBER)'], /\b[0-9A-Z]{6,25}\b/, 40); if (chn && !(ser && chn[0] === ser[0])) set('challan', chn[0], 'med');
  /* dates */
  const fd = dateAfter(t, ['Date of (filing|submission|ARN|receipt)', 'ARN Date', 'Filing Date', 'Filed on', 'Submitted on', 'Submission Date', 'Date of upload', 'e-?Filing Date', 'Return filed on']);
  const pd = dateAfter(t, ['Date of (Deposit|Payment|Credit|Tender|Transaction)', 'Payment (Date|made on|Realisation Date)', 'Paid on', 'Transaction Date', 'Challan (Submitted|Paid) (Date|on)', 'Deposit Date', 'Realisation Date']);
  const isPay = PAYDOC.test(t) && !/acknowledg/i.test(t.slice(0, 400)) || ['TDSPAY', 'ADVTAX', 'PMT06', 'ESIC', 'PTPAY', '26QB'].includes(x.type);
  if (fd) set('filedOn', fd, 'high'); if (pd) set('paidOn', pd, 'high');
  if (!fd && !pd) { const gd = dateAfter(t, ['\\bDate\\b']); if (gd) { set(isPay ? 'paidOn' : 'filedOn', gd, 'low'); x.notes.push('The ' + (isPay ? 'payment' : 'filing') + ' date was read from an unlabelled date: please check it.'); } }
  /* amount */
  const am = after(t, ['Amount Paid', 'Total Amount( Paid)?( \\(in Rs\\.?\\))?', 'Amount \\(in Rs\\.?\\)', 'Amount \\(Rs\\.?\\)', 'Grand Total', 'Total Payment', 'Total Contribution', 'Challan Amount', 'Amount of Tax', '\\bTotal\\b'], RE.num, 50);
  if (am && amtOf(am[1])) set('amount', amtOf(am[1]), /Total|Paid/i.test(am.input || '') ? 'med' : 'med');
  /* period */
  const fyM = after(t, ['Financial Year', '\\bF\\.? ?Y\\.?'], /(20\d\d)\s*-\s*(\d{2,4})/, 25); const ayM = after(t, ['Assessment Year', '\\bA\\.? ?Y\\.?'], /(20\d\d)\s*-\s*(\d{2,4})/, 25);
  if (fyM) x.f.fy = +fyM[1]; else if (ayM) { x.f.fy = +ayM[1] - 1; x.c.fy = 'high'; }
  if (fyM) x.c.fy = 'high';
  const q = after(t, ['Quarter', 'Qtr'], /\bQ ?([1-4])\b|\b([1-4])\b/, 20); if (q) { x.f.q = +(q[1] || q[2]); x.c.q = 'high'; }
  const mrx = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[\s\-,']*(20\d\d|\d{2})\b|\b(0[1-9]|1[0-2])[\/\-]?(20\d\d)\b/i;
  const pm = after(t, ['Return Period', 'Tax Period', 'Wage Month', 'Contribution (Period|Month)', 'Period( of Return)?', 'For the month of', 'Month( of Payment)?', 'Relevant Month'], mrx, 40);
  if (pm) { const mo = pm[1] ? MI(pm[1]) : +pm[3] - 1; let y = pm[1] ? +pm[2] : +pm[4]; if (y < 100) y += 2000; if (mo >= 0) { x.f.mi = y * 12 + mo; x.c.mi = 'high'; } }
  else if (!x.f.q) { const qm = after(t, ['Return Period', 'Tax Period', 'Period'], /(Apr(?:il)?|Jul(?:y)?|Oct(?:ober)?|Jan(?:uary)?)[\s\-]*(?:20\d\d)?\s*(?:to|-|–)\s*(Jun(?:e)?|Sep(?:tember)?|Dec(?:ember)?|Mar(?:ch)?)[\s\-,']*(20\d\d)/i, 40); if (qm) { const e = MI(qm[2]), y = +qm[3]; const mi = y * 12 + e; x.f.mi = mi; x.f.q = [4, 1, 2, 3][Math.floor(((mi % 12) + 1) / 3) % 4] || 4; x.c.q = 'high'; x.f.qFromRange = 1; } }
  if (x.type === 'GSTR1' && /\bIFF\b/i.test(t)) x.notes.push('This is an IFF (invoice furnishing facility) under QRMP.');
  x.text = t.length; x.fname = fname; return x;
};

/* which registration, period and entry the extracted details point to */
CM.match = x => {
  const f = x.f; const out = { notes: [] };
  const all = []; CM.clients().forEach(c => (CM.client(c.id).regs || []).forEach(r => all.push({ cid: c.id, r })));
  const norm = s => String(s || '').toUpperCase().replace(/\s+/g, '');
  const pick = (kind, v) => v && all.find(o => o.r.kind === kind && norm(o.r.no) === norm(v));
  const tb = x.type; let cand = null;
  const want = { GSTR1: 'gstin', GSTR3B: 'gstin', GSTR9: 'gstin', GSTR9C: 'gstin', CMP08: 'gstin', GSTR4: 'gstin', LUT: 'gstin', PMT06: 'gstin', TDSPAY: 'tan', '24Q': 'tan', '26Q': 'tan', '27Q': 'tan', '27EQ': 'tan', '26QB': 'pan', ADVTAX: 'pan', ITR: 'pan', TAR: 'pan', PFECR: 'pf', ESIC: 'esic', PTPAY: 'pt', PTRET: 'pt' }[tb] || (CM.type(tb) || {}).reg;
  cand = pick(want, f[{ gstin: 'gstin', tan: 'tan', pan: 'pan', pf: 'pf', esic: 'esic' }[want]]) || pick('gstin', f.gstin) || pick('tan', f.tan) || pick('pan', f.pan) || pick('pf', f.pf) || pick('esic', f.esic);
  if (!cand && want === 'pan' && f.gstin) cand = pick('pan', f.gstin.slice(2, 12));
  if (!cand && want === 'pt') { const pts = all.filter(o => o.r.kind === 'pt'); if (pts.length === 1) { cand = pts[0]; out.notes.push('Matched to the only professional tax registration.'); out.cconf = 'low'; } }
  if (!cand && want === 'co' && f.name) { const c = CM.clients().find(c => norm(c.name).includes(norm(f.name).slice(0, 12))); if (c) { const r = (CM.client(c.id).regs || []).find(r => r.kind === 'co'); if (r) cand = { cid: c.id, r }; out.cconf = 'low'; } }
  if (cand) { out.cid = cand.cid; out.regId = cand.r.id; out.cconf = out.cconf || 'high'; } else out.notes.push(f.gstin || f.tan || f.pan || f.pf || f.esic ? `${f.gstin || f.tan || f.pan || f.pf || f.esic} is not registered for any client yet. Add it in Compliance setup, or pick the client and registration.` : 'No GSTIN, TAN, PAN or establishment code was found.');
  /* exact type for the registration (QRMP etc.) */
  let t = CM.type(tb); const reg = cand && cand.r;
  if (reg && t) { const alt = CM.types().filter(z => (z.base || z.c) === (t.base || t.c) && z.reg === reg.kind && CM.isOn(reg, z)); if (alt.length) t = alt[0]; }
  if (t) out.code = t.c;
  /* period */
  if (t) {
    const fq = CM.freqOf(t, reg); let mi = f.mi, conf = x.c.mi || x.c.q;
    if (mi == null && f.q && f.fy) { mi = f.fy * 12 + 3 + (f.q - 1) * 3 + 2; conf = 'high'; }
    if (mi == null && fq === 'Y' && f.fy) { mi = f.fy * 12 + 3; conf = 'high'; }
    const dt = x.f.paidOn || x.f.filedOn;
    if (mi == null && dt) { const d = +dt.slice(0, 4) * 12 + +dt.slice(5, 7) - 1; mi = ['ADVTAX'].includes(t.c) ? d : fq === 'Y' ? d - 12 : d - 1; conf = 'low'; out.notes.push(`The period was not stated, so it was taken from the ${x.f.paidOn ? 'payment' : 'filing'} date (${t.c === 'ADVTAX' ? 'the instalment for that quarter' : fq === 'Y' ? 'the year before' : 'the month before'}). Please check it.`); }
    if (mi != null) { out.pk = CM.pkOf(fq === 'E' ? 'M' : fq, mi); out.pconf = conf || 'med'; }
    else out.notes.push('The tax period could not be found.');
  }
  return out;
};
/* the details on a record that a document's extraction would fill */
CM.patchFrom = (f, t) => { const p = {}; ['filedOn', 'paidOn', 'amount', 'ack', 'challan', 'cin', 'bsr', 'serial'].forEach(k => { if (f[k] != null && f[k] !== '') p[k] = f[k]; }); if (t && !t.need.includes('filed') && p.filedOn && !p.paidOn) { p.paidOn = p.filedOn; delete p.filedOn; } if (t && !t.need.includes('paid') && !t.pay && p.paidOn && !p.filedOn) { p.filedOn = p.paidOn; delete p.paidOn; } if (!p.cin && p.bsr && p.serial && p.paidOn) p.cin = p.bsr + p.paidOn.slice(8, 10) + p.paidOn.slice(5, 7) + p.paidOn.slice(2, 4) + p.serial; return p; };

/* Claude reads a scanned or unclear document (only when the person asks; the page shows what is sent) */
CM.aiRead = async (doc, text) => {
  const sample = await (window.claude && window.claude.use ? window.claude.use('sample') : null); if (!sample) throw Object.assign(new Error('Reading with Claude is not available in this view.'), { code: 'not_granted' });
  const lim = sample.limits ? await sample.limits() : {}; const blob = await CM.blob(doc.id);
  let images = []; if (lim.images) { if (/pdf/.test(doc.type)) images = await CM.pdfImages(blob, 2); else if (/^image\//.test(doc.type)) images = [blob]; }
  if (!images.length && !(text || '').trim()) throw new Error('This document has no readable text and images cannot be sent here, so enter the details by hand.');
  const prompt = `You read Indian statutory compliance documents (GST, TDS, income tax, professional tax, PF, ESIC, MCA filings): acknowledgements, challans and receipts. Read the attached document${text ? ' (its text layer is below)' : ''} and return ONLY a JSON object with these keys; use null for anything not printed on the document. Never guess or calculate a value that is not printed.
{"docType": one of ${JSON.stringify(DT.map(d => d.c).concat(['OTHER']))}, "docTypeLabel": string, "gstin": string|null, "tan": string|null, "pan": string|null, "pfEstablishmentCode": string|null, "esicEmployerCode": string|null, "name": string|null, "financialYear": "YYYY-YY"|null, "assessmentYear": "YYYY-YY"|null, "quarter": 1-4|null, "month": "YYYY-MM"|null (the tax period / wage month, not the filing date), "filingDate": "YYYY-MM-DD"|null, "paymentDate": "YYYY-MM-DD"|null, "acknowledgementNo": string|null (ARN, token or acknowledgement number), "challanNo": string|null (challan no., CPIN, TRRN, CRN), "cin": string|null, "bsrCode": string|null, "challanSerialNo": string|null, "amount": number|null (total amount paid in rupees), "confidence": {"<key>": "high"|"medium"|"low"} for every non-null key, "notes": string (anything unclear)}
${text ? 'TEXT LAYER:\n' + text.slice(0, 12000) : ''}`;
  const r = await sample.json(prompt, Object.assign({ modelTier: 'default' }, images.length ? { images } : {}));
  const cf = v => ({ high: 'high', medium: 'med', low: 'low' })[v] || 'low';
  const c = (r && r.confidence) || {}; const x = { f: {}, c: {}, notes: r && r.notes ? [String(r.notes)] : [], ai: 1 };
  const map = { gstin: 'gstin', tan: 'tan', pan: 'pan', pfEstablishmentCode: 'pf', esicEmployerCode: 'esic', name: 'name', filingDate: 'filedOn', paymentDate: 'paidOn', acknowledgementNo: 'ack', challanNo: 'challan', cin: 'cin', bsrCode: 'bsr', challanSerialNo: 'serial', amount: 'amount' };
  Object.entries(map).forEach(([k, f]) => { let v = r && r[k]; if (v == null || v === '') return; if (/On$/.test(f)) v = CM.validD(v) ? v : CM.parseDate(v); if (f === 'amount') v = amtOf(v); if (v != null) { x.f[f] = typeof v === 'string' ? v.trim() : v; x.c[f] = cf(c[k]); } });
  const fy = r && (r.financialYear || (r.assessmentYear && `${+String(r.assessmentYear).slice(0, 4) - 1}`)); if (fy && /^20\d\d/.test(fy)) { x.f.fy = +String(fy).slice(0, 4); x.c.fy = cf(c.financialYear || c.assessmentYear); }
  if (r && r.quarter >= 1 && r.quarter <= 4) { x.f.q = +r.quarter; x.c.q = cf(c.quarter); }
  if (r && /^20\d\d-\d\d$/.test(r.month || '')) { x.f.mi = +r.month.slice(0, 4) * 12 + +r.month.slice(5, 7) - 1; x.c.mi = cf(c.month); }
  const d = DT.find(z => z.c === (r && r.docType)); if (d) { x.type = d.c; x.tl = d.l; x.tconf = cf(c.docType); } else { x.tconf = 'none'; x.tl = r && r.docTypeLabel; }
  return x;
};

/* ---------- backup: every compliance record and document in one ZIP, and back ---------- */
CM.backup = async () => {
  const Z = await CM.lib('zip'); const z = new Z();
  z.file('compliance.json', JSON.stringify({ app: 'compliance backup', v: 1, at: new Date().toISOString(), by: A.who(), cmp: [...S.cmp.values()], docm: Object.values(CM.D) }, null, 1));
  for (const d of Object.values(CM.D)) { const b = await CM.blob(d.id); if (b) z.file('documents/' + d.id + '__' + d.name.replace(/[\\/:*?"<>|]+/g, '-'), b); }
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
};
CM.restore = async file => {
  const Z = await CM.lib('zip'); const z = await Z.loadAsync(file); const j = z.file('compliance.json'); if (!j) throw new Error('This is not a compliance backup.');
  const data = JSON.parse(await j.async('string')); if (!data || !Array.isArray(data.cmp)) throw new Error('The backup file is damaged.');
  let nd = 0, nr = 0;
  for (const r of data.cmp) { if (r.id === '__global') { const G = CM.G; const ids = new Set(G.types.map(t => t.c)); (r.types || []).forEach(t => { if (!ids.has(t.c)) G.types.push(t); }); G.ext = Object.assign({}, r.ext, G.ext); const seen = new Set(G.hist.map(h => h.at + h.kind + h.target)); (r.hist || []).forEach(h => { if (!seen.has(h.at + h.kind + h.target)) G.hist.push(h); }); G.hist.sort((a, b) => a.at < b.at ? -1 : 1); continue; }
    const C = CM.client(r.id); (r.regs || []).forEach(g => { if (!C.regs.find(x => x.id === g.id)) C.regs.push(g); }); Object.entries(r.recs || {}).forEach(([k, v]) => { if (!C.recs[k]) { C.recs[k] = v; nr++; } else { const ds = new Set([...(C.recs[k].docs || []), ...(v.docs || [])]); C.recs[k].docs = [...ds]; } }); C.assign = Object.assign({}, r.assign, C.assign); await CM.saveClient(r.id); }
  for (const m of data.docm || []) { if (CM.D[m.id]) continue; const f = Object.keys(z.files).find(n => n.startsWith('documents/' + m.id + '__')); if (!f) continue; const b = await z.file(f).async('blob'); await CM.put('docb', { id: m.id, blob: new Blob([b], { type: m.type }) }); await CM.saveDoc(m); nd++; }
  CM.log('Backup restored', file.name, '', '', `${nd} documents and ${nr} records added`, ''); await CM.saveG(); return { nd, nr };
};
})();
