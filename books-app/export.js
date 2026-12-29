/* Export: formatted Excel (ExcelJS) and PowerPoint (PptxGenJS) of exactly what the page shows.
   The page is read as it is rendered (KPI tiles, tables, charts), so exports carry the same figures,
   including manual stock values and adjustments. Files are offered through claude.ai's downloads
   capability; outside claude.ai (a local copy) through an ordinary browser download.
   Root cause of the old failures: a refused or unavailable save fell through to <a download>, which the
   claude.ai frame blocks silently, and the app still said "saved"; Print / PDF used window.print, which the
   frame also blocks. Now every outcome is reported as it happened. */
(() => {
'use strict';
const X = window.X = {};
const $ = U.$, esc = U.esc;
const LIBS = { xl: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js', pp: 'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js' };
const got = {};
X.lib = k => got[k] || (got[k] = new Promise((res, rej) => {
  if (k === 'xl' && window.ExcelJS) return res(); if (k === 'pp' && window.PptxGenJS) return res();
  const s = document.createElement('script'); s.src = LIBS[k]; s.async = true;
  s.onload = () => res(); s.onerror = () => { got[k] = null; rej(new Error(`The ${k === 'xl' ? 'Excel' : 'PowerPoint'} library could not load. Check the connection and try again.`)); };
  document.head.appendChild(s);
}));
const INK = '14213D', MUTE = '64708A', LINE = 'D9DFEA', FILL = 'E9EFFA', TOT = 'F3F6FC', BAD = 'B4233A', ACC = '2F5FD0', CANVAS = 'F6F8FC';
const clean = s => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const owner = () => A.M ? A.M.company : A.co ? A.co.name : ''; /* file properties name the client company, never the tool or the firm using it */
X.fname = (title, ext) => /^#\/comp/.test(location.hash) ? clean(`${title} - ${(document.querySelector('#view .ph p') || {}).textContent || ''}`).slice(0, 180) + '.' + ext : clean(`${A.M ? A.M.company : (A.co ? A.co.name : 'Report')} - ${title}${A.M ? ' - ' + (/balance sheet|ageing|receivable|payable/i.test(title) ? 'as at ' + A.M.months[A.st.b].label : A.periodLabel()) : ''}`).slice(0, 180) + '.' + ext;
const note = (msg, bad) => { U.toast(msg); const t = $('#toast'); if (t) t.classList.toggle('bad', !!bad); };

/* ---------- save ---------- */
X.save = async (blob, filename) => {
  if (!blob || !blob.size) { note('The file came out empty, so nothing was saved.', 1); return false; }
  if (window.claude && window.claude.use) {
    let dl;
    try { dl = await Promise.race([A.dlP || window.claude.use('downloads'), new Promise(r => setTimeout(() => r(undefined), 20000))]); } catch (e) { dl = null; }
    if (dl === undefined) { note('Saving did not answer in time. Try the export again.', 1); return false; }
    if (!dl) { note('Saving files is not available in this view. Open the app in claude.ai in a browser, signed in, to export.', 1); return false; }
    try { const r = await dl.save({ filename, data: blob }); note(r && r.status === 'delivered' ? `${filename} sent` : `Saved ${filename}`); return true; }
    catch (err) {
      const c = err && err.code;
      const m = { declined: 'Export cancelled: the file was not saved.', rate_limited: 'Another save is waiting for your confirmation. Finish it, then export again.', too_large: 'The file is too large to save here. Export a shorter period.', host_unavailable: 'This app cannot save files. Open the artifact in a browser or on a computer.', bad_request: 'The file could not be prepared. Please tell us which report this was.', rejected_extension: 'This file type cannot be saved here.' }[c] || 'Saving files is not available in this view right now.';
      note(m, c !== 'declined'); return false;
    }
  }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); note(`Downloaded ${filename}`); return true; }
  catch (e) { note('The browser refused the download.', 1); return false; }
};

/* ---------- no person's name in anything exported ----------
   Screens keep who did what (audit trail, adjustments, compliance). Every export passes through here first. */
const ROLE = / \((Super Admin|Finance Manager|Accountant|Management Viewer)\)$/; const PEOPLE = /^(who|person|assigned|uploaded by|entered by|revised by)$/i, EVENT = /^(Person (added|renamed|removed)|Role changed|Assignment changed)$/;
/* a function that takes the names used in these books out of a text; the date or remark beside a name stays */
X.noNames = () => {
  const full = new Set(), plain = new Set(); const add = v => { if (ROLE.test(v)) full.add(v.trim()); };
  const dig = (o, d) => { if (!o || typeof o !== 'object' || d > 8) return; for (const k in o) { const v = o[k]; if (typeof v === 'string') { if (k === 'who' || k === 'by' || k === 'updBy') add(v); } else if (k !== 'tpl' && k !== 'refs' && k !== 'sheets') dig(v, d + 1); } };
  A.cos.forEach(c => { dig(c.cfg, 0); ((c.cfg || {}).users || []).forEach(u => A.ROLES.forEach(r => full.add(u.name + ' (' + r + ')'))); }); if (A.co) A.users().forEach(u => plain.add(u.name) && A.ROLES.forEach(r => full.add(u.name + ' (' + r + ')'))); if (window.CM) [CM.G, CM.C, CM.D].forEach(o => dig(o, 0));
  const rx = l => l.length ? [...l].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') : '(?!)'; const F = rx([...full]), B = rx([...full, ...plain]);
  const r1 = new RegExp('\\s+by\\s+(?:' + B + ')(?![\\w])', 'g'), r2 = new RegExp('(?:' + F + ')\\s*·\\s*', 'g'), r3 = new RegExp('\\s*·\\s*(?:' + F + ')', 'g'), r4 = new RegExp('(?:' + F + ')', 'g');
  return t => typeof t !== 'string' ? t : t.replace(r1, '').replace(r2, '').replace(r3, '').replace(r4, '').trim();
};
/* a table: columns that only hold people go, "Verified by" becomes yes or empty, and rows about people keep the event only */
X.noPeople = (cols, rows, get, set, no) => {
  const kind = r => cols.findIndex((_, i) => EVENT.test(String(get(r, i) ?? ''))); rows.forEach(r => { const k = kind(r); cols.forEach((_, i) => { const v = get(r, i); if (typeof v !== 'string') return; set(r, i, k >= 0 && i > k ? '' : no(v)); }); });
  const keep = []; cols.forEach((c, i) => { const h = String(c ?? '').trim(); if (PEOPLE.test(h)) return; if (/^by$/i.test(h)) { if (!rows.some(r => get(r, i))) return; cols[i] = 'Date'; } if (/^verified by$/i.test(h)) { cols[i] = 'Verified'; rows.forEach(r => set(r, i, get(r, i) ? 'Yes' : '')); } keep.push(i); }); return keep;
};
X.anonAoa = (aoa, no = X.noNames()) => {
  if (!aoa || !aoa.length) return aoa; const cols = [...aoa[0]], ver = cols.findIndex(c => /^verified by$/i.test(String(c))); const rows = aoa.slice(1).map(r => { const q = [...r]; if (ver >= 0 && r[ver]) q[ver] = 'Yes'; return q; });
  const keep = X.noPeople(cols, rows, (r, i) => r[i], (r, i, v) => { r[i] = v; }, no); const out = [cols, ...rows].map(r => keep.filter(i => i < r.length).map(i => r[i])); if (aoa.meta) out.meta = aoa.meta; return out;
};
const anonModel = m => {
  const no = X.noNames(), t = o => { for (const k in o) if (typeof o[k] === 'string') o[k] = no(o[k]); return o; };
  t(m); m.notes = m.notes.map(no); m.kpis.forEach(t); m.charts.forEach(c => { c.title = no(c.title); }); m.bars.forEach(b => { b.title = no(b.title); b.items.forEach(t); });
  m.tables.forEach(T => { T.title = no(T.title); T.cols = [...T.cols]; const keep = X.noPeople(T.cols, T.rows, (r, i) => r.c[i] && (r.c[i].f === 'text' ? String(r.c[i].v) : r.c[i].v), (r, i, v) => { if (r.c[i] && v !== r.c[i].v) r.c[i] = v === '' ? { v: null, f: 'blank' } : { v, f: 'text' }; }, no); T.cols = keep.map(i => T.cols[i]); T.rows.forEach(r => { r.c = keep.filter(i => i < r.c.length).map(i => r.c[i]); }); }); return m;
};

/* ---------- reading what the page shows ---------- */
const MINUS = /^[−-]/;
/* display text -> {v, f}: f = inr | int | pct | dec | text */
X.parse = t => {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t || t === '–' || t === '-' || t === 'n/a') return { v: null, f: 'blank' };
  let neg = false; if (/[▼]/.test(t)) neg = true; t = t.replace(/[▲▼↑↓✓≠]/g, '').trim();
  let m = t.match(/^\(([−-]?₹?\s?[\d,]+(?:\.\d+)?)\)$/); if (m) { neg = true; t = m[1]; }
  if (MINUS.test(t)) { neg = !neg; t = t.slice(1).trim(); }
  if ((m = t.match(/^₹\s?([\d,]+(?:\.\d+)?)\s?(Cr|L)$/))) { const v = +m[1].replace(/,/g, '') * (m[2] === 'Cr' ? 1e7 : 1e5); return { v: neg ? -v : v, f: 'cmp', t: (neg ? '−' : '') + '₹' + m[1] + ' ' + m[2] }; }
  if ((m = t.match(/^₹\s?([\d,]+(?:\.\d+)?)$/))) { const v = +m[1].replace(/,/g, ''); return { v: neg ? -v : v, f: /\./.test(m[1]) ? 'inr2' : 'inr' }; }
  if ((m = t.match(/^([\d,]*\.?\d+)\s?%$/))) { const v = Math.round(+m[1].replace(/,/g, '') * 1e4) / 1e6; return { v: neg ? -v : v, f: 'pct' }; }
  if ((m = t.match(/^([\d,]+)$/)) && t.length < 16) { const v = +m[1].replace(/,/g, ''); return { v: neg ? -v : v, f: 'int' }; }
  if ((m = t.match(/^([\d,]*\.\d+)$/))) { const v = +m[1].replace(/,/g, ''); return { v: neg ? -v : v, f: 'dec' }; }
  return { v: (neg ? '−' : '') + t, f: 'text' };
};
const cellText = c => {
  const k = c.cloneNode(true); k.querySelectorAll('small,.tg,.tgs,.sb,svg,em,.pill,.ok,.dn.ne').forEach(x => x.remove());
  const inp = c.querySelector('input:not([type=checkbox]),select'); if (inp) return inp.tagName === 'SELECT' ? (inp.selectedOptions[0] || {}).textContent || '' : inp.value;
  return k.textContent.replace(/\s+/g, ' ').trim();
};
const titleFor = (el, fall) => { const p = el.closest('.panel,.dw'); const h = p && p.querySelector('.hd h2, .dwt'); const t = h ? h.textContent.replace(/\s+/g, ' ').trim() : ''; return t || fall; };
const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && !el.closest('[hidden]');
X.scrape = () => {
  const v = $('#view'); const ph = v.querySelector('.ph'); const tabOn = /^#\/pl\/./.test(location.hash) && v.querySelector('nav.tabs a.on'); const title = (ph && ph.querySelector('h1') ? ph.querySelector('h1').textContent.trim() : 'Report') + (tabOn ? ' - ' + tabOn.textContent.trim() : '');
  const sub = ph && ph.querySelector('p') ? ph.querySelector('p').textContent.replace(/\s+/g, ' ').trim() : '';
  const notes = [...v.querySelectorAll(':scope .view > .notice, .dnotes .notice, .view > .notice')].filter(visible).map(n => n.textContent.replace(/\s+/g, ' ').replace(/ See checks$| Review$/, '').trim()).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 4);
  const kpis = [...v.querySelectorAll('.tile')].filter(visible).map(t => ({ l: (t.querySelector('.tl') || {}).textContent || '', v: ((t.querySelector('.tv') || {}).textContent || '').trim(), s: (t.querySelector('.ts') ? [...t.querySelector('.ts').childNodes].map(n => n.textContent.trim()).filter(Boolean).join(' ') : '').replace(/\s+/g, ' ').trim(), neg: !!t.querySelector('.tv.bad'), n: t.dataset.v != null ? +t.dataset.v : null, nf: t.dataset.f || 'inr' }));
  const tables = []; const used = new Set();
  [...v.querySelectorAll('table')].filter(t => visible(t) && !t.classList.contains('ed') && t.tHead).forEach((t, n) => {
    let name = titleFor(t, title); const seg = t.closest('.panel') && t.closest('.panel').querySelector('.tbar .seg button.on'); if (seg && name === title) name = seg.textContent.trim();
    let nm = clean(name).slice(0, 28) || 'Table'; let j = 2; while (used.has(nm)) nm = clean(name).slice(0, 25) + ' ' + j++; used.add(nm);
    const hr = t.tHead.rows[t.tHead.rows.length - 1]; const cols = [...hr.cells].map(c => cellText(c).replace(/ [↓↑]$/, ''));
    const rows = [];
    const take = (tr, foot) => { if (!visible(tr) || tr.querySelector('td.empty')) return; const cl = tr.className || ''; const k = foot ? (/plrec/.test(cl) ? 'note' : 'tot') : /\bpct\b/.test(cl) ? 'pct' : /\bsect\b/.test(cl) ? 'sect' : /\btot\b/.test(cl) ? (/strong/.test(cl) ? 'strong' : 'tot') : /\bemb\b/.test(cl) ? 'tot' : 'body'; const lvl = +((cl.match(/\bd(\d)\b/) || [])[1] || 0); const cells = []; [...tr.cells].forEach(c => { cells.push(c); for (let s = 1; s < (c.colSpan || 1); s++) cells.push(null); }); rows.push({ k, lvl, c: cells.map(c => c ? X.parse(cellText(c)) : { v: null, f: 'blank' }) }); };
    [...t.tBodies].forEach(b => [...b.rows].forEach(r => take(r))); if (t.tFoot) [...t.tFoot.rows].forEach(r => take(r, 1));
    if (rows.length) tables.push({ name: nm, title: name, cols, rows });
  });
  const charts = [...v.querySelectorAll('.chart')].filter(c => visible(c) && c._cx).map((c, i) => {
    let t = titleFor(c, title); const cap = c.previousElementSibling && c.previousElementSibling.classList && c.previousElementSibling.classList.contains('cap') ? c.previousElementSibling.textContent.trim() : ''; if (cap) t += ' · ' + cap;
    return Object.assign({ title: t, wide: !!c.closest('.panel.wide') }, c._cx, { series: c._cx.series.map(s => Object.assign({}, s, { hex: X.hex(s.color) })) });
  });
  const bars = [...v.querySelectorAll('.blist')].filter(visible).map(b => { const cap = b.previousElementSibling && b.previousElementSibling.classList.contains('cap') ? b.previousElementSibling.textContent.trim() : ''; return { title: titleFor(b, title) + (cap ? ' · ' + cap : ''), items: [...b.querySelectorAll('.bl')].map(x => ({ l: (x.querySelector('.bln') || {}).textContent || '', t: ((x.querySelector('.blv') || {}).childNodes[0] || {}).textContent || '', v: x.dataset.v != null ? +x.dataset.v : X.parse(((x.querySelector('.blv') || {}).childNodes[0] || {}).textContent || '').v })).filter(x => typeof x.v === 'number') }; }).filter(b => b.items.length);
  return anonModel({ title, sub, notes, kpis, tables, charts, bars, at: new Date() });
};
X.hex = c => { if (!c) return null; const d = document.createElement('span'); d.style.color = c; d.style.display = 'none'; document.body.appendChild(d); const m = getComputedStyle(d).color.match(/\d+(\.\d+)?/g); d.remove(); if (!m) return null; return m.slice(0, 3).map(x => (+x | 0).toString(16).padStart(2, '0')).join('').toUpperCase(); };

