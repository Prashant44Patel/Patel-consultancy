/* Live reader for TallyPrime, used by serve.js. Read only: a fixed set of Export requests, nothing is ever sent to be saved.
   Each request asks for exactly the fields needed, so a month of a large company takes seconds, and requests go one at a
   time because Tally answers one at a time (its screen waits meanwhile).
   Amounts leave here debit positive. Checked against TallyPrime on real books, Dec 2026. */
'use strict';
const crypto = require('crypto');
const { Tally, TallyError, isoOf } = require('./tally'); const X = require('./xml');

const ymd = iso => iso.replace(/-/g, '');
const DATE = f => `$$PyrlYYYYMMDDFormat:${f}:"-"`;
const NUM = f => `$$StringFindAndReplace:(if $$IsDebit:${f} then -$$NumValue:${f} else $$NumValue:${f}):"(-)":"-"`; /* Tally's own sign: debit negative */
const YES = f => `if ${f} then 1 else 0`;
const dr = s => { const n = parseFloat(String(s).replace(/,/g, '')); return isNaN(n) || !n ? 0 : Math.round(-n * 100) / 100; };
const digest = list => crypto.createHash('sha1').update(list.map(x => x[0] + ':' + x[1]).sort().join(',')).digest('hex').slice(0, 16);
const EDU = 'TallyPrime is in Educational mode (no active licence). The figures here are complete and are checked against Tally in the same way. Tally itself accepts new vouchers only on the 1st, 2nd and 31st of a month in this mode.';
/* Educational mode takes only the 1st, 2nd and 31st as dates and silently swaps any other for another period. So there every
   period is asked on dates it takes, and cut to the month here: a 30-day month is read up to the 31st of the next one. */
const pad = n => String(n).padStart(2, '0'), taken = d => /-(01|02|31)$/.test(d);
const next1 = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`; };
const end31 = d => { const m = d.slice(0, 7); return [4, 6, 9, 11, 2].includes(+m.slice(5)) ? next1(d).slice(0, 7) + '-31' : m + '-31'; };

/* a main group the company made itself: which standard group it works like, from Tally's own settings for it */
const STD = new Set(['Capital Account', 'Loans (Liability)', 'Current Liabilities', 'Suspense A/c', 'Branch / Divisions', 'Fixed Assets', 'Investments', 'Current Assets', 'Misc. Expenses (ASSET)', 'Sales Accounts', 'Direct Incomes', 'Indirect Incomes', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses']);
const likeOf = ([n, , rev, dp, gp], parent) => parent || STD.has(n) ? undefined : rev === '1' ? (gp === '1' ? 'Direct ' : 'Indirect ') + (dp === '1' ? 'Expenses' : 'Incomes') : dp === '1' ? 'Current Assets' : 'Current Liabilities';

/* one table: a line per object of the collection and, with `sub`, lines under it */
const request = ({ id, type, f, sub, sf = [], company, from, to, fetch, mon }) => {
  const field = (p, l) => l.map((x, i) => `<FIELD NAME="${p}${i}"><SET>${X.esc(x)}</SET><XMLTAG>${p}${i}</XMLTAG></FIELD>`).join('');
  return '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>' + id + '</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>XML (Data Interchange)</SVEXPORTFORMAT>' +
    (company ? `<SVCURRENTCOMPANY>${X.esc(company)}</SVCURRENTCOMPANY>` : '') + (from ? `<SVFROMDATE TYPE="Date">${ymd(from)}</SVFROMDATE><SVTODATE TYPE="Date">${ymd(to)}</SVTODATE>` : '') +
    `</STATICVARIABLES><TDL><TDLMESSAGE><REPORT NAME="${id}"><FORMS>MISF</FORMS></REPORT><FORM NAME="MISF"><PARTS>MISP</PARTS></FORM><PART NAME="MISP"><LINES>MISL</LINES><REPEAT>MISL : MISC</REPEAT><SCROLLED>Vertical</SCROLLED></PART>` +
    `<LINE NAME="MISL"><FIELDS>${f.map((_, i) => 'A' + i).join(',')}</FIELDS>${sub ? '<EXPLODE>MISP2</EXPLODE>' : ''}</LINE>${field('A', f)}` +
    (sub ? `<PART NAME="MISP2"><LINES>MISL2</LINES><REPEAT>MISL2 : ${sub}</REPEAT><SCROLLED>Vertical</SCROLLED></PART><LINE NAME="MISL2"><FIELDS>${sf.map((_, i) => 'B' + i).join(',')}</FIELDS></LINE>${field('B', sf)}` : '') +
    `<COLLECTION NAME="MISC"><TYPE>${type}</TYPE>${fetch ? `<FETCH>${fetch}</FETCH>` : ''}${mon ? '<FILTERS>MISMonth</FILTERS>' : ''}</COLLECTION>${mon ? `<SYSTEM TYPE="Formulae" NAME="MISMonth">$$MonthOfDate:$Date = ${mon}</SYSTEM>` : ''}</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
};
const table = env => { const rows = []; for (const n of env.k) { const p = n.tag[0], i = +n.tag.slice(1); if (p === 'A' && i >= 0) { if (i === 0) rows.push({ a: [], l: [] }); rows[rows.length - 1].a[i] = n.t; } else if (p === 'B' && i >= 0) { const r = rows[rows.length - 1]; if (i === 0) r.l.push([]); r.l[r.l.length - 1][i] = n.t; } } return rows; };

