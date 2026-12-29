/* SKU Master, item-wise sales, MRP sales and SKU-level COGS.
   Layers, kept apart and never written into the Tally data:
   - master data: the SKU master with dated MRP and cost history (cfg.sku.m), Tally item → SKU mapping (cfg.sku.map)
   - Tally data: item lines on Tally sales invoices and credit notes (voucher.it = [[item, qty, value]]), read only
   - manual uploads: item-wise sales files (cfg.sku.lines, each tagged with its upload in cfg.sku.ups)
   - system-calculated: MRP sales = qty × MRP, SKU COGS = qty × cost, at the price in force on the sale date
   Quantities: Tally first. Where Tally has item lines for a channel in a month, uploaded lines for that
   channel and month are set aside (kept, shown as superseded) so nothing is counted twice.
   MRP sales are a memo figure (GMV), never revenue. SKU COGS replaces books COGS only when the user picks the
   SKU basis, only for months whose every unit is priced, and then through the stock value, so it is counted once. */
(() => {
'use strict';
const SK = window.SK = { ver: 1 };
const $ = U.$, esc = U.esc, I = U.ICON, st = A.st;
const now = () => new Date().toISOString();
const r2 = v => Math.round(v * 100) / 100;
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const opts = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const why = id => bx => { const v = bx.querySelector('#' + id).value.trim(); return v ? { why: v } : 'Give a reason.'; }; /* the modal treats a returned string as an error */
const fld = (id, label, ctl, hint) => `<label class="fl" for="${id}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ''}</label>`;
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const numv = s => { const t = String(s ?? '').replace(/[₹,\s]/g, '').replace(/^[−–]/, '-'); return t === '' ? null : (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? +t : NaN); };
const qf = v => v == null || !isFinite(v) ? '–' : (Math.abs(v - Math.round(v)) < 1e-9 ? U.num(v) : (+v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));
SK.bump = () => { SK.ver++; if (window.UE) UE.ver++; };

/* ---------- storage ---------- */
const EMPTY = () => ({ m: {}, map: {}, ups: [], lines: [], basis: 'tally' });
const CF = M => (M && M.cfg && M.cfg.sku) || EMPTY();
SK.cfg = () => { const c = A.cfg(); if (!c.sku) c.sku = EMPTY(); const s = c.sku; ['m', 'map'].forEach(k => s[k] = s[k] || {}); ['ups', 'lines'].forEach(k => s[k] = s[k] || []); s.basis = s.basis || 'tally'; return s; };

/* ---------- dates in uploads (Indian day-first by default) ---------- */
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
const okD = (y, m, d) => { if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null; };
SK.date = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && isFinite(v)) { if (v > 20000 && v < 80000) { const t = new Date(Math.round((v - 25569) * 864e5)); return okD(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); } return null; }
  if (v instanceof Date) return okD(v.getFullYear(), v.getMonth() + 1, v.getDate());
  const s = String(v).trim(); let x;
  if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return okD(+x[1], +x[2], +x[3]);
  if ((x = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) { let y = +x[3]; if (y < 100) y += 2000; return okD(y, +x[2], +x[1]); }
  if ((x = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/,]*(\d{2,4})$/))) { let y = +x[3]; if (y < 100) y += 2000; return okD(y, MON[x[2].toLowerCase().slice(0, 4)] || MON[x[2].toLowerCase().slice(0, 3)], +x[1]); }
  if ((x = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/))) return okD(+x[3], MON[x[1].toLowerCase().slice(0, 3)], +x[2]);
  return null;
};

/* ---------- master lookups ---------- */
/* price in force on date d: the entry with the latest "from" on or before d whose "to" (if any) is not before d */
SK.priceAt = (rec, d) => { let best = null; for (const h of (rec && rec.h) || []) if (!h.void && h.f <= d && (!h.t || d <= h.t) && (!best || h.f > best.f || (h.f === best.f && h.at > best.at))) best = h; return best; };
SK.current = (rec, d) => SK.priceAt(rec, d || new Date().toISOString().slice(0, 10)) || ((rec.h || []).filter(h => !h.void).slice().sort((a, b) => a.f < b.f ? 1 : -1)[0] || null);
const resolver = S => {
  const byCode = {}, byName = {};
  Object.values(S.m || {}).forEach(r => { if (r.del) return; byCode[norm(r.c)] = r.c; if (r.n && !byName[norm(r.n)]) byName[norm(r.n)] = r.c; });
  return it => { const mp = (S.map || {})[it]; if (mp && S.m[mp] && !S.m[mp].del) return { c: mp, how: 'mapped' }; const k = norm(it); if (byCode[k]) return { c: byCode[k], how: 'code' }; if (byName[k]) return { c: byName[k], how: 'name' }; return null; };
};
SK.resolve = (M, it) => resolver(CF(M))(it);
const mIdx = (M, d) => { for (let k = 0; k < M.NM; k++) if (d >= M.months[k].from && d <= M.months[k].to) return k; return -1; };
const chanOfV = (M, v) => { for (const [n] of v.l) { const l = M.L[M.LI[n]]; if (l && l.head === 'sales' && l.chan) return l.chan; } for (const [n] of v.l) { const l = M.L[M.LI[n]]; if (l && l.chan) return l.chan; } return 'Other'; };

/* ---------- all item sale lines, Tally first ---------- */
SK.lines = M => {
  if (M._skL && M._skL.v === SK.ver) return M._skL.r;
  const S = CF(M); const res = resolver(S); const out = [], sup = []; const cov = new Set();
  const mk = (o) => { const r = res(o.it); const rec = r && S.m[r.c]; const p = rec ? SK.priceAt(rec, o.d) : null; return Object.assign(o, { code: rec ? r.c : null, how: r ? r.how : '', mrp: p ? +p.mrp : null, cost: p ? +p.cost : null, why: !rec ? 'nosku' : !p ? 'noprice' : '' }); };
  M.V.forEach(v => { if (M.outV && M.outV.has(v.i)) return; if (!v.it || !v.it.length || v.m == null || v.m < 0 || v.adj) return; if (v.bt !== 'sales' && v.bt !== 'cn') return; const ch = chanOfV(M, v); const sg = v.bt === 'cn' ? -1 : 1;
    v.it.forEach(([it, q, a]) => { const qq = +q || 0; if (!qq) return; out.push(mk({ src: 'tally', d: v.d, m: v.m, ch, it: String(it), q: sg * qq, amt: sg * (+a || 0), v: v.i, ref: v.t + (v.n ? ' ' + v.n : '') })); }); cov.add(v.m + '|' + ch); });
  const voidU = new Set((S.ups || []).filter(u => u.void).map(u => u.id));
  (S.lines || []).forEach((x, j) => { if (voidU.has(x.u)) return; const k = mIdx(M, x.d); if (k < 0) return; const o = mk({ src: 'upload', d: x.d, m: k, ch: x.ch, it: String(x.it), q: +x.q, amt: +x.a || 0, v: -1, u: x.u, j, ref: x.ref || '' }); if (cov.has(k + '|' + x.ch)) { o.sup = true; sup.push(o); } else out.push(o); });
  const r = { all: out, sup, cov }; M._skL = { v: SK.ver, r }; return r;
};
SK.has = M => { const L = SK.lines(M); return L.all.length > 0; };

/* ---------- the calculation for months a..b (optionally one channel) ---------- */
SK.calc = (M, a, b, o = {}) => {
  const key = `${a}_${b}_${o.ch || ''}`; const cache = M._skC || (M._skC = {}); if (cache[key] && cache[key].v === SK.ver) return cache[key].r;
  const S = CF(M); const L = SK.lines(M); const ls = L.all.filter(x => x.m >= a && x.m <= b && (!o.ch || x.ch === o.ch));
  const R = { a, b, ch: o.ch || null, n: ls.length, qty: 0, qtyM: 0, qtyU: 0, qa: 0, qaM: 0, mrp: 0, cogs: 0, amt: 0, amtM: 0, sku: {}, ch_: {}, cat: {}, mon: {}, exc: {}, lines: ls, sup: L.sup.filter(x => x.m >= a && x.m <= b && (!o.ch || x.ch === o.ch)), src: { tally: 0, upload: 0 } };
  const add = (bag, k, x) => { const g = bag[k] || (bag[k] = { k, q: 0, mrp: 0, cogs: 0, amt: 0, n: 0 }); g.q += x.q; g.mrp += x.q * x.mrp; g.cogs += x.q * x.cost; g.amt += x.amt; g.n++; };
  ls.forEach(x => { R.qty += x.q; R.qa += Math.abs(x.q); R.amt += x.amt; R.src[x.src]++;
    if (x.why) { R.qtyU += x.q; const e = R.exc[x.it + '|' + x.why] || (R.exc[x.it + '|' + x.why] = { it: x.it, why: x.why, q: 0, n: 0, amt: 0, ch: new Set(), src: new Set(), d0: x.d, d1: x.d }); e.q += x.q; e.n++; e.amt += x.amt; e.ch.add(x.ch); e.src.add(x.src); if (x.d < e.d0) e.d0 = x.d; if (x.d > e.d1) e.d1 = x.d; return; }
    R.qtyM += x.q; R.qaM += Math.abs(x.q); R.mrp += x.q * x.mrp; R.cogs += x.q * x.cost; R.amtM += x.amt;
    add(R.sku, x.code, x); add(R.ch_, x.ch, x); add(R.cat, (S.m[x.code] && S.m[x.code].cat) || 'Uncategorised', x); add(R.mon, x.m, x); });
  R.pct = R.qa ? R.qaM / R.qa * 100 : null; R.gp = R.amtM - R.cogs; R.gpp = R.amtM ? R.gp / R.amtM * 100 : null;
  R.exc = Object.values(R.exc).sort((x, y) => Math.abs(y.q) - Math.abs(x.q));
  cache[key] = { v: SK.ver, r: R }; return R;
};

