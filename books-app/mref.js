/* Reference MIS and external data (layer 3): reads a company's own MIS format and the files in its data folder.
   1. MR.reference  reads the layout of a reference MIS (lines, months, values, formulas, source notes)
   2. MR.facts      turns any monthly spreadsheet into figures: sheet, row, month, value, cell
   3. MR.draft      builds an MIS template with the same lines and proposes where each number comes from
   4. MR.compare    checks the template against the figures printed in the reference
   A proposal always says why it was made; a line that cannot be placed is left open, never guessed.
   Works in the browser (window.MR) and in Node (module.exports). */
(function (root) {
'use strict';
const node = typeof require === 'function' && typeof module !== 'undefined';
const XL = () => root.XLSX || (node ? require(root.__XLSX_PATH || 'xlsx') : null);
const E = root.E || (node ? require('./engine.js') : null), BM = root.BM || (node ? require('./brandmis.js') : null);
const MR = {};
const pad = n => String(n).padStart(2, '0');
const norm = MR.norm = s => String(s ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();

/* ---------- months ---------- */
const MONS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MI = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const reMon = () => new RegExp(`(?<![a-z])(${MONS})(?![a-z])[\\s\\-'’.,_/]*(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+(20\\d\\d)|(20\\d\\d|\\d\\d))?(?!\\d)`, 'gi');
const NOTMON = /\b(ytd|total|cumulative|till|up ?to|budget|plan|target|variance|var|last year|ly|previous|prev|growth|average|avg)\b/i;
const yr = y => +y < 100 ? 2000 + +y : +y;
/* financial year named in a text: “2025-26”, “FY 2025-2026”, “FY26” (the year it ends) → its first calendar year */
MR.fy = s => { s = String(s || ''); for (const m of s.matchAll(/(20\d\d)\s*[-–/]\s*(20)?(\d\d)(?!\d)/g)) if ((+m[1] + 1) % 100 === +m[3]) return +m[1]; const q = s.match(/\bf\.?y\.?\s*'?(20)?(\d\d)(?!\d)/i); return q ? 1999 + +q[2] : null; };
/* one calendar month in a text → 'YYYY-MM'; null when there is none, more than one, or it is a total / budget column */
MR.month = (s, fy) => {
  s = String(s ?? '').trim(); if (!s || s.length > 60 || NOTMON.test(s.replace(/_/g, ' '))) return null; const out = new Set(); let t = s;
  t = t.replace(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)(?!\d)/g, (_, a, b, y) => { const m = +b <= 12 ? +b : +a; if (m >= 1 && m <= 12) out.add(`${yr(y)}-${pad(m)}`); return ' '; });
  t = t.replace(/(?<!\d)(20\d\d)[-/.](0?[1-9]|1[0-2])(?:[-/.]\d{1,2})?(?!\d)/g, (a, y, m) => { if (MR.fy(a) != null) return a; out.add(`${y}-${pad(m)}`); return ' '; });
  t = t.replace(/(?<!\d)(0?[1-9]|1[0-2])[-/.](20\d\d)(?!\d)/g, (_, m, y) => { out.add(`${y}-${pad(m)}`); return ' '; });
  for (const m of t.matchAll(reMon())) { const k = MI.indexOf(m[1].slice(0, 3).toLowerCase()); const y = m[2] || m[3] ? yr(m[2] || m[3]) : fy != null ? (k >= 3 ? fy : fy + 1) : null; if (y) out.add(`${y}-${pad(k + 1)}`); }
  return out.size === 1 ? [...out][0] : null;
};
/* name without months, years, copy numbers and extension, so “Payroll Apr-25.xlsx” and “Payroll May-25 (1).xlsx” are one source */
MR.nameKey = s => norm(String(s || '').replace(/\.[a-z]{3,4}$/i, '').replace(/\(\d+\)|\bcopy\b/gi, ' ').replace(/_/g, ' ').replace(/\b(f\.?y\.?\s*)?(20\d\d)\s*[-–/]\s*(20)?\d\d(?!\d)/gi, ' ').replace(/\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/g, ' ').replace(reMon(), ' ').replace(/\bfy\s*'?\d{2,4}\b|\b20\d\d\b/gi, ' '));

/* ---------- workbook → cells ---------- */
/* a number as people type it: 1,23,456 · (500) · ₹ 20 · 12% (percent stays a fraction, with pct set) */
const numOf = c => {
  if (!c) return null; if (typeof c.v === 'number') return c.date ? null : c.v;
  let s = String(c.v ?? '').trim(); if (!/\d/.test(s)) return null; let neg = false, pct = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } if (/%$/.test(s)) { pct = true; s = s.slice(0, -1); }
  s = s.replace(/₹|\brs\.?|\binr\b/gi, '').replace(/[,\s]/g, ''); if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const v = +s * (neg ? -1 : 1); if (pct) c.pct = true; return pct ? v / 100 : v;
};
const txt = c => c && typeof c.v === 'string' ? c.v.trim() : '';
MR.book = (buf, name = '') => {
  const X = XL(); if (!X) throw new Error('The spreadsheet reader has not loaded'); const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const wb = /\.csv$/i.test(name) ? X.read(new TextDecoder().decode(u8), { type: 'string', raw: true }) : X.read(u8, { type: 'array', cellNF: true, cellFormula: true });
  return wb.SheetNames.map(n => {
    const ws = wb.Sheets[n]; const rows = []; if (!ws || !ws['!ref']) return { n, rows }; const R = X.utils.decode_range(ws['!ref']);
    for (let r = 0; r <= Math.min(R.e.r, 20000); r++) { const row = []; for (let c = 0; c <= Math.min(R.e.c, 150); c++) { const a = X.utils.encode_cell({ r, c }); const x = ws[a]; if (!x || x.v == null || x.v === '') { row.push(null); continue; }
      const o = { v: x.v, a }; if (x.f) o.f = x.f; if (x.t === 'e') { o.v = ''; o.err = true; } else if (x.t === 'n' && x.z && X.SSF.is_date(x.z)) { const d = X.SSF.parse_date_code(x.v); o.date = `${d.y}-${pad(d.m)}`; } else if (x.t === 'n' && x.z && /%/.test(x.z)) o.pct = true; row.push(o); } rows.push(row); }
    return { n, rows, hidden: !!(wb.Workbook && wb.Workbook.Sheets && (wb.Workbook.Sheets.find(s => s.name === n) || {}).Hidden) };
  });
};
const cellMonth = (c, fy) => !c ? null : c.date || (typeof c.v === 'string' ? MR.month(c.v, fy) : null);
const topText = sh => sh.rows.slice(0, 8).map(r => r.map(txt).join(' ')).join(' ');
const fyFor = (sh, name) => MR.fy(sh.n) ?? MR.fy(name) ?? MR.fy(topText(sh));

/* a table with one column per month: header row, label column, first proper column of each month */
const SUBNO = /budget|plan|target|var|%|last year|\bly\b|prev|growth/i;
const wide = (sh, fy) => {
  let best = null; const rows = sh.rows;
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const cand = []; rows[r].forEach((c, i) => { const m = cellMonth(c, fy); if (m) cand.push([i, m]); }); if (!cand.length) continue;
    const seen = new Set(), cols = [];
    cand.forEach(([i, m], q) => {
      if (seen.has(m)) return; let c = i; const sub = k => txt((rows[r + 1] || [])[k]); const same = cand.filter(z => z[1] === m).map(z => z[0]);
      if (SUBNO.test(sub(c))) { const end = q + 1 < cand.length ? cand[q + 1][0] : c + 6; const opts = same.slice(1); for (let k = c + 1; k < end && !txt(rows[r][k]); k++) opts.push(k); const o = opts.find(k => sub(k) && !SUBNO.test(sub(k))); if (o == null) return; c = o; }
      let n = 0; for (let k = r + 1; k < rows.length && n < 1; k++) if (numOf(rows[k][c]) != null) n++;
      if (n) { seen.add(m); cols.push({ c, m }); }
    });
    if (cols.length && (!best || cols.length > best.cols.length)) best = { r, cols };
  }
  if (!best) return null;
  const first = Math.min(...best.cols.map(x => x.c)); let lab = -1, bn = 0;
  for (let c = 0; c < first; c++) { let n = 0; for (let k = best.r + 1; k < rows.length; k++) if (/\p{L}/u.test(txt(rows[k][c]))) n++; if (n > bn) { bn = n; lab = c; } }
  if (lab < 0) return null; best.lab = lab; best.note = rows[best.r].findIndex(c => /source|remark|\bnotes?\b|basis|logic|where|how (is|it)/i.test(txt(c))); return best;
};

/* ---------- external files → figures ---------- */
const NOVAL = /\b(no|nos\.?|number|id|code|year|sr|sl|s\.no|pin|phone|mobile|gstin|pan|rate|%)\b/i;
/* → { facts: [{s: sheet, l: row label, m: month, v: value, c: cell}], notes: [] } */
MR.facts = (buf, name) => {
  const out = [], notes = [];
  MR.book(buf, name).forEach(sh => {
    if (!sh.rows.some(r => r.some(Boolean))) return; const fy = fyFor(sh, name); const add = (l, m, v, c) => out.push({ s: sh.n, l: String(l).slice(0, 120), m, v, c });
    const errs = sh.rows.flat().filter(c => c && c.err).length; if (errs) notes.push(`${sh.n}: ${errs} cell${errs > 1 ? 's' : ''} with an Excel error left out`);
    const W = wide(sh, fy);
    if (W) { const cnt = {}; for (let r = W.r + 1; r < sh.rows.length; r++) { let l = txt(sh.rows[r][W.lab]); if (!l) continue; const vs = W.cols.map(x => [x, numOf(sh.rows[r][x.c])]).filter(z => z[1] != null); if (!vs.length) continue; const k = norm(l); cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] > 1) l += ` (${cnt[k]})`; vs.forEach(([x, v]) => add(l, x.m, v, sh.rows[r][x.c].a)); } return; }
    /* a list: one row per date or month */
    for (let r = 0; r < Math.min(sh.rows.length, 25); r++) {
      const hd = sh.rows[r].map(txt); const dc = hd.findIndex((h, c) => /\b(date|month|period)\b/i.test(h) && sh.rows.slice(r + 1, r + 6).some(x => cellMonth(x[c], fy))); if (dc < 0) continue;
      const body = sh.rows.slice(r + 1).map((x, i) => ({ x, r: r + 2 + i, m: cellMonth(x[dc], fy) })).filter(z => z.m);
      const vals = [], texts = []; hd.forEach((h, c) => { if (c === dc || !h) return; const f = body.filter(z => z.x[c]); if (!f.length) return; const n = f.filter(z => numOf(z.x[c]) != null).length; if (n >= f.length * 0.6) { if (!NOVAL.test(h)) vals.push(c); } else texts.push(c); });
      if (!vals.length) continue; const item = texts.find(c => /particular|item|head|metric|name|descr|category|type|product|expense|account/i.test(hd[c])) ?? texts[0];
      const g = new Map(); const put = (l, m, v, row) => { const k = l + '\u0001' + m; const e = g.get(k) || { l, m, v: 0, r: [] }; e.v += v; if (e.r.length < 400) e.r.push(row); g.set(k, e); };
      const many = item != null && new Set(body.map(z => txt(z.x[item]))).size > 300; if (many) notes.push(`${sh.n}: over 300 different entries in “${hd[item]}”, so only the monthly totals can be used`);
      body.forEach(z => vals.forEach(c => { const v = numOf(z.x[c]); if (v == null) return; put(`Total of ${hd[c]}`, z.m, v, z.r); const it = item != null && !many ? txt(z.x[item]) : ''; if (it) put(vals.length > 1 ? `${it} · ${hd[c]}` : it, z.m, v, z.r); }));
      g.forEach(e => add(e.l, e.m, Math.round(e.v * 100) / 100, e.r.length === 1 ? `row ${e.r[0]}` : `${e.r.length} rows, ${e.r[0]}–${e.r[e.r.length - 1]}`)); return;
    }
    /* one month per file or sheet: the month is in the sheet name, the file name or the title */
    const m1 = MR.month(sh.n, fy) || MR.month(String(name).replace(/\.[a-z]+$/i, '').slice(-60), fy) || sh.rows.slice(0, 8).flat().map(c => cellMonth(c, fy)).find(Boolean);
    if (m1) {
      let vc = -1, hr = -1; for (let r = 0; r < Math.min(sh.rows.length, 25) && vc < 0; r++) { const c = sh.rows[r].findIndex(x => /\b(amount|total|value|actual|net)\b/i.test(txt(x))); if (c > 0 && sh.rows.slice(r + 1).some(x => numOf(x[c]) != null)) { vc = c; hr = r; } }
      if (vc < 0) { const n = []; sh.rows.forEach(r => r.forEach((c, i) => { if (i && numOf(c) != null) n[i] = (n[i] || 0) + 1; })); vc = n.reduce((b, v, i) => v > (n[b] || 0) ? i : b, -1); }
      if (vc > 0) { const cnt = {}; let any = false; sh.rows.slice(hr + 1).forEach(r => { const v = numOf(r[vc]); if (v == null) return; let l = r.slice(0, vc).map(txt).find(t => /\p{L}/u.test(t)); if (!l) return; const k = norm(l); cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] > 1) l += ` (${cnt[k]})`; add(l, m1, v, r[vc].a); any = true; }); if (any) return; }
    }
    notes.push(`${sh.n}: ${wide(sh, 2000) ? 'the month headings have no year. Put the financial year in the file or sheet name, for example “FY 2025-26”' : 'no months found. Use month headings (Apr-25), a Date column, or the month in the file name'}`);
  });
  return { facts: out, notes };
};
/* every usable row across the folder, with its figure per month. The newest file wins; different figures for one month are flagged */
const cache = new WeakMap();
MR.extId = (file, sheet, label) => [MR.nameKey(file), MR.nameKey(sheet), norm(label)].join('|');
MR.index = ext => {
  if (!ext) return new Map(); if (cache.has(ext)) return cache.get(ext); const ix = new Map();
  (ext.files || []).slice().sort((a, b) => (a.m || 0) - (b.m || 0)).forEach(f => (f.facts || []).forEach(x => {
    const id = MR.extId(f.name, x.s, x.l); const e = ix.get(id) || { id, label: x.l, file: f.name, sheet: x.s, m: {} }; const was = e.m[x.m];
    e.file = f.name; e.sheet = x.s; e.m[x.m] = { v: x.v, f: f.path || f.name, s: x.s, c: x.c, at: f.m, clash: was && Math.abs(was.v - x.v) > 0.005 ? [...(was.clash || []), `${was.f}: ${was.v}`] : was && was.clash }; ix.set(id, e); }));
  cache.set(ext, ix); return ix;
};
MR.extName = e => { const f = MR.nameKey(e.file) ? e.file.replace(/\.[a-z]+$/i, '') : e.file; return `${f} › ${e.sheet} › ${e.label}`; };