const create = ({ host = 'localhost', port = 9000, timeoutMs = 120000, send = null } = {}) => {
  const t = new Tally({ host, port, timeoutMs, send }); let tail = Promise.resolve(), edu = null;
  const one = fn => { const p = tail.then(fn, fn); tail = p.catch(() => { }); return p; };
  const get = (o, label) => one(async () => table(await t.post(request(o), label)));
  const guard = async () => { if (edu === null) await op.status(); };
  /* vouchers of one month (or of any period on accepted dates) */
  const vouchers = async (o, label) => { const { from, to } = o; if (!edu || (taken(from) && taken(to))) { const r = await get(o, label); inside(r, from, to); return r; }
    if (!from.endsWith('-01') || from.slice(0, 7) !== to.slice(0, 7)) wrong(from, to); const w = end31(to); const r = await get({ ...o, to: w, mon: +to.slice(5, 7) }, label); inside(r, from, w); return r.filter(x => x.a[0] <= to); };
  const stockOf = async (company, from, to) => { const g = await get({ id: 'MISStock', type: 'Group', company, from, to, f: ['$Name', NUM('$OpeningBalance'), NUM('$ClosingBalance'), DATE('##SVFromDate'), DATE('##SVToDate')], fetch: 'Name,OpeningBalance,ClosingBalance' }, 'stock at ' + to); if (!g.length || g[0].a[3] !== from || g[0].a[4] !== to) wrong(from, to); const s = g.find(r => r.a[0] === 'Stock-in-Hand'); return s ? { o: dr(s.a[1]), c: dr(s.a[2]) } : null; };
  const closings = (company, from, to) => get({ id: 'MISClosings', type: 'Ledger', company, from, to, f: ['$Name', NUM('$ClosingBalance')], fetch: 'Name,ClosingBalance' }, 'balances at ' + to);
  const op = {
    status: async () => {
      const rows = await get({ id: 'MISCompanies', type: 'Company', f: ['$Name', DATE('$StartingFrom'), DATE('$BooksFrom'), '$Guid', '$$String:$AltVchId', '$$String:$AltMstId', YES('$$LicenseInfo:IsEducationalMode')], fetch: 'Name,StartingFrom,BooksFrom,Guid,AltVchId,AltMstId' }, 'open companies');
      const n = s => +String(s || '').replace(/[^0-9]/g, '') || 0; const cs = rows.filter(r => r.a[0]).map(r => ({ name: r.a[0], fyFrom: isoOf(r.a[1]), booksFrom: isoOf(r.a[2]), guid: r.a[3], altVch: n(r.a[4]), altMst: n(r.a[5]) }));
      if (rows.length) edu = rows[0].a[6] === '1'; return { ok: true, edu: !!edu, eduText: edu ? EDU : '', companies: cs };
    },
    masters: async ({ company }) => {
      await guard(); const up = p => !p || /primary$/i.test(p.replace(/[^\w ]/g, '').trim()) ? null : p;
      const g = await get({ id: 'MISGroups', type: 'Group', company, f: ['$Name', '$Parent', YES('$IsRevenue'), YES('$IsDeemedPositive'), YES('$AffectsGrossProfit')], fetch: 'Name,Parent,IsRevenue,IsDeemedPositive,AffectsGrossProfit' }, 'groups');
      const l = await get({ id: 'MISLedgers', type: 'Ledger', company, f: ['$Name', '$Parent'], fetch: 'Name,Parent' }, 'ledgers');
      const v = await get({ id: 'MISVchTypes', type: 'VoucherType', company, f: ['$Name', '$Parent'], fetch: 'Name,Parent' }, 'voucher types');
      if (!l.length) throw new TallyError(`Tally gave no ledgers for “${company}”. Is this company open in Tally?`, 'empty');
      return { groups: Object.fromEntries(g.map(r => [r.a[0], { parent: up(r.a[1]), rev: r.a[2] === '1', as: likeOf(r.a, up(r.a[1])) }])), ledgers: Object.fromEntries(l.map(r => [r.a[0], up(r.a[1])])), vtypes: Object.fromEntries(v.map(r => [r.a[0], r.a[1] || null])) };
    },
    /* a short fingerprint of a month: changes when any voucher is added, altered or deleted */
    ids: async ({ company, from, to }) => { await guard(); const r = await vouchers({ id: 'MISIds', type: 'Voucher', company, from, to, f: [DATE('$Date'), '$MasterID', '$AlterID'], fetch: 'Date,MasterID,AlterID' }, 'changes in ' + from.slice(0, 7)); return { n: r.length, dig: digest(r.map(x => [x.a[1], x.a[2]])) }; },
    month: async ({ company, from, to }) => {
      await guard(); const r = await vouchers({ id: 'MISVouchers', type: 'Voucher', company, from, to, f: [DATE('$Date'), '$MasterID', '$AlterID', '$VoucherTypeName', '$VoucherNumber', '$Narration', YES('$IsCancelled'), YES('$IsOptional')], sub: 'AllLedgerEntries', sf: ['$LedgerName', NUM('$Amount')],
        fetch: 'Date,MasterID,AlterID,VoucherTypeName,VoucherNumber,Narration,IsCancelled,IsOptional,AllLedgerEntries.LedgerName,AllLedgerEntries.Amount' }, 'vouchers of ' + from.slice(0, 7));
      return { n: r.length, dig: digest(r.map(x => [x.a[1], x.a[2]])), vouchers: r.map(({ a, l }) => ({ d: a[0], r: +a[1] || 0, t: a[3], n: a[4], nar: a[5], c: a[6] === '1' || undefined, o: a[7] === '1' || undefined, l: l.map(x => [x[0], dr(x[1])]).filter(x => x[0] && x[1]) })) };
    },
    /* GSTIN and PAN of the ledgers. TallyPrime 3 and later keep the GSTIN in a dated list under the ledger; older ones on it */
    parties: async ({ company }) => {
      await guard(); const f = ['$Name', '$PartyGSTIN', '$IncomeTaxNumber', '$GSTRegistrationType', '$LedStateName'], fetch = 'Name,PartyGSTIN,IncomeTaxNumber,GSTRegistrationType,LedStateName'; let r;
      try { r = await get({ id: 'MISParties', type: 'Ledger', company, f, fetch: fetch + ',LedGSTRegDetails.GSTIN,LedGSTRegDetails.GSTRegistrationType', sub: 'LedGSTRegDetails', sf: ['$GSTIN', '$GSTRegistrationType'] }, 'GSTIN and PAN of the parties'); } catch (e) { if (e.kind === 'offline' || e.kind === 'timeout') throw e; r = await get({ id: 'MISPartiesOld', type: 'Ledger', company, f, fetch }, 'GSTIN and PAN of the parties'); }
      const led = {}; r.forEach(({ a, l }) => { const d = l.slice().reverse().find(x => x[0]) || []; const v = [d[0] || a[1] || '', a[2] || '', d[1] || a[3] || '', a[4] || ''].map(s => String(s).trim()); if (v.some(Boolean)) led[a[0]] = v; }); return { led };
    },
    /* of each voucher of a month: the supplier's invoice number and date, the party and both GSTINs */
    gst: async ({ company, from, to }) => { await guard(); const ok = s => /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''; const r = await vouchers({ id: 'MISGst', type: 'Voucher', company, from, to, f: [DATE('$Date'), '$MasterID', '$Reference', DATE('$ReferenceDate'), '$PartyLedgerName', '$PartyGSTIN', '$CMPGSTIN', '$PlaceOfSupply'], fetch: 'Date,MasterID,Reference,ReferenceDate,PartyLedgerName,PartyGSTIN,CMPGSTIN,PlaceOfSupply' }, 'invoice details of ' + from.slice(0, 7));
      const rows = {}; r.forEach(({ a }) => { if (a[2] || a[5]) rows[+a[1] || 0] = [a[2] || '', ok(a[3]), a[4] || '', a[5] || '', a[6] || '', a[7] || '']; }); return { rows }; },
    /* stock items at `to`: name, group, unit, quantity, value */
    items: async ({ company, from, to }) => { await guard(); if (edu && !(taken(from) && taken(to))) throw new TallyError('In Educational mode Tally gives stock only for the 1st, 2nd and 31st. Choose such dates.', 'dates'); const r = await get({ id: 'MISItems', type: 'StockItem', company, from, to, f: ['$Name', '$Parent', '$BaseUnits', '$$String:$ClosingBalance', NUM('$ClosingValue')], fetch: 'Name,Parent,BaseUnits,ClosingBalance,ClosingValue' }, 'stock items'); return { items: r.map(({ a }) => [a[0], a[1] || '', a[2] || '', parseFloat(String(a[3] || '').replace(/,/g, '')) || 0, dr(a[4])]).filter(x => x[0]) }; },
    /* balances at `to`; income and expense ledgers count from `from` */
    close: async ({ company, from, to }) => {
      await guard(); if (edu && !taken(to)) {
        /* balance at 30 June = opening on 1 July. Income and expense ledgers open at zero there, so theirs is the year up to 31 July less July alone; for the others that difference is zero */
        const n = next1(to), w = end31(n); if (new Date(Date.parse(to + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) !== n || !taken(from)) wrong(from, to);
        const all = Object.fromEntries((await closings(company, from, w)).map(r => [r.a[0], dr(r.a[1])])); const m = await get({ id: 'MISBoth', type: 'Ledger', company, from: n, to: w, f: ['$Name', NUM('$OpeningBalance'), NUM('$ClosingBalance')], fetch: 'Name,OpeningBalance,ClosingBalance' }, 'balances at ' + to);
        const s0 = await stockOf(company, from, w), s1 = await stockOf(company, n, w); return { led: Object.fromEntries(m.map(r => [r.a[0], Math.round((dr(r.a[1]) + (all[r.a[0]] || 0) - dr(r.a[2])) * 100) / 100]).filter(x => x[1])), stock: s0 && s1 ? { o: s0.o, c: s1.o } : null };
      }
      const l = await closings(company, from, to), stock = await stockOf(company, from, to);
      return { led: Object.fromEntries(l.map(r => [r.a[0], dr(r.a[1])]).filter(x => x[1])), stock };
    },
    /* ledger balances when the books begin */
    opening: async ({ company, from, to }) => { await guard(); if (edu && !taken(to)) to = end31(to); const l = await get({ id: 'MISOpenings', type: 'Ledger', company, from, to, f: ['$Name', NUM('$OpeningBalance')], fetch: 'Name,OpeningBalance' }, 'opening balances'); return { led: Object.fromEntries(l.map(r => [r.a[0], dr(r.a[1])]).filter(x => x[1])) }; },
    bills: async ({ company, to }) => { await guard(); const out = {}; const at = edu && !taken(to) ? (/-(28|29|30)$/.test(to) && next1(to) === new Date(Date.parse(to + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) ? next1(to) : end31(to)) : to;
      for (const k of ['ar', 'ap']) { const b = await one(() => t.bills(company, k, at)); out[k] = at === to ? b : b.filter(x => !x.d || x.d <= to).map(x => ({ ...x, od: null })); /* days overdue are then counted to the date asked for */ } return out; }
  };
  /* Tally silently swaps a date it does not accept for another period: never let such an answer through */
  const wrong = (from, to) => { throw new TallyError(`Tally answered for a different period than ${from} to ${to}, so nothing was taken.`, 'dates'); };
  const inside = (rows, from, to) => { if (rows.some(r => !r.a[0] || r.a[0] < from || r.a[0] > to)) wrong(from, to); };
  return { op, run: async (name, args) => { if (!Object.hasOwn(op, name)) throw new TallyError('Unknown request', 'bad'); return op[name](args || {}); } };
};

/* POST /api/tally {op, company, from, to, via}: this computer's own page only. via 'cloud': Tally on a cloud server, through cloud.js */
const OKD = s => s == null || /^\d{4}-\d{2}-\d{2}$/.test(s);
/* how many Tally windows run here: tells "Tally is closed" from "this Tally's connection is off" */
const running = () => new Promise(ok => process.platform !== 'win32' ? ok(0) : require('child_process').execFile('tasklist', ['/fi', 'imagename eq tally.exe', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 5000 }, (e, out) => ok(e ? 0 : (String(out).match(/^"tally\.exe"/gim) || []).length)));
const OFF = 'Tally is open, but the connection of this Tally is switched off. In that Tally press F1 (Help) › Settings › Connectivity › Client/Server configuration, set “TallyPrime acts as” to Both and Port to 9000, then close and open Tally again. If several Tally versions are installed, each one has its own setting.';
/* also(): a further name of this computer (address.js), or '' */
const handler = (live, link, count, also) => { const far = link && create({ send: link.post, timeoutMs: 300000 }); return (q, r) => {
  const send = (c, b) => { r.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); r.end(JSON.stringify(b)); };
  const host = String(q.headers.host || ''), org = q.headers.origin;
  const mine = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (also && host && host.replace(/:\d+$/, '') === also());
  if (!mine || (org && org !== 'http://' + host) || q.headers['x-mis'] !== '1' || q.method !== 'POST') { send(403, { error: 'Not allowed' }); return; }
  let s = ''; q.on('data', d => { s += d; if (s.length > 1e4) q.destroy(); }); q.on('end', async () => {
    let b; try { b = JSON.parse(s); } catch (e) { b = null; } if (!b || typeof b !== 'object' || !OKD(b.from) || !OKD(b.to) || (b.company != null && typeof b.company !== 'string')) { send(400, { error: 'Bad request' }); return; }
    const cloud = b.via === 'cloud'; if (cloud && !far) { send(400, { error: 'Bad request' }); return; }
    try { if (cloud && b.op === 'cloud') { send(200, link.info()); return; } send(200, await (cloud ? far : live).run(String(b.op), { company: b.company, from: b.from, to: b.to })); } catch (e) { if (e.kind === 'offline' && !cloud && count && await count()) { send(502, { error: OFF, kind: 'off' }); return; } send(e instanceof TallyError ? 502 : 500, { error: e.message, kind: e.kind || 'error' }); }
  });
}; };
module.exports = { create, handler, digest, EDU, running, OFF };