/* per month: is every unit sold priced, and does every channel that sold have item lines? only then can SKU COGS stand in for books COGS */
SK.monthBasis = M => {
  if (M._skB && M._skB.v === SK.ver) return M._skB.r;
  const L = SK.lines(M); const out = [];
  for (let k = 0; k < M.NM; k++) {
    const ls = L.all.filter(x => x.m === k);
    if (!ls.length) { out.push({ k, cogs: null, why: 'No item-wise sales for this month' }); continue; }
    const bad = ls.filter(x => x.why); if (bad.length) { out.push({ k, cogs: null, why: `${bad.length} line(s) without a SKU or a price on their date` }); continue; }
    const have = new Set(ls.map(x => x.ch)); const sold = Object.entries(E.byChannel(M, k, k)).filter(([, v]) => Math.abs(v) >= 0.5).map(([c]) => c);
    const miss = sold.filter(c => !have.has(c)); if (miss.length) { out.push({ k, cogs: null, why: `No item-wise sales for ${miss.join(', ')}` }); continue; }
    out.push({ k, cogs: r2(ls.reduce((s, x) => s + x.q * x.cost, 0)), why: '' });
  }
  M._skB = { v: SK.ver, r: out }; return out;
};

/* =================================================================== pages */
const TABS = [['', 'SKU Master'], ['sales', 'SKU-wise Sales & COGS'], ['recon', 'SKU Reconciliation'], ['uploads', 'Item-wise sales uploads'], ['map', 'Tally item mapping']];
const pg = () => SK._p || (SK._p = { q: '', cat: '', del: false, by: 'sku', ch: '' });
P.sku = (el, tab = '', x) => {
  const M = A.M; tab = tab || ''; SK.cfg();
  el.innerHTML = `<div class="view sku">${head(({ '': 'SKU Master', sales: 'SKU-wise Sales & COGS', recon: 'SKU Reconciliation', uploads: 'Item-wise sales uploads', map: 'Tally item mapping' })[tab] || 'SKU Master', `${esc(M.company)} · ${esc(A.periodLabel())} · ${({ '': 'products with MRP and cost per unit, dated so past periods keep the prices of their time', sales: 'quantity sold × MRP = MRP sales (memo, not revenue); quantity × cost = SKU COGS', recon: 'what is matched to the SKU master, what is not, and how SKU COGS compares with books COGS', uploads: 'quantities from item-wise or marketplace sales files, used where Tally has no item lines', map: 'Tally stock items and uploaded item names, linked to SKU codes' })[tab] || ''}`)}<nav class="tabs" aria-label="SKU">${TABS.map(([k, l]) => `<a href="#/sku${k ? '/' + k : ''}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="skb"></div></div>`;
  const b = $('#skb', el);
  ({ '': master, sales, recon, uploads, map: mapping })[tab] ? ({ '': master, sales, recon, uploads, map: mapping })[tab](b) : master(b);
};
const saved = async (msg) => { SK.bump(); await A.saveCfg(); A.rebuild(true); A.route(); if (msg) U.toast(msg); };
const noRight = what => `<div class="notice">Your role, ${esc(A.user().role)}, can see ${what} but not change it. Super Admin, Finance Manager and Accountant can. Switch person at the top right.</div>`;
const can = () => A.can('mapping');

/* ---------- SKU master ---------- */
const COLS = [['c', 'SKU Code / Item Code', 1], ['n', 'SKU Name / Product Name', 1], ['cat', 'Product Category', 0], ['mrp', 'MRP per Unit', 1], ['cost', 'Cost Price per Unit', 1], ['gst', 'GST Rate %', 0], ['uom', 'Unit of Measurement', 0], ['f', 'Effective From Date', 1], ['t', 'Effective To Date', 0]];
const HRX = { c: /sku\s*code|item\s*code|^sku$|^code$|stock\s*item\s*code/i, n: /sku\s*name|product\s*name|item\s*name|^name$|^product$/i, cat: /categ|^group$/i, mrp: /\bmrp\b/i, cost: /cost/i, gst: /gst|tax\s*rate/i, uom: /unit\s*of|\buom\b|^unit$/i, f: /from|effective\s*date|^w\.?e\.?f/i, t: /\bto\b|till|until|end/i };
const master = el => {
  const M = A.M; const S = SK.cfg(); const s = pg(); const ok = can(); const today = new Date().toISOString().slice(0, 10);
  const all = Object.values(S.m).sort((x, y) => x.c.localeCompare(y.c));
  const cats = [...new Set(all.map(r => r.cat).filter(Boolean))].sort();
  const rows = () => { const q = norm(s.q); return all.filter(r => (s.del || !r.del) && (!s.cat || r.cat === s.cat) && (!q || norm(r.c + ' ' + r.n + ' ' + (r.cat || '')).includes(q))); };
  const live = all.filter(r => !r.del); const L = SK.lines(M);
  el.innerHTML = `${ok ? '' : noRight('the SKU master')}<div class="tiles t5">${U.tile('SKUs in the master', U.num(live.length), `${all.length - live.length} withdrawn · ${cats.length} categories`)}${U.tile('Price history entries', U.num(live.reduce((t, r) => t + (r.h || []).filter(h => !h.void).length, 0)), 'MRP and cost, each with its effective dates')}${U.tile('Item lines in the books', U.num(L.all.length), `${U.num(L.all.filter(x => x.src === 'tally').length)} from Tally · ${U.num(L.all.filter(x => x.src === 'upload').length)} uploaded`, { go: '#/sku/recon' })}${U.tile('Without a SKU or price', U.num(L.all.filter(x => x.why).length), 'lines; map them in SKU Reconciliation', { go: '#/sku/recon', tone: L.all.some(x => x.why) ? 'neg' : '' })}</div>
  <div class="panel tpanel"><div class="tbar"><label class="sch">${I.search}<input id="skq" placeholder="Search code, name or category" value="${esc(s.q)}"></label><label class="chk">Category <select id="skc" class="in sm"><option value="">All</option>${opts(cats.map(c => [c, c]), s.cat)}</select></label><label class="chk"><input type="checkbox" id="skd"${s.del ? ' checked' : ''}> Show withdrawn</label><span class="sp"></span><button class="btn sm" id="skt">${I.dl}Template</button><button class="btn sm" id="skx">${I.dl}Excel</button>${ok ? `<label class="btn sm">Upload Excel / CSV<input type="file" id="sku" accept=".xlsx,.xls,.csv" hidden></label><button class="btn sm pri" id="ska">+ Add SKU</button>` : ''}</div>
  <div class="tscroll" id="skt0"></div><div class="tfoot">A price change is a new dated entry: months before its effective date keep the earlier MRP and cost. Withdrawn SKUs keep their history and stay in past figures.</div></div>`;
  const draw = () => { const rs = rows(); $('#skt0', el).innerHTML = rs.length ? `<table class="dt skm"><thead><tr><th class="l">SKU code</th><th class="l">Name</th><th class="l">Category</th><th class="l">UoM</th><th>GST %</th><th>MRP today</th><th>Cost today</th><th class="l">In force since</th><th>Prices</th><th class="l"></th></tr></thead><tbody>${rs.slice(0, 1000).map(r => { const p = SK.current(r, today); return `<tr class="${r.del ? 'voidx' : ''}"><td class="l nr"><b>${esc(r.c)}</b></td><td class="l">${esc(r.n)}</td><td class="l">${esc(r.cat || '')}</td><td class="l">${esc(r.uom || '')}</td><td>${r.gst != null && r.gst !== '' ? esc(r.gst) : ''}</td><td>${p ? U.inr2(+p.mrp) : '–'}</td><td>${p ? U.inr2(+p.cost) : '–'}</td><td class="l nr">${p ? U.date(p.f) + (p.t ? ' – ' + U.date(p.t) : '') : '–'}</td><td>${(r.h || []).filter(h => !h.void).length}</td><td class="l nr"><button class="btn sm" data-h="${esc(r.c)}">History</button>${ok ? (r.del ? ` <button class="btn sm" data-rs="${esc(r.c)}">Restore</button>` : ` <button class="btn sm" data-e="${esc(r.c)}">Edit</button> <button class="btn sm" data-p="${esc(r.c)}">New price</button> <button class="btn sm" data-w="${esc(r.c)}">Withdraw</button>`) : ''}</td></tr>`; }).join('')}</tbody></table>${rs.length > 1000 ? `<p class="hint">Showing 1,000 of ${U.num(rs.length)}; search to narrow.</p>` : ''}` : `<div class="empty"><p>${all.length ? 'No SKU matches.' : 'No SKUs yet. Download the template, fill it in Excel and upload it, or add SKUs one by one.'}</p></div>`;
    el.querySelectorAll('[data-h]').forEach(x => x.onclick = () => history(S.m[x.dataset.h]));
    el.querySelectorAll('[data-e]').forEach(x => x.onclick = () => editSku(S.m[x.dataset.e]));
    el.querySelectorAll('[data-p]').forEach(x => x.onclick = () => newPrice(S.m[x.dataset.p]));
    el.querySelectorAll('[data-w]').forEach(x => x.onclick = () => withdraw(S.m[x.dataset.w], true));
    el.querySelectorAll('[data-rs]').forEach(x => x.onclick = () => withdraw(S.m[x.dataset.rs], false)); };
  draw();
  $('#skq', el).oninput = e => { s.q = e.target.value; draw(); };
  $('#skc', el).onchange = e => { s.cat = e.target.value; draw(); };
  $('#skd', el).onchange = e => { s.del = e.target.checked; draw(); };
  $('#skt', el).onclick = () => U.excel([{ name: 'SKU Master', aoa: [COLS.map(c => c[1] + (c[2] ? ' *' : '')), ['SKU-001', 'Example product 250 g', 'Snacks', 199, 92.5, 12, 'Nos', '01-04-2026', '']] }, { name: 'How to fill', aoa: [['Column', 'Required', 'Notes'], ...COLS.map(c => [c[1], c[2] ? 'Yes' : 'No', ({ c: 'Unique code; the same code as the Tally stock item where possible', mrp: 'Rupees per unit, incl. GST as printed', cost: 'Rupees per unit, excl. GST', gst: 'e.g. 5, 12, 18', f: 'DD-MM-YYYY. A new MRP or cost for an existing code is added as a new dated entry', t: 'Optional; leave blank for open-ended', uom: 'Nos, Pcs, Kg, Box…' })[c[0]] || ''])] }], 'SKU master template');
  $('#skx', el).onclick = () => U.excel([{ name: 'SKU Master', aoa: [['SKU code', 'Name', 'Category', 'UoM', 'GST %', 'MRP', 'Cost', 'Effective from', 'Effective to', 'Status'], ...all.flatMap(r => (r.h || []).filter(h => !h.void).map(h => [r.c, r.n, r.cat || '', r.uom || '', r.gst ?? '', +h.mrp, +h.cost, h.f, h.t || '', r.del ? 'Withdrawn' : 'Active']))] }], 'SKU master');
  if ($('#ska', el)) $('#ska', el).onclick = () => editSku(null);
  if ($('#sku', el)) $('#sku', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const rows = await readRows(f); importMaster(rows, f.name); } catch (er) { U.toast('Could not read that file: ' + er.message); } };
};
/* read the first sheet of an Excel or CSV file into rows */
const readRows = async f => { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false, raw: false }); const ws = wb.Sheets[wb.SheetNames[0]]; return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }); };
SK.readRows = readRows;
const findHeader = (rows, need) => { for (let i = 0; i < Math.min(rows.length, 15); i++) { const r = rows[i].map(c => String(c).trim()); const hit = need.filter(k => r.some(c => HRX[k] ? HRX[k].test(c) : false)); if (hit.length >= Math.min(3, need.length)) return i; } return -1; };
const colsOf = (hdr, rx) => { const used = new Set(); const out = {}; Object.entries(rx).forEach(([k, re]) => { const j = hdr.findIndex((c, i) => !used.has(i) && re.test(String(c).trim())); if (j >= 0) { out[k] = j; used.add(j); } }); return out; };

