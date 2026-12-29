/* Tally import: reads TallyPrime Excel exports (Day Book, Trial Balance, List of Ledgers,
   Profit & Loss, Balance Sheet) into one normalised company dataset.
   The dataset has the same shape a live Tally feed will be mapped to:
   groups, ledgers, opening balances, vouchers with ledger lines, period closings.
   Works in the browser (window.T) and in Node (module.exports) for testing. */
(function (root) {
'use strict';
const T = {};
const XL = () => root.XLSX || (typeof require === 'function' ? require(root.__XLSX_PATH || 'xlsx') : null);

/* ---------- minimal xlsx reader that keeps bold / italic / size of column A ---------- */
const dec = u8 => new TextDecoder('utf-8').decode(u8);
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const colNum = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65) break; n = n * 26 + (c - 64); } return n - 1; };
/* old binary .xls: values only. The bold and italic marks of column A are not available, so reports that
   need them (Trial Balance, List of Ledgers) are refused in T.build instead of being misread. */
const readXls = (X, u8) => {
  const wb = X.read(u8, { type: 'array' }); const name = wb.SheetNames[0], ws = wb.Sheets[name]; let rows = [];
  if (ws && ws['!ref']) { const rg = X.utils.decode_range(ws['!ref']); rg.s = { r: 0, c: 0 }; rows = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true, range: rg }); }
  return { rows, st: rows.map(() => ({})), sheet: name, xls: true };
};
T.readXlsx = (buf) => {
  const X = XL(); const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 0xD0 && u8[1] === 0xCF) return readXls(X, u8);
  const cfb = X.CFB.read(u8, { type: 'array' });
  const get = p => { const f = X.CFB.find(cfb, p) || X.CFB.find(cfb, '/' + p); return f ? dec(f.content) : ''; };
  const ssx = get('xl/sharedStrings.xml');
  const ss = (ssx.match(/<si>[\s\S]*?<\/si>/g) || []).map(z => unxml((z.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')));
  const sty = get('xl/styles.xml');
  const fonts = ((sty.split('<fonts')[1] || '').split('</fonts>')[0].match(/<font>[\s\S]*?<\/font>|<font\/>/g) || []).map(f => ({ b: /<b\/>|<b val="(1|true)"/.test(f), i: /<i\/>|<i val="(1|true)"/.test(f), sz: +((f.match(/<sz val="([\d.]+)"/) || [])[1] || 0) }));
  const xfs = ((sty.split('<cellXfs')[1] || '').split('</cellXfs>')[0].match(/<xf [\s\S]*?(\/>|<\/xf>)/g) || []).map(z => { const f = fonts[+((z.match(/fontId="(\d+)"/) || [])[1] || 0)] || {}; return { b: f.b, i: f.i, sz: f.sz, ind: +((z.match(/indent="(\d+)"/) || [])[1] || 0) }; });
  const wbx = get('xl/workbook.xml'); const rels = get('xl/_rels/workbook.xml.rels');
  const first = (wbx.match(/<sheet [^>]*r:id="([^"]+)"/) || [])[1];
  let target = first ? (rels.match(new RegExp(`Id="${first}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${first}"`)) || [])[1] : null;
  target = target ? 'xl/' + target.replace(/^\/?xl\//, '') : 'xl/worksheets/sheet1.xml';
  const sh = get(target);
  const rows = [], st = [];
  const rre = /<row [^>]*?r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g; let m;
  while ((m = rre.exec(sh))) {
    const r = +m[1] - 1, out = []; let a = null;
    const cre = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let c;
    const body = m[2] || '';
    while ((c = cre.exec(body))) {
      const ci = colNum(c[1]), attrs = c[2], inner = c[3] || '';
      const s = +((attrs.match(/ s="(\d+)"/) || [])[1] || 0), t = (attrs.match(/ t="(\w+)"/) || [])[1];
      let v = '';
      const vv = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (t === 's') v = ss[+vv] ?? '';
      else if (t === 'inlineStr') v = unxml((inner.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || '');
      else if (t === 'str' || t === 'e') v = unxml(vv || '');
      else if (t === 'b') v = vv === '1';
      else if (vv != null && vv !== '') v = +vv;
      out[ci] = v; if (ci === 0) a = xfs[s] || {};
    }
    for (let i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = '';
    rows[r] = out; st[r] = a || {};
  }
  for (let i = 0; i < rows.length; i++) { if (!rows[i]) { rows[i] = []; st[i] = {}; } }
  const sheet = unxml((wbx.match(/<sheet [^>]*name="([^"]+)"/) || [])[1] || 'Sheet1');
  return { rows, st, sheet };
};

/* ---------- helpers ---------- */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
/* "30-Nov-26", "1-Apr-26" -> 2026-11-30 */
const tdate = s => { const x = String(s).trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/); if (!x) return null; let y = +x[3]; if (y < 100) y += 2000; return iso(y, MON[x[2].toLowerCase()], +x[1]); };
const serial = n => { const d = new Date(Math.round((n - 25569) * 86400000)); return iso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
const num = v => typeof v === 'number' ? v : (v === '' || v == null ? 0 : (+String(v).replace(/,/g, '') || 0));
const r2 = v => Math.round(v * 100) / 100;
T.tdate = tdate; T.serial = serial;

/* What kind of Tally report is this sheet? Title sits in rows 0-5. */
T.detect = (rows) => {
  const head = rows.slice(0, 6).map(r => String(r[0] || '').trim().toLowerCase());
  const has = re => head.some(h => re.test(h));
  if (has(/^day book$/)) return 'daybook';
  if (has(/^bills receivable$/) || (has(/outstanding/) && has(/receivable/))) return 'billsar';
  if (has(/^bills payable$/) || (has(/outstanding/) && has(/payable/))) return 'billsap';
  if (has(/^trial balance$/)) return 'tb';
  if (has(/^list of (ledgers|accounts)/)) return 'coa';
  if (has(/^profit (&|and) loss/)) return 'pl';
  if (has(/^balance sheet$/)) return 'bs';
  return null;
};

/* Tally's reserved groups: where each sits and what it is */
T.RESERVED = {
  'Capital Account': 'L', 'Reserves & Surplus': 'L', 'Loans (Liability)': 'L', 'Bank OD A/c': 'L', 'Secured Loans': 'L', 'Unsecured Loans': 'L',
  'Current Liabilities': 'L', 'Duties & Taxes': 'L', 'Provisions': 'L', 'Sundry Creditors': 'L', 'Suspense A/c': 'L', 'Branch / Divisions': 'L',
  'Fixed Assets': 'A', 'Investments': 'A', 'Current Assets': 'A', 'Bank Accounts': 'A', 'Cash-in-Hand': 'A', 'Deposits (Asset)': 'A',
  'Loans & Advances (Asset)': 'A', 'Stock-in-Hand': 'A', 'Sundry Debtors': 'A', 'Misc. Expenses (ASSET)': 'A',
  'Sales Accounts': 'I', 'Direct Incomes': 'I', 'Indirect Incomes': 'I', 'Purchase Accounts': 'E', 'Direct Expenses': 'E', 'Indirect Expenses': 'E'
};
T.PRIMARY = ['Capital Account', 'Loans (Liability)', 'Current Liabilities', 'Suspense A/c', 'Branch / Divisions', 'Fixed Assets', 'Investments', 'Current Assets', 'Misc. Expenses (ASSET)', 'Sales Accounts', 'Direct Incomes', 'Indirect Incomes', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses'];

/* ---------- Day Book ---------- */
T.parseDayBook = ({ rows }) => {
  const hdr = rows.findIndex(r => String(r[0]).trim() === 'Date');
  const cols = rows[hdr] || [];
  const ci = name => cols.findIndex(c => String(c).trim().toLowerCase() === name);
  const cP = 1, cT = ci('vch type'), cN = ci('vch no.'), cD = ci('debit amount'), cC = ci('credit amount');
  const missing = [['Date', hdr >= 0], ['Particulars', hdr >= 0], ['Vch Type', cT >= 0], ['Vch No.', cN >= 0], ['Debit Amount', cD >= 0], ['Credit Amount', cC >= 0]].filter(x => !x[1]).map(x => x[0]);
  if (hdr < 0 || missing.length) return { period: [], vouchers: [], bad: 0, failed: [], missing, has: {} };
  const has = { narration: cols.some(c => /narration/i.test(String(c))) || rows.slice(hdr + 1, hdr + 400).some(r => r.some(c => /^narration/i.test(String(c)))), billRefs: cols.some(c => /bill|ref/i.test(String(c))), costCentres: cols.some(c => /cost cent/i.test(String(c))) };
  const period = String((rows.slice(0, hdr).find(r => / to /.test(String(r[0]))) || [''])[0]).split(' to ').map(tdate);
  const V = []; let cur = null, bad = 0; const failed = [];
  for (let i = hdr + 1; i < rows.length; i++) {
    const r = rows[i]; const led = String(r[cP] || '').trim();
    if (!led && r[0] === '') continue;
    if (r[0] !== '' && r[0] != null) {
      const d = typeof r[0] === 'number' ? serial(r[0]) : tdate(r[0]); if (!d) { bad++; cur = null; if (failed.length < 200) failed.push({ row: i + 1, reason: `Date “${r[0]}” not understood`, text: led }); continue; }
      cur = { r: i + 1, d, t: String(r[cT] || '').trim(), n: String(cN >= 0 ? r[cN] || '' : '').trim(), l: [] }; V.push(cur);
    }
    if (!cur || !led) continue;
    const dv = r[cD] ?? '', cv = r[cC] ?? ''; /* a row may end before the credit column */
    if ((dv !== '' && typeof dv !== 'number' && isNaN(+String(dv).replace(/,/g, ''))) || (cv !== '' && typeof cv !== 'number' && isNaN(+String(cv).replace(/,/g, '')))) { if (failed.length < 200) failed.push({ row: i + 1, reason: 'Amount is not a number', text: led }); continue; }
    const a = r2(num(dv) - num(cv));
    if (a) cur.l.push([led, a]);
  }
  return { period, vouchers: V, bad, failed, missing: [], has };
};

/* ---------- Trial Balance (columnar by month) ---------- */
T.parseTB = ({ rows, st }) => {
  const pr = rows.findIndex(r => String(r[0]).trim() === 'Particulars');
  const per = []; (rows[pr] || []).forEach((c, k) => { const m = String(c).match(/(\S+) to (\S+)/); if (m && k > 2) per.push({ k, from: tdate(m[1]), to: tdate(m[2]) }); });
  const items = [];
  for (let i = pr + 3; i < rows.length; i++) {
    const r = rows[i]; const name = String(r[0] || '').trim(); if (!name) continue;
    if (/^grand total$/i.test(name)) break;
    const s = st[i] || {};
    const dr = per.map(p => num(r[p.k])), cr = per.map(p => num(r[p.k + 1]));
    items.push({ name, kind: s.b ? 'P' : s.i ? 'L' : 'G', dr, cr, net: dr.map((d, j) => r2(d - cr[j])) });
  }
  return { periods: per.map(p => ({ from: p.from, to: p.to })), items };
};

/* Rebuild the group tree from the TB: each group row carries the Dr and Cr totals of what sits under it,
   so a group is closed exactly when its children add up to its totals. Works whichever order Tally lists
   a group's own ledgers and its sub-groups. */
T.treeFromTB = (tb) => {
  const groups = {}, ledgers = {}; const special = { openStock: null, plOpen: null };
  const z = v => v.every(x => Math.abs(x) < 0.005);
  const stack = []; // {name, rd, rc, n}
  for (const it of tb.items) {
    if (/^opening stock$/i.test(it.name)) { special.openStock = it.net; }
    if (/^profit & loss a\/c$/i.test(it.name)) { special.plOpen = it.net; continue; }
    if (it.kind === 'P') { stack.length = 0; }
    else { while (stack.length && z(stack[stack.length - 1].rd) && z(stack[stack.length - 1].rc)) stack.pop(); }
    const parent = stack.length ? stack[stack.length - 1] : null;
    if (parent) { parent.rd = parent.rd.map((v, j) => r2(v - it.dr[j])); parent.rc = parent.rc.map((v, j) => r2(v - it.cr[j])); parent.n++; }
    if (/^opening stock$/i.test(it.name)) continue;
    if (it.kind === 'L') ledgers[it.name] = { parent: parent ? parent.name : null, tb: it.net };
    else { groups[it.name] = { parent: parent ? parent.name : null, tb: it.net }; stack.push({ name: it.name, rd: it.dr.slice(), rc: it.cr.slice(), n: 0 }); }
  }
  return { groups, ledgers, special };
};

/* ---------- List of Ledgers (chart of accounts): bold = group, italic = ledger ---------- */
T.parseCOA = ({ rows, st }) => {
  const out = []; let sect = null;
  for (let i = 5; i < rows.length; i++) {
    const name = String(rows[i][0] || '').trim(); if (!name || /^\d+ group\(s\)$/i.test(name)) continue;
    const s = st[i] || {};
    if (s.sz >= 11 && s.b) { sect = name; continue; }
    out.push({ name, g: !!s.b, sect });
  }
  return out;
};

/* ---------- P&L and Balance Sheet (for reconciliation only) ---------- */
T.parseStatement = ({ rows }, kind) => {
  const hr = rows.findIndex((r, i) => i > 3 && r.some(c => /(\S+) to (\S+)|as at /.test(String(c))));
  const per = []; (rows[hr] || []).forEach((c, k) => { const s = String(c); let m = s.match(/(\S+) to (\S+)/); if (m) per.push({ k, to: tdate(m[2]) }); else if ((m = s.match(/as at (\S+)/))) per.push({ k, to: tdate(m[1]) }); });
  const lines = [];
  for (let i = hr + 1; i < rows.length; i++) {
    const name = String(rows[i][0] || '').trim(); if (!name) continue;
    lines.push({ name, v: per.map(p => { const a = rows[i][p.k], b = rows[i][p.k + 1]; return { sub: a === '' || a == null ? null : num(a), tot: b === '' || b == null ? null : num(b) }; }) });
  }
  const pick = re => { const l = lines.find(x => re.test(x.name)); return l ? l.v.map(v => v.tot ?? v.sub) : null; };
  /* Tally prints a loss as a positive "Nett Loss"; one export can hold both lines, each filled for its own months */
  const netProfit = () => { const p = pick(/^nett? profit/i), l = pick(/^nett? loss/i); return !p && !l ? null : per.map((_, j) => p && p[j] != null ? p[j] : l && l[j] != null ? -Math.abs(l[j]) : null); };
  return kind === 'pl'
    ? { periods: per.map(p => p.to), netProfit: netProfit(), lines }
    : { periods: per.map(p => p.to), total: pick(/^total$/i), closingStock: pick(/^closing stock$/i), lines };
};

/* ---------- ledger / group master (columns: Ledger Name + Group Path or Immediate Group / Parent) ----------
   Same shape as the connector's Ledger and Group masters. */
const NATURE = /^(assets|liabilities|income|expenses|expense|incomes)$/i;
T.parseMaster = (buf) => {
  const X = XL(); let wb; try { wb = X.read(buf instanceof Uint8Array ? buf : new Uint8Array(buf), { type: 'array' }); } catch (e) { return null; }
  const groups = {}, ledgers = {}; let ok = false;
  const addPath = (parts) => { parts = parts.map(x => String(x).trim()).filter(Boolean).filter((x, k) => !(k === 0 && NATURE.test(x))); for (let k = 0; k < parts.length; k++) if (!groups[parts[k]]) groups[parts[k]] = { parent: k ? parts[k - 1] : null }; return parts; };
  for (const sn of wb.SheetNames) {
    const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' }); if (!rows.length) continue;
    const hi = rows.slice(0, 5).findIndex(r => r.some(c => /^(ledger name|ledger)$/i.test(String(c).trim())) || r.some(c => /^group$/i.test(String(c).trim())));
    if (hi < 0) continue; const h = rows[hi].map(c => String(c).trim().toLowerCase());
    const cL = h.findIndex(c => c === 'ledger name' || c === 'ledger'), cP = h.findIndex(c => c === 'group path'), cI = h.findIndex(c => c === 'immediate group' || c === 'parent' || c === 'under' || c === 'parent group'), cG = h.findIndex(c => c === 'group');
    for (const r of rows.slice(hi + 1)) {
      if (cL >= 0) { const n = String(r[cL] || '').trim(); if (!n) continue; let parts = cP >= 0 && r[cP] ? addPath(String(r[cP]).split('>')) : []; const par = parts.length ? parts[parts.length - 1] : String(r[cI] || '').trim() || null; ledgers[n] = { parent: par, src: 'master' }; ok = true; }
      else if (cG >= 0) { const g = String(r[cG] || '').trim(); if (!g || NATURE.test(g)) continue; if (cP >= 0 && r[cP]) addPath(String(r[cP]).split('>')); else if (cI >= 0) { const p = String(r[cI] || '').trim(); groups[g] = { parent: p && !NATURE.test(p) && !/^\(/.test(p) ? p : null }; } ok = true; }
    }
  }
  return ok && Object.keys(ledgers).length ? { groups, ledgers } : null;
};

/* Bills Receivable / Bills Payable (Outstandings): Date | Ref. No. | Party's Name | Pending Amount | Due on | Overdue by days */
T.parseBills = ({ rows }) => {
  const h = rows.findIndex(r => r.some(c => /pending/i.test(String(c))) && r.some(c => /ref/i.test(String(c))));
  if (h < 0) return null;
  const H = rows[h].map(c => String(c).trim().toLowerCase()); const col = re => H.findIndex(c => re.test(c));
  const cD = col(/^date/), cR = col(/ref/), cP = col(/party/), cA = col(/pending/), cU = col(/due/), cO = col(/overdue/);
  if (cR < 0 || cA < 0) return null;
  const dt = v => typeof v === 'number' ? serial(v) : tdate(v);
  const period = String((rows.slice(0, h).find(r => / to /.test(String(r[0]))) || [''])[0]).split(' to ').map(tdate);
  const out = []; let party = null;
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r || !r.length) continue; const first = String(r[0] || '').trim();
    if (/^(grand )?total/i.test(first) || /^total/i.test(String(r[cR] || ''))) continue;
    const p = cP >= 0 ? String(r[cP] || '').trim() : ''; if (p) party = p;
    const ref = String(r[cR] || '').trim(); const raw = r[cA]; if (!ref || raw === '' || raw == null) { if (cP < 0 && first && !ref) party = first; continue; }
    let amt = typeof raw === 'number' ? raw : +String(raw).replace(/[^0-9.\-]/g, '') || 0; if (/cr/i.test(String(raw)) || /cr/i.test(String(r[cA + 1] || ''))) amt = -Math.abs(amt);
    out.push({ row: i + 1, party, ref, d: cD >= 0 ? dt(r[cD]) : null, due: cU >= 0 ? dt(r[cU]) : null, amt: r2(amt), od: cO >= 0 ? num(r[cO]) : null });
  }
  return { asAt: period[1] || null, rows: out.filter(x => x.party) };
};

/* MIS grouping sheet: Particulars | General MIS Head | Channelwise MIS Head */
T.parseMisMap = (buf) => {
  const X = XL(); let wb; try { wb = X.read(buf, { type: 'array' }); } catch (e) { return null; }
  for (const sn of wb.SheetNames) {
    const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' }); const h = rows.findIndex(r => r.some(c => /general\s*mis\s*head|mis\s*head/i.test(String(c)))); if (h < 0) continue;
    const H = rows[h].map(c => String(c).trim().toLowerCase()); const cp = Math.max(0, H.findIndex(c => /particular|ledger|group/.test(c))), cg = H.findIndex(c => /general|^mis head/.test(c)), cc = H.findIndex(c => /channel/.test(c));
    const out = rows.slice(h + 1).map((r, i) => ({ row: h + i + 2, p: String(r[cp] || '').trim(), gen: cg >= 0 ? String(r[cg] || '').trim() : '', ch: cc >= 0 ? String(r[cc] || '').trim() : '' })).filter(r => r.p);
    if (out.length) return { sheet: sn, rows: out };
  }
  return null;
};

/* ---------- build a company dataset from a set of files ---------- */
/* files: [{name, buf}] -> { ds, report } */
T.build = (files) => {
  const got = {}; const report = { files: [], warnings: [], errors: [] };
  for (const f of files) {
    let x; try { x = T.readXlsx(f.buf); } catch (e) { report.errors.push(`${f.name}: not a readable Excel file`); continue; }
    const kind = T.detect(x.rows);
    report.files.push({ name: f.name, kind: kind || 'unknown', rows: x.rows.length, sheet: x.sheet, size: f.buf.length || f.buf.byteLength || 0 });
    if (!kind) { const mst = T.parseMaster(f.buf); if (mst) { report.files[report.files.length - 1].kind = 'master'; got.master = { mst, name: f.name, company: '' }; continue; }
      const mm = T.parseMisMap(f.buf); if (mm) { Object.assign(report.files[report.files.length - 1], { kind: 'mismap', sheet: mm.sheet, records: mm.rows.length }); got.mismap = { name: f.name, sheet: mm.sheet, rows: mm.rows }; continue; }
      report.warnings.push(`${f.name}: not recognised as a Tally report. Export Day Book, Trial Balance, List of Ledgers, Profit & Loss or Balance Sheet from TallyPrime.`); continue; }
    if (x.xls && (kind === 'tb' || kind === 'coa')) { report[kind === 'tb' ? 'errors' : 'warnings'].push(`${f.name}: old .xls files do not keep the bold and italic marks that tell groups from ledgers. Save it as .xlsx in Excel, or export it from TallyPrime again as .xlsx.`); if (kind === 'tb') got.tbXls = true; continue; }
    const g = { x, name: f.name, company: String(x.rows[0][0] || '').trim(), fi: report.files.length - 1 };
    if (kind === 'billsar' || kind === 'billsap') { const bl = T.parseBills(x); if (!bl || !bl.rows.length) { report.warnings.push(`${f.name}: bills outstanding report found but no bills could be read (needs Ref. No., Party's Name, Pending Amount and Due on columns).`); continue; } Object.assign(report.files[report.files.length - 1], { records: bl.rows.length }); (got.bills = got.bills || {})[kind === 'billsar' ? 'ar' : 'ap'] = Object.assign(bl, { name: f.name }); continue; }
    if (kind === 'daybook') (got.daybooks = got.daybooks || []).push(g);
    else { if (got[kind]) report.warnings.push(`Two ${kind.toUpperCase()} files given (${got[kind].name}, ${f.name}); using ${f.name}.`); got[kind] = g; }
    if (kind === 'daybook') got.daybook = got.daybook || g;
  }
  if (!got.daybook) report.errors.push('Day Book is required: it holds the vouchers every report is built from.');
  if (!got.tb && !got.tbXls) report.errors.push('Trial Balance (columnar, one column per month, detailed) is required for opening balances and the group tree.');
  if (report.errors.length) return { ds: null, report };
  const names = new Set(Object.values(got).map(g => g.company).filter(Boolean)); if (names.size > 1) report.warnings.push(`Files come from different companies: ${[...names].join(', ')}`);

  /* Day Books: several files (say one per quarter) are merged; a voucher found twice is kept once */
  const db = { vouchers: [], failed: [], has: { narration: false, billRefs: false, costCentres: false }, dup: 0, dupList: [], numClash: [] };
  const prior = new Map(), seenNo = new Map(); /* sig -> how many times earlier files had it */
  for (const g of got.daybooks) {
    const p = T.parseDayBook(g.x); const st = report.files[g.fi];
    if (p.missing.length) { report.errors.push(`${g.name}: the Day Book is missing column(s) ${p.missing.join(', ')}. Export it in detailed form (Alt+F5) with Vch Type, Vch No. and Debit / Credit columns.`); continue; }
    Object.keys(db.has).forEach(k => db.has[k] = db.has[k] || p.has[k]);
    let dup = 0; const here = new Map();
    p.vouchers.forEach(v => {
      v.f = g.fi; const sig = v.t + '|' + v.n + '|' + v.d + '|' + v.l.map(x => x[0] + '=' + x[1]).sort().join(';');
      /* identical vouchers inside one file are real (e.g. two equal payments without numbers); only repeats of an earlier file are dropped */
      const k = (here.get(sig) || 0) + 1; here.set(sig, k); const pr = prior.get(sig);
      if (pr && k <= pr.n) { dup++; if (db.dupList.length < 50) db.dupList.push({ t: v.t, n: v.n, d: v.d, file: g.name, row: v.r, first: pr.at }); return; }
      if (v.n) { const nk = v.t + '|' + v.n; if (seenNo.has(nk) && db.numClash.length < 50) db.numClash.push({ t: v.t, n: v.n, d: v.d, row: v.r, other: seenNo.get(nk) }); else seenNo.set(nk, `${v.d} row ${v.r}`); }
      db.vouchers.push(v);
    });
    here.forEach((n, sig) => { const pr = prior.get(sig); if (!pr || n > pr.n) prior.set(sig, { n, at: g.name }); });
    p.failed.forEach(x => db.failed.push(Object.assign({ file: g.name }, x)));
    Object.assign(st, { records: p.vouchers.length, dup, failed: p.failed.length });
    db.dup += dup;
  }
  if (report.errors.length) return { ds: null, report };
  if (db.dup) report.warnings.push(`${db.dup} voucher(s) appear in more than one Day Book file (same type, number, date and lines). Each is counted once.`);
  if (db.numClash.length) report.warnings.push(`${db.numClash.length}${db.numClash.length >= 50 ? '+' : ''} voucher number(s) are used by two different vouchers of the same type (e.g. ${db.numClash.slice(0, 3).map(x => x.t + ' ' + x.n).join(', ')}). Both are kept; check numbering in Tally.`);
  if (db.failed.length) report.warnings.push(`${db.failed.length} Day Book row(s) could not be read and were left out; see Import status.`);
  report.failed = db.failed; report.dupList = db.dupList; report.numClash = db.numClash;
  const tb = T.parseTB(got.tb.x);
  const tree = T.treeFromTB(tb);
  const coa = got.coa ? T.parseCOA(got.coa.x) : [];
  if (!tb.periods || !tb.periods.length) { report.errors.push(`${got.tb.name}: no month columns found. Export the Trial Balance with one column per month (Alt+C).`); return { ds: null, report }; }
  report.files[got.tb.fi].records = Object.keys(tree.ledgers).length;

  /* months covered by the TB columns (one per month) */
  const months = tb.periods.map(p => ({ key: p.to.slice(0, 7), from: p.from, to: p.to }));
  const mIdx = d => { const k = d.slice(0, 7); return months.findIndex(m => m.key === k); };

  /* groups and ledgers: TB tree first, chart of accounts fills the rest */
  const groups = {}, ledgers = {};
  if (got.master) { Object.entries(got.master.mst.groups).forEach(([n, g]) => groups[n] = { parent: g.parent }); Object.entries(got.master.mst.ledgers).forEach(([n, l]) => ledgers[n] = { parent: l.parent, src: 'master' }); }
  else report.warnings.push('No ledger / group master given: the group tree is rebuilt from the Trial Balance and List of Ledgers. Add a ledger master (Ledger Name + Group Path) for exact grouping.');
  Object.entries(tree.groups).forEach(([n, g]) => { if (!groups[n]) groups[n] = { parent: g.parent }; });
  Object.entries(tree.ledgers).forEach(([n, l]) => { if (!ledgers[n]) ledgers[n] = { parent: l.parent, src: 'tb' }; });
  let lastG = null; const SECT = { assets: 'Current Assets', liabilities: 'Current Liabilities', income: 'Indirect Incomes', expenses: 'Indirect Expenses' };
  coa.forEach(c => {
    if (c.g) { if (!groups[c.name]) groups[c.name] = { parent: T.RESERVED[c.name] && T.PRIMARY.includes(c.name) ? null : (lastG || SECT[(c.sect || '').toLowerCase()] || null), src: 'coa' }; lastG = c.name; }
    else if (!ledgers[c.name]) ledgers[c.name] = { parent: lastG, src: 'coa' };
  });
  /* any ledger used in vouchers but unknown */
  const unknown = new Set();
  db.vouchers.forEach(v => v.l.forEach(([n]) => { if (!ledgers[n]) { ledgers[n] = { parent: null, src: 'none' }; unknown.add(n); } }));
  if (unknown.size) report.warnings.push(`${unknown.size} ledger(s) used in vouchers are not in the Trial Balance or List of Ledgers; map them in Settings › Ledger mapping.`);

  /* opening balance at the first month = TB closing at month 1 minus month-1 movements */
  const mv1 = {}; let outside = 0;
  db.vouchers.forEach(v => { const k = mIdx(v.d); if (k < 0) { outside++; return; } if (k === 0) v.l.forEach(([n, a]) => mv1[n] = (mv1[n] || 0) + a); });
  if (outside) report.warnings.push(`${outside} voucher(s) fall outside the Trial Balance months and are ignored.`);
  const open = {};
  Object.entries(tree.ledgers).forEach(([n, l]) => { const o = r2((l.tb[0] || 0) - (mv1[n] || 0)); if (Math.abs(o) >= 0.005) open[n] = o; });
  Object.keys(mv1).forEach(n => { if (!tree.ledgers[n] && Math.abs(mv1[n]) >= 0.005) { /* not in TB at month 1 but moved: TB omitted it only if it closed at 0 */ open[n] = r2(-mv1[n]); } });

  const tbClose = {}; Object.entries(tree.ledgers).forEach(([n, l]) => tbClose[n] = l.tb);

  /* Groups the TB shows as one collapsed line: their ledgers have no TB row, so their opening balances
     are only known in total. Carry that total on one "not itemised" line under the group. */
  const anc = (g) => { const o = []; const seen = new Set(); while (g && !seen.has(g)) { seen.add(g); o.push(g); g = groups[g] ? groups[g].parent : null; } return o; };
  const NMo = months.length, zero = () => new Array(NMo).fill(0);
  const tbG = {}; Object.entries(tree.groups).forEach(([n, g]) => { if (g.tb) tbG[n] = g.tb; });
  const under = {}; Object.keys(tbG).forEach(g => under[g] = zero());
  const cum = {}; db.vouchers.forEach(v => { const k = mIdx(v.d); if (k < 0) return; v.l.forEach(([n, a]) => { (cum[n] = cum[n] || zero())[k] += a; }); });
  Object.values(cum).forEach(a => { for (let k = 1; k < NMo; k++) a[k] += a[k - 1]; });
  const nearestTB = (g) => anc(g).find(x => tbG[x]);
  /* explained part of each TB group = itemised ledger closings + TB groups beneath it */
  const itemised = new Set(Object.keys(tree.ledgers));
  const unexpl = {}; Object.keys(tbG).forEach(g => unexpl[g] = tbG[g].slice());
  itemised.forEach(n => { const p = ledgers[n] && ledgers[n].parent; anc(p).forEach(g => { if (unexpl[g]) unexpl[g] = unexpl[g].map((v, k) => v - (tree.ledgers[n].tb[k] || 0)); }); });
  if (tree.special.openStock) anc('Current Assets').forEach(g => { if (unexpl[g]) unexpl[g] = unexpl[g].map((v, k) => v - (tree.special.openStock[k] || 0)); });
  /* residual that belongs to a group itself = its unexplained minus that of TB groups directly below it */
  const tgs = Object.keys(tbG); const resid = {};
  tgs.forEach(g => { let r = unexpl[g].slice(); tgs.forEach(h => { if (h !== g && nearestTB(groups[h] ? groups[h].parent : null) === g) r = r.map((v, k) => v - unexpl[h][k]); }); resid[g] = r.map(r2); });
  const plPrim = new Set(['Sales Accounts', 'Direct Incomes', 'Indirect Incomes', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses']);
  const collapsed = [];
  tgs.forEach(g => {
    if (resid[g].every(v => Math.abs(v) < 1)) return;
    const members = Object.keys(ledgers).filter(n => !itemised.has(n) && nearestTB(ledgers[n].parent) === g);
    const isPL = plPrim.has(anc(g).slice(-1)[0]);
    const mvSum = zero(); members.forEach(n => { const c = cum[n]; if (!c) return; for (let k = 0; k < NMo; k++) mvSum[k] += isPL ? (c[k] - (k ? c[k - 1] : 0)) : c[k]; });
    const gap = resid[g].map((v, k) => r2(v - mvSum[k]));
    const steady = isPL ? gap.every(v => Math.abs(v) < 1) : gap.every(v => Math.abs(v - gap[0]) < 1);
    members.forEach(n => { delete open[n]; });
    if (!isPL && Math.abs(gap[0]) >= 1) { const nm = g + ' (opening not itemised in TB)'; ledgers[nm] = { parent: g, src: 'tb-group', synthetic: true }; open[nm] = gap[0]; }
    collapsed.push({ g, members: members.length, opening: isPL ? 0 : gap[0], ok: steady });
  });
  /* profit & loss ledgers never carry an opening balance into a new year */
  Object.keys(open).forEach(n => { const p = ledgers[n] && ledgers[n].parent; if (p && plPrim.has(anc(p).slice(-1)[0])) delete open[n]; });
  if (collapsed.length) report.warnings.push(`${collapsed.length} group(s) appear in the Trial Balance as one line without their ledgers (${collapsed.slice(0, 5).map(c => c.g).join(', ')}${collapsed.length > 5 ? '…' : ''}). Their opening balances are carried in total; export the Trial Balance with all ledgers shown to get them ledger by ledger.`);

  const recon = {};
  if (got.pl) recon.pl = T.parseStatement(got.pl.x, 'pl');
  if (got.bs) recon.bs = T.parseStatement(got.bs.x, 'bs');

  /* closing stock: Tally keeps it outside vouchers; take it from the Balance Sheet export when given */
  let closeStock = null;
  if (recon.bs && recon.bs.closingStock) closeStock = months.map(m => { const k = recon.bs.periods.indexOf(m.to); return k >= 0 ? recon.bs.closingStock[k] : null; });

  const ds = {
    v: 1, company: got.daybook.company || got.tb.company, source: 'Tally Excel export', importedAt: new Date().toISOString(),
    files: report.files, months, groups, ledgers, open, tbClose, tbGroups: tbG, collapsed,
    special: { openStock: tree.special.openStock ? tree.special.openStock[0] : 0, plOpen: tree.special.plOpen ? tree.special.plOpen[0] : 0, closeStock },
    vouchers: db.vouchers.filter(v => mIdx(v.d) >= 0), recon, mismap: got.mismap || null, bills: got.bills || null,
    coverage: { narration: db.has.narration, billRefs: db.has.billRefs, costCentres: db.has.costCentres, master: !!got.master, pl: !!got.pl, bs: !!got.bs, stock: !!closeStock, stockMoves: !!(closeStock && closeStock.some((c, k) => c != null && Math.abs(c - (k ? closeStock[k - 1] : (tree.special.openStock ? tree.special.openStock[0] : 0))) > 1)), collapsed: collapsed.length, dup: db.dup, failed: db.failed.length, daybooks: got.daybooks.length, billsAr: !!(got.bills && got.bills.ar), billsAp: !!(got.bills && got.bills.ap) }
  };
  if (!closeStock) report.warnings.push('Closing stock is not in the vouchers. Add the Balance Sheet export to pick it up; until then closing stock is taken as equal to opening stock.');
  return { ds, report };
};

if (typeof module !== 'undefined' && module.exports) module.exports = T; else root.T = T;
})(typeof window !== 'undefined' ? window : globalThis);
