/* Tally client: talks to TallyPrime / Tally.ERP 9 over its XML HTTP server (Client/Server
   configuration: "TallyPrime acts as" = Server or Both, default port 9000).
   Read only: every request is an Export. Nothing is ever imported into Tally. */
'use strict';
const X = require('./xml');

const ymd = iso => iso.replace(/-/g, '');               // 2026-04-01 -> 20260401
const isoOf = s => {                                     // Tally dates -> ISO
  s = String(s || '').trim(); let m;
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{2,4})$/))) {
    const mo = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3; if (mo < 0) return null;
    let y = +m[3]; if (y < 100) y += 2000; return `${y}-${String(mo + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
};
/* Tally amounts: "-1234.50"; foreign currency "-$ 100.00 @ ₹ 83.00/$ = -₹ 8300.00" (take the base value after '=') */
const amt = s => {
  s = String(s || '').trim(); if (!s) return 0;
  if (s.includes('=')) s = s.slice(s.lastIndexOf('=') + 1);
  const neg = /-/.test(s.replace(/[eE]-/, '')); const n = parseFloat(s.replace(/[^0-9.]/g, ''));
  return isNaN(n) ? 0 : (neg ? -n : n);
};
const yes = s => /^yes$/i.test(String(s || '').trim());
const nameOf = n => (n.a.NAME || X.txt(n, 'NAME') || '').trim();
const parentOf = n => { const p = X.txt(n, 'PARENT').trim(); return !p || /^primary$/i.test(p) ? null : p; };

class TallyError extends Error { constructor(msg, kind) { super(msg); this.kind = kind; } }

class Tally {
  constructor({ host = 'localhost', port = 9000, timeoutMs = 600000, log = () => {}, raw = null, send = null } = {}) { this.send = send; /* another way to reach Tally: cloud.js */
    this.url = `http://${host}:${port}`; this.timeoutMs = timeoutMs; this.log = log; this.raw = raw; this.bytes = 0;
  }

  async post(xml, label) {
    let res, buf;
    if (this.send) buf = new Uint8Array(await this.send(xml, label, this.timeoutMs)); else {
    try {
      res = await fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'text/xml;charset=utf-8' }, body: xml, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      const c = e.cause && e.cause.code;
      if (c === 'ECONNREFUSED') throw new TallyError(`Tally is not answering at ${this.url}. Open Tally, load the company, and set F1 Help › Settings › Connectivity › Client/Server configuration: TallyPrime acts as = Both, port = ${this.url.split(':').pop()}.`, 'offline');
      if (e.name === 'TimeoutError') throw new TallyError(`Tally took longer than ${Math.round(this.timeoutMs / 1000)} s to answer (${label}). Try a smaller sync range, or raise the timeout in settings.`, 'timeout');
      throw new TallyError(`Could not reach Tally at ${this.url}: ${c || e.message}`, 'offline');
    }
    buf = new Uint8Array(await res.arrayBuffer()); }
    this.bytes += buf.length;
    const s = X.decode(buf);
    if (this.raw) this.raw(label, s);
    const root = X.parse(s);
    const env = X.kid(root, 'ENVELOPE') || root;
    const err = X.all(env, 'LINEERROR').map(n => n.t).filter(Boolean);
    if (err.length) throw new TallyError(`Tally refused the request (${label}): ${err.slice(0, 2).join('; ')}`, 'tally');
    if (!X.kid(root, 'ENVELOPE') && /unknown request|could not/i.test(s.slice(0, 400))) throw new TallyError(`Tally did not understand the request (${label}): ${s.slice(0, 160)}`, 'tally');
    return env;
  }

  static vars(v) {
    return Object.entries(v).filter(([, x]) => x != null && x !== '').map(([k, x]) => {
      const t = /DATE$/.test(k) ? ' TYPE="Date"' : '';
      return `<${k}${t}>${X.esc(x)}</${k}>`;
    }).join('');
  }

  /* custom collection via inline TDL; fields are native methods of the object type */
  collection(id, type, fields, vars = {}, extra = '') {
    return `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>${id}</ID></HEADER>` +
      `<BODY><DESC><STATICVARIABLES>${Tally.vars(Object.assign({ SVEXPORTFORMAT: '$$SysName:XML' }, vars))}</STATICVARIABLES>` +
      `<TDL><TDLMESSAGE><COLLECTION NAME="${id}" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No"><TYPE>${type}</TYPE>` +
      fields.map(f => `<NATIVEMETHOD>${f}</NATIVEMETHOD>`).join('') + extra +
      `</COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
  }
  report(id, vars = {}) {
    return `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>${X.esc(id)}</ID></HEADER>` +
      `<BODY><DESC><STATICVARIABLES>${Tally.vars(Object.assign({ SVEXPORTFORMAT: '$$SysName:XML' }, vars))}</STATICVARIABLES></DESC></BODY></ENVELOPE>`;
  }
  async objects(xml, tag, label) {
    const env = await this.post(xml, label);
    return X.all(env, tag);
  }

  /* ---------- what Tally has open ---------- */
  async companies() {
    const rows = await this.objects(this.collection('CBCompanies', 'Company', ['Name', 'StartingFrom', 'BooksFrom', 'GUID', 'AltVchId', 'AltMstId', 'BasicCompanyFormalName']), 'COMPANY', 'companies');
    return rows.map(n => ({
      name: nameOf(n), fyFrom: isoOf(X.txt(n, 'STARTINGFROM')), booksFrom: isoOf(X.txt(n, 'BOOKSFROM')),
      guid: X.txt(n, 'GUID'), altVch: +X.txt(n, 'ALTVCHID') || 0, altMst: +X.txt(n, 'ALTMSTID') || 0, formal: X.txt(n, 'BASICCOMPANYFORMALNAME')
    })).filter(c => c.name);
  }

  /* ---------- masters ---------- */
  async groups(company) {
    const rows = await this.objects(this.collection('CBGroups', 'Group', ['Name', 'Parent', 'IsRevenue', 'IsDeemedPositive', 'AffectsGrossProfit'], { SVCURRENTCOMPANY: company }), 'GROUP', 'groups');
    const out = {};
    rows.forEach(n => { const k = nameOf(n); if (k) out[k] = { parent: parentOf(n), rev: yes(X.txt(n, 'ISREVENUE')), dp: yes(X.txt(n, 'ISDEEMEDPOSITIVE')), gp: yes(X.txt(n, 'AFFECTSGROSSPROFIT')) }; });
    return out;
  }
  async ledgers(company) {
    const rows = await this.objects(this.collection('CBLedgers', 'Ledger', ['Name', 'Parent', 'OpeningBalance', 'IsBillWiseOn', 'GUID'], { SVCURRENTCOMPANY: company }), 'LEDGER', 'ledgers');
    const out = {};
    rows.forEach(n => { const k = nameOf(n); if (k) out[k] = { parent: parentOf(n), ob: amt(X.txt(n, 'OPENINGBALANCE')), bw: yes(X.txt(n, 'ISBILLWISEON')) }; });
    return out;
  }
  async voucherTypes(company) {
    const rows = await this.objects(this.collection('CBVchTypes', 'VoucherType', ['Name', 'Parent'], { SVCURRENTCOMPANY: company }), 'VOUCHERTYPE', 'voucher types');
    const out = {}; rows.forEach(n => { const k = nameOf(n); if (k) out[k] = parentOf(n); });
    return out;
  }

  /* ---------- balances as on a date (Tally sign: debit negative) ---------- */
  async balances(company, type, from, to) {
    const tag = type.toUpperCase();
    const rows = await this.objects(this.collection('CB' + type + 'Bal', type, ['Name', 'ClosingBalance'], { SVCURRENTCOMPANY: company, SVFROMDATE: ymd(from), SVTODATE: ymd(to) }), tag, `${type.toLowerCase()} balances to ${to}`);
    const out = {}; rows.forEach(n => { const k = nameOf(n); if (k) out[k] = amt(X.txt(n, 'CLOSINGBALANCE')); });
    return out;
  }
  async stockValue(company, from, to) {
    const rows = await this.objects(this.collection('CBStock', 'StockItem', ['Name', 'ClosingValue', 'OpeningValue'], { SVCURRENTCOMPANY: company, SVFROMDATE: ymd(from), SVTODATE: ymd(to) }), 'STOCKITEM', `stock value to ${to}`);
    if (!rows.length) return null;
    let close = 0; rows.forEach(n => { close += amt(X.txt(n, 'CLOSINGVALUE')); });
    return close;
  }

  /* ---------- vouchers: Day Book for a date range, full voucher objects ---------- */
  async dayBook(company, from, to) {
    const env = await this.post(this.report('Day Book', { SVCURRENTCOMPANY: company, SVFROMDATE: ymd(from), SVTODATE: ymd(to), EXPLODEFLAG: 'Yes' }), `day book ${from} to ${to}`);
    return X.all(env, 'VOUCHER').map(Tally.voucher);
  }
  static voucher(n) {
    const lines = [];
    const take = (e) => { const l = X.txt(e, 'LEDGERNAME').trim(); if (!l) return; const a = amt(X.txt(e, 'AMOUNT')); if (a) lines.push([l, -a]); };
    const allStyle = n.k.some(c => c.tag === 'ALLLEDGERENTRIES.LIST' || c.tag === 'ALLINVENTORYENTRIES.LIST');
    const LE = allStyle ? 'ALLLEDGERENTRIES.LIST' : 'LEDGERENTRIES.LIST', IE = allStyle ? 'ALLINVENTORYENTRIES.LIST' : 'INVENTORYENTRIES.LIST';
    X.kids(n, LE).forEach(take);
    X.kids(n, IE).forEach(ie => X.kids(ie, 'ACCOUNTINGALLOCATIONS.LIST').forEach(take));
    return {
      d: isoOf(X.txt(n, 'DATE')), t: (X.txt(n, 'VOUCHERTYPENAME') || n.a.VCHTYPE || '').trim(), n: X.txt(n, 'VOUCHERNUMBER').trim(),
      nar: X.txt(n, 'NARRATION'), party: X.txt(n, 'PARTYLEDGERNAME').trim(), guid: X.txt(n, 'GUID') || n.a.REMOTEID || '', id: +X.txt(n, 'MASTERID') || null,
      cancelled: yes(X.txt(n, 'ISCANCELLED')), optional: yes(X.txt(n, 'ISOPTIONAL')), deleted: yes(X.txt(n, 'ISDELETED')), postDated: yes(X.txt(n, 'ISPOSTDATED')),
      l: lines
    };
  }

  /* ---------- bill-wise outstandings as on a date ----------
     Tally's Bills Receivable / Bills Payable export is flat: BILLFIXED (date, ref, party), BILLCL, BILLDUE, BILLOVERDUE */
  async bills(company, which, asAt) {
    const env = await this.post(this.report(which === 'ar' ? 'Bills Receivable' : 'Bills Payable', { SVCURRENTCOMPANY: company, SVTODATE: ymd(asAt), EXPLODEFLAG: 'Yes' }), `${which === 'ar' ? 'bills receivable' : 'bills payable'} at ${asAt}`);
    const out = []; let cur = null;
    const walk = (node) => {
      for (const c of node.k) {
        if (c.tag === 'BILLFIXED') { cur = { d: isoOf(X.txt(c, 'BILLDATE')), ref: X.txt(c, 'BILLREF').trim(), party: X.txt(c, 'BILLPARTY').trim(), amt: 0, due: null, od: null }; out.push(cur); }
        else if (c.tag === 'BILLCL' && cur) cur.amt = -amt(c.t);
        else if (c.tag === 'BILLDUE' && cur) cur.due = isoOf(c.t);
        else if (c.tag === 'BILLOVERDUE' && cur) cur.od = c.t === '' ? null : (parseInt(c.t, 10) || 0);
        else if (c.k.length) walk(c);
      }
    };
    walk(env);
    return out.filter(b => b.party && b.ref && Math.abs(b.amt) >= 0.005);
  }
}

module.exports = { Tally, TallyError, isoOf, amt, ymd };