/* validate an uploaded master, preview, then import */
const importMaster = async (rows, file) => {
  const S = SK.cfg(); const hi = findHeader(rows, ['c', 'n', 'mrp', 'cost', 'f']); if (hi < 0) { U.toast('Header row not found: use the SKU master template (SKU Code, Name, MRP, Cost Price, Effective From…).'); return; }
  const hdr = rows[hi]; const RX = Object.assign({}, HRX, { t: /effective\s*to|\bto\s*date|till|until|end\s*date/i, f: /effective\s*from|from\s*date|^from$|w\.?e\.?f|effective\s*date/i });
  const cx = colsOf(hdr, { c: RX.c, n: RX.n, cat: RX.cat, mrp: RX.mrp, cost: RX.cost, gst: RX.gst, uom: RX.uom, f: RX.f, t: RX.t });
  const missCol = ['c', 'n', 'mrp', 'cost', 'f'].filter(k => cx[k] == null); if (missCol.length) { U.toast('Missing column(s): ' + missCol.map(k => COLS.find(c => c[0] === k)[1]).join(', ')); return; }
  const errs = [], seen = {}, good = [];
  rows.slice(hi + 1).forEach((r, i) => { const rn = hi + i + 2; const g = k => cx[k] == null ? '' : r[cx[k]]; if (r.every(v => String(v).trim() === '')) return;
    const o = { c: String(g('c')).trim(), n: String(g('n')).trim(), cat: String(g('cat')).trim(), uom: String(g('uom')).trim(), gst: g('gst') === '' ? '' : numv(g('gst')), mrp: numv(g('mrp')), cost: numv(g('cost')), f: SK.date(g('f')), t: g('t') === '' ? '' : SK.date(g('t')), rn };
    const e = []; if (!o.c) e.push('SKU code missing'); if (!o.n) e.push('name missing'); if (o.mrp == null) e.push('MRP missing'); else if (!(o.mrp >= 0)) e.push('MRP not a number'); if (o.cost == null) e.push('cost missing'); else if (!(o.cost >= 0)) e.push('cost not a number');
    if (!o.f) e.push(g('f') === '' ? 'effective-from date missing' : `date “${g('f')}” not understood`); if (o.t === null) e.push(`to-date “${g('t')}” not understood`); if (o.f && o.t && o.t < o.f) e.push('to-date before from-date'); if (o.gst !== '' && !(o.gst >= 0 && o.gst <= 100)) e.push('GST rate not a percentage');
    const dk = norm(o.c) + '|' + o.f; if (o.c && o.f && seen[dk]) e.push(`duplicate of row ${seen[dk]} (same code and effective date)`); else if (o.c && o.f) seen[dk] = rn;
    if (e.length) errs.push({ rn, c: o.c, e: e.join('; ') }); else good.push(o); });
  /* what each good row does */
  const existing = {}; Object.values(S.m).forEach(r => existing[norm(r.c)] = r);
  const born = {}; /* a new code on several rows: the first row creates it, the others add dated prices */
  const plan = good.map(o => { const ex = existing[norm(o.c)]; if (!ex) { const b0 = born[norm(o.c)]; if (!b0) { born[norm(o.c)] = o; return Object.assign(o, { act: 'new' }); } return Object.assign(o, { c: b0.c, act: 'upd', det: [], pAct: 'price', ex: null, exNew: b0.c }); } const det = ['n', 'cat', 'uom', 'gst'].filter(k => String(o[k] ?? '') !== String(ex[k] ?? '') && !(k !== 'n' && o[k] === '')); const same = (ex.h || []).find(h => !h.void && h.f === o.f);
    const pAct = !same ? 'price' : (+same.mrp !== o.mrp || +same.cost !== o.cost || (same.t || '') !== (o.t || '')) ? 'fix' : ''; return Object.assign(o, { c: ex.c, act: det.length || pAct ? 'upd' : 'same', det, pAct, ex, same }); });
  const n = k => plan.filter(p => p.act === k).length;
  const res0 = await U.modal({ title: `Import SKU master: ${file}`, wide: true, ok: good.length ? `Import ${good.length - n('same')} change${good.length - n('same') === 1 ? '' : 's'}` : 'Close', body: `<div class="tiles t5">${U.tile('New SKUs', U.num(n('new')), '')}${U.tile('Updated', U.num(n('upd')), 'details or a dated price')}${U.tile('Unchanged', U.num(n('same')), '')}${U.tile('Rows with errors', U.num(errs.length), 'not imported', { tone: errs.length ? 'neg' : '' })}</div>
    ${errs.length ? `<h3 class="cap">Rows that need fixing</h3><div class="tscroll" style="max-height:200px"><table class="dt flat"><thead><tr><th>Row</th><th class="l">SKU code</th><th class="l">Problem</th></tr></thead><tbody>${errs.slice(0, 300).map(x => `<tr><td>${x.rn}</td><td class="l">${esc(x.c)}</td><td class="l">${esc(x.e)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${plan.some(p => p.act !== 'same') ? `<h3 class="cap">Preview</h3><div class="tscroll" style="max-height:260px"><table class="dt flat"><thead><tr><th class="l">SKU code</th><th class="l">What happens</th><th>MRP</th><th>Cost</th><th class="l">From</th></tr></thead><tbody>${plan.filter(p => p.act !== 'same').slice(0, 400).map(p => `<tr><td class="l">${esc(p.c)}</td><td class="l">${p.act === 'new' ? 'New SKU' : [p.det.length ? 'details: ' + p.det.join(', ') : '', p.pAct === 'price' ? 'new dated price' : p.pAct === 'fix' ? 'corrects the price dated ' + U.date(p.f) : ''].filter(Boolean).join(' · ')}</td><td>${U.inr2(p.mrp)}</td><td>${U.inr2(p.cost)}</td><td class="l">${U.date(p.f)}${p.t ? ' – ' + U.date(p.t) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${good.length ? fld('skr', 'Reason (kept in the audit trail)', `<input id="skr" class="in" value="SKU master upload ${esc(file)}">`) : ''}`, submit: bx => { const r = bx.querySelector('#skr'); if (r && !r.value.trim()) return 'Give a reason.'; return r ? { why: r.value.trim() } : true; } });
  if (!res0 || !good.length || !res0.why) return; const res = res0.why;
  const at = now(), by = A.who();
  plan.forEach(p => { if (p.act === 'same') return;
    if (p.act === 'new') { S.m[p.c] = { c: p.c, n: p.n, cat: p.cat, uom: p.uom, gst: p.gst, h: [{ f: p.f, t: p.t || '', mrp: p.mrp, cost: p.cost, at, by, why: res }], at, by }; A.log('SKU added', p.c, '', `${p.n} · MRP ${p.mrp} · cost ${p.cost} from ${p.f}`, res); return; }
    const r = p.ex || S.m[p.exNew]; p.det.forEach(k => { A.log('SKU detail', `${r.c} · ${{ n: 'name', cat: 'category', uom: 'unit', gst: 'GST rate' }[k]}`, r[k] ?? '', p[k] ?? '', res); r[k] = p[k]; });
    if (p.pAct === 'price') { r.h.push({ f: p.f, t: p.t || '', mrp: p.mrp, cost: p.cost, at, by, why: res }); A.log('SKU price', `${r.c} · from ${p.f}`, '', `MRP ${p.mrp} · cost ${p.cost}${p.t ? ' to ' + p.t : ''}`, res); }
    if (p.pAct === 'fix') { const h = p.same; A.log('SKU price corrected', `${r.c} · from ${p.f}`, `MRP ${h.mrp} · cost ${h.cost}${h.t ? ' to ' + h.t : ''}`, `MRP ${p.mrp} · cost ${p.cost}${p.t ? ' to ' + p.t : ''}`, res); h.void = { at, by, why: res }; r.h.push({ f: p.f, t: p.t || '', mrp: p.mrp, cost: p.cost, at, by, why: res, prev: true }); }
    r.at = at; r.by = by; });
  await saved(`SKU master updated: ${good.length - n('same')} change(s)`);
};

const editSku = async r => {
  const S = SK.cfg(); const isNew = !r; const today = new Date().toISOString().slice(0, 10);
  const v = await U.modal({ title: isNew ? 'Add SKU' : `Edit ${r.c}`, body: `${fld('e_c', 'SKU code / item code *', `<input id="e_c" class="in" ${isNew ? '' : 'readonly'} value="${esc(r ? r.c : '')}">`, isNew ? 'Unique. Use the Tally stock item code where there is one.' : 'The code cannot change; withdraw it and add a new one instead.')}${fld('e_n', 'Name *', `<input id="e_n" class="in" value="${esc(r ? r.n : '')}">`)}${fld('e_cat', 'Product category', `<input id="e_cat" class="in" value="${esc(r ? r.cat || '' : '')}" list="e_catl"><datalist id="e_catl">${[...new Set(Object.values(S.m).map(x => x.cat).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`)}<div class="grid g2">${fld('e_uom', 'Unit of measurement', `<input id="e_uom" class="in" value="${esc(r ? r.uom || '' : 'Nos')}">`)}${fld('e_gst', 'GST rate %', `<input id="e_gst" class="in" inputmode="decimal" value="${esc(r ? r.gst ?? '' : '')}">`)}</div>
    ${isNew ? `<div class="grid g2">${fld('e_mrp', 'MRP per unit (₹) *', '<input id="e_mrp" class="in" inputmode="decimal">')}${fld('e_cost', 'Cost price per unit (₹) *', '<input id="e_cost" class="in" inputmode="decimal">')}</div><div class="grid g2">${fld('e_f', 'Effective from *', `<input id="e_f" type="date" class="in" value="${A.M.months[0].from}">`)}${fld('e_t', 'Effective to', '<input id="e_t" type="date" class="in">', 'Optional')}</div>` : '<p class="hint">To change MRP or cost, use New price: it keeps the old price for earlier months.</p>'}
    ${fld('e_r', 'Reason *', `<input id="e_r" class="in" value="${isNew ? 'New SKU' : ''}">`)}`,
    submit: bx => { const g = id => bx.querySelector('#' + id) ? bx.querySelector('#' + id).value.trim() : ''; const o = { c: g('e_c'), n: g('e_n'), cat: g('e_cat'), uom: g('e_uom'), gst: g('e_gst') === '' ? '' : numv(g('e_gst')), why: g('e_r') };
      if (!o.c) return 'Enter the SKU code.'; if (isNew && Object.values(S.m).some(x => norm(x.c) === norm(o.c))) return `SKU code ${o.c} already exists${Object.values(S.m).find(x => norm(x.c) === norm(o.c)).del ? ' (withdrawn: restore it instead)' : ''}.`; if (!o.n) return 'Enter the name.'; if (o.gst !== '' && !(o.gst >= 0 && o.gst <= 100)) return 'GST rate must be a percentage.';
      if (isNew) { o.mrp = numv(g('e_mrp')); o.cost = numv(g('e_cost')); o.f = g('e_f'); o.t = g('e_t'); if (!(o.mrp >= 0)) return 'Enter the MRP.'; if (!(o.cost >= 0)) return 'Enter the cost price.'; if (!o.f) return 'Enter the effective-from date.'; if (o.t && o.t < o.f) return 'Effective-to is before effective-from.'; }
      if (!o.why) return 'Give a reason.'; return o; } });
  if (!v) return; const at = now(), by = A.who();
  if (isNew) { S.m[v.c] = { c: v.c, n: v.n, cat: v.cat, uom: v.uom, gst: v.gst, h: [{ f: v.f, t: v.t || '', mrp: v.mrp, cost: v.cost, at, by, why: v.why }], at, by }; A.log('SKU added', v.c, '', `${v.n} · MRP ${v.mrp} · cost ${v.cost} from ${v.f}`, v.why); }
  else { let ch = 0; [['n', 'name'], ['cat', 'category'], ['uom', 'unit'], ['gst', 'GST rate']].forEach(([k, l]) => { if (String(r[k] ?? '') !== String(v[k] ?? '')) { A.log('SKU detail', `${r.c} · ${l}`, r[k] ?? '', v[k] ?? '', v.why); r[k] = v[k]; ch++; } }); if (!ch) { U.toast('Nothing changed'); return; } r.at = at; r.by = by; }
  await saved(isNew ? `SKU ${v.c} added` : 'SKU updated');
};
const newPrice = async r => {
  const p = SK.current(r);
  const v = await U.modal({ title: `New price for ${r.c}`, body: `<p class="mlead">${esc(r.n)}. In force now: ${p ? `MRP ${U.inr2(+p.mrp)}, cost ${U.inr2(+p.cost)} from ${U.date(p.f)}` : 'none'}. The new price applies from its date; earlier months keep the old one.</p><div class="grid g2">${fld('p_mrp', 'MRP per unit (₹) *', `<input id="p_mrp" class="in" inputmode="decimal" value="${p ? p.mrp : ''}">`)}${fld('p_cost', 'Cost price per unit (₹) *', `<input id="p_cost" class="in" inputmode="decimal" value="${p ? p.cost : ''}">`)}</div><div class="grid g2">${fld('p_f', 'Effective from *', '<input id="p_f" type="date" class="in">')}${fld('p_t', 'Effective to', '<input id="p_t" type="date" class="in">', 'Optional')}</div>${fld('p_r', 'Reason *', '<input id="p_r" class="in" placeholder="Price revision, new cost from supplier…">')}`,
    submit: bx => { const g = id => bx.querySelector('#' + id).value.trim(); const o = { mrp: numv(g('p_mrp')), cost: numv(g('p_cost')), f: g('p_f'), t: g('p_t'), why: g('p_r') }; if (!(o.mrp >= 0)) return 'Enter the MRP.'; if (!(o.cost >= 0)) return 'Enter the cost price.'; if (!o.f) return 'Enter the effective-from date.'; if (o.t && o.t < o.f) return 'Effective-to is before effective-from.'; if ((r.h || []).some(h => !h.void && h.f === o.f)) return `A price dated ${U.date(o.f)} exists: open History to correct it.`; if (!o.why) return 'Give a reason.'; return o; } });
  if (!v) return; r.h.push({ f: v.f, t: v.t || '', mrp: v.mrp, cost: v.cost, at: now(), by: A.who(), why: v.why }); A.log('SKU price', `${r.c} · from ${v.f}`, p ? `MRP ${p.mrp} · cost ${p.cost}` : '', `MRP ${v.mrp} · cost ${v.cost}${v.t ? ' to ' + v.t : ''}`, v.why);
  await saved('New price saved');
};
const history = r => {
  const ok = can(); const hs = (r.h || []).slice().sort((x, y) => x.f < y.f ? 1 : x.f > y.f ? -1 : (x.at < y.at ? 1 : -1));
  U.drill({ kind: 'html', title: `${r.c} · price history`, crumb: r.c, html: () => `<div class="dnote">${esc(r.n)}${r.cat ? ' · ' + esc(r.cat) : ''}. Each sale is valued at the entry in force on its date. A corrected entry stays listed, struck through, with who corrected it and why.</div><table class="dt"><thead><tr><th class="l">From</th><th class="l">To</th><th>MRP</th><th>Cost</th><th class="l">Entered</th><th class="l">Reason</th>${ok ? '<th></th>' : ''}</tr></thead><tbody>${hs.map((h, i) => `<tr class="${h.void ? 'voidx' : ''}"><td class="l nr">${U.date(h.f)}</td><td class="l nr">${h.t ? U.date(h.t) : 'open'}</td><td>${U.inr2(+h.mrp)}</td><td>${U.inr2(+h.cost)}</td><td class="l nr">${esc(new Date(h.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }))} · ${esc(h.by || '')}</td><td class="l">${esc(h.why || '')}${h.void ? `<br><small class="mut">Corrected ${esc(new Date(h.void.at).toLocaleDateString('en-IN'))} by ${esc(h.void.by)}: ${esc(h.void.why)}</small>` : ''}</td>${ok ? `<td>${h.void ? '' : `<button class="btn sm" data-fix="${r.h.indexOf(h)}">Correct</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>`,
    bind: el => el.querySelectorAll('[data-fix]').forEach(b => b.onclick = async () => { const h = r.h[+b.dataset.fix]; U.closeDrill();
      const v = await U.modal({ title: `Correct the price from ${U.date(h.f)}`, body: `<div class="notice warn">This changes MRP sales and SKU COGS for every sale from ${U.date(h.f)}${h.t ? ' to ' + U.date(h.t) : ''}, including closed months. For a price that changed later, use New price instead.</div><div class="grid g2">${fld('c_mrp', 'MRP per unit (₹)', `<input id="c_mrp" class="in" inputmode="decimal" value="${h.mrp}">`)}${fld('c_cost', 'Cost price per unit (₹)', `<input id="c_cost" class="in" inputmode="decimal" value="${h.cost}">`)}</div><div class="grid g2">${fld('c_f', 'Effective from', `<input id="c_f" type="date" class="in" value="${h.f}">`)}${fld('c_t', 'Effective to', `<input id="c_t" type="date" class="in" value="${h.t || ''}">`)}</div>${fld('c_r', 'Reason *', '<input id="c_r" class="in">')}`,
        submit: bx => { const g = id => bx.querySelector('#' + id).value.trim(); const o = { mrp: numv(g('c_mrp')), cost: numv(g('c_cost')), f: g('c_f'), t: g('c_t'), why: g('c_r') }; if (!(o.mrp >= 0) || !(o.cost >= 0)) return 'Enter MRP and cost.'; if (!o.f) return 'Enter the effective-from date.'; if (o.t && o.t < o.f) return 'Effective-to is before effective-from.'; if (!o.why) return 'Give a reason.'; return o; } });
      if (!v) return; const at = now(), by = A.who(); h.void = { at, by, why: v.why }; r.h.push({ f: v.f, t: v.t || '', mrp: v.mrp, cost: v.cost, at, by, why: v.why, prev: true }); A.log('SKU price corrected', `${r.c} · from ${h.f}`, `MRP ${h.mrp} · cost ${h.cost}${h.t ? ' to ' + h.t : ''}`, `MRP ${v.mrp} · cost ${v.cost} from ${v.f}${v.t ? ' to ' + v.t : ''}`, v.why); await saved('Price corrected'); }) });
};
const withdraw = async (r, out) => {
  let v = await U.modal({ title: `${out ? 'Withdraw' : 'Restore'} ${r.c}?`, ok: out ? 'Withdraw' : 'Restore', danger: out, body: `<p class="mlead">${out ? 'A withdrawn SKU no longer matches new sales lines; lines that used it show as unmatched until mapped to another SKU. Its price history is kept and it can be restored.' : 'The SKU matches sales lines again with its price history.'}</p>${fld('w_r', 'Reason *', '<input id="w_r" class="in">')}`, submit: why('w_r') });
  if (!v) return; v = v.why; r.del = !!out; r.at = now(); r.by = A.who(); A.log(out ? 'SKU withdrawn' : 'SKU restored', r.c, out ? 'Active' : 'Withdrawn', out ? 'Withdrawn' : 'Active', v); await saved(out ? 'SKU withdrawn' : 'SKU restored');
};

/* ---------- SKU-wise sales & COGS ---------- */
const BY = [['sku', 'By SKU'], ['cat', 'By product category'], ['ch', 'By channel'], ['mon', 'By month']];
const sales = el => {
  const M = A.M, { a, b } = st; const s = pg(); const S = SK.cfg();
  const chs = [...new Set(SK.lines(M).all.filter(x => x.m >= a && x.m <= b).map(x => x.ch))].sort();
  if (s.ch && !chs.includes(s.ch)) s.ch = '';
  const R = SK.calc(M, a, b, { ch: s.ch || null }); const pl = E.pl(M, a, b);
  if (!R.n) { el.innerHTML = emptyNote(); return; }
  const bag = { sku: R.sku, cat: R.cat, ch: R.ch_, mon: R.mon }[s.by];
  const nm = k => s.by === 'sku' ? `${k}${S.m[k] ? ' · ' + S.m[k].n : ''}` : s.by === 'mon' ? M.months[+k].long : k;
  const rows = Object.values(bag).sort((x, y) => s.by === 'mon' ? x.k - y.k : y.mrp - x.mrp);
  el.innerHTML = `${R.exc.length ? `<div class="notice warn">${U.num(R.qtyU)} unit(s) in ${R.exc.length} item(s) have no SKU or no price on their date, so they are left out of MRP sales and SKU COGS below. <a href="#/sku/recon">Map them in SKU Reconciliation</a>.</div>` : ''}
  <div class="tiles t6">${U.tile('Units sold', qf(R.qtyM), `net of returns · ${R.pct != null ? R.pct.toFixed(1) + '% matched' : ''}`)}${U.tile('MRP sales (GMV)', U.cmp(R.mrp), 'memo: quantity × MRP, not revenue')}${U.tile('Sales value of these lines', U.cmp(R.amtM), `${R.src.tally ? 'Tally invoice values' : 'uploaded values'}${R.src.tally && R.src.upload ? ' and uploads' : ''}`)}${U.tile('SKU COGS', U.cmp(R.cogs), 'quantity × cost in force on the sale date')}${U.tile('Gross profit on SKU cost', U.cmp(R.gp), R.gpp != null ? `${R.gpp.toFixed(1)}% of the lines’ sales value` : '')}${U.tile('Net revenue (books)', U.cmp(s.ch ? (E.byChannel(M, a, b)[s.ch] || 0) : pl.rev), s.ch ? `${esc(s.ch)} sales ledgers, Tally` : 'Profit & Loss, Tally', { go: '#/pl' })}</div>
  <div class="panel tpanel"><div class="tbar">${U.seg('skby', BY, s.by)}<label class="chk">Channel <select id="skch" class="in sm"><option value="">All</option>${opts(chs.map(c => [c, c]), s.ch)}</select></label><span class="sp"></span><button class="btn sm" id="skx">${I.dl}Excel</button></div>
  <div class="tscroll"><table class="dt"><thead><tr><th class="l">${({ sku: 'SKU', cat: 'Product category', ch: 'Channel', mon: 'Month' })[s.by]}</th><th>Units</th><th>MRP sales</th><th>Sales value</th><th>Discount from MRP</th><th>SKU COGS</th><th>Gross profit</th><th>GP %</th><th>Share of MRP sales</th></tr></thead><tbody>${rows.map(g => `<tr class="go" data-k="${esc(g.k)}"><td class="l nm">${esc(nm(g.k))}</td><td>${qf(g.q)}</td><td>${U.inr(g.mrp)}</td><td>${U.inr(g.amt)}</td><td>${g.mrp ? U.pct((g.mrp - g.amt) / g.mrp * 100) : '–'}</td><td>${U.inr(g.cogs)}</td><td class="${g.amt - g.cogs < 0 ? 'neg' : ''}">${U.inr(g.amt - g.cogs)}</td><td>${g.amt ? U.pct((g.amt - g.cogs) / g.amt * 100) : '–'}</td><td>${R.mrp ? U.pct(g.mrp / R.mrp * 100) : '–'}</td></tr>`).join('')}</tbody><tfoot><tr><td class="l">Total</td><td>${qf(R.qtyM)}</td><td>${U.inr(R.mrp)}</td><td>${U.inr(R.amtM)}</td><td>${R.mrp ? U.pct((R.mrp - R.amtM) / R.mrp * 100) : '–'}</td><td>${U.inr(R.cogs)}</td><td>${U.inr(R.gp)}</td><td>${R.gpp != null ? U.pct(R.gpp) : '–'}</td><td></td></tr></tfoot></table></div><div class="tfoot">Sales value is the invoice value on each item line (excl. GST) as Tally or the upload gives it; it can differ from net revenue, which also carries ledger-level discounts and adjustments. Click a row for its lines.</div></div>`;
  U.bindSeg(el, 'skby', v => { s.by = v; A.route(); });
  $('#skch', el).onchange = e => { s.ch = e.target.value; A.route(); };
  $('#skx', el).onclick = () => U.excel([{ name: 'SKU sales', aoa: [[({ sku: 'SKU', cat: 'Category', ch: 'Channel', mon: 'Month' })[s.by], 'Units', 'MRP sales', 'Sales value', 'SKU COGS', 'Gross profit'], ...rows.map(g => [nm(g.k), g.q, r2(g.mrp), r2(g.amt), r2(g.cogs), r2(g.amt - g.cogs)])] }, { name: 'Lines', aoa: linesAoa(R.lines) }], 'SKU-wise sales and COGS');
  el.querySelectorAll('tr[data-k]').forEach(t => t.onclick = () => { const k = t.dataset.k; const f = { sku: x => x.code === k, cat: x => ((S.m[x.code] || {}).cat || 'Uncategorised') === k, ch: x => x.ch === k, mon: x => String(x.m) === k }[s.by]; U.drill(linesLevel(R.lines.filter(x => !x.why && f(x)), nm(k))); });
};
const emptyNote = () => `<div class="notice">No item-wise sales yet for this period. Quantities come from item lines on Tally sales invoices (when Tally records items) or from <a href="#/sku/uploads">item-wise sales uploads</a>. Until then MRP sales and SKU COGS are not available; nothing is estimated.</div>`;
const linesAoa = ls => [['Date', 'Channel', 'Source', 'Item (as given)', 'SKU', 'Quantity', 'MRP', 'Cost', 'MRP sales', 'COGS', 'Sales value', 'Reference', 'Status'], ...ls.map(x => [x.d, x.ch, x.src === 'tally' ? 'Tally' : 'Upload', x.it, x.code || '', x.q, x.mrp ?? '', x.cost ?? '', x.why ? '' : r2(x.q * x.mrp), x.why ? '' : r2(x.q * x.cost), r2(x.amt), x.ref, x.sup ? 'Superseded by Tally' : x.why === 'nosku' ? 'No SKU' : x.why === 'noprice' ? 'No price on date' : 'Matched'])];
const linesLevel = (ls, title) => ({ kind: 'html', title, crumb: title.length > 30 ? title.slice(0, 28) + '…' : title, stats: `<div class="dstats"><div><span>Lines</span><b>${U.num(ls.length)}</b></div><div><span>Units</span><b>${qf(ls.reduce((t, x) => t + x.q, 0))}</b></div><div><span>MRP sales</span><b>${U.cmp(ls.reduce((t, x) => t + (x.why ? 0 : x.q * x.mrp), 0))}</b></div><div><span>SKU COGS</span><b>${U.cmp(ls.reduce((t, x) => t + (x.why ? 0 : x.q * x.cost), 0))}</b></div></div>`,
  html: () => `<div class="dtools"><span class="hint">Tally lines open their voucher. Uploaded lines show their file.</span><button class="btn sm" data-x2="1">${I.dl}Excel</button></div><table class="dt lines"><thead><tr><th>Date</th><th class="l">Channel</th><th class="l">Source</th><th class="l">Item</th><th>Qty</th><th>MRP</th><th>Cost</th><th>Sales value</th></tr></thead><tbody>${ls.slice().sort((x, y) => x.d < y.d ? -1 : 1).slice(0, 1500).map(x => `<tr${x.v >= 0 ? ` class="go" data-v="${x.v}"` : ''}><td>${U.date(x.d)}</td><td class="l">${esc(x.ch)}</td><td class="l nr">${x.src === 'tally' ? esc(x.ref) : 'Upload · ' + esc(((SK.cfg().ups.find(u => u.id === x.u)) || {}).file || '')}${x.ref && x.src !== 'tally' ? ' · ' + esc(x.ref) : ''}</td><td class="l tx">${esc(x.it)}${x.code && x.code !== x.it ? `<small class="mut">${esc(x.code)}</small>` : ''}</td><td>${qf(x.q)}</td><td>${x.mrp != null ? U.inr2(x.mrp) : '–'}</td><td>${x.cost != null ? U.inr2(x.cost) : '–'}</td><td>${U.inr2(x.amt)}</td></tr>`).join('')}</tbody></table>${ls.length > 1500 ? `<p class="hint">First 1,500 of ${U.num(ls.length)} lines; Excel has all.</p>` : ''}`,
  bind: el => { const x = el.querySelector('[data-x2]'); if (x) x.onclick = () => U.excel([{ name: 'Lines', aoa: linesAoa(ls) }], title); } });
SK.linesLevel = linesLevel;

/* ---------- reconciliation ---------- */
const recon = el => {
  const M = A.M, { a, b } = st; const S = SK.cfg(); const R = SK.calc(M, a, b); const ok = A.can('adjust');
  const M0 = A.sysM(); const booksCogs = E.pl(M0, a, b).cogs; const mb = SK.monthBasis(M);
  const basis = S.basis === 'sku';
  const months = []; for (let k = a; k <= b; k++) months.push(k);
  const chRev = E.byChannel(M, a, b); const allCh = [...new Set(Object.keys(chRev).filter(c => Math.abs(chRev[c]) >= 0.5).concat(Object.keys(R.ch_)))];
  el.innerHTML = `<div class="tiles t6">${U.tile('Total quantity sold', qf(R.qty), `${U.num(R.n)} item lines · net of returns`)}${U.tile('Matched quantity', qf(R.qtyM), 'has a SKU and a price on its date')}${U.tile('Unmatched quantity', qf(R.qtyU), `${R.exc.length} item(s) to map or price`, { tone: R.qtyU ? 'neg' : '' })}${U.tile('SKU mapping complete', R.pct != null ? U.pct(R.pct) : '–', 'of units sold (returns counted by size)')}${U.tile('Total MRP sales', U.cmp(R.mrp), 'memo, not revenue')}${U.tile('SKU COGS vs books COGS', U.cmp(R.cogs - booksCogs), `SKU ${U.cmp(R.cogs)} − books ${U.cmp(booksCogs)}`)}</div>
  <div class="panel"><div class="hd"><h2>COGS basis for the reports</h2></div><div class="bd"><p class="hint" style="margin:0 0 10px">Books COGS is Tally’s: purchases and direct expenses plus the change in stock value. SKU COGS is units sold × cost. Only one is used in the Profit & Loss, Gross Profit, Company MIS and Unit Economics, so COGS is never counted twice.</p>
    ${U.seg('skbs', [['tally', 'Books COGS (Tally stock valuation)'], ['sku', 'SKU master COGS (units × cost)']], S.basis)}
    <p class="hint" style="margin:10px 0 0">${basis ? `SKU COGS is in use for ${mb.filter(x => x.cogs != null).length} of ${M.NM} months. Months not fully covered keep books COGS (reasons below). In SKU months the closing stock is derived (opening + purchases + direct expenses − SKU COGS), so the balance sheet still balances; Tally’s own figures stay unchanged and the checks still compare against them.` : 'Books COGS is in use. SKU COGS is shown here and in SKU-wise Sales for comparison only.'}</p></div></div>
  <div class="panel tpanel"><div class="hd"><h2>By month <span class="mut">· click a month to drill to channels, SKUs and lines</span></h2></div><div class="tscroll"><table class="dt"><thead><tr><th class="l">Month</th><th>Units sold</th><th>Matched</th><th>Unmatched</th><th>Mapped %</th><th>MRP sales</th><th>SKU COGS</th><th>Books COGS</th><th>Difference</th><th class="l">COGS used in reports</th></tr></thead><tbody>${months.map(k => { const r = SK.calc(M, k, k); const bc = E.pl(M0, k, k).cogs; const x = mb[k]; const used = basis && x.cogs != null; return `<tr class="go" data-m="${k}"><td class="l">${esc(M.months[k].long)}</td><td>${r.n ? qf(r.qty) : '–'}</td><td>${r.n ? qf(r.qtyM) : '–'}</td><td class="${r.qtyU ? 'neg' : ''}">${r.n ? qf(r.qtyU) : '–'}</td><td>${r.pct != null ? U.pct(r.pct) : '–'}</td><td>${r.n ? U.inr(r.mrp) : '–'}</td><td>${r.n ? U.inr(r.cogs) : '–'}</td><td>${U.inr(bc)}</td><td>${r.n ? U.inr(r.cogs - bc) : '–'}</td><td class="l nr">${used ? '<b>SKU</b>' : 'Books'}${basis && !used ? `<small class="mut">${esc(x.why)}</small>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
  <div class="panel tpanel"><div class="hd"><h2>By channel <span class="mut">· where the quantities come from</span></h2></div><div class="tscroll"><table class="dt"><thead><tr><th class="l">Channel</th><th>Net sales (books)</th><th class="l">Quantity source</th><th>Units sold</th><th>Mapped %</th><th>MRP sales</th><th>SKU COGS</th><th>Superseded upload lines</th></tr></thead><tbody>${allCh.map(c => { const r = SK.calc(M, a, b, { ch: c }); const src = r.src.tally && r.src.upload ? 'Tally and uploads' : r.src.tally ? 'Tally item lines' : r.src.upload ? 'Uploaded files' : 'None'; return `<tr class="go" data-c="${esc(c)}"><td class="l">${esc(c)}</td><td>${U.inr(chRev[c] || 0)}</td><td class="l${src === 'None' ? ' neg' : ''}">${src}</td><td>${r.n ? qf(r.qty) : '–'}</td><td>${r.pct != null ? U.pct(r.pct) : '–'}</td><td>${r.n ? U.inr(r.mrp) : '–'}</td><td>${r.n ? U.inr(r.cogs) : '–'}</td><td>${r.sup.length ? U.num(r.sup.length) : ''}</td></tr>`; }).join('')}</tbody></table></div><div class="tfoot">Tally first: where Tally has item lines for a channel in a month, uploaded lines for that channel and month are set aside (superseded), so units are never counted twice.</div></div>
  <div class="panel tpanel"><div class="hd"><h2>Exceptions <span class="mut">· items without a SKU or a price on their date</span></h2></div>${R.exc.length ? `<div class="tscroll"><table class="dt"><thead><tr><th class="l">Item as given</th><th class="l">Problem</th><th>Units</th><th>Lines</th><th>Sales value</th><th class="l">Channels</th><th class="l">Dates</th>${can() ? '<th class="l">Fix</th>' : ''}</tr></thead><tbody>${R.exc.map((e, i) => `<tr><td class="l tx"><button class="vlink" data-e="${i}">${esc(e.it)}</button></td><td class="l">${e.why === 'nosku' ? 'No SKU in the master' : 'SKU has no price on these dates'}</td><td>${qf(e.q)}</td><td>${U.num(e.n)}</td><td>${U.inr(e.amt)}</td><td class="l">${esc([...e.ch].join(', '))}</td><td class="l nr">${U.date(e.d0)}${e.d1 !== e.d0 ? ' – ' + U.date(e.d1) : ''}</td>${can() ? `<td class="l nr">${e.why === 'nosku' ? `<select class="in sm skmap" data-it="${esc(e.it)}" aria-label="Map ${esc(e.it)}"><option value="">Map to SKU…</option>${opts(Object.values(S.m).filter(r => !r.del).sort((x, y) => x.c.localeCompare(y.c)).map(r => [r.c, `${r.c} · ${r.n}`]), '')}</select>` : `<a class="btn sm" href="#/sku">Add a price</a>`}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="bd"><p class="hint" style="margin:0">None: every unit sold in this period has a SKU and a price.</p></div>'}</div>`;
  U.bindSeg(el, 'skbs', async v => { if (v === S.basis) return; if (!ok) { U.toast('Your role cannot change the COGS basis'); A.route(); return; }
    let r = await U.modal({ title: 'Change the COGS basis?', ok: 'Change', body: `<p class="mlead">${v === 'sku' ? 'Profit & Loss, Gross Profit, Company MIS, Unit Economics and the dashboard will use SKU COGS for months where every unit is priced and every selling channel has item lines. Other months keep books COGS. Closing stock in those months is derived so the balance sheet balances. Tally’s figures are not changed.' : 'All reports go back to books COGS from Tally.'}</p>${fld('b_r', 'Reason *', '<input id="b_r" class="in">')}`, submit: why('b_r') });
    if (!r) { A.route(); return; } r = r.why; A.log('COGS basis', 'Reports', S.basis === 'sku' ? 'SKU master' : 'Books (Tally)', v === 'sku' ? 'SKU master' : 'Books (Tally)', r); S.basis = v; await saved('COGS basis changed'); });
  el.querySelectorAll('tr[data-m]').forEach(t => t.onclick = () => monthDrill(+t.dataset.m));
  el.querySelectorAll('tr[data-c]').forEach(t => t.onclick = () => { const c = t.dataset.c; const r = SK.calc(M, a, b, { ch: c }); U.drill(skuLevel(r, `${c} · ${A.periodLabel()}`)); });
  el.querySelectorAll('[data-e]').forEach(x => x.onclick = () => { const e = R.exc[+x.dataset.e]; U.drill(linesLevel(R.lines.filter(y => y.it === e.it && y.why === e.why), e.it)); });
  el.querySelectorAll('.skmap').forEach(s => s.onchange = () => mapItem(s.dataset.it, s.value));
};
const skuLevel = (r, title) => { const S = SK.cfg(); const rows = Object.values(r.sku).sort((x, y) => y.mrp - x.mrp).map(g => ({ l: g.k, sub: (S.m[g.k] || {}).n || '', v: g.mrp, n: g.n, q: g.q, cogs: g.cogs, go: () => linesLevel(r.lines.filter(x => x.code === g.k), g.k) }));
  if (r.qtyU) rows.push({ l: 'Unmatched items', sub: 'no SKU or no price', v: 0, n: r.lines.filter(x => x.why).length, q: r.qtyU, cogs: 0, go: () => linesLevel(r.lines.filter(x => x.why), 'Unmatched items') });
  return { kind: 'list', title, crumb: title.split(' · ')[0], word: 'SKUs', col: 'SKU', rows, extra: [{ l: 'Units', f: x => qf(x.q) }, { l: 'SKU COGS', f: x => U.inr(x.cogs) }], note: 'Amount is MRP sales (quantity × MRP).' }; };
const monthDrill = k => { const M = A.M; const r = SK.calc(M, k, k); const rows = Object.values(r.ch_).sort((x, y) => y.mrp - x.mrp).map(g => ({ l: g.k, v: g.mrp, n: g.n, q: g.q, cogs: g.cogs, go: () => skuLevel(SK.calc(M, k, k, { ch: g.k }), `${g.k} · ${M.months[k].label}`) }));
  if (r.qtyU) rows.push({ l: 'Unmatched items', v: 0, n: r.lines.filter(x => x.why).length, q: r.qtyU, cogs: 0, go: () => linesLevel(r.lines.filter(x => x.why), 'Unmatched items') });
  U.drill({ kind: 'list', title: `${M.months[k].long} · by channel`, crumb: M.months[k].label, word: 'Channels', col: 'Channel', rows, extra: [{ l: 'Units', f: x => qf(x.q) }, { l: 'SKU COGS', f: x => U.inr(x.cogs) }], note: 'Amount is MRP sales (quantity × MRP). Click a channel for its SKUs, then a SKU for its sales lines.' }); };
const mapItem = async (it, code, src = 'SKU Reconciliation') => {
  const S = SK.cfg(); const was = S.map[it] || '';
  if (!code) { if (!was) return; let r = await U.modal({ title: `Remove the mapping of ${it}?`, ok: 'Remove', body: fld('m_r', 'Reason *', '<input id="m_r" class="in">'), submit: why('m_r') }); if (!r) { A.route(); return; } r = r.why; delete S.map[it]; A.log('Item → SKU mapping', it, was, '(none)', r); await saved('Mapping removed'); return; }
  S.map[it] = code; A.log('Item → SKU mapping', it, was || '(none)', code, src); await saved(`${it} mapped to ${code}`);
};

/* ---------- item-wise sales uploads ---------- */
const UHX = { d: /date/i, ch: /channel|platform|marketplace/i, it: /sku|item|product|asin|fsn|code/i, q: /qty|quantity|units/i, a: /value|amount|sales|taxable|net/i, ref: /order|invoice|ref|bill/i };
const chanFrom = (raw, M) => { const s = String(raw || '').trim(); if (!s) return null; const known = E.CHANNELS.concat(Object.keys(E.byChannel(M, 0, M.NM - 1))); const ex = known.find(c => norm(c) === norm(s)); if (ex) return ex; const g = E.defaultChannel(s, []); return g !== 'Other' || /^other$/i.test(s) ? g : null; };
const uploads = el => {
  const M = A.M; const S = SK.cfg(); const ok = A.can('adjust'); const L = SK.lines(M);
  const ups = S.ups.slice().reverse();
  el.innerHTML = `${ok ? '' : noRight('uploads')}<div class="notice">Use this for quantities Tally does not hold: item-wise sales from marketplace reports, the Tally Sales Register (item-wise) or your own sheet. Columns: Date, Channel, SKU code or item name, Quantity, and optionally Sales value (excl. GST) and Order / invoice reference. Negative quantities are returns. Where Tally later brings item lines for the same channel and month, the Tally lines are used and these are set aside, not deleted. Original files are not changed; each upload can be withdrawn.</div>
  <div class="panel tpanel"><div class="tbar"><span class="hint">${U.num(S.lines.length)} uploaded lines · ${U.num(L.sup.length)} superseded by Tally</span><span class="sp"></span><button class="btn sm" id="skut">${I.dl}Template</button>${ok ? '<label class="btn sm pri">Upload Excel / CSV<input type="file" id="skuu" accept=".xlsx,.xls,.csv" hidden></label>' : ''}</div>
  <div class="tscroll">${ups.length ? `<table class="dt"><thead><tr><th class="l">Uploaded</th><th class="l">By</th><th class="l">File</th><th>Lines</th><th>Units</th><th class="l">Dates</th><th class="l">Channels</th><th class="l">Status</th>${ok ? '<th></th>' : ''}</tr></thead><tbody>${ups.map(u => `<tr class="${u.void ? 'voidx' : ''}"><td class="l nr">${esc(new Date(u.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }))}</td><td class="l">${esc(u.by)}</td><td class="l tx"><button class="vlink" data-u="${esc(u.id)}">${esc(u.file)}</button></td><td>${U.num(u.n)}</td><td>${qf(u.q)}</td><td class="l nr">${U.date(u.d0)} – ${U.date(u.d1)}</td><td class="l">${esc((u.chs || []).join(', '))}</td><td class="l">${u.void ? `Withdrawn: ${esc(u.void.why)}` : 'In use'}</td>${ok ? `<td>${u.void ? `<button class="btn sm" data-rv="${esc(u.id)}">Reinstate</button>` : `<button class="btn sm" data-wv="${esc(u.id)}">Withdraw</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>` : '<div class="empty"><p>No uploads yet.</p></div>'}</div></div>`;
  $('#skut', el).onclick = () => U.excel([{ name: 'Item-wise sales', aoa: [['Date', 'Channel', 'SKU Code', 'Quantity', 'Sales value excl. GST', 'Order / invoice reference'], ['05-04-2026', 'Amazon', 'SKU-001', 12, 1980, 'INV-1001'], ['06-04-2026', 'Amazon', 'SKU-001', -1, -165, 'CN-14 (return)']] }, { name: 'Channels', aoa: [['Channel names accepted'], ...E.CHANNELS.map(c => [c])] }], 'Item-wise sales template');
  el.querySelectorAll('[data-u]').forEach(x => x.onclick = () => { const u = S.ups.find(y => y.id === x.dataset.u); const ls = SK.lines(M); const mine = ls.all.concat(ls.sup).filter(y => y.u === u.id); U.drill(linesLevel(mine, u.file)); });
  el.querySelectorAll('[data-wv],[data-rv]').forEach(x => x.onclick = async () => { const id = x.dataset.wv || x.dataset.rv; const u = S.ups.find(y => y.id === id); const out = !!x.dataset.wv;
    let r = await U.modal({ title: `${out ? 'Withdraw' : 'Reinstate'} ${u.file}?`, ok: out ? 'Withdraw' : 'Reinstate', danger: out, body: `<p class="mlead">${out ? 'Its lines stop counting in MRP sales, SKU COGS and units. They are kept and the upload can be reinstated.' : 'Its lines count again (except where Tally has item lines for the same channel and month).'}</p>${fld('u_r', 'Reason *', '<input id="u_r" class="in">')}`, submit: why('u_r') });
    if (!r) return; r = r.why; if (out) u.void = { at: now(), by: A.who(), why: r }; else delete u.void; A.log(out ? 'Item sales upload withdrawn' : 'Item sales upload reinstated', u.file, out ? 'In use' : 'Withdrawn', out ? 'Withdrawn' : 'In use', r); await saved(out ? 'Upload withdrawn' : 'Upload reinstated'); });
  if ($('#skuu', el)) $('#skuu', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { importSales(await readRows(f), f.name); } catch (er) { U.toast('Could not read that file: ' + er.message); } };
};
const importSales = async (rows, file) => {
  const M = A.M; const S = SK.cfg();
  let hi = -1; for (let i = 0; i < Math.min(rows.length, 20); i++) { const r = rows[i].map(c => String(c).trim()); if (r.some(c => UHX.d.test(c)) && r.some(c => UHX.q.test(c)) && r.some(c => UHX.it.test(c))) { hi = i; break; } }
  if (hi < 0) { U.toast('Header row not found: need at least Date, SKU / item and Quantity columns. Use the template.'); return; }
  const hdr = rows[hi]; const cx = colsOf(hdr, { d: UHX.d, ch: UHX.ch, q: UHX.q, it: /sku\s*code|item\s*code|^sku$|asin|fsn|item|product|code/i, a: /sales\s*value|taxable|amount|^value$|net\s*sales|invoice\s*value/i, ref: UHX.ref });
  const res = resolver(S); const chs = window.UE && UE.channels ? UE.channels(M, 0, M.NM - 1) : Object.keys(E.byChannel(M, 0, M.NM - 1));
  const parse = defCh => { const errs = [], good = []; rows.slice(hi + 1).forEach((r, i) => { const rn = hi + i + 2; if (r.every(v => String(v).trim() === '')) return; const g = k => cx[k] == null ? '' : r[cx[k]];
      const d = SK.date(g('d')); const ch = cx.ch != null && String(g('ch')).trim() ? chanFrom(g('ch'), M) : defCh; const it = String(g('it')).trim(); const q = numv(g('q')); const a = cx.a != null ? numv(g('a')) : 0; const e = [];
      if (!d) e.push(`date “${g('d')}” not understood`); else if (mIdx(M, d) < 0) e.push(`${U.date(d)} is outside the months loaded`); if (!ch) e.push(cx.ch != null && String(g('ch')).trim() ? `channel “${g('ch')}” not recognised` : 'no channel'); if (!it) e.push('SKU / item missing'); if (q == null || !isFinite(q) || q === 0) e.push('quantity missing or not a number'); if (cx.a != null && a != null && !isFinite(a)) e.push('sales value not a number');
      if (e.length) errs.push({ rn, it, e: e.join('; ') }); else good.push({ d, ch, it, q, a: a || 0, ref: String(g('ref') || '').trim(), rn }); }); return { errs, good }; };
  let defCh = cx.ch == null ? (chs[0] || '') : '';
  const sig = x => [x.d, x.ch, norm(x.it), x.q, r2(x.a), norm(x.ref)].join('|');
  const have = new Map(); const voidU = new Set(S.ups.filter(u => u.void).map(u => u.id)); S.lines.forEach(x => { if (!voidU.has(x.u)) { const k = sig(x); have.set(k, (have.get(k) || 0) + 1); } });
  const body = p => { const seenF = new Map(); let dup = 0; const fresh = []; p.good.forEach(x => { const k = sig(x); const n = (seenF.get(k) || 0) + 1; seenF.set(k, n); if (n <= (have.get(k) || 0)) dup++; else fresh.push(x); });
    const unm = new Set(fresh.filter(x => !res(x.it)).map(x => x.it)); const cov = SK.lines(M).cov; const supN = fresh.filter(x => cov.has(mIdx(M, x.d) + '|' + x.ch)).length;
    p.fresh = fresh; p.dup = dup;
    return `${cx.ch == null ? fld('u_ch', 'Channel for every row (the file has no Channel column) *', `<select id="u_ch" class="in">${opts(E.CHANNELS.map(c => [c, c]), defCh)}</select>`) : ''}<div class="tiles t5">${U.tile('Lines to add', U.num(fresh.length), `${qf(fresh.reduce((t, x) => t + x.q, 0))} units`)}${U.tile('Already uploaded', U.num(dup), 'same date, channel, item, qty, value and reference: skipped')}${U.tile('Rows with errors', U.num(p.errs.length), 'not imported', { tone: p.errs.length ? 'neg' : '' })}${U.tile('Items not in the SKU master', U.num(unm.size), 'imported; map them in SKU Reconciliation', { tone: unm.size ? 'neg' : '' })}${U.tile('Set aside for Tally', U.num(supN), 'Tally has item lines for that channel and month')}</div>
    ${p.errs.length ? `<h3 class="cap">Rows that need fixing</h3><div class="tscroll" style="max-height:180px"><table class="dt flat"><thead><tr><th>Row</th><th class="l">Item</th><th class="l">Problem</th></tr></thead><tbody>${p.errs.slice(0, 300).map(x => `<tr><td>${x.rn}</td><td class="l">${esc(x.it)}</td><td class="l">${esc(x.e)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${fresh.length ? `<h3 class="cap">First rows</h3><div class="tscroll" style="max-height:200px"><table class="dt flat"><thead><tr><th class="l">Date</th><th class="l">Channel</th><th class="l">Item</th><th>Qty</th><th>Value</th><th class="l">SKU match</th></tr></thead><tbody>${fresh.slice(0, 50).map(x => { const r = res(x.it); return `<tr><td class="l">${U.date(x.d)}</td><td class="l">${esc(x.ch)}</td><td class="l">${esc(x.it)}</td><td>${qf(x.q)}</td><td>${U.inr2(x.a)}</td><td class="l">${r ? esc(r.c) : '<span class="neg">not in master</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`; };
  let p = parse(defCh);
  const r = await U.modal({ title: `Import item-wise sales: ${file}`, wide: true, ok: 'Import', body: `<div id="u_body">${body(p)}</div>`,
    bind: bx => { const s = bx.querySelector('#u_ch'); if (s) s.onchange = () => { defCh = s.value; p = parse(defCh); bx.querySelector('#u_body').innerHTML = body(p); const s2 = bx.querySelector('#u_ch'); s2.value = defCh; s2.onchange = s.onchange; }; },
    submit: () => p.fresh.length ? true : 'Nothing new to import.' });
  if (!r) return;
  const id = 'u' + Date.now().toString(36); const ds = p.fresh.map(x => x.d).sort();
  S.ups.push({ id, file, at: now(), by: A.who(), n: p.fresh.length, q: p.fresh.reduce((t, x) => t + x.q, 0), d0: ds[0], d1: ds[ds.length - 1], chs: [...new Set(p.fresh.map(x => x.ch))], dup: p.dup, errs: p.errs.length });
  p.fresh.forEach(x => S.lines.push({ u: id, d: x.d, ch: x.ch, it: x.it, q: x.q, a: x.a, ref: x.ref }));
  A.log('Item sales upload', file, '', `${p.fresh.length} lines · ${qf(p.fresh.reduce((t, x) => t + x.q, 0))} units`, `${p.dup} duplicate and ${p.errs.length} bad row(s) skipped`);
  await saved(`${p.fresh.length} item lines imported`);
};

/* ---------- Tally item mapping ---------- */
const mapping = el => {
  const M = A.M; const S = SK.cfg(); const ok = can(); const s = pg(); const { a, b } = st;
  const L = SK.lines(M); const items = new Map();
  const add = (it, src, q) => { const o = items.get(it) || { it, src: new Set(), q: 0, n: 0 }; o.src.add(src); o.q += q; o.n++; items.set(it, o); };
  (M.ds.items || []).forEach(x => add(x.n, 'Tally stock item', 0));
  L.all.concat(L.sup).forEach(x => { if (x.m >= a && x.m <= b) add(x.it, x.src === 'tally' ? 'Tally invoices' : 'Uploads', x.q); else add(x.it, x.src === 'tally' ? 'Tally invoices' : 'Uploads', 0); });
  const res = resolver(S); const skus = Object.values(S.m).filter(r => !r.del).sort((x, y) => x.c.localeCompare(y.c));
  const rows = [...items.values()].map(o => Object.assign(o, { r: res(o.it) })).sort((x, y) => (x.r ? 1 : 0) - (y.r ? 1 : 0) || Math.abs(y.q) - Math.abs(x.q));
  el.innerHTML = `${ok ? '' : noRight('item mapping')}<div class="notice">An item matches a SKU automatically when its name equals a SKU code or SKU name. Map the rest here. Mapping links names only: Tally vouchers and uploaded files are not changed. Every change is in the audit trail.</div>
  <div class="panel tpanel"><div class="tbar"><label class="sch">${I.search}<input id="mpq" placeholder="Search item" value="${esc(s.mq || '')}"></label><span class="hint">${rows.filter(r => !r.r).length} unmatched of ${rows.length}</span><span class="sp"></span></div>
  <div class="tscroll" id="mpt"></div></div>`;
  const draw = () => { const q = norm(s.mq || ''); const rs = rows.filter(r => !q || norm(r.it).includes(q)); $('#mpt', el).innerHTML = rs.length ? `<table class="dt"><thead><tr><th class="l">Item name (Tally / upload)</th><th class="l">Seen in</th><th>Units this period</th><th class="l">Matches</th><th class="l">SKU</th></tr></thead><tbody>${rs.slice(0, 800).map(r => `<tr><td class="l tx">${esc(r.it)}</td><td class="l">${esc([...r.src].join(', '))}</td><td>${qf(r.q)}</td><td class="l">${r.r ? ({ mapped: 'Mapped', code: 'Same as SKU code', name: 'Same as SKU name' })[r.r.how] : '<span class="neg">No SKU</span>'}</td><td class="l">${ok ? `<select class="in sm mps" data-it="${esc(r.it)}" aria-label="SKU for ${esc(r.it)}"><option value="">${r.r && r.r.how !== 'mapped' ? 'Automatic: ' + esc(r.r.c) : '—'}</option>${opts(skus.map(x => [x.c, `${x.c} · ${x.n}`]), S.map[r.it] || '')}</select>` : esc(r.r ? r.r.c : '')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><p>No items yet: they appear once Tally item lines or uploads exist.</p></div>';
    el.querySelectorAll('.mps').forEach(x => x.onchange = () => mapItem(x.dataset.it, x.value, 'Tally item mapping')); };
  draw(); $('#mpq', el).oninput = e => { s.mq = e.target.value; draw(); };
};

/* =================================================================== hooks into the library, UE and Company MIS */
SK.mrp = (M, a, b, ch) => { const r = SK.calc(M, a, b, { ch }); return r.n ? r : null; };
SK.boot = () => {
  if (!window.LB || !LB.addMetric || SK._booted) return; SK._booted = true;
  const need = 'Needs item-wise sales: item lines on Tally invoices or an item-wise sales upload (Inventory & SKU).';
  const val = f => (Q, a, b) => { const r = SK.calc(A.M, a, b); if (!r.n) return { na: need }; return f(r, a, b); };
  LB.addCat('S', 'SKU, MRP sales and COGS');
  const add = (id, l, u, f, o = {}) => LB.addMetric(Object.assign({ id, c: 'S', l, u, kind: 'flow', go: '#/sku/sales', f: val(f) }, o));
  add('sk_mrp', 'MRP sales / GMV (memo, not revenue)', 'amt', r => ({ v: r.mrp, s: `${qf(r.qtyM)} units × MRP` }), { d: 'Quantity sold × MRP in force on the sale date' });
  add('sk_units', 'Units sold', 'n', r => ({ v: r.qtyM, s: `net of returns · ${r.pct != null ? r.pct.toFixed(1) + '% mapped' : ''}` }));
  add('sk_cogs', 'SKU COGS (units × cost)', 'amt', r => ({ v: r.cogs, s: 'cost in force on the sale date' }), { good: 'down' });
  add('sk_gp', 'Gross profit on SKU cost', 'amt', r => ({ v: r.gp, s: 'item sales value − SKU COGS' }));
  add('sk_gpp', 'Gross margin % on SKU cost', 'pct', r => ({ v: r.gpp, s: 'of item sales value' }));
  add('sk_disc', 'Discount from MRP %', 'pct', r => ({ v: r.mrp ? (r.mrp - r.amtM) / r.mrp * 100 : null, s: 'MRP sales vs item sales value' }), { good: 'down' });
  add('sk_mpu', 'MRP per unit', 'rs', r => ({ v: r.qtyM ? r.mrp / r.qtyM : null }));
  add('sk_rpu', 'Revenue per unit (item sales value)', 'rs', r => ({ v: r.qtyM ? r.amtM / r.qtyM : null }));
  add('sk_cpu', 'COGS per unit', 'rs', r => ({ v: r.qtyM ? r.cogs / r.qtyM : null }), { good: 'down' });
  add('sk_gpu', 'Gross profit per unit', 'rs', r => ({ v: r.qtyM ? r.gp / r.qtyM : null }));
  add('sk_map', 'SKU mapping completion %', 'pct', r => ({ v: r.pct, s: `${qf(r.qtyU)} units unmatched` }), { go: '#/sku/recon' });
  add('sk_cdiff', 'SKU COGS − books COGS', 'amt', (r, a, b) => ({ v: r.cogs - E.pl(A.sysM(), a, b).cogs, s: 'reconciliation difference' }), { go: '#/sku/recon', good: 'down' });
  if (LB.setMetric) { LB.setMetric('sku', (Q, a, b, p) => { const r = SK.calc(A.M, a, b); if (!r.n) return { na: need }; return { v: r.amtM, s: `${Object.keys(r.sku).length} SKUs · ${qf(r.qtyM)} units` }; }); LB.setMetric('asp', (Q, a, b) => { const r = SK.calc(A.M, a, b); if (!r.n || !r.qtyM) return { na: need }; return { v: r.amtM / r.qtyM, s: 'item sales value ÷ units' }; }); }
  const ms = [['mrp', 'MRP sales', 'amt'], ['amt', 'Sales value', 'amt'], ['cogs', 'SKU COGS', 'amt'], ['gp', 'Gross profit', 'amt'], ['q', 'Units', 'n']];
  const dimVals = by => (mm, a, b) => { const r = SK.calc(A.M, a, b); if (!r.n) return { na: need }; const S = SK.cfg(); const bag = by === 'sku' ? r.sku : by === 'cat' ? r.cat : r.ch_; const rows = Object.values(bag).map(g => ({ k: by === 'sku' ? `${g.k}${S.m[g.k] ? ' · ' + S.m[g.k].n : ''}` : g.k, v: mm === 'gp' ? g.amt - g.cogs : g[mm] })); return { rows }; };
  LB.addDim('skud', 'SKU', ms, { vals: dimVals('sku') }); LB.addDim('prod', 'Product category', ms, { vals: dimVals('cat') }); LB.addDim('skch', 'SKU sales by channel', ms, { vals: dimVals('ch') });
};
/* units and MRP sales for Unit Economics: a month counts only when every unit sold is matched and priced and,
   for the business total, every channel that sold has item lines (no partial sets) */
SK.vol = (M, k, ch) => { if (!SK.has(M)) return null; const r = SK.calc(M, k, k, { ch: ch || null }); if (!r.n || r.qtyU) return null;
  if (!ch) { const have = new Set(r.lines.map(x => x.ch)); if (Object.entries(E.byChannel(M, k, k)).some(([c, v]) => Math.abs(v) >= 0.5 && !have.has(c))) return null; }
  return { u: r.qtyM, g: r.mrp }; };
SK._importMaster = importMaster; SK._importSales = importSales; /* used by the upload buttons; exposed for checks */
if (window.LB) SK.boot();
})();