/* ---------- Excel ---------- */
const NF = { inr: '#,##0;[Red](#,##0);"–"', inr2: '#,##0.00;[Red](#,##0.00);"–"', int: '#,##0;[Red]-#,##0;"–"', pct: '0.0%;[Red]-0.0%;"–"', dec: '0.0;[Red]-0.0;"–"', cmp: '@' };
const border = c => ({ top: { style: 'thin', color: { argb: 'FF' + c } }, bottom: { style: 'thin', color: { argb: 'FF' + c } } });
const sheetHead = (ws, title, sub, extra) => {
  const cmp = /^#\/comp/.test(location.hash); const co = cmp ? 'GST & Tax Compliance' : A.M ? A.M.company : (A.co ? A.co.name : 'Report');
  ws.addRow([co]).font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF' + INK } };
  ws.addRow([title + (sub ? ' · ' + sub : '')]).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF' + INK } };
  ws.addRow([`Source: ${cmp ? 'compliance records and uploaded documents' : 'Tally data'} · exported ${new Date().toLocaleString('en-IN')}`]).font = { size: 9, italic: true, color: { argb: 'FF' + MUTE } };
  (extra || []).forEach(n => { const r = ws.addRow([n]); r.font = { size: 9, color: { argb: 'FF' + MUTE } }; });
  ws.addRow([]);
};
const addTable = (ws, T) => {
  const hr = ws.addRow(T.cols); const hIdx = hr.number;
  hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FF' + INK }, size: 10 }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + FILL } }; c.border = { bottom: { style: 'medium', color: { argb: 'FF' + INK } } }; c.alignment = { vertical: 'middle', wrapText: true, horizontal: c.col === 1 ? 'left' : 'right' }; });
  hr.height = 30;
  const widths = T.cols.map(c => Math.min(40, Math.max(10, String(c).length * .9 + 2)));
  T.rows.forEach(r => {
    const row = ws.addRow(r.c.map(x => x.f === 'cmp' ? x.t : x.v));
    row.eachCell({ includeEmpty: true }, (c, i) => {
      const x = r.c[i - 1] || { f: 'blank' }; if (x.f in NF && x.f !== 'cmp') c.numFmt = NF[x.f];
      c.alignment = { horizontal: i === 1 ? 'left' : 'right', indent: i === 1 ? r.lvl * 2 : 0, wrapText: i === 1, vertical: 'top' };
      c.border = { bottom: { style: 'hair', color: { argb: 'FF' + LINE } } };
      c.font = { size: 10, color: { argb: 'FF' + INK }, bold: r.k === 'tot' || r.k === 'strong' || r.k === 'sect', italic: r.k === 'pct' || r.k === 'note' };
      if (r.k === 'pct' || r.k === 'note') c.font.color = { argb: 'FF' + MUTE };
      if (r.k === 'tot' || r.k === 'strong') { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + TOT } }; c.border = { top: { style: 'thin', color: { argb: 'FF' + INK } }, bottom: { style: r.k === 'strong' ? 'double' : 'thin', color: { argb: 'FF' + (r.k === 'strong' ? INK : LINE) } } }; }
      const len = x.f === 'text' ? String(x.v).length : x.f === 'blank' ? 1 : (x.f === 'cmp' ? x.t.length : 14);
      widths[i - 1] = Math.max(widths[i - 1] || 10, Math.min(i === 1 ? 60 : 22, len + 2));
    });
  });
  widths.forEach((w, i) => ws.getColumn(i + 1).width = w);
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: hIdx }];
  ws.autoFilter = undefined;
  ws.pageSetup = { orientation: T.cols.length > 6 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${hIdx}:${hIdx}` };
};
X.workbook = async (model) => {
  await X.lib('xl');
  const wb = new ExcelJS.Workbook(); wb.creator = wb.lastModifiedBy = wb.company = owner(); wb.created = new Date();
  const names = new Set(); const sheet = (n, o) => { let b = String(n).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet', x = b, j = 2; while (names.has(x.toLowerCase())) x = b.slice(0, 27) + ' ' + j++; names.add(x.toLowerCase()); return wb.addWorksheet(x, o); };
  const sub = A.M && !/^#\/comp/.test(location.hash) ? A.periodLabel() : '';
  if (model.kpis && model.kpis.length) {
    const ws = sheet('Summary', { properties: { tabColor: { argb: 'FF' + ACC } } }); sheetHead(ws, model.title, model.sub || sub, model.notes);
    addTable(ws, { cols: ['Measure', 'Value', 'Detail'], rows: model.kpis.map(k => { const p = k.n != null && isFinite(k.n) ? { v: k.nf === 'pct' ? k.n : Math.round(k.n), f: k.nf } : X.parse(k.v); return { k: 'body', lvl: 0, c: [{ v: k.l, f: 'text' }, p.f === 'cmp' ? { v: p.t, t: p.t, f: 'cmp' } : p, { v: k.s, f: 'text' }] }; }) });
    ws.getColumn(2).width = 18; ws.getColumn(3).width = 60; ws.getColumn(2).alignment = { horizontal: 'right' };
  }
  (model.tables || []).forEach(T => { const ws = sheet(T.name); sheetHead(ws, model.title === T.title ? model.title : `${model.title} · ${T.title}`, model.sub || sub, model.kpis && model.kpis.length ? null : model.notes); addTable(ws, T); });
  const cd = [...(model.charts || []).map(c => ({ title: c.title, cols: ['', ...c.series.map(s => s.name)], rows: c.cats.map((cat, i) => ({ k: 'body', lvl: 0, c: [{ v: cat, f: 'text' }, ...c.series.map(s => ({ v: s.values[i] == null ? null : c.pct ? Math.round(s.values[i] * 10) / 10 : Math.round(s.values[i]), f: c.pct ? 'dec' : 'inr' }))] })) })),
    ...(model.bars || []).map(b => ({ title: b.title, cols: ['', 'Amount'], rows: b.items.map(x => ({ k: 'body', lvl: 0, c: [{ v: x.l, f: 'text' }, { v: Math.round(x.v), f: 'inr' }] })) }))];
  if (cd.length) { const ws = sheet('Chart data'); sheetHead(ws, model.title + ' · chart data', model.sub || sub); cd.forEach(T => { ws.addRow([T.title]).font = { bold: true, size: 11, color: { argb: 'FF' + INK } }; addTable(ws, T); ws.addRow([]); }); ws.views = []; }
  if (!wb.worksheets.length) throw new Error('There is nothing on this page to export.');
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};
/* panel Excel buttons: arrays of rows (first row = column heads) */
X.fromAoa = (s) => {
  const aoa = s.aoa || []; const meta = aoa.meta || [];
  const cols = (aoa[0] || []).map(String);
  const pctCol = cols.map(c => /%/.test(c));
  const rows = aoa.slice(1).map((r, i) => { const m = meta[i + 1] || {}; const k = m.cls ? (/pct/.test(m.cls) ? 'pct' : /sect/.test(m.cls) ? 'sect' : /strong/.test(m.cls) ? 'strong' : /tot|emb/.test(m.cls) ? 'tot' : 'body') : /^total\b/i.test(String(r[0])) ? 'tot' : 'body';
    return { k, lvl: m.lvl || 0, c: r.map((v, j) => typeof v === 'number' ? (k === 'pct' || pctCol[j] ? { v: v / 100, f: 'pct' } : { v, f: Number.isInteger(v) ? (/count|invoices|entries|vouchers|months|rows|records|lines|customers|vendors/i.test(cols[j] || '') ? 'int' : 'inr') : 'inr2' }) : v === '' || v == null ? { v: null, f: 'blank' } : { v: String(v), f: 'text' }) }; });
  return { name: s.name, title: s.name, cols, rows };
};
X.aoaBook = async (sheets, name) => {
  try { note('Preparing Excel…'); const cmp = /^#\/comp/.test(location.hash); const blob = await X.workbook({ title: cmp ? name : name.replace(/ \S+ \d\d.*$/, '') || name, sub: A.M && !/^#\/comp/.test(location.hash) ? A.periodLabel() : '', tables: sheets.map(z => X.fromAoa({ ...z, aoa: X.anonAoa(z.aoa) })) }); return X.save(blob, clean(/^#\/comp/.test(location.hash) ? name : `${A.M ? A.M.company : (A.co ? A.co.name : 'Report')} - ${name}`).slice(0, 180) + '.xlsx'); }
  catch (e) { console.error(e); note('Excel export failed: ' + e.message, 1); return false; }
};

/* ---------- PowerPoint ---------- */
const W = 13.333, H = 7.5, MX = 0.5;
const unitOf = vals => { const m = Math.max(0, ...vals.filter(v => v != null).map(Math.abs)); return m >= 1e7 ? [1e7, '₹ crore'] : m >= 1e5 ? [1e5, '₹ lakh'] : [1, '₹']; };
const fmtCell = x => x.f === 'blank' ? '–' : x.f === 'text' ? String(x.v) : x.f === 'cmp' ? x.t : x.f === 'pct' ? `${x.v < 0 ? '−' : ''}${Math.abs(x.v * 100).toFixed(1)}%` : x.f === 'int' ? U.num(x.v) : x.f === 'dec' ? x.v.toFixed(1) : x.f === 'inr2' ? U.inr2(x.v) : U.inr(x.v);
X.deck = async (model) => {
  await X.lib('pp');
  const pp = new PptxGenJS(); pp.layout = 'LAYOUT_WIDE'; pp.author = pp.company = owner(); pp.title = model.title;
  const co = A.M ? A.M.company : (A.co ? A.co.name : 'Report'), per = model.sub || '';
  pp.defineSlideMaster({ title: 'C', background: { color: CANVAS }, objects: [{ rect: { x: 0, y: 0, w: 0.12, h: H, fill: { color: ACC } } }, { text: { text: `${co} · source: Tally data`, options: { x: MX, y: H - 0.42, w: 9, h: 0.3, fontSize: 9, color: MUTE, fontFace: 'Calibri' } } }], slideNumber: { x: W - 1.0, y: H - 0.42, w: 0.6, h: 0.3, fontSize: 9, color: MUTE, fontFace: 'Calibri' } });
  const slide = (t, s) => { const sl = pp.addSlide({ masterName: 'C' }); sl.addText(t, { x: MX, y: 0.3, w: W - 2 * MX, h: 0.6, fontFace: 'Georgia', fontSize: 24, color: INK, fit: 'shrink' }); if (s) sl.addText(s, { x: MX, y: 0.88, w: W - 2 * MX, h: 0.35, fontFace: 'Calibri', fontSize: 12, color: MUTE, fit: 'shrink' }); return sl; };
  /* cover */
  const c0 = pp.addSlide({ masterName: 'C' });
  c0.addText(model.title, { x: 0.9, y: 2.2, w: W - 1.8, h: 1.1, fontFace: 'Georgia', fontSize: 40, color: INK, fit: 'shrink' });
  c0.addText(co, { x: 0.9, y: 3.3, w: W - 1.8, h: 0.5, fontFace: 'Calibri', fontSize: 18, color: INK, bold: true });
  c0.addText(`${A.M ? A.periodLabel() : ''} · exported ${new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`, { x: 0.9, y: 3.8, w: W - 1.8, h: 0.4, fontFace: 'Calibri', fontSize: 13, color: MUTE });
  if (model.notes && model.notes.length) c0.addText(model.notes.map(n => ({ text: n.length > 260 ? n.slice(0, 257) + '…' : n, options: { bullet: true, breakLine: true } })), { x: 0.9, y: 4.5, w: W - 1.8, h: 2.2, fontFace: 'Calibri', fontSize: 12, color: INK, valign: 'top', fit: 'shrink', paraSpaceAfter: 6 });
  /* KPI cards: 4 a row, 2 rows a slide */
  for (let i = 0; i < model.kpis.length; i += 8) {
    const sl = slide(model.title + ' · key figures', per); const ks = model.kpis.slice(i, i + 8);
    const cw = (W - 2 * MX - 3 * 0.3) / 4, ch = 2.35;
    ks.forEach((k, j) => { const x = MX + (j % 4) * (cw + 0.3), y = 1.5 + Math.floor(j / 4) * (ch + 0.3);
      sl.addShape(pp.ShapeType.roundRect, { x, y, w: cw, h: ch, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 1 }, rectRadius: 0.08 });
      sl.addText(k.l.toUpperCase(), { x: x + 0.2, y: y + 0.15, w: cw - 0.4, h: 0.5, fontFace: 'Calibri', fontSize: 11, bold: true, color: MUTE, charSpacing: 1, valign: 'top', fit: 'shrink' });
      sl.addText(k.v || '–', { x: x + 0.2, y: y + 0.7, w: cw - 0.4, h: 0.75, fontFace: 'Calibri', fontSize: 30, bold: true, color: k.neg || /^[−-]/.test(k.v) ? BAD : INK, fit: 'shrink', valign: 'middle' });
      if (k.s) sl.addText(k.s, { x: x + 0.2, y: y + 1.5, w: cw - 0.4, h: 0.7, fontFace: 'Calibri', fontSize: 11, color: MUTE, valign: 'top', fit: 'shrink' }); });
  }
  /* charts: native PowerPoint charts, one a slide */
  const chartSlide = (title, cats, series, o = {}) => {
    const all = series.flatMap(s => s.values); const [div, unit] = o.pct ? [1, '%'] : unitOf(all);
    const sl = slide(title, `${per}${per ? ' · ' : ''}values in ${unit}`);
    const data = series.map(s => ({ name: s.name, labels: cats.map(String), values: s.values.map(v => v == null ? null : +(v / div).toFixed(2)) }));
    const colors = series.map((s, i) => s.hex || ['2F5BFF', 'D97706', '0F9F8F', '8B5CF6', 'C2417A', '5E8C31', '2A8FBD', 'B07A2E', '6E6A9E', '8C5A3C', '8F887B'][i % 11]);
    const base = { x: MX, y: 1.4, w: W - 2 * MX, h: H - 2.1, chartColors: colors, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, catAxisLabelColor: MUTE, valAxisLabelColor: MUTE, valGridLine: { color: 'E6E2DA', size: 0.5 }, catAxisLineShow: false, showLegend: series.length > 1, legendPos: 'b', legendFontSize: 11, valAxisLabelFormatCode: o.pct ? '0"%"' : '#,##0.0', dataLabelFontSize: 10, catAxisLabelFrequency: cats.length > 14 ? 2 : 1 };
    const bars = series.map((s, i) => [s, i]).filter(([s]) => (s.type || 'bar') === 'bar'), lines = series.map((s, i) => [s, i]).filter(([s]) => s.type && s.type !== 'bar');
    if (o.dir === 'bar') sl.addChart(pp.ChartType.bar, data, Object.assign(base, { barDir: 'bar', showValue: true, dataLabelFormatCode: '#,##0.0', catAxisOrientation: 'maxMin', catAxisLabelFontSize: cats.length > 10 ? 9 : 11 }));
    else if (bars.length && lines.length) sl.addChart([{ type: pp.ChartType.bar, data: bars.map(([, i]) => data[i]), options: { barGrouping: o.stacked ? 'stacked' : 'clustered', chartColors: bars.map(([, i]) => colors[i]) } }, { type: pp.ChartType.line, data: lines.map(([, i]) => data[i]), options: { chartColors: lines.map(([, i]) => colors[i]), lineSize: 2 } }], base);
    else if (lines.length) sl.addChart(pp.ChartType.line, data, Object.assign(base, { lineSize: 2, lineDataSymbolSize: 6 }));
    else sl.addChart(pp.ChartType.bar, data, Object.assign(base, { barGrouping: o.stacked ? 'stacked' : 'clustered', barGapWidthPct: 60 }));
  };
  (model.charts || []).forEach(c => chartSlide(c.title, c.cats, c.series, { stacked: c.stacked, pct: c.pct }));
  (model.bars || []).forEach(b => chartSlide(b.title, b.items.map(x => x.l.length > 40 ? x.l.slice(0, 38) + '…' : x.l), [{ name: 'Amount', type: 'bar', values: b.items.map(x => x.v), hex: '2F5BFF' }], { dir: 'bar' }));
  /* tables: repeat the head row; split wide tables by columns and long ones by rows */
  const MAXR = 40;
  (model.tables || []).forEach(T => {
    const body = T.rows.filter(r => r.k !== 'tot' && r.k !== 'note'), foot = T.rows.filter(r => r.k === 'tot' || r.k === 'note');
    const cut = body.length > MAXR; const rows = (cut ? body.slice(0, MAXR) : body).concat(foot);
    const nc = T.cols.length; const firstLen = Math.max(T.cols[0].length, ...rows.map(r => String(fmtCell(r.c[0] || { f: 'blank' })).length));
    const fw = Math.min(4.2, Math.max(2.0, firstLen * 0.085 + 0.3));
    const per0 = Math.max(1, Math.min(9, Math.floor((W - 2 * MX - fw) / 1.15)));
    const groups = []; for (let j = 1; j < nc; j += per0) groups.push([j, Math.min(nc, j + per0)]); if (!groups.length) groups.push([1, 1]);
    const lineH = 0.24, avail = H - 1.55 - 0.6;
    groups.forEach(([c0, c1], gi) => {
      const cw = (W - 2 * MX - fw) / Math.max(1, c1 - c0); const cpl = Math.max(8, Math.floor(fw * 13));
      const rh = r => { const t = String(fmtCell(r.c[0] || { f: 'blank' })); return Math.max(1, Math.ceil((t.length + r.lvl * 2) / cpl)) * lineH + 0.08; };
      const headH = Math.max(1, ...T.cols.slice(c0, c1).map(c => Math.ceil(c.length / Math.max(6, Math.floor(cw * 12))))) * lineH + 0.12;
      const pages = []; let cur = [], h = headH; rows.forEach(r => { const x = rh(r); if (h + x > avail && cur.length) { pages.push(cur); cur = []; h = headH; } cur.push(r); h += x; }); if (cur.length) pages.push(cur);
      pages.forEach((pg, pi) => {
        const part = [groups.length > 1 ? `columns ${c0 + 1}–${c1} of ${nc}` : '', pages.length > 1 ? `part ${pi + 1} of ${pages.length}` : '', cut && pi === pages.length - 1 ? `first ${MAXR} of ${body.length} rows; the Excel export has all` : ''].filter(Boolean).join(' · ');
        const sl = slide(T.title === model.title ? model.title : `${model.title} · ${T.title}`, [per, part].filter(Boolean).join(' · '));
        const hc = { fontFace: 'Calibri', fontSize: 10, bold: true, color: INK, fill: { color: FILL }, valign: 'bottom', border: [{ type: 'none' }, { type: 'none' }, { pt: 1.5, color: INK }, { type: 'none' }] };
        const head = [{ text: T.cols[0], options: Object.assign({}, hc, { align: 'left' }) }, ...T.cols.slice(c0, c1).map(c => ({ text: c, options: Object.assign({}, hc, { align: 'right' }) }))];
        const tr = pg.map(r => { const tot = r.k === 'tot' || r.k === 'strong'; const o = { fontFace: 'Calibri', fontSize: 10, color: r.k === 'pct' || r.k === 'note' ? MUTE : INK, bold: tot || r.k === 'sect', italic: r.k === 'pct', fill: tot ? { color: TOT } : undefined, valign: 'top', border: [{ type: 'none' }, { type: 'none' }, { pt: 0.5, color: LINE }, { type: 'none' }] };
          return [{ text: fmtCell(r.c[0] || { f: 'blank' }), options: Object.assign({}, o, { align: 'left', indent: r.lvl ? r.lvl * 10 : 0 }) }, ...Array.from({ length: c1 - c0 }, (_, q) => { const x = r.c[c0 + q] || { f: 'blank' }; return { text: fmtCell(x), options: Object.assign({}, o, { align: 'right', color: typeof x.v === 'number' && x.v < 0 && x.f !== 'pct' ? BAD : o.color }) }; })]; });
        sl.addTable([head, ...tr], { x: MX, y: 1.4, w: W - 2 * MX, colW: [fw, ...Array(c1 - c0).fill(cw)], rowH: [headH, ...pg.map(rh)], margin: [2, 4, 2, 4], autoPage: false });
      });
    });
  });
  if (pp.slides && pp.slides.length < 2 && !model.kpis.length) slide(model.title, 'There is no table or chart on this page to show.');
  const out = await pp.write({ outputType: 'blob' });
  return out instanceof Blob ? out : new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
};

/* ---------- PDF (jsPDF): key figures, charts drawn as vector shapes, then the tables ---------- */
X.ptxt = v => String(v ?? '').replace(/₹\s?/g, 'Rs ').replace(/↑\s?/g, '+').replace(/↓\s?/g, '-').replace(/→\s?/g, '').replace(/[−–—]/g, '-').replace(/×/g, 'x').replace(/·/g, '|').replace(/✓/g, 'ok').replace(/≠/g, '!=').replace(/…/g, '...').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
const rgb = h => { h = (h || '2F5BFF').replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const PAL = ['2F5BFF', 'D97706', '0F9F8F', '8B5CF6', 'C2417A', '2A8FBD', '5E8C31', 'B07A2E', '6E6A9E', '8C5A3C'];
const niceT = (lo, hi, n = 4) => { if (lo === hi) hi = lo + 1; const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag; const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag; const t = []; for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) t.push(Math.abs(v) < step / 1e6 ? 0 : v); return t; };
const fitT = (doc, s, w) => { s = X.ptxt(s); if (doc.getTextWidth(s) <= w) return s; while (s.length > 1 && doc.getTextWidth(s + '...') > w) s = s.slice(0, -1); return s + '...'; };
const ink = (doc, c) => doc.setTextColor(...rgb(c));
X.pdfKpis = (doc, kpis, y) => {
  const W = doc.internal.pageSize.getWidth(), L = 36; if (!kpis.length) return y;
  const per = Math.min(5, kpis.length), gap = 8, cw = (W - 2 * L - (per - 1) * gap) / per, chh = 60;
  kpis.forEach((k, i) => { const col = i % per, row = Math.floor(i / per); const x = L + col * (cw + gap), yy = y + row * (chh + gap);
    doc.setDrawColor(...rgb(LINE)); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.6); doc.roundedRect(x, yy, cw, chh, 5, 5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8); ink(doc, MUTE); doc.text(fitT(doc, k.l.toUpperCase(), cw - 16), x + 8, yy + 13);
    doc.setFontSize(14.5); ink(doc, k.neg || /^[−-]/.test(k.v) ? BAD : INK); doc.text(fitT(doc, k.v || '-', cw - 16), x + 8, yy + 32);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); ink(doc, MUTE); const ls = doc.splitTextToSize(X.ptxt(k.s), cw - 16).slice(0, 2); doc.text(ls, x + 8, yy + 43); });
  return y + Math.ceil(kpis.length / per) * (chh + gap) + 6;
};
X.pdfChart = (doc, c, x, y, w, h) => {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); ink(doc, INK); doc.text(fitT(doc, c.title, w), x, y + 9);
  const ser = c.series.map((s, i) => Object.assign({}, s, { hx: s.hex || PAL[i % PAL.length] }));
  let top = y + 16;
  if (ser.length > 1 && c.kind !== 'waterfall') { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); let lx = x; ser.forEach(s => { const t = fitT(doc, s.name, 120); const tw = doc.getTextWidth(t) + 16; if (lx + tw > x + w) { lx = x; top += 10; } doc.setFillColor(...rgb(s.hx)); if (s.type && s.type !== 'bar') doc.rect(lx, top + 1.5, 8, 2, 'F'); else doc.rect(lx, top - 1, 6, 6, 'F'); ink(doc, MUTE); doc.text(t, lx + 10, top + 4); lx += tw + 6; }); top += 12; }
  const pL = x + 42, pR = x + w - 4, pT = top + 4, pB = y + h - 14, pw = pR - pL, ph = pB - pT; const n = c.cats.length; if (!n || ph < 20) return;
  const fmt = c.pct ? (v => Math.round(v) + '%') : (v => X.ptxt(U.ax(v)));
  let bars = [], lo = 0, hi = 0;
  if (c.kind === 'waterfall') { let run = 0; const kinds = c.kinds || []; bars = c.series[0].values.map((v, i) => { const tot = kinds[i] === 'total' || (!kinds.length && (i === 0 || i === n - 1)); const b = tot ? { a: 0, b: v, tot } : { a: run, b: run + v }; run = tot ? v : run + v; lo = Math.min(lo, b.a, b.b); hi = Math.max(hi, b.a, b.b); return b; }); }
  else c.cats.forEach((_, i) => { const bs = ser.filter(s => (s.type || 'bar') === 'bar'), ln = ser.filter(s => s.type && s.type !== 'bar');
    if (c.stacked) { let p = 0, q = 0; bs.forEach(s => { const v = s.values[i] || 0; if (v >= 0) p += v; else q += v; }); hi = Math.max(hi, p); lo = Math.min(lo, q); } else bs.forEach(s => { const v = s.values[i] || 0; hi = Math.max(hi, v); lo = Math.min(lo, v); });
    ln.forEach(s => { const v = s.values[i]; if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }); });
  const tk = niceT(lo, hi), y0 = tk[0], y1 = tk[tk.length - 1]; const Y = v => pB - (v - y0) / (y1 - y0) * ph; const band = pw / n, X0 = i => pL + band * (i + 0.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
  tk.forEach(t => { doc.setDrawColor(...rgb(t === 0 ? 'BDB6AA' : 'E6E2DA')); doc.setLineWidth(t === 0 ? 0.6 : 0.4); doc.line(pL, Y(t), pR, Y(t)); ink(doc, MUTE); doc.text(fmt(t), pL - 4, Y(t) + 2, { align: 'right' }); });
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 34))));
  c.cats.forEach((ct, i) => { if (i % every) return; ink(doc, MUTE); doc.text(fitT(doc, ct, band * every - 2), X0(i), pB + 9, { align: 'center' }); });
  if (c.kind === 'waterfall') { const bw = Math.min(40, band * 0.6); bars.forEach((b, i) => { const t = Y(Math.max(b.a, b.b)), hh = Math.max(1, Math.abs(Y(b.a) - Y(b.b))); doc.setFillColor(...rgb(b.tot ? '2F5BFF' : b.b < b.a ? 'B3261E' : '60AB74')); doc.rect(X0(i) - bw / 2, t, bw, hh, 'F'); ink(doc, INK); doc.text(fmt(b.b - b.a), X0(i), t - 2, { align: 'center' }); }); return; }
  const bs = ser.filter(s => (s.type || 'bar') === 'bar'), ln = ser.filter(s => s.type && s.type !== 'bar'); const nb = c.stacked ? 1 : bs.length; const bw = Math.max(2, Math.min(22, band * 0.72 / Math.max(1, nb) - 1.5));
  c.cats.forEach((_, i) => {
    if (c.stacked) { let p = 0, q = 0; bs.forEach(s => { const v = s.values[i] || 0; if (!v) return; doc.setFillColor(...rgb(s.hx)); if (v > 0) { doc.rect(X0(i) - bw / 2, Y(p + v), bw, Math.max(0.5, Y(p) - Y(p + v) - 0.6), 'F'); p += v; } else { doc.rect(X0(i) - bw / 2, Y(q), bw, Math.max(0.5, Y(q + v) - Y(q)), 'F'); q += v; } }); }
    else bs.forEach((s, k) => { const v = s.values[i] || 0; const bx = X0(i) - (nb * (bw + 1.5)) / 2 + k * (bw + 1.5); doc.setFillColor(...rgb(s.hx)); if (v >= 0) doc.rect(bx, Y(v), bw, Math.max(0.3, Y(0) - Y(v)), 'F'); else doc.rect(bx, Y(0), bw, Math.max(0.3, Y(v) - Y(0)), 'F'); });
  });
  ln.forEach(s => { doc.setDrawColor(...rgb(s.hx)); doc.setLineWidth(1.3); let prev = null; s.values.forEach((v, i) => { if (v == null) { prev = null; return; } const pt = [X0(i), Y(v)]; if (prev) doc.line(prev[0], prev[1], pt[0], pt[1]); prev = pt; }); doc.setFillColor(255, 255, 255); if (n <= 24) s.values.forEach((v, i) => { if (v != null) doc.circle(X0(i), Y(v), 1.8, 'FD'); }); });
};
X.pdfBars = (doc, b, x, y, w, h) => {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); ink(doc, INK); doc.text(fitT(doc, b.title, w), x, y + 9);
  const rh = 17, max = Math.max(1, ...b.items.map(i => Math.abs(i.v))); const rows = b.items.slice(0, Math.max(1, Math.floor((h - 18) / rh)));
  rows.forEach((it, i) => { const yy = y + 22 + i * rh; doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); ink(doc, INK); const vt = X.ptxt(it.t); doc.setFont('helvetica', 'bold'); const vw = doc.getTextWidth(vt); doc.text(vt, x + w, yy, { align: 'right' }); doc.setFont('helvetica', 'normal'); doc.text(fitT(doc, it.l, w - vw - 10), x, yy);
    doc.setFillColor(...rgb('EFEEEB')); doc.rect(x, yy + 3, w, 3, 'F'); doc.setFillColor(...rgb(it.v < 0 ? 'B3261E' : '2F5BFF')); doc.rect(x, yy + 3, Math.max(1, Math.abs(it.v) / max * w), 3, 'F'); });
  if (b.items.length > rows.length) { doc.setFontSize(6.5); ink(doc, MUTE); doc.text(`${b.items.length - rows.length} more in the Excel export`, x, y + 22 + rows.length * rh); }
};
/* KPI cards, then charts two to a row; returns the next y */
X.pdfInsights = (doc, model, y) => {
  const W = doc.internal.pageSize.getWidth(), Hh = doc.internal.pageSize.getHeight(), L = 36;
  y = X.pdfKpis(doc, model.kpis || [], y);
  const items = [...(model.charts || []).map(c => ['c', c]), ...(model.bars || []).map(b => ['b', b])]; if (!items.length) return y;
  const gap = 18, cw = (W - 2 * L - gap) / 2, chh = 190; let col = 0;
  items.forEach(([k, c]) => { if (c.wide && col) { col = 0; y += chh + 14; } if (col === 0 && y + chh > Hh - 40) { doc.addPage(); y = 40; } const x = L + col * (cw + gap), w = c.wide ? W - 2 * L : cw;
    if (k === 'c') X.pdfChart(doc, c, x, y, w, chh); else X.pdfBars(doc, c, x, y, w, chh);
    col = c.wide ? 0 : (col + 1) % 2; if (col === 0) y += chh + 14; });
  if (col) y += chh + 14; return y;
};
X.pdfDoc = async model => {
  const J = await CM.lib('jspdf'); const doc = new J({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), Hh = doc.internal.pageSize.getHeight(), L = 36; const cmp = /^#\/comp/.test(location.hash);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); ink(doc, INK); doc.text(fitT(doc, model.title, W - 2 * L), L, 44);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); ink(doc, MUTE); const co = cmp ? 'GST & Tax Compliance' : A.M ? A.M.company : (A.co ? A.co.name : 'Report'); const sb = model.sub || (A.M ? A.periodLabel() : ''); doc.text(fitT(doc, `${sb.startsWith(co) ? '' : co + ' | '}${sb} | exported ${new Date().toLocaleString('en-IN')}`, W - 2 * L), L, 60);
  doc.setFillColor(...rgb(ACC)); doc.rect(L, 68, 40, 2.5, 'F');
  let y = 84;
  (model.notes || []).slice(0, 3).forEach(n => { doc.setFontSize(7.5); ink(doc, MUTE); const ls = doc.splitTextToSize(X.ptxt(n), W - 2 * L).slice(0, 3); doc.text(ls, L, y); y += ls.length * 9 + 3; }); if ((model.notes || []).length) y += 4;
  y = X.pdfInsights(doc, model, y);
  (model.tables || []).forEach(T => {
    if (y > Hh - 90) { doc.addPage(); y = 40; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); ink(doc, INK); doc.text(fitT(doc, T.title === model.title ? model.title : T.title, W - 2 * L), L, y + 4);
    const txtCol = T.cols.map((_, i) => T.rows.some(r => r.c[i] && r.c[i].f === 'text') && !T.rows.some(r => r.c[i] && typeof r.c[i].v === 'number'));
    const nc = T.cols.length; const fs = nc <= 6 ? 8.5 : nc <= 10 ? 7.5 : nc <= 14 ? 6.5 : 5.6;
    doc.autoTable({ startY: y + 10, head: [T.cols.map(X.ptxt)], body: T.rows.map(r => r.c.map(x => X.ptxt(fmtCell(x)))), margin: { left: L, right: L }, theme: 'plain',
      styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 }, textColor: rgb(INK), lineColor: rgb(LINE), lineWidth: { bottom: 0.4 }, overflow: 'linebreak' },
      headStyles: { fillColor: rgb(FILL), fontStyle: 'bold', lineWidth: { bottom: 1 }, lineColor: rgb(INK), halign: 'right' }, columnStyles: { 0: { halign: 'left', cellWidth: nc > 8 ? 150 : 'auto' } },
      didParseCell: d => { if (d.column.index > 0) d.cell.styles.halign = txtCol[d.column.index] ? 'left' : 'right'; else if (d.section === 'head') d.cell.styles.halign = 'left';
        if (d.section !== 'body') return; const r = T.rows[d.row.index]; if (!r) return;
        if (d.column.index === 0 && r.lvl) d.cell.styles.cellPadding = { top: 2.5, bottom: 2.5, right: 3, left: 3 + r.lvl * 9 };
        if (r.k === 'tot' || r.k === 'strong' || r.k === 'sect') d.cell.styles.fontStyle = 'bold'; if (r.k === 'tot' || r.k === 'strong') d.cell.styles.fillColor = rgb(TOT);
        if (r.k === 'pct' || r.k === 'note') { d.cell.styles.fontStyle = 'italic'; d.cell.styles.textColor = rgb(MUTE); }
        const x = r.c[d.column.index]; if (x && typeof x.v === 'number' && x.v < 0 && x.f !== 'pct' && d.column.index > 0) d.cell.styles.textColor = rgb(BAD); } });
    y = doc.lastAutoTable.finalY + 22;
  });
  const n = doc.internal.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); ink(doc, MUTE); doc.text(cmp ? 'Compliance records and uploaded documents' : `${X.ptxt(A.M ? A.M.company : (A.co ? A.co.name : 'Report'))} | source: Tally data`, L, Hh - 18); doc.text(`Page ${i} of ${n}`, W - L, Hh - 18, { align: 'right' }); }
  return doc.output('blob');
};

/* ---------- the header's Export menu ---------- */
X.page = async kind => {
  X.close(); if (!$('#view .ph')) { note('Open a report to export it.', 1); return; }
  if (/^#\/settings\/users/.test(location.hash) || $('#view [data-as]')) { note('This page only lists people, so it is not exported.', 1); return; }
  const model = X.scrape(); if (!model.kpis.length && !model.tables.length && !model.charts.length && !model.bars.length) { note('There is nothing on this page to export yet.', 1); return; }
  const KN = { xlsx: 'Excel', pptx: 'PowerPoint', pdf: 'PDF' }[kind];
  try { note(`Preparing ${KN}…`); const blob = kind === 'xlsx' ? await X.workbook(model) : kind === 'pdf' ? await X.pdfDoc(model) : await X.deck(model); return X.save(blob, X.fname(model.title, kind)); }
  catch (e) { console.error(e); note(`${KN} export failed: ${e.message}`, 1); return false; }
};
X.close = () => { const m = $('#xmenu'); if (m) { m.hidden = true; $('#xbtn').setAttribute('aria-expanded', 'false'); } };
X.menu = () => {
  const m = $('#xmenu'); if (!m.hidden) return X.close();
  const t = ($('#view .ph h1') || {}).textContent || 'this page';
  m.innerHTML = `<div class="xh">Export ${esc(t)}</div><button role="menuitem" data-k="xlsx"><b>Excel workbook</b><span>Formatted tables, totals and chart data</span></button><button role="menuitem" data-k="pdf"><b>PDF document</b><span>Key figures, charts and tables, ready to print or send</span></button><button role="menuitem" data-k="pptx"><b>PowerPoint deck</b><span>Key figures, charts and tables as slides</span></button><div class="xf">Exactly the figures on screen, for ${esc(A.M ? A.periodLabel() : '')}. Expand rows first to include detail.</div>`;
  const r = $('#xbtn').getBoundingClientRect(); m.style.top = (r.bottom + 6) + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px';
  m.hidden = false; $('#xbtn').setAttribute('aria-expanded', 'true');
  m.querySelectorAll('button[data-k]').forEach(b => b.onclick = () => X.page(b.dataset.k));
  m.querySelector('button').focus();
};
document.addEventListener('click', e => { if (!e.target.closest('.xwrap')) X.close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') X.close(); });
})();
