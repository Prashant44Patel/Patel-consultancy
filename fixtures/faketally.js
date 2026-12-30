/* A stand-in for TallyPrime's XML server, holding the fictitious fixture company. It answers the requests of
   tally-connector/src/live.js in the form the real program does (seen on TallyPrime, Dec 2026), and its books can be edited by a test. */
'use strict';
const http = require('http'); const oracle = require('./oracle.js');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const REV = { 'Sales Accounts': 1, 'Direct Incomes': 1, 'Indirect Incomes': 1, 'Purchase Accounts': 1, 'Direct Expenses': 1, 'Indirect Expenses': 1, 'Plant Expenses': 1, 'Job Incomes': 1 };
const NAME = 'Profit & Loss A/c';

module.exports = async F => {
  const X = oracle(F); const S = { edu: false, open: true, shift: false, asked: {}, altVch: 0, altMst: 50, wrong: {}, refuse: null, types: { Sales: 'Sales', 'Tax Invoice': 'Sales', Memo: 'Memorandum' }, chart: F.chart.map(c => c.slice()) };
  S.v = F.vouchers.map((v, i) => ({ id: i + 1, alt: ++S.altVch, d: v.d, t: v.t, n: v.n, nar: 'Narration ' + (i + 1), l: v.l.map(x => x.slice()) }));
  S.add = v => { const x = { id: Math.max(...S.v.map(z => z.id)) + 1, alt: ++S.altVch, nar: '', ...v }; S.v.push(x); return x; };
  S.edit = (x, p) => Object.assign(x, p, { alt: ++S.altVch }); S.del = x => { S.v = S.v.filter(z => z !== x); S.altVch++; };
  S.rename = (a, b) => { S.chart.forEach(c => { if (c[0] === a) c[0] = b; }); S.v.forEach(v => v.l.forEach(x => { if (x[0] === a) x[0] = b; })); if (a in open) { open[b] = open[a]; delete open[a]; } S.altMst++; };
  const open = { ...F.opening }; const isPL = n => { const c = S.chart.find(z => z[0] === n); return !!c && !!REV[c[1][c[1].length - 1]]; };
  const amt = v => { const t = -v; return t < 0 ? '-' + Math.abs(t).toFixed(2) : t.toFixed(2); }; /* Tally: debit negative */
  const rows = (l, p = 'A') => l.map(a => a.map((x, i) => `<${p}${i}>${esc(x)}</${p}${i}>`).join('')).join('\n');
  const stockAt = d => { let s = F.openStock; F.monthsList.forEach((m, k) => { if (m.to <= d) s = X.stock[k]; }); return s; };
  const live = v => !v.can && !v.opt && !/^Memo$/.test(v.t); const start = F.monthsList[0].from;
  const closing = (from, to) => { const b = {}; S.chart.forEach(([n]) => b[n] = isPL(n) ? 0 : open[n] || 0); let sum = Object.values(open).reduce((s, x) => s + x, 0), pl = -(sum + F.openStock); S.v.filter(v => live(v) && v.d <= to).forEach(v => v.l.forEach(([n, a]) => { if (isPL(n)) { pl += a; if (v.d < from) return; } b[n] = (b[n] || 0) + a; })); b[NAME] = pl - (stockAt(to) - F.openStock); Object.entries(S.wrong).forEach(([n, x]) => b[n] += x); return b; };
  const answer = q => {
    const id = (q.match(/<ID>([^<]*)<\/ID>/) || [])[1], dt = k => { const m = q.match(new RegExp(`<${k} TYPE="Date">(\\d{4})(\\d\\d)(\\d\\d)`)); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; }; let a = dt('SVFROMDATE'), b = dt('SVTODATE'); S.asked[id] = (S.asked[id] || 0) + 1;
    if (S.refuse && S.refuse.test(id)) return '<LINEERROR>Refused for the test</LINEERROR>'; if (S.shift && a) { a = '2025-04-01'; b = '2025-04-02'; }
    if (S.edu && [a, b].some(d => d && !/-(01|02|31)$/.test(d))) { S.swapped = (S.swapped || 0) + 1; a = '2025-04-01'; b = '2025-04-02'; }
    const vs = S.v.filter(v => v.d >= a && v.d <= b);
    switch (id) {
      case 'MISCompanies': return S.open ? rows((S.names || [F.company]).map((n, i) => [n, start, start, 'guid-' + (i + 1), S.altVch, S.altMst, S.edu ? 1 : 0])) : '';
      case 'MISGroups': { const g = new Map([['Stock-in-Hand', 'Current Assets']]); S.chart.forEach(([, p]) => p.forEach((x, i) => g.set(x, p[i + 1] || '\u0004 Primary'))); return rows([...g].map(([n, p]) => [n, p, REV[n] ? 1 : 0, /Expenses|Purchase/.test(n) ? 1 : 0, /^(Sales|Purchase|Direct|Plant)/.test(n) ? 1 : 0])); }
      case 'MISLedgers': return rows([[NAME, '\u0004 Primary'], ...S.chart.map(c => [c[0], c[1][0]])]);
      case 'MISVchTypes': return rows(Object.entries({ ...Object.fromEntries(S.v.map(v => [v.t, v.t])), ...S.types }));
      case 'MISOpenings': return rows([...Object.entries(open), [NAME, -(Object.values(open).reduce((s, x) => s + x, 0) + F.openStock)]].map(([n, v]) => [n, amt(v)]));
      case 'MISClosings': return rows(Object.entries(closing(a, b)).map(([n, v]) => [n, amt(v)]));
      case 'MISBoth': { const d = new Date(Date.parse(a) - 864e5).toISOString().slice(0, 10), o = closing(a, d); return rows(Object.entries(closing(a, b)).map(([n, v]) => [n, amt(isPL(n) ? 0 : o[n] || 0), amt(v)])); }
      case 'MISStock': return rows([['Stock-in-Hand', amt(stockAt(new Date(Date.parse(a) - 864e5).toISOString().slice(0, 10))), amt(stockAt(b)), a, b]]);
      case 'MISIds': return rows(vs.map(v => [v.d, v.id, v.alt]));
      case 'MISVouchers': return vs.map(v => rows([[v.d, v.id, v.alt, v.t, v.n, v.nar, v.can ? 1 : 0, v.opt ? 1 : 0]]) + rows(v.l.map(([n, x]) => [n, amt(x)]), 'B')).join('\n');
      case 'MISParties': if (!S.tax) return rows(S.chart.map(c => [c[0], '', '', '', ''])); if (S.old) return '<LINEERROR>Bad formula</LINEERROR>'; return S.chart.map(c => { const t = S.tax[c[0]] || []; return rows([[c[0], '', t[1] || '', '', t[3] || '']]) + rows(t[0] ? [[t[0], 'Regular']] : [], 'B'); }).join('\n');
      case 'MISPartiesOld': return rows(S.chart.map(c => { const t = (S.tax || {})[c[0]] || []; return [c[0], t[0] || '', t[1] || '', '', t[3] || '']; }));
      case 'MISGst': return rows(vs.map(v => [v.d, v.id, v.ref || '', v.rd || '', v.party || '', v.g || '', v.own || '', '']));
      case 'MISItems': return rows((S.items || []).map(x => [x[0], x[1], x[2], x[3] + ' ' + x[2], amt(x[4])]));
      case 'Bills Receivable': case 'Bills Payable': { const k = id === 'Bills Receivable' ? 'ar' : 'ap'; return X.bills.filter(z => z.kind === k).map(z => `<BILLFIXED><BILLDATE>${z.d.replace(/-/g, '')}</BILLDATE><BILLREF>${esc(z.ref)}</BILLREF><BILLPARTY>${esc(z.party)}</BILLPARTY></BILLFIXED><BILLCL>${amt(k === 'ar' ? z.out : -z.out)}</BILLCL><BILLDUE>${new Date(Date.parse(z.d) + z.days * 864e5).toISOString().slice(0, 10)}</BILLDUE><BILLOVERDUE>${Math.max(0, z.od) || ''}</BILLOVERDUE>`).join(''); }
    }
    return '<LINEERROR>Unknown</LINEERROR>';
  };
  const srv = http.createServer((q, r) => { let s = ''; q.on('data', d => s += d); q.on('end', () => { if (!/<TALLYREQUEST>Export<\/TALLYREQUEST>/.test(s)) S.wrote = true; r.writeHead(200, { 'content-type': 'text/xml' }); r.end(`<ENVELOPE>${answer(s)}</ENVELOPE>`); }); });
  S.listen = (port = 0) => new Promise(ok => srv.listen(port, '127.0.0.1', () => { S.port = srv.address().port; ok(S.port); })); S.close = () => new Promise(ok => { srv.closeAllConnections(); srv.close(() => ok()); }); S.X = X; S.F = F;
  await S.listen(); return S;
};