/* ---------- reference MIS ---------- */
MR.UNITS = [[1, 'Rupees'], [1000, 'Thousands'], [100000, 'Lakhs'], [10000000, 'Crores']];
const unitOf = s => /\b(in|₹|rs\.?|inr)\s*\(?\s*(₹|rs\.?|inr)?\s*(lakhs?|lacs?)\b/i.test(s) ? 100000 : /\b(in|₹|rs\.?|inr)\s*\(?\s*(₹|rs\.?|inr)?\s*(crores?|crs?)\b/i.test(s) ? 10000000 : /\bin\s*(₹|rs\.?|inr)?\s*(thousands?|'?000s?)|\(\s*(₹|rs\.?)?\s*'000\s*\)/i.test(s) ? 1000 : 1;
const COUNT = /\b(nos?|units?|qty|quantity|count|headcount|orders|customers|employees|size|strength|days|visits|tonnes|kgs?|litres|hours)\b/i;
const LEVEL = /headcount|employees|team|strength|staff count|closing|balance|outstanding/i; /* a level, not a flow: a period shows its last month */
/* → { sheets: [{n, table}] }, table = { months, rows: [{r, l, note, pct, v: {month: n}, f: formula}], scale, kind } */
MR.reference = (buf, name) => MR.book(buf, name).filter(s => !s.hidden).map(sh => {
  const fy = fyFor(sh, name); let W = wide(sh, fy), months = [];
  if (!W) { /* a layout with one amount column, with or without its month in the title */
    const n = []; sh.rows.forEach(r => r.forEach((c, i) => { if (i && numOf(c) != null) n[i] = (n[i] || 0) + 1; })); const c = n.findIndex(v => v >= 2); let lab = -1, bn = 1;
    for (let q = 0; q < sh.rows.reduce((m, r) => Math.max(m, r.length), 0) && (c < 0 || q < c); q++) { const k = sh.rows.filter(r => /\p{L}/u.test(txt(r[q]))).length; if (k > bn) { bn = k; lab = q; } } if (lab < 0) return { n: sh.n, table: null };
    const m1 = MR.month(sh.n, fy) || MR.month(String(name).slice(-60), fy) || sh.rows.slice(0, 8).flat().map(z => cellMonth(z, fy)).find(Boolean) || '?';
    let hr = -1; if (c >= 0) { const f = sh.rows.findIndex(r => numOf(r[c]) != null); for (let q = 0; q < f; q++) if (txt(sh.rows[q][c])) hr = q; } else hr = sh.rows.findIndex(r => /particular|description|head|line/i.test(txt(r[lab])));
    W = { r: hr, lab, cols: c < 0 ? [] : [{ c, m: m1 }], note: hr >= 0 ? sh.rows[hr].findIndex(z => /source|remark|\bnotes?\b|basis|logic|where|how (is|it)/i.test(txt(z))) : -1 };
  }
  months = W.cols.map(x => x.m); const rows = [];
  for (let r = W.r + 1; r < sh.rows.length; r++) {
    const l = txt(sh.rows[r][W.lab]); if (!/[\p{L}\p{N}]/u.test(l)) continue; const o = { r: r + 1, l: l.slice(0, 160), v: {}, pct: /%/.test(l) || /\bpercent/i.test(l) }; let zp = false;
    W.cols.forEach((x, i) => { const c = sh.rows[r][x.c]; const v = numOf(c); if (c && c.pct) zp = true; if (v != null) o.v[x.m] = v; if (!i && c && c.f) o.f = c.f; });
    const vs = Object.values(o.v); if (zp) o.pct = true; if (o.pct && (zp || vs.every(v => Math.abs(v) <= 1.5))) Object.keys(o.v).forEach(m => o.v[m] *= 100); if (o.pct && !zp) o.x100 = true;
    if (W.note >= 0 && W.note !== W.lab) o.note = txt(sh.rows[r][W.note]).slice(0, 400); if (!vs.length) o.head = true; if (COUNT.test(l) && !o.pct) o.count = true; rows.push(o);
  }
  if (rows.length < 2) return { n: sh.n, table: null }; if (!rows.some(r => !r.head)) rows.forEach(r => { delete r.head; }); /* a blank layout: every row is a line */
  const all = rows.map(r => r.l).join('\n'); const bs = (all.match(/share capital|reserves|sundry debtors|trade receivables|sundry creditors|trade payables|fixed assets|current assets|current liabilities/gi) || []).length >= 3 && !/gross (profit|margin)|ebitda|cost of goods/i.test(all);
  return { n: sh.n, table: { col: W.cols[0] ? XL().utils.encode_col(W.cols[0].c) : '', months, rows, scale: unitOf(topText(sh)), kind: bs ? 'bs' : 'pl', cols: W.cols.length } };
});

/* ---------- reference → template ---------- */
const keyFor = (l, used) => { let k = norm(l).replace(/%/g, ' pc ').replace(/[^a-z0-9]+/g, '').slice(0, 14); if (!/^[a-z]/.test(k)) k = 'l' + k; if (k === 'months') k = 'mths'; let q = k, i = 2; while (used.has(q)) q = k + '_' + i++; used.add(q); return q; };
const plain = l => norm(l.replace(/^\s*(\(?[a-z0-9]{1,3}\)|[ivx\d]+\.)\s*/i, '').replace(/^\s*[(+\-) ]*(add|less)?\s*[:.]?\s*/i, ''));
const S_PL = [[/^gross (sales|revenue|turnover)/, ['sales']], [/^(net )?(sales|revenue|turnover)\b|revenue from operations|income from operations/, ['sales', 'disc', 'ret']], [/discount/, ['disc']], [/sales return|returns? inward/, ['ret']], [/other income|interest (income|received)|indirect income/, ['oinc']],
  [/depreciat|amorti/, ['dep']], [/interest|finance cost|bank charge/, ['fin']], [/income tax|tax expense|provision for tax|^tax$/, ['tax']], [/purchase|raw material|material cost/, ['purch']], [/direct (expense|cost)|factory|production/, ['dexp']],
  [/salar|employee|staff|payroll|manpower|wages/, ['emp']], [/market|advert|promotion/, ['mkt']], [/freight|logistic|courier|transport|delivery/, ['log']], [/\brent\b|electric|utilit/, ['rent']], [/professional|legal|audit|consult/, ['prof']], [/software|subscription/, ['soft']], [/admin|office/, ['admin']], [/other (operating )?expense|miscellaneous/, ['oexp']]];
const S_BS = [[/share capital|equity capital/, ['cap']], [/trade receivable|debtor/, ['recv']], [/trade payable|creditor/, ['pay']], [/borrowing|\bloans?\b(?!.*advance)/, ['borr']], [/loans? and advance|advance/, ['loans']], [/fixed asset|property plant/, ['fa']], [/investment/, ['inv']], [/cash|bank/, ['cash']], [/provision/, ['prov']], [/statutory/, ['stat']]];
/* what the words say a figure is: a cost, an income, or nothing */
const nature = l => /\b(costs?|expenses?|spends?|overheads?|charges|paid|expenditure|purchases?)\b/i.test(l) ? 'cost' : /\b(income|sales|revenue|turnover|receipts|received|earned)\b/i.test(l) ? 'inc' : null;
const isTotal = l => /total|gross|\bnet\b|profit|loss|margin|contribution|ebit|\bpbt\b|\bpat\b|cogs|cost of (goods|sales)|surplus|\bcm ?\d/i.test(l);
/* Excel formula of a reference cell → formula over line keys, or null when it uses anything but its own column */
const fromXl = (f, col, byRow, pctX) => {
  let bad = false, lit = false; let s = String(f).replace(/\$/g, '').trim(); const ie = s.match(/^IFERROR\((.*),[^,()]*\)$/i); if (ie) s = ie[1]; if (pctX) s = s.replace(/\*\s*100\s*$/, '');
  const one = (c, r) => { const x = c === col ? byRow.get(+r) : null; if (!x) { bad = true; return '0'; } return x; };
  s = s.replace(/SUM\(([^()]*)\)|((?:'[^']+'|[\w.]+)!)|([A-Z]{1,3})(\d+)|([A-Za-z]+\()|(\d+(?:\.\d+)?)/g, (m, sum, sheet, c, r, fn, n) => {
    if (sum != null) { const ks = []; sum.split(',').forEach(p => { const q = p.trim().match(/^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/); if (!q || q[1] !== col || (q[3] && q[3] !== col)) { bad = true; return; } if (!q[3]) ks.push(one(q[1], q[2])); else for (let z = +q[2]; z <= +q[4]; z++) if (byRow.get(z)) ks.push(byRow.get(z)); }); if (!ks.length) bad = true; return `(${ks.join(' + ')})`; }
    if (sheet || fn) { bad = true; return ''; } if (n != null) { if (!['0', '1', '100'].includes(n)) lit = true; return n; } return one(c, r); });
  if (bad || !s) return null; try { BM.parse(s); } catch (e) { return null; } if (!BM.refs(s).length) return null; const o = s.match(/^\(([^()]*)\)$/); return { f: o ? o[1] : s, lit };
};
/* P&L and balance-sheet figures a line could stand for, by month */
const sources = (M, kind) => {
  if (M._mrs && M._mrs[kind]) return M._mrs[kind]; const T = { kind }, out = []; const amt = (i, k) => kind === 'bs' ? BM.closeOf(M, i, k) : E.sumL(M, i, k, k);
  const L = M.L.filter(l => BM.inScope(T, l) && (M.byL[l.i].length || Math.abs(M.open[l.i]) > 0.5)); const add = (x, ls) => { if (!ls.length) return; const v = M.months.map((_, k) => ls.reduce((s, l) => s + amt(l.i, k), 0)); if (v.some(z => Math.abs(z) > 0.5)) out.push({ ...x, v, ids: ls.map(l => l.i).join(), hs: [...new Set(ls.map(l => l.head))] }); };
  const hs = Object.keys(E.HEADS).filter(h => E.HEADS[h].st === kind);
  if (kind === 'pl') { add({ l: 'net sales', rules: ['sales', 'disc', 'ret'].map(h => ({ h })) }, L.filter(l => ['sales', 'disc', 'ret'].includes(l.head))); add({ l: 'purchases and direct expenses', rules: ['purch', 'dexp'].map(h => ({ h })) }, L.filter(l => ['purch', 'dexp'].includes(l.head))); }
  hs.forEach(h => add({ l: `statement head ${E.HEADS[h].l}`, rules: [{ h }] }, L.filter(l => l.head === h)));
  Object.keys(M.ds.groups).forEach(g => add({ l: `Tally group ${g}`, rules: [{ g }] }, L.filter(l => l.path.includes(g))));
  L.forEach(l => add({ l: `ledger ${l.n}`, led: l.n }, [l])); (M._mrs = M._mrs || {})[kind] = out; return out;
};
const income = (M, x) => { const ls = x.led ? [M.L[M.LI[x.led]]] : M.L.filter(l => x.rules.some(r => r.h ? l.head === r.h : l.path.includes(r.g))); const n = ls.filter(l => l && (['sales', 'oinc'].includes(l.head) || E.CR_HEADS.includes(l.head))).length; return ls.length && n > ls.length / 2 && !ls.every(l => ['disc', 'ret'].includes(l.head)); };

/* what a plain-language note points to: a ledger, group or head named in it, or a file and row of the data folder */
MR.fromNote = (note, label, M, ext, kind) => {
  const t = ' ' + norm(note) + ' '; if (t.length < 5) return null; const has = s => { const n = norm(s); return n.length > 2 && t.includes(' ' + n + ' '); };
  const files = [...MR.index(ext).values()].filter(e => has(MR.nameKey(e.file) || '\u0001')); if (files.length) { const e = files.find(z => has(z.label)) || files.find(z => norm(z.label) === plain(label)) || (files.length === 1 ? files[0] : null); if (e) return { t: 'ext', ext: { id: e.id, name: MR.extName(e), agg: 'sum', mult: 1 }, why: `Your note names the file ${e.file}` }; }
  const best = (xs, f) => xs.filter(x => has(f(x))).sort((a, b) => f(b).length - f(a).length)[0];
  const l = best(M.L.filter(z => BM.inScope({ kind }, z)), z => z.n); const g = best(Object.keys(M.ds.groups).filter(z => M.L.some(q => q.path.includes(z) && BM.inScope({ kind }, q))), z => z);
  if (l && (!g || l.n.length >= g.length)) return { t: 'map', led: l.n, sign: income(M, { led: l.n }) ? -1 : 1, why: `Your note names the ledger ${l.n}` };
  if (g) return { t: 'map', rules: [{ g }], sign: income(M, { rules: [{ g }] }) ? -1 : 1, why: `Your note names the Tally group ${g}` };
  const h = best(Object.keys(E.HEADS).filter(z => E.HEADS[z].st === kind), z => E.HEADS[z].l); return h ? { t: 'map', rules: [{ h }], sign: income(M, { rules: [{ h }] }) ? -1 : 1, why: `Your note names the statement head ${E.HEADS[h].l}` } : null;
};

MR.draft = (ref, table, M, ext) => {
  const kind = table.kind === 'bs' ? 'bs' : 'pl', scale = table.scale || 1; const used = new Set(), lines = [], byRow = new Map();
  const T = { id: 'ref' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: ref.name, brand: '', desc: `Built from ${ref.file}`, recon: null, rev: 1, kpis: [], lines, lmap: {}, ref: ref.id, scale }; if (kind === 'bs') T.kind = 'bs';
  const ks = table.months.map(m => [m, M.months.findIndex(x => x.key === m)]).filter(z => z[1] >= 0); const S = sources(M, kind), IX = [...MR.index(ext).values()];
  const claimed = new Map(); /* a Tally source belongs to one line; a second line showing it repeats the first */
  const map = (x, s, sg, why) => { const id = s.led ? 'L' + s.led : JSON.stringify(s.rules); if (claimed.has(id)) { const o = claimed.get(id); Object.assign(x, { t: 'calc', f: (o.sign || 1) === sg ? o.k : '-' + o.k, why: `${why}; repeats the line “${o.l}”` }); return; } x.t = 'map'; x.rules = s.led ? [] : s.rules; x.sign = sg; x.why = why; if (s.led) T.lmap[s.led] = x.k; claimed.set(id, x); };
  const vof = i => table.months.map(m => table.rows[i].v[m]); const mt = Math.max(scale * 0.0051, 1);
  const same = (a, b, t) => a.every((v, i) => v != null && b[i] != null && Math.abs(v - b[i]) <= t); const live = a => a.some(v => v && Math.abs(v) > 1e-9);
  let sect = null; let block = []; const done = []; /* lines with values so far: {k, i, v} */
  table.rows.forEach((row, i) => {
    if (row.head) { sect = nature(row.l); lines.push({ k: keyFor('s ' + row.l, used), l: row.l, t: 'sec', rr: row.r }); return; }
    let want = null; if (!row.pct && kind === 'pl') { if (/before tax|\bpbt\b/i.test(row.l)) want = 'pbt'; else if (/after tax|\bpat\b|^net (profit|loss|income|surplus)/i.test(row.l)) want = 'pat'; } if (want && used.has(want)) want = null; if (want) used.add(want);
    const x = { k: want || keyFor(row.l, used), l: row.l, t: 'manual', rr: row.r }; if (row.note) x.note = row.note; if (row.pct) x.fmt = 'pct'; else if (row.count) x.fmt = 'n'; const v = vof(i); const D = { k: x.k, v, x, neg: /^\s*(less\b|\(-\)|-)/i.test(row.l) };
    const calc = (f, why) => { x.t = 'calc'; x.f = f; x.why = why; if (!row.pct && !row.count) x.fmt = isTotal(row.l) ? 'tot' : ''; if (!x.fmt) delete x.fmt; };
    (() => {
      if (row.f) { const z = fromXl(row.f, table.col, byRow, row.x100); if (z) { calc(z.f, `Formula in your file: =${row.f}`); if (z.lit) { x.todo = true; x.why += ' (it contains a typed number; check that it is meant to apply every month)'; } return; } }
      const U = x.fmt === 'n' ? 1 : scale;
      if (x.note) { const z = MR.fromNote(x.note, row.l, M, ext, kind); if (z) { if (z.t === 'map') map(x, z, z.sign, z.why); else { x.t = 'ext'; x.ext = z.ext; x.why = z.why; if (LEVEL.test(row.l)) x.ext.agg = 'last'; } return; } }
      const full = v.length && v.every(z => z != null) && live(v), many = v.length > 1 ? '' : ' (one month only: please check)';
      if (row.pct) { if (full) for (let n = done.length - 1; n >= 0; n--) for (let d = 0; d < done.length; d++) { if (n === d || done[n].x.fmt === 'pct' || done[d].x.fmt === 'pct') continue; if (same(done[n].v.map((q, j) => done[d].v[j] ? q / done[d].v[j] * 100 : null), v, 0.06)) { calc(`${done[n].k} / ${done[d].k}`, `The figures in your file are ${done[n].x.l} ÷ ${done[d].x.l}${many}`); return; } } x.todo = true; x.why = 'Say which two lines this percentage divides'; return; }
      if (full && isTotal(row.l)) {
        const t = 0.0051 * Math.max(2, block.length); const sum = (b, sg) => v.map((_, j) => b.reduce((s, q) => s + (sg && q.neg ? -1 : 1) * q.v[j], 0)); const fx = (b, sg) => b.map((q, j) => `${j ? (sg && q.neg ? ' - ' : ' + ') : (sg && q.neg ? '-' : '')}${q.k}`).join(''); const tl = scale === 1 ? 1 : t; const prev = done.length > block.length ? done[done.length - block.length - 1] : null;
        if (block.length && block.every(q => q.v.every(z => z != null))) {
          if ((block.length > 1 || /total/i.test(row.l)) && same(sum(block), v, tl)) return calc(fx(block), `The figures in your file add up: ${block.length} line${block.length > 1 ? 's' : ''} above${many}`);
          if (block.some(q => q.neg) && same(sum(block, 1), v, tl)) return calc(fx(block, 1), `The figures in your file add up, with “Less” lines taken away${many}`);
          if (prev && prev.v.every(z => z != null)) { const b = sum(block); const w = (s) => prev.v.map((q, j) => q + s * b[j]); if (same(w(-1), v, tl)) return calc(`${prev.k} - ${block.map(q => q.k).join(' - ')}`, `In your file this is ${prev.x.l} less the lines between${many}`); if (same(w(1), v, tl)) return calc(`${prev.k} + ${fx(block)}`, `In your file this is ${prev.x.l} plus the lines between${many}`); }
        }
        const N = done.filter(q => q.x.fmt !== 'pct' && live(q.v) && q.v.every(z => z != null)); for (let a = N.length - 1; a >= 0; a--) for (let b = N.length - 1; b >= 0; b--) { if (a === b) continue; for (const sg of [-1, 1]) if ((sg < 0 || a < b) && same(N[a].v.map((q, j) => q + sg * N[b].v[j]), v, tl)) return calc(`${N[a].k} ${sg < 0 ? '-' : '+'} ${N[b].k}`, `In your file this is ${N[a].x.l} ${sg < 0 ? 'less' : 'plus'} ${N[b].x.l}${many}`); }
      }
      if (ks.length) {
        const rv = ks.map(([m]) => row.v[m] == null ? null : row.v[m] * U); const n = `${ks.length} month${ks.length > 1 ? 's' : ''}`;
        if (rv.every(z => z != null) && live(rv)) {
          if (kind === 'pl' && !row.count) { const st = [['open', ([, k]) => M.stockOpenAt(k)], ['close', ([, k]) => M.stockCloseAt(k)]].find(([w, f]) => /stock|inventor/i.test(row.l) && same(ks.map(f), rv.map(Math.abs), mt)); if (st) { x.t = 'stock'; x.which = st[0]; x.why = `Equals Tally's ${st[0] === 'open' ? 'opening' : 'closing'} stock in ${n}`; return; }
            if (/cash|bank/i.test(row.l) && same(ks.map(([, k]) => E.bs(M, k).cash), rv, mt)) { x.t = 'bal'; x.heads = ['cash']; x.mode = 'close'; x.why = `Equals cash and bank in Tally in ${n}`; return; } }
          /* equal amounts alone can be a coincidence: with several candidates the name must decide, else the line stays open */
          if (!row.count) {
            const p = plain(row.l), nm = (kind === 'bs' ? S_BS : S_PL).find(([re]) => re.test(p)); const fits = s => (nm && s.hs.every(h => nm[1].includes(h))) || (z => z.length > 3 && p.length > 3 && (z.includes(p) || p.includes(z)))(norm(s.led || (s.rules[0].g || '')));
            const hit = S.map(s => { const sv = ks.map(([, k]) => s.v[k]); return { s, sg: same(sv, rv, mt) ? 1 : same(sv.map(q => -q), rv, mt) ? -1 : 0 }; }).filter(z => z.sg).filter(z => { const nt = kind === 'pl' && (nature(row.l) || (nm ? null : sect)); return !nt || z.s.hs.every(h => ['sales', 'oinc'].includes(h)) === (nt === 'inc') || (nt === 'inc' && z.s.hs.includes('sales')) || /disc|ret/.test(z.s.hs.join()); }); const uniq = h => new Set(h.map(z => z.s.ids)).size; const named = hit.filter(z => fits(z.s)); const pick = named.length && uniq(named) === 1 ? named[0] : uniq(hit) === 1 ? hit[0] : null;
            if (pick) { map(x, pick.s, pick.sg, `Equals ${pick.s.l} in Tally in ${n}`); if (nm && !fits(pick.s)) { x.todo = true; x.why += ', but its name suggests ' + nm[1].map(h => E.HEADS[h].l).join(', ') + '. Please confirm'; } return; }
            if (hit.length) { x.todo = true; x.why = `More than one Tally figure equals this in ${n}: ${hit.slice(0, 4).map(z => z.s.l).join('; ')}. Choose the right one`; return; }
          }
          for (const mult of [...new Set([1, U])]) { const es = IX.filter(z => same(ks.map(([m]) => z.m[m] ? z.m[m].v * mult : null), rv, mult === 1 ? 1 : mt)); const e = es.find(z => norm(z.label) === plain(row.l)) || (es.length === 1 ? es[0] : null); if (!e && es.length) { x.todo = true; x.why = `More than one row in your data folder equals this: ${es.slice(0, 3).map(MR.extName).join('; ')}. Choose the right one`; return; } if (e) { x.t = 'ext'; x.ext = { id: e.id, name: MR.extName(e), agg: LEVEL.test(row.l) ? 'last' : 'sum', mult }; x.why = `Equals ${MR.extName(e)} in your data folder in ${n}`; return; } }
        }
      }
      const p = plain(row.l); const e = IX.filter(z => norm(z.label) === p); const byE = e.length === 1 ? () => { x.t = 'ext'; x.ext = { id: e[0].id, name: MR.extName(e[0]), agg: LEVEL.test(row.l) ? 'last' : 'sum', mult: 1 }; x.why = `Same name as a row in your data folder (${e[0].file})`; } : null;
      if (row.count) { if (byE) byE(); else { x.todo = true; x.why = 'A count, which Tally does not hold: choose a file from the data folder, or type it in'; } return; }
      if (kind === 'pl' && /(opening|closing) (stock|inventor)/i.test(row.l)) { x.t = 'stock'; x.which = /opening/i.test(row.l) ? 'open' : 'close'; x.why = 'By its name; check the figure'; x.todo = ks.length > 0; return; }
      const named = S.find(s => (s.led && norm(s.led) === p) || (s.rules && s.rules.length === 1 && s.rules[0].g && norm(s.rules[0].g) === p)) || (() => { if (isTotal(row.l) && !/^(gross|net) (sales|revenue|turnover)/.test(p)) return null; const y = (kind === 'bs' ? S_BS : S_PL).find(([re]) => re.test(p)); return y ? { rules: y[1].map(h => ({ h })), l: y[1].map(h => E.HEADS[h].l).join(', ') } : null; })();
      if (named && !claimed.has(named.led ? 'L' + named.led : JSON.stringify(named.rules))) { map(x, named, income(M, named) ? -1 : 1, `By its name: ${named.l}`); if (ks.length && live(v)) { x.todo = true; x.why += '. The figures differ from your file, so check it'; } return; }
      if (byE) return byE(); x.todo = true; x.why = isTotal(row.l) ? 'A total: give its formula' : 'Not found in Tally or the data folder: say where it comes from';
    })();
    lines.push(x); byRow.set(row.r, x.k); done.push(D); if (x.t === 'calc' && x.fmt !== 'pct') block = []; else if (x.fmt !== 'pct' && x.fmt !== 'n') block.push(D);
  });
  if (kind === 'pl') T.recon = lines.some(x => x.k === 'pat') ? 'pat' : lines.some(x => x.k === 'pbt') ? 'pbt' : null;
  T.kpis = [lines.find(x => x.t !== 'sec'), ...lines.filter(x => x.t === 'calc' && /gross (profit|margin)|ebitda|contribution|before tax|after tax|net profit/i.test(x.l))].filter(Boolean).map(x => x.k).filter((k, i, a) => a.indexOf(k) === i).slice(0, 6); return T;
};

/* template figures beside the figures printed in the reference, for the months both have */
MR.compare = (M, T, table) => {
  const ks = table.months.map(m => [m, M.months.findIndex(x => x.key === m)]).filter(z => z[1] >= 0); const R = ks.length ? BM.run(M, T, ks.map(z => [z[1], z[1]])) : { vals: {}, errs: {} }; const by = new Map(table.rows.map(r => [r.r, r])); const out = {};
  T.lines.forEach(x => { if (x.t === 'sec') return; const row = by.get(x.rr); if (!row) return; const u = x.fmt === 'pct' || x.fmt === 'n' ? 1 : T.scale || 1, tol = x.fmt === 'pct' ? 0.06 : x.fmt === 'n' ? 0.006 : Math.max(1, u * 0.0051 * (x.t === 'calc' ? 5 : 1));
    const c = ks.map(([m], j) => { const ref = row.v[m] == null ? null : row.v[m] * u, mine = R.vals[x.k] ? R.vals[x.k][j] : null; return ref == null ? null : { m, ref, mine, ok: mine != null && Math.abs(mine - ref) <= tol }; }).filter(Boolean);
    out[x.k] = { c, st: !c.length ? 'none' : c.every(z => z.ok) ? 'ok' : 'diff' }; });
  return { lines: out, months: ks.map(z => z[0]), errs: R.errs };
};

if (typeof module !== 'undefined' && module.exports) module.exports = MR; else root.MR = MR;
})(typeof window !== 'undefined' ? window : globalThis);
