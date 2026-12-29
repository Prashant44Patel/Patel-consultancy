/* Pages, part 2: Company MIS (layer 2), Channel P&L, Company MIS configuration, Cash Flow Statement. */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON, st = A.st;
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const xbtn = (id = 'xl') => `<button class="btn sm" id="${id}">${I.dl}Excel</button>`;
const now = () => new Date().toISOString();

/* ---------- templates and history live in the company's settings ---------- */
A.log = (kind, target, from, to, note) => { const c = A.cfg(); (c.hist = c.hist || []).push({ at: now(), kind, target: String(target ?? ''), from: String(from ?? ''), to: String(to ?? ''), who: A.who ? A.who() : '', note: note ? String(note) : '' }); if (c.hist.length > 5000) c.hist.splice(0, c.hist.length - 5000); };
A.tpls = () => {
  const c = A.cfg();
  if (!c.tpl) {
    const mm = A.M && A.M.ds.mismap; c.tpl = BM.startSet(c.biz); const { list, active } = c.tpl;
    if (mm) { const msg = list.filter(T => T.id === active.pl || T.id === active.bs).map(T => { const r = BM.applyMisMap(A.M, T, mm.rows); return `${T.name}: ${r.groups} groups, ${r.ledgers} ledgers, ${r.chan} channel heads`; }); A.log('MIS grouping applied', mm.name, '', msg.join('; ')); }
    A.saveCfg();
  }
  return c.tpl;
};
A.tplGet = id => A.tpls().list.find(T => T.id === id);
A.tplActive = (kind = 'pl') => { const TS = A.tpls(); return A.tplGet(TS.active[kind]) || TS.list.find(T => (T.kind || 'pl') === kind); };
A.tplSave = (T, msg) => { T.rev = (T.rev || 1) + 1; T.updated = now(); A.saveCfg(); if (msg) U.toast(msg); };

/* ---------- formatting ---------- */
const CLS = { tot: 'tot', strong: 'tot strong', pct: 'pct', x: 'pct xr', n: 'nu', b: 'emb', ind: 'ind' };
const fmtv = (x, v) => v == null ? '–' : x.fmt === 'pct' ? U.pct(v) : x.fmt === 'x' ? (v < 0 ? '–' : v.toFixed(1)) : x.fmt === 'n' ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : U.inr(v);
const TAG = { ext: 'external file', manual: 'entered', stock: 'Tally stock', gst: 'sales vouchers' };

/* ---------- drill from any brand-MIS line ---------- */
P.bmDrill = (T, x, a, b) => {
  const M = A.M; const sub = `${T.name} · ${T.kind === 'bs' ? 'as at ' + U.date(M.months[Math.max(0, b)].to) : A.rangeLabel(a, b)}`;
  const fy = b >= 0 ? A.fyStart(b) : 0;
  const balList = (ids, sign, title, note) => ({ kind: 'list', title, crumb: title, sub, word: 'Ledgers', col: 'Ledger', note,
    rows: ids.map(i => ({ l: M.L[i].n, sub: M.L[i].path.slice(0, 2).join(' › '), v: sign * BM.closeOf(M, i, b), n: M.byL[i].filter(p => M.P.m[p] <= b).length, go: () => A.ledgerLevel(i, fy, Math.max(0, b)) })).filter(r => Math.abs(r.v) >= 0.5).sort((p, q) => Math.abs(q.v) - Math.abs(p.v)) });
  const ruleNote = () => { const A2 = BM.assign(M, T); const ids = BM.ledgersOf(M, T, x.k); const byU = ids.filter(i => A2.how[i] === 'ledger').length; return `Mapped in <a class="lnk" href="#/bmis/config/mapping">Configure MIS</a>: ${ids.length} ledger${ids.length === 1 ? '' : 's'}${byU ? ` (${byU} set by you)` : ''}${x.rules && x.rules.length ? ` · rules: ${x.rules.map(r => esc(BM.ruleText(r))).join('; ')}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}`; };
  switch (x.t) {
    case 'map': {
      if (T.kind === 'bs') return balList(BM.ledgersOf(M, T, x.k), x.sign || 1, x.l, ruleNote());
      let posts = E.postings(M, { ledgers: BM.ledgersOf(M, T, x.k), a, b, bt: x.cnTo ? v => v.bt !== 'cn' : null });
      const src = BM.cnSources(M, T, x.k); if (src.length) posts = posts.concat(E.postings(M, { ledgers: src, a, b, bt: v => v.bt === 'cn' }));
      return A.groupLevel({ title: x.l, sub, posts, by: 'ledger', sign: x.sign || 1, note: ruleNote() + (src.length ? ' · includes credit notes posted to sales ledgers' : '') + (x.cnTo ? ' · credit notes on these ledgers are shown under the returns line' : '') });
    }
    case 'gst': return A.groupLevel({ title: x.l, sub, posts: BM.gstPosts(M, a, b), by: 'ledger', sign: -1, note: 'GST ledgers credited in sales vouchers, less GST reversed in credit notes. Taken from the Day Book; it is a balance-sheet movement, not income.' });
    case 'calc': {
      const ids = BM.refs(x.f).filter(k => k !== 'months'); const r = BM.run(M, T, [[a, b]]); const terms = BM.terms(x.f); const additive = terms.every(t => t[0]);
      const sg = {}; if (additive) terms.forEach(([k, s]) => sg[k] = (sg[k] || 0) + s);
      return { kind: 'html', title: x.l, crumb: x.l, sub, html: () => `<div class="dnote">Formula: <code>${esc(x.f)}</code>${x.note ? ' · ' + esc(x.note) : ''}</div><table class="dt"><thead><tr><th class="l">Line</th>${additive ? '<th>Sign</th>' : ''}<th>Amount</th><th></th></tr></thead><tbody>${ids.map(k => { const y = T.lines.find(z => z.k === k); return y ? `<tr class="go" data-k="${esc(k)}"><td class="nm">${esc(y.l)}<small class="mut">${esc(k)} · ${esc(BM.LINE_TYPES[y.t])}</small></td>${additive ? `<td>${sg[k] > 0 ? '+' : '−'}</td>` : ''}<td>${fmtv(y, r.vals[k][0])}</td><td class="ch">${I.chev}</td></tr>` : ''; }).join('')}</tbody><tfoot><tr><td>${esc(x.l)}</td>${additive ? '<td></td>' : ''}<td>${fmtv(x, r.vals[x.k][0])}</td><td></td></tr></tfoot></table>`,
        bind: el => el.querySelectorAll('tr[data-k]').forEach(t => t.onclick = () => { const y = T.lines.find(z => z.k === t.dataset.k); if (y && y.t !== 'sec') U.drill(P.bmDrill(T, y, a, b), false); }) };
    }
    case 'stock': return { kind: 'html', title: x.l, crumb: x.l, sub, html: () => `<div class="dnote">${x.which === 'open' ? 'Opening' : 'Closing'} stock (${esc((k => k < 0 ? (M.stockMan.open0 != null ? E.STOCK_SRC.man : E.STOCK_SRC.tally) : E.STOCK_SRC[M.stockSrc(k)])(x.which === 'open' ? a - 1 : b))}): <b>${U.inr(x.which === 'open' ? M.stockOpenAt(a) : M.stockCloseAt(b))}</b>. Stock values have no vouchers in the Day Book.${(x.which === 'open' ? (a === 0 ? M.stockMan.open0 != null : M.stockMan.close[a - 1] != null) : M.stockMan.close[b] != null) ? ' <b>This value was entered in Stock updates</b>, not taken from Tally. <a class="lnk" href="#/adjust/stock">See stock values</a>' : ''}${A.M.ds.coverage && !A.M.ds.coverage.stockMoves ? ' <b>Tally carries the same stock value every month</b>, so inventory change is nil; enter monthly closing stock in Adjustments › Stock updates (or post it in Tally) for true COGS.' : ''}</div>` };
    case 'bal': {
      const hs = x.heads || ['cash'];
      if (hs.some(h => h === 'plres' || h === 'closingStock')) return { kind: 'html', title: x.l, crumb: x.l, sub, html: () => `<div class="dnote">${hs.includes('plres') ? 'Profit & Loss account balance: opening balance carried from last year plus profit for the year to date. <a class="lnk" href="#/pl">Open the P&L</a>.' : 'Closing stock as valued in Tally.'}</div>` };
      const ids = M.L.filter(l => hs.includes(l.head)).map(l => l.i);
      if (x.mode === 'burn') { const s = A.groupLevel({ title: x.l, sub, posts: E.postings(M, { ledgers: ids, a, b }), by: 'ledger', sign: -1, note: 'Net outflow from cash and bank ledgers (receipts − payments, reversed). Contra entries between them cancel.' }); return s; }
      return balList(ids, 1, x.l, 'Closing balances of cash and bank ledgers; overdrafts show as negative.');
    }
    case 'ext': { const e = x.ext || {}; const u = e.mult || 1; return { kind: 'html', title: x.l, crumb: x.l, sub, html: () => `<div class="dnote">From the company's data folder, not from Tally: <b>${esc(e.name || 'no file chosen')}</b>${u !== 1 ? ` × ${U.num(u)}` : ''}. ${e.agg === 'last' ? 'A period shows its last month.' : e.agg === 'avg' ? 'A period shows the average of its months.' : 'A period adds its months.'}${x.note ? ' ' + esc(x.note) : ''} <a class="lnk" href="#/company/sources">Change the source</a></div><table class="dt"><thead><tr><th class="l">Month</th><th>Value</th><th class="l">File</th><th class="l">Sheet and cell</th></tr></thead><tbody>${M.months.slice(Math.max(0, a), b + 1).map((mm, i) => { const c = BM.extCell(M, x, Math.max(0, a) + i); return `<tr><td class="l">${esc(mm.long)}</td><td>${c ? fmtv(x, c.v * u) : '<span class="na">not in the folder</span>'}</td><td class="l">${c ? esc(c.f) : ''}${c && c.clash ? '<small class="mut">another file differs: ' + esc(c.clash.join(', ')) + '</small>' : ''}</td><td class="l nr">${c ? esc(c.s + ' · ' + c.c) : ''}</td></tr>`; }).join('')}</tbody></table>` }; }
    case 'manual': { const m = (T.manual && T.manual[x.k]) || {}; return { kind: 'html', title: x.l, crumb: x.l, sub, html: () => `<div class="dnote">${esc(x.note || 'Not recorded in Tally.')} Values are typed in <a class="lnk" href="#/bmis/config/values">Configure › Entered values</a> and shown with an “entered” tag; they never feed the statutory statements.</div><table class="dt"><thead><tr><th class="l">Month</th><th>Value</th></tr></thead><tbody>${M.months.slice(a, b + 1).map(mm => `<tr><td class="l">${esc(mm.long)}</td><td>${m[mm.key] != null && m[mm.key] !== '' ? U.inr(+m[mm.key]) : '<span class="na">not entered</span>'}</td></tr>`).join('')}</tbody></table>` }; }
  }
  return null;
};

/* ledger kids of a map line, one value per range */
const ledKids = (M, T, x, ranges) => {
  const CN = i => { const a = new Float64Array(M.NM); for (const p of M.byL[i]) if (M.V[M.P.v[p]].bt === 'cn') a[M.P.m[p]] += M.P.a[p]; return a; };
  const own = BM.ledgersOf(M, T, x.k), src = T.kind === 'bs' ? [] : BM.cnSources(M, T, x.k);
  const sg = x.sign || 1; const out = [];
  own.forEach(i => { const cn = x.cnTo && T.kind !== 'bs' ? CN(i) : null; const vals = ranges.map(([a, b]) => { let s = BM.amount(M, T, i, a, b); if (cn) for (let k = a; k <= b; k++) s -= cn[k]; return sg * s; });
    if (vals.some(v => Math.abs(v) >= 0.5)) out.push({ id: `k${x.k}${i}`, l: M.L[i].n, vals, i }); });
  src.forEach(i => { const cn = CN(i); const vals = ranges.map(([a, b]) => { let s = 0; for (let k = a; k <= b; k++) s += cn[k]; return sg * s; }); if (vals.some(v => Math.abs(v) >= 0.5)) out.push({ id: `kc${x.k}${i}`, l: M.L[i].n, tag: 'credit notes', vals, i, cnOnly: true }); });
  return out.sort((p, q) => Math.abs(q.vals[q.vals.length - 1]) - Math.abs(p.vals[p.vals.length - 1]));
};

/* rows for one template; cmp = compare layout [this, prev, change, ytd] */
P.bmRows = (M, T, ranges, cmp) => {
  const R = BM.run(M, T, ranges);
  const ncol = cmp ? 4 : ranges.length;
  const fin = (x, vals) => { if (!cmp) return vals; const [c, p, y] = vals; return [c, p, c != null && p != null ? c - p : null, y]; };
  const rng = c => cmp ? [ranges[0], ranges[1], null, ranges[2]][c] : ranges[c];
  const rows = T.lines.filter(x => x.fmt !== 'hide').map(x => {
    if (x.t === 'sec') return { id: 'b' + x.k, l: x.l, cls: 'sect', vals: new Array(ncol).fill(null), fmt: () => '' };
    const r = { id: 'b' + x.k, l: x.l, cls: CLS[x.fmt] || '', vals: fin(x, R.vals[x.k]), fmt: v => fmtv(x, v), tag: TAG[x.t] || '', x };
    r.drill = c => { const g = rng(c); if (g) { const lv = P.bmDrill(T, x, g[0], g[1]); if (lv) U.drill(lv); } };
    if (x.t === 'map') { const ks = ledKids(M, T, x, ranges); r.kids = ks.map(k => ({ id: k.id, l: k.l, tag: k.tag, vals: fin(x, k.vals), drill: c => { const g = rng(c); if (!g) return; if (T.kind === 'bs') U.drill(A.ledgerLevel(k.i, A.fyStart(Math.max(0, g[1])), Math.max(0, g[1]))); else if (k.cnOnly) U.drill(A.groupLevel({ title: k.l + ' · credit notes', sub: A.rangeLabel(g[0], g[1]), posts: E.postings(M, { ledgers: [k.i], a: g[0], b: g[1], bt: v => v.bt === 'cn' }), by: 'customer', sign: x.sign || 1 })); else U.drill(A.ledgerLevel(k.i, g[0], g[1])); } })); r.tag = r.tag || (ks.length ? `${ks.length}` : ''); }
    return r;
  });
  return { rows, R };
};

/* ---------- Company MIS report ---------- */
P.bmis = (el, sub, sub2) => {
  if (sub === 'channels') return P.chanPL(el);
  if (sub === 'config') return P.bmConfig(el, sub2 || 'templates');
  const b = st.b, f0 = A.fyStart(b); const TS = A.tpls();
  const S = P._bm = P._bm || { mode: 'months', id: null };
  const T = (S.id && A.tplGet(S.id)) || A.tplActive('pl'); S.id = T.id; const bs = T.kind === 'bs'; if (bs && A.M.full) A.M = A.M.full; /* balances are the same with or without transfers */ const M = A.M;
  let ranges, cols;
  if (S.mode === 'months') {
    ranges = []; if (bs) ranges.push([f0 - 1, f0 - 1]); for (let k = f0; k <= b; k++) ranges.push([k, k]); if (!bs) ranges.push([f0, b]);
    cols = ranges.map(([x, y], i) => ({ l: bs ? (y < 0 || (y === f0 - 1) ? 'Opening' : 'As at ' + M.months[y].label) : (i === ranges.length - 1 ? `YTD ${M.months[f0].label}–${M.months[b].label}` : M.months[x].label), cls: (!bs && i === ranges.length - 1) || (bs && i === ranges.length - 1) ? 'tc' : '' }));
  } else {
    const pv = b > 0 ? b - 1 : b; ranges = bs ? [[b, b], [pv, pv], [f0 - 1, f0 - 1]] : [[b, b], [pv, pv], [f0, b]];
    cols = [{ l: M.months[b].long, cls: 'tc' }, { l: b > 0 ? M.months[b - 1].long : 'Previous month' }, { l: 'Change', nodrill: true, fmtRow: (r, v) => v == null ? '–' : r.cls.startsWith('pct') ? `${v >= 0 ? '+' : ''}${v.toFixed(1)} pts` : U.inr(v) }, { l: bs ? 'Opening of year' : `YTD ${M.months[f0].label}–${M.months[b].label}` }];
  }
  const { rows, R } = P.bmRows(M, T, ranges, S.mode !== 'months');
  const unm = BM.unmapped(M, T, bs ? b : f0, b); const errs = Object.entries(R.errs);
  const recOk = R.recon.every(z => z.diff == null || Math.abs(z.diff) < 1); const recMax = Math.max(0, ...R.recon.map(z => Math.abs(z.diff || 0)));
  const ytdC = S.mode === 'months' ? ranges.length - 1 : 3; const curC = S.mode === 'months' ? (bs ? ranges.length - 1 : ranges.length - 2) : 0;
  const kpi = (T.kpis || []).map(k => T.lines.find(x => x.k === k)).filter(Boolean).slice(0, 6);
  const rval = (x, c) => { const v = R.vals[x.k][S.mode === 'months' ? c : [0, 1, null, 2][c]]; return v; };
  const ttile = x => { const v = rval(x, curC), y = rval(x, ytdC); const f = v2 => x.fmt === 'pct' ? U.pct(v2) : x.fmt === 'n' ? (v2 == null ? '–' : U.num(v2)) : x.fmt === 'x' ? (v2 == null || v2 < 0 ? '–' : v2.toFixed(1)) : U.cmp(v2);
    const pC = S.mode === 'months' ? curC - 1 : 1; const pv = pC >= 0 && b > 0 ? rval(x, pC) : null; const pL = S.mode === 'months' && bs && pC === 0 ? 'opening' : b > 0 ? M.months[b - 1].label : '';
    const cmpH = window.IN && x.fmt !== 'x' && pv != null && v != null ? (x.fmt === 'pct' ? IN.arrow(v - pv, 'up', 1) + `<span>vs ${esc(pL)}</span>` : IN.vs(v, pv, { lab: pL, showPrev: false })) : '';
    return U.tile(x.l, f(v), `<span>${bs ? `Opening ${f(R.vals[x.k][S.mode === 'months' ? 0 : 2])}` : `YTD ${f(y)}`}</span>${cmpH}`, { tone: v < 0 && x.fmt !== 'x' ? 'bad' : '', v: x.fmt === 'pct' ? (v == null ? null : v / 100) : v, f: x.fmt === 'pct' ? 'pct' : x.fmt === 'x' || x.fmt === 'n' ? 'dec' : 'inr' }); };
  const xi = BM.extIssues(M, T, bs ? b : f0, b), todo = T.lines.filter(x => x.todo), noP = !bs && !T.recon;
  const plist = TS.list.filter(z => z.kind !== 'bs'), blist = TS.list.filter(z => z.kind === 'bs');
  el.innerHTML = `<div class="view">${head(T.name, `${esc(M.company)} · ${bs ? 'month-end balances' : 'monthly with year to date'} to ${esc(M.months[b].long)} · ${esc(T.desc || '')}`, `<div class="ctrls"><select id="tsel" aria-label="MIS template"><optgroup label="Profit & loss MIS">${plist.map(z => `<option value="${esc(z.id)}"${z.id === T.id ? ' selected' : ''}>${esc(z.name)}</option>`).join('')}</optgroup><optgroup label="Balance sheet">${blist.map(z => `<option value="${esc(z.id)}"${z.id === T.id ? ' selected' : ''}>${esc(z.name)}</option>`).join('')}</optgroup></select><a class="btn sm" href="#/bmis/config/lines">${I.gear}Configure</a></div>`)}
   ${xi.length ? `<div class="notice warn keep"><b>External figures to check:</b> ${xi.map(z => esc(z.l) + (z.miss.length ? ' has no figure for ' + esc(z.miss.join(', ')) : '') + (z.clash.length ? ' differs between files (' + esc(z.clash.join('; ')) + ')' : '')).join('. ')}. Totals leave missing months out. <a class="lnk" href="#/company/folder">Open the data folder</a></div>` : ''}${todo.length ? `<div class="notice warn keep"><b>${todo.length} line${todo.length > 1 ? 's need' : ' needs'} a source</b> (${todo.slice(0, 5).map(x => esc(x.l)).join(', ')}${todo.length > 5 ? '…' : ''}). <a class="lnk" href="#/company/sources">Say where the numbers come from</a></div>` : ''}
   <div class="notice ${noP || (bs && !T.recon) ? 'warn' : recOk ? 'good' : bs && recMax < 1000 ? 'warn' : 'bad'}">${noP || (bs && !T.recon) ? 'This format has no profit or difference line to check against the statutory statements. Choose one in Configure if it should tie. ' : bs ? (recOk ? 'Assets equal equity and liabilities in every column. ' : recMax < 1000 ? `Assets and liabilities differ by at most ${U.inr(recMax)}, the amount of the vouchers the Day Book export shows unbalanced (see Settings › Data & sync). ` : 'Assets and liabilities differ in some columns; see the Difference line. ') : (recOk ? `Profit in this MIS equals the statutory P&L${M.ict ? ' without branch transfers' : ''} in every column (YTD profit after tax ${U.cmp(E.pl(M, f0, b).pat)}). ` : `Profit in this MIS differs from the statutory P&L: ${R.recon.map((z, i) => z.diff != null && Math.abs(z.diff) >= 1 ? `${esc(cols[S.mode === 'months' ? i : [0, 1, 3][i]] ? cols[S.mode === 'months' ? i : [0, 1, 3][i]].l : '')} ${U.inr(z.diff)}` : '').filter(Boolean).join(', ')}. ${T.lines.some(x => x.t === 'ext') ? 'It includes figures from outside Tally, which may explain this. ' : ''}`)}This view regroups the same ledgers; the statutory statements are not changed.</div>
   ${unm.length ? `<div class="notice warn"><b>${unm.length} ledger${unm.length > 1 ? 's are' : ' is'} not mapped to any line</b> (${unm.slice(0, 5).map(l => esc(l.n)).join(', ')}${unm.length > 5 ? '…' : ''}), so ${bs ? 'the balance sheet' : 'profit'} will not tie. <a class="lnk" href="#/bmis/config/mapping">Map them</a></div>` : ''}
   ${errs.length ? `<div class="notice bad">Formula problems: ${errs.map(([k, m]) => `${esc(k)}: ${esc(m)}`).join('; ')}. <a class="lnk" href="#/bmis/config/lines">Fix in Configure</a></div>` : ''}
   ${!bs && A.M.ds.coverage && !A.M.ds.coverage.stockMoves ? `<div class="notice warn"><b>Stock is static in Tally</b> (${U.cmp(M.stockOpenAt(0))} every month), so COGS = purchases + direct expenses and gross margin swings with buying. Post monthly closing stock in Tally, or import a monthly Stock Summary, for true margins.</div>` : ''}
   ${!bs && P.thinMonth(M, b) ? `<div class="notice warn"><b>${esc(M.months[b].long)} may not be fully booked:</b> no ${P.thinMonth(M, b)} entries yet, though each of the three months before had them. Figures will move as entries are posted in Tally.</div>` : ''}
   ${kpi.length ? `<div class="tiles t6">${kpi.map(ttile).join('')}</div>` : ''}
   <div class="panel tpanel"><div class="tbar">${U.seg('bmm', [['months', bs ? 'Month-ends' : 'Months + YTD'], ['compare', 'Month vs previous']], S.mode)}<span class="sp"></span><button class="lnk" id="exp">Expand all</button><button class="lnk" id="col">Collapse</button>${xbtn()}</div><div id="bmt"></div>
   <div class="tfoot">Click any amount to see its ledgers, then the ledger's entries, then the Day Book voucher. Lines tagged “entered” are typed in, not from Tally. ${T.kind === 'bs' ? '' : 'Percentages are of net sales.'}</div></div></div>`;
  const open = P._bmOpen || (P._bmOpen = new Set());
  const draw = () => U.stmt($('#bmt'), { cols, rows, open });
  draw();
  $('#tsel').onchange = e => { S.id = e.target.value; A.route(); };
  U.bindSeg(el, 'bmm', v => { S.mode = v; A.route(); });
  $('#exp').onclick = () => { rows.forEach(r => { if (r.kids && r.kids.length) open.add(r.id); }); draw(); };
  $('#col').onclick = () => { open.clear(); draw(); };
  $('#xl').onclick = () => U.excel([{ name: T.name.slice(0, 28), aoa: U.stmtAoa(cols, rows) }], `${T.name} ${M.months[b].label}`);
};

/* ---------- Channel P&L ---------- */
P.chanPL = el => {
  const M = A.M, { a, b } = st; const T = A.tplActive('pl');
  const S = P._cp = P._cp || { v: 'all', cogs: false };
  const base = BM.channels(M, T, a, b);
  const chans = E.CHANNELS.filter(c => base[c]).concat(Object.keys(base).filter(c => !E.CHANNELS.includes(c)));
  if (S.v !== 'all' && !base[S.v]) S.v = 'all';
  const labelOf = (k, i) => (T.chmap && T.chmap[M.L[i].n]) || (k === '_unm' ? 'Not in this MIS' : (T.lines.find(x => x.k === k) || { l: k }).l);
  /* columns: each {rec, a, b, allNet, title, chans} */
  const mk = (rec, x, y, all, title, cs) => ({ rec, a: x, b: y, allNet: Object.values(all).reduce((s, r) => s + r.net, 0), title, cs });
  const sum = (recs) => { const o = { gross: 0, cn: 0, net: 0, gst: 0, tot: 0, cost: {}, costL: {} }; recs.forEach(r => { if (!r) return; ['gross', 'cn', 'net', 'gst', 'tot'].forEach(k => o[k] += r[k]); Object.entries(r.costL).forEach(([k, ls]) => { o.costL[k] = [...new Set([...(o.costL[k] || []), ...ls])]; }); }); return o; };
  let cols;
  if (S.v === 'all') cols = chans.map(c => mk(base[c], a, b, base, c, [c])).concat([mk(sum(Object.values(base)), a, b, base, 'Total', chans)]);
  else { cols = []; for (let k = a; k <= b; k++) { const r = BM.channels(M, T, k, k); cols.push(mk(r[S.v] || sum([]), k, k, r, M.months[k].label, [S.v])); } if (b > a) cols.push(mk(base[S.v], a, b, base, 'Total', [S.v])); }
  const cogsOf = col => { const tot = E.pl(M, col.a, col.b).cogs; return col.allNet ? tot * col.rec.net / col.allNet : 0; };
  /* cost labels → ledgers per column */
  const costRows = new Map();
  cols.forEach((col, ci) => Object.entries(col.rec.costL).forEach(([k, ls]) => ls.forEach(i => { const lab = labelOf(k, i); const e = costRows.get(lab) || { lab, led: new Map() }; if (!e.led.has(i)) e.led.set(i, true); costRows.set(lab, e); })));
  const ledVal = (i, col) => E.sumL(M, i, col.a, col.b);
  const chanLedgers = cs => M.L.filter(l => cs.includes(l.chan) && ['sales', 'disc', 'ret'].includes(l.head)).map(l => l.i);
  const inCh = (i, cs) => cs.includes(BM.chanOf(M, M.L[i]));
  const crow = [...costRows.values()].map(e => { const ls = [...e.led.keys()]; const vals = cols.map(col => ls.filter(i => inCh(i, col.cs)).reduce((s, i) => s + ledVal(i, col), 0));
    return { id: 'cc' + e.lab, l: e.lab, vals, drill: c => U.drill(A.groupLevel({ title: e.lab, sub: `${cols[c].title} · ${A.rangeLabel(cols[c].a, cols[c].b)}`, posts: E.postings(M, { ledgers: ls.filter(i => inCh(i, cols[c].cs)), a: cols[c].a, b: cols[c].b }), by: 'ledger' })),
      kids: ls.map(i => ({ id: 'cl' + i, l: M.L[i].n, vals: cols.map(col => inCh(i, col.cs) ? ledVal(i, col) : 0), drill: c => U.drill(A.ledgerLevel(i, cols[c].a, cols[c].b)) })).filter(k => k.vals.some(v => Math.abs(v) >= 0.5)) }; }).filter(r => r.vals.some(v => Math.abs(v) >= 0.5)).sort((p, q) => q.vals[q.vals.length - 1] - p.vals[p.vals.length - 1]);
  const V = f => cols.map(f);
  const net = V(c => c.rec.net), costs = V(c => c.rec.tot), cogs = V(c => S.cogs ? cogsOf(c) : null);
  const contrib = net.map((n, i) => n - costs[i] - (S.cogs ? cogs[i] : 0));
  const rows = [
    { id: 'g', l: 'Gross sales (excl. GST)', vals: V(c => c.rec.gross), drill: c => U.drill(P.salesDrill('gross', cols[c].a, cols[c].b, chanLedgers(cols[c].cs))) },
    { id: 'cn', l: 'Less: credit notes / returns', vals: V(c => c.rec.cn), drill: c => U.drill(P.salesDrill('cn', cols[c].a, cols[c].b, chanLedgers(cols[c].cs))) },
    { id: 'n', l: 'Net sales', cls: 'tot', vals: net, drill: c => { const cs = cols[c].cs; if (cs.length === 1) P.channelDrill(cs[0], cols[c].a, cols[c].b); } },
    { id: 'gst', l: 'GST charged on these sales (memo)', cls: 'soft', vals: V(c => c.rec.gst) },
    ...(S.cogs ? [{ id: 'cogs', l: 'COGS, allocated by share of net sales', tag: 'estimate', cls: 'soft', vals: cogs }, { id: 'gm', l: 'Gross margin after allocated COGS', cls: 'tot', vals: net.map((n, i) => n - cogs[i]) }] : []),
    { id: 'cst', l: 'Channel costs (margins, platform fees, ads, logistics)', cls: 'emb', vals: costs, kids: crow },
    { id: 'ct', l: S.cogs ? 'Channel contribution (after allocated COGS)' : 'Channel contribution before COGS', cls: 'tot strong', vals: contrib },
    { id: 'ctp', l: 'Contribution % of net sales', cls: 'pct', vals: contrib.map((v, i) => net[i] ? v / net[i] * 100 : null) },
    { id: 'shr', l: 'Share of total net sales', cls: 'pct', vals: V(c => c.allNet ? c.rec.net / c.allNet * 100 : null) }
  ];
  const ccols = cols.map((c, i) => ({ l: c.title, cls: i === cols.length - 1 && cols.length > 1 ? 'tc' : '' }));
  const neutral = M.L.filter(l => BM.isPL(l) && !['sales', 'disc', 'ret'].includes(l.head) && !(!BM.NOCHAN.includes(l.head) && BM.chanOf(M, l))).reduce((s, l) => s + E.sumL(M, l.i, a, b), 0);
  el.innerHTML = `<div class="view">${head('Channel P&L', `${esc(M.company)} · ${esc(A.periodLabel())} · mapping from ${esc(T.name)}`)}
   <div class="help">Revenue comes from each channel's sales ledgers. Channel costs are the expense ledgers that name the channel (for example a platform's fees or a branch's rent), labelled by your channel-wise MIS heads. Purchases, factory costs, salaries, finance cost and shared overheads (${U.cmp(neutral)} in this period) are not split by channel. Tally does not record cost of goods by channel, so it is left out unless you allocate it below.</div>
   <div class="panel tpanel"><div class="tbar"><select id="cpv" aria-label="Channel"><option value="all">All channels side by side</option>${chans.map(c => `<option${c === S.v ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select><label class="chk"><input type="checkbox" id="cpc"${S.cogs ? ' checked' : ''}>Allocate COGS by share of net sales (an estimate)</label><span class="sp"></span><button class="lnk" id="exp">Expand costs</button>${xbtn()}</div><div id="cpt"></div>
   <div class="tfoot">Channel of an expense ledger comes from its name; change it in <a class="lnk" href="#/settings/channels">Settings › Channel mapping</a>. Cost labels come from the Channelwise MIS Head column of the MIS grouping, else from the template line.</div></div></div>`;
  const open = P._cpOpen || (P._cpOpen = new Set());
  const draw = () => U.stmt($('#cpt'), { cols: ccols, rows, open, sub: S.v === 'all' ? 'Channel' : S.v });
  draw();
  $('#cpv').onchange = e => { S.v = e.target.value; A.route(); };
  $('#cpc').onchange = e => { S.cogs = e.target.checked; A.route(); };
  $('#exp').onclick = () => { open.add('cst'); crow.forEach(r => open.add(r.id)); draw(); };
  $('#xl').onclick = () => U.excel([{ name: 'Channel P&L', aoa: U.stmtAoa(ccols, rows) }], `Channel P&L ${A.periodLabel()}`);
};

/* ---------- company MIS configuration ---------- */
const CTABS = [['templates', 'Templates'], ['lines', 'Heads & formulas'], ['mapping', 'Ledger mapping'], ['transfers', 'Branch transfers'], ['values', 'Entered values'], ['import', 'Import MIS grouping'], ['history', 'Change history']];
const rulesToText = rs => (rs || []).map(r => [r.g && `${r.p ? 'under' : 'group'}: ${r.g}`, r.re && `name: ${r.re}`, r.ch && `channel: ${r.ch}`, r.h && `head: ${r.h}`].filter(Boolean).join(' & ')).join('; ');
const textToRules = s => String(s || '').split(';').map(x => x.trim()).filter(Boolean).map(x => { const r = {}; x.split('&').forEach(c => { const m = c.match(/^\s*(group|under|name|channel|head)\s*:\s*(.+?)\s*$/i); if (!m) throw new Error(`Cannot read “${c.trim()}”. Use group:, under:, name:, channel: or head:`); const k = m[1].toLowerCase(), v = m[2]; if (k === 'group') r.g = v; else if (k === 'under') { r.g = v; r.p = 1; } else if (k === 'name') { new RegExp(v, 'i'); r.re = v; } else if (k === 'channel') r.ch = v; else { if (!E.HEADS[v]) { const f = Object.entries(E.HEADS).find(([, h]) => h.l.toLowerCase() === v.toLowerCase()); if (!f) throw new Error(`Unknown head “${v}”`); r.h = f[0]; } else r.h = v; } }); return r; });
A.rulesText = rulesToText; A.textRules = textToRules;
P.bmConfig = (el, tab) => {
  const M = A.M; const TS = A.tpls(); const S = P._bc = P._bc || { id: null, q: '', f: 'all', lim: 200 };
  const T = (S.id && A.tplGet(S.id)) || (P._bm && P._bm.id && A.tplGet(P._bm.id)) || A.tplActive('pl'); S.id = T.id;
  el.innerHTML = `<div class="view">${head('Configure MIS', `${esc(M.company)} · its own headings, formulas and ledger mapping. Statutory statements are never changed.`, `<div class="ctrls"><select id="csel" aria-label="Template">${TS.list.map(z => `<option value="${esc(z.id)}"${z.id === T.id ? ' selected' : ''}>${esc(z.name)}</option>`).join('')}</select><a class="btn sm" href="#/bmis">Open report</a></div>`)}
   <nav class="tabs">${CTABS.map(([k, l]) => `<a href="#/bmis/config/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="cfb"></div></div>`;
  $('#csel').onchange = e => { S.id = e.target.value; if (P._bm) P._bm.id = S.id; A.route(); };
  const body = $('#cfb');
  ({ templates: cfgTemplates, lines: cfgLines, mapping: cfgMapping, transfers: cfgTransfers, values: cfgValues, import: cfgImport, history: cfgHistory }[tab] || cfgTemplates)(body, T, TS);
};
/* which sales and purchase entries are transfers between the company's own branches */
const cfgTransfers = el => {
  const F = A.M.full || A.M, c = A.cfg(), M = A.misM(), by = M.ict ? M.ict.by : {}; const set = c.ict || {};
  const rows = F.L.filter(l => (E.TRANSFER_HEADS.includes(l.head) || by[l.n] || set[l.n] != null) && F.byL[l.i].length).map(l => ({ l, n: F.byL[l.i].length, x: by[l.n] || 0, u: set[l.n] })).sort((p, q) => (q.x > 0) - (p.x > 0) || (q.u != null) - (p.u != null) || q.n - p.n);
  el.innerHTML = `<div class="help">Goods sent from one branch to another are sales and purchases in Tally, but not real business, so MIS reports leave them out. <b>Automatic</b> leaves out invoices, credit notes and debit notes between branches: the other side is a ledger under Tally's group <b>Branch / Divisions</b>, with no outside customer, supplier or bank. Costs one branch bills to another go out on both sides. If your branch entries are posted another way, choose <b>Leave out</b> for that ledger. This changes MIS, Channel P&L and Unit Economics only; the Profit & Loss and Balance Sheet stay equal to Tally.</div>
  <div class="panel tpanel"><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Ledger</th><th class="l">Head</th><th>Entries</th><th>Left out</th><th class="l">In the MIS</th></tr></thead><tbody>${rows.map(r => `<tr><td class="nm">${esc(r.l.n)}</td><td class="l">${esc(E.HEADS[r.l.head].l)}</td><td>${U.num(r.n)}</td><td>${r.x ? U.num(r.x) : '–'}</td><td class="l"><select class="sm ict" data-n="${esc(r.l.n)}" aria-label="Branch transfers in ${esc(r.l.n)}"><option value="">Automatic</option><option value="1"${r.u === true ? ' selected' : ''}>Leave out</option><option value="0"${r.u === false ? ' selected' : ''}>Keep</option></select></td></tr>`).join('') || '<tr><td class="empty" colspan="5">No sales or purchase entries yet.</td></tr>'}</tbody></table></div></div>`;
  el.querySelectorAll('select.ict').forEach(x => x.onchange = async () => { const n = x.dataset.n, was = set[n]; const m = Object.assign({}, c.ict); if (x.value === '') delete m[n]; else m[n] = x.value === '1'; c.ict = m; const w = v => v === true ? 'Leave out' : v === false ? 'Keep' : 'Automatic'; A.log('Branch transfers', n, w(was), w(m[n])); await A.saveCfg(); A.rebuild(true); const y = $('#main').scrollTop; A.route(); $('#main').scrollTop = y; U.toast('Saved'); });
};
const cfgTemplates = (el, T, TS) => {
  const M = A.M;
  el.innerHTML = `<div class="help">A template is one MIS layout of this company. To copy a format you already use, upload it under <a class="lnk" href="#/company/reference">Reference MIS</a>. Each has its own headings, formulas and ledger mapping; the same Tally ledgers feed all of them, and each template's profit is checked against the statutory P&L.</div>
  <div class="panel tpanel"><div class="tbar"><span class="sp"></span><button class="btn sm" id="tnew">+ New P&L template</button><button class="btn sm" id="tres">Add built-in templates</button></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Template</th><th class="l">Statement</th><th class="l">Brand</th><th>Lines</th><th>Ledgers set by you</th><th class="l">Default</th><th class="l">Last changed</th><th class="l"></th></tr></thead><tbody>
  ${TS.list.map(z => { const kind = z.kind === 'bs' ? 'bs' : 'pl'; return `<tr><td class="l"><input class="cli tn" data-id="${esc(z.id)}" value="${esc(z.name)}" aria-label="Template name" style="width:260px"></td><td class="l">${kind === 'bs' ? 'Balance sheet' : 'Profit & loss'}</td><td class="l"><input class="cli tb" data-id="${esc(z.id)}" value="${esc(z.brand || '')}" placeholder="Brand" style="width:130px"></td><td>${z.lines.length}</td><td>${Object.keys(z.lmap || {}).length}</td><td class="l">${TS.active[kind] === z.id ? '<span class="pill p-good">Default</span>' : `<button class="btn sm" data-def="${esc(z.id)}">Make default</button>`}</td><td class="l nr">${z.updated ? new Date(z.updated).toLocaleString('en-IN') : 'Built in'}</td><td class="l"><button class="btn sm" data-dup="${esc(z.id)}">Duplicate</button> <button class="btn sm" data-del="${esc(z.id)}">Delete</button></td></tr>`; }).join('')}
  </tbody></table></div></div>`;
  const find = id => TS.list.find(z => z.id === id);
  el.querySelectorAll('.tn').forEach(x => x.onchange = () => { const z = find(x.dataset.id); A.log('Template renamed', z.name, z.name, x.value); z.name = x.value.trim() || z.name; A.tplSave(z, 'Renamed'); });
  el.querySelectorAll('.tb').forEach(x => x.onchange = () => { const z = find(x.dataset.id); A.log('Template brand', z.name, z.brand, x.value); z.brand = x.value.trim(); A.tplSave(z, 'Saved'); });
  el.querySelectorAll('[data-def]').forEach(x => x.onclick = () => { const z = find(x.dataset.def); TS.active[z.kind === 'bs' ? 'bs' : 'pl'] = z.id; A.log('Default template', z.kind === 'bs' ? 'Balance sheet' : 'P&L', '', z.name); A.saveCfg(); A.route(); });
  el.querySelectorAll('[data-dup]').forEach(x => x.onclick = () => { const z = JSON.parse(JSON.stringify(find(x.dataset.dup))); z.id = 'tpl' + Date.now().toString(36); z.name = z.name + ' (copy)'; z.rev = 1; z.updated = now(); TS.list.push(z); A.log('Template duplicated', z.name, x.dataset.dup, z.id); P._bc.id = z.id; A.saveCfg(); A.route(); });
  el.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { const z = find(x.dataset.del); const kind = z.kind === 'bs' ? 'bs' : 'pl'; if (TS.list.filter(q => (q.kind === 'bs' ? 'bs' : 'pl') === kind).length < 2) { U.toast('Keep at least one template of each kind'); return; } if (!confirm(`Delete “${z.name}”? Its mapping and entered values go with it.`)) return; TS.list = TS.list.filter(q => q !== z); if (TS.active[kind] === z.id) TS.active[kind] = TS.list.find(q => (q.kind === 'bs' ? 'bs' : 'pl') === kind).id; A.log('Template deleted', z.name, '', ''); P._bc.id = null; A.saveCfg(); A.route(); });
  $('#tnew').onclick = () => { const z = BM.blank('New MIS'); z.updated = now(); TS.list.push(z); A.log('Template created', z.name, '', ''); P._bc.id = z.id; location.hash = '#/bmis/config/lines'; A.saveCfg(); A.route(); };
  $('#tres').onclick = () => { const have = new Set(TS.list.map(z => z.id)); const add = BM.defaults().filter(z => !have.has(z.id)); if (!add.length) { U.toast('All built-in templates are already here'); return; } const mm = A.M.ds.mismap; add.forEach(z => { if (mm && (z.id === 'consumer' || z.id === 'schedule3')) BM.applyMisMap(A.M, z, mm.rows); TS.list.push(z); A.log('Template restored', z.name, '', ''); }); A.saveCfg(); A.route(); };
};
const cfgLines = (el, T) => {
  const M = A.M; const keys = () => T.lines.map(x => x.k);
  const draw = () => {
    const probs = BM.validate(T);
    const def = x => {
      switch (x.t) {
        case 'map': return `<input class="cli w" data-f="rules" data-k="${esc(x.k)}" value="${esc(rulesToText(x.rules))}" placeholder="group: … & name: …; head: …" title="Rules"><select class="sm" data-f="sign" data-k="${esc(x.k)}" title="Sign"><option value="1"${(x.sign || 1) === 1 ? ' selected' : ''}>Debits positive (costs)</option><option value="-1"${x.sign === -1 ? ' selected' : ''}>Credits positive (income)</option></select>${T.kind !== 'bs' ? `<select class="sm" data-f="cnTo" data-k="${esc(x.k)}" title="Credit notes"><option value="">Credit notes stay here</option>${T.lines.filter(y => y.t === 'map' && y.k !== x.k).map(y => `<option value="${esc(y.k)}"${x.cnTo === y.k ? ' selected' : ''}>Credit notes → ${esc(y.l)}</option>`).join('')}</select>` : ''}`;
        case 'calc': return `<input class="cli w" data-f="f" data-k="${esc(x.k)}" value="${esc(x.f || '')}" placeholder="e.g. net - cogs" title="Formula">`;
        case 'stock': return `<select class="sm" data-f="which" data-k="${esc(x.k)}"><option value="open"${x.which === 'open' ? ' selected' : ''}>Opening stock</option><option value="close"${x.which !== 'open' ? ' selected' : ''}>Closing stock</option></select>`;
        case 'bal': return `<input class="cli" data-f="heads" data-k="${esc(x.k)}" value="${esc((x.heads || ['cash']).join(', '))}" title="Heads, e.g. cash" style="width:120px"><select class="sm" data-f="mode" data-k="${esc(x.k)}"><option value="close"${x.mode === 'close' || !x.mode ? ' selected' : ''}>Closing balance</option><option value="open"${x.mode === 'open' ? ' selected' : ''}>Opening balance</option><option value="burn"${x.mode === 'burn' ? ' selected' : ''}>Fall over period (burn)</option></select>`;
        case 'gst': return '<span class="hint">GST ledgers credited in sales vouchers, net of credit notes</span>';
        case 'manual': return '<span class="hint">Typed in under Entered values</span>';
        case 'ext': return `<span class="hint">${esc(x.ext && x.ext.name || 'No file chosen')} · <a class="lnk" href="#/company/sources">choose</a></span>`;
        default: return '';
      }
    };
    el.innerHTML = `<div class="help"><b>Keys</b> name each line in formulas. <b>Ledgers</b> lines collect ledgers by rules (<code>group: Office Expenses</code>, <code>under: Indirect Expenses & name: travel</code>, <code>head: purch</code>, <code>channel: Exports</code>; separate rules with <code>;</code>). The most specific rule wins: a name pattern beats a nearer Tally group, which beats a farther group, a channel and a statement head. Ledger-level choices in Ledger mapping override rules. <b>Formulas</b> use + − × ÷ and brackets over keys, plus <code>months</code> (months in the column).</div>
     ${probs.length ? `<div class="notice bad">${probs.map(esc).join('<br>')}</div>` : '<div class="notice good">Template checks out: every formula reads, and every mapped line feeds the profit line.</div>'}
     <div class="panel tpanel"><div class="tbar"><label class="chk">Profit line checked against Tally <select class="sm" id="rk">${T.lines.filter(x => x.t === 'calc').map(x => `<option value="${esc(x.k)}"${T.recon === x.k ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select></label><label class="chk">KPI tiles <input class="cli" id="kp" value="${esc((T.kpis || []).join(', '))}" style="width:220px" placeholder="keys, comma separated"></label><span class="sp"></span><button class="btn sm" id="addl">+ Add line</button></div>
     <div class="tscroll"><table class="dt flat ed"><thead><tr><th class="l">Order</th><th class="l">Key</th><th class="l">Display name</th><th class="l">Type</th><th class="l">Definition</th><th class="l">Format</th><th class="l"></th></tr></thead><tbody>
     ${T.lines.map((x, i) => `<tr class="${x.t === 'sec' ? 'head' : ''}"><td class="l nr"><button class="ib sm" data-up="${i}" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button class="ib sm" data-dn="${i}" aria-label="Move down"${i < T.lines.length - 1 ? '' : ' disabled'}>↓</button></td><td class="l"><input class="cli" data-f="k" data-k="${esc(x.k)}" value="${esc(x.k)}" style="width:80px"></td><td class="l"><input class="cli" data-f="l" data-k="${esc(x.k)}" value="${esc(x.l)}" style="width:220px"></td><td class="l"><select class="sm" data-f="t" data-k="${esc(x.k)}">${Object.entries(BM.LINE_TYPES).map(([k, l]) => `<option value="${k}"${k === x.t ? ' selected' : ''}>${l}</option>`).join('')}</select></td><td class="l def"><div class="defw">${def(x)}</div></td><td class="l">${x.t === 'sec' ? '' : `<select class="sm" data-f="fmt" data-k="${esc(x.k)}">${Object.entries(BM.FMTS).map(([k, l]) => `<option value="${k}"${(x.fmt || '') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`}</td><td class="l"><button class="ib sm" data-rm="${i}" aria-label="Remove ${esc(x.l)}">${I.x}</button></td></tr>`).join('')}
     </tbody></table></div></div>`;
    const save = (what, from, to) => { A.log('MIS line ' + what, T.name, from, to); A.tplSave(T); };
    el.querySelectorAll('[data-up],[data-dn]').forEach(bt => bt.onclick = () => { const i = +(bt.dataset.up ?? bt.dataset.dn); const j = bt.dataset.up != null ? i - 1 : i + 1; const [x] = T.lines.splice(i, 1); T.lines.splice(j, 0, x); save('moved', x.l, `position ${j + 1}`); draw(); });
    el.querySelectorAll('[data-rm]').forEach(bt => bt.onclick = () => { const x = T.lines[+bt.dataset.rm]; if (!confirm(`Remove “${x.l}”? Ledgers on it fall to the next matching rule.`)) return; T.lines.splice(+bt.dataset.rm, 1); Object.keys(T.lmap || {}).forEach(n => { if (T.lmap[n] === x.k) delete T.lmap[n]; }); save('removed', x.l, ''); draw(); });
    el.querySelectorAll('[data-f]').forEach(inp => inp.onchange = () => {
      const x = T.lines.find(y => y.k === inp.dataset.k); if (!x) return; const f = inp.dataset.f, v = inp.value; const was = JSON.stringify(f === 'rules' ? rulesToText(x.rules) : x[f] ?? '');
      try {
        if (f === 'k') { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(v) || keys().includes(v)) throw new Error('Key must be new, start with a letter and use letters, digits or _'); const old = x.k; T.lines.forEach(y => { if (y.t === 'calc' && y.f) y.f = y.f.replace(new RegExp(`\\b${old}\\b`, 'g'), v); if (y.cnTo === old) y.cnTo = v; }); Object.keys(T.lmap || {}).forEach(n => { if (T.lmap[n] === old) T.lmap[n] = v; }); if (T.manual && T.manual[old]) { T.manual[v] = T.manual[old]; delete T.manual[old]; } if (T.recon === old) T.recon = v; T.kpis = (T.kpis || []).map(q => q === old ? v : q); x.k = v; }
        else if (f === 'rules') x.rules = textToRules(v);
        else if (f === 'sign') x.sign = +v;
        else if (f === 'cnTo') { if (v) x.cnTo = v; else delete x.cnTo; }
        else if (f === 'heads') x.heads = v.split(',').map(s => s.trim()).filter(Boolean);
        else if (f === 'fmt') { if (v) x.fmt = v; else delete x.fmt; }
        else if (f === 't') { x.t = v; if (v === 'map' && !x.rules) x.rules = []; if (v === 'calc' && !x.f) x.f = '0'; if (v === 'stock' && !x.which) x.which = 'close'; if (v === 'bal' && !x.heads) { x.heads = ['cash']; x.mode = 'close'; } }
        else x[f] = v;
        save(f === 'l' ? 'renamed' : f === 'f' ? 'formula' : f === 'rules' ? 'rules' : 'changed', `${x.l} (${f})`, `${was} → ${JSON.stringify(f === 'rules' ? rulesToText(x.rules) : x[f] ?? '')}`);
        draw();
      } catch (e) { U.toast(e.message); }
    });
    $('#rk').onchange = e => { A.log('Profit line', T.name, T.recon, e.target.value); T.recon = e.target.value; A.tplSave(T, 'Saved'); draw(); };
    $('#kp').onchange = e => { T.kpis = e.target.value.split(',').map(s => s.trim()).filter(s => keys().includes(s)); A.tplSave(T, 'KPI tiles saved'); draw(); };
    $('#addl').onclick = () => { let k = 'line' + (T.lines.length + 1); while (keys().includes(k)) k += 'x'; T.lines.push({ k, l: 'New line', t: 'map', rules: [] }); save('added', k, ''); draw(); el.querySelector('tbody tr:last-child input[data-f="l"]').focus(); };
  };
  draw();
};
const cfgMapping = (el, T) => {
  const M = A.M, b = st.b, f0 = A.fyStart(b); const S = P._bc; const bs = T.kind === 'bs';
  const draw = () => {
    const A2 = BM.assign(M, T); const q = S.q.toLowerCase();
    const amt = l => bs ? BM.closeOf(M, l.i, b) : E.sumL(M, l.i, f0, b);
    let ls = M.L.filter(l => BM.inScope(T, l) && (M.byL[l.i].length || Math.abs(M.open[l.i]) > 0.5));
    if (S.f === 'unm') ls = ls.filter(l => A2.line[l.i] < 0); else if (S.f === 'you') ls = ls.filter(l => A2.how[l.i] === 'ledger');
    if (q) ls = ls.filter(l => (l.n + ' ' + l.path.join(' ') + ' ' + (A2.line[l.i] >= 0 ? T.lines[A2.line[l.i]].l : '')).toLowerCase().includes(q));
    ls.sort((x, y) => Math.abs(amt(y)) - Math.abs(amt(x)));
    const opts = cur => `<option value="">${cur < 0 ? 'Not mapped' : 'Use rules'}</option>` + T.lines.filter(x => x.t === 'map').map(x => `<option value="${esc(x.k)}">${esc(x.l)}${x.fmt === 'hide' ? ' (hidden)' : ''}</option>`).join('');
    el.innerHTML = `<div class="help">Ledger → Tally group → statutory head (layer 1) → MIS line in <b>${esc(T.name)}</b> (layer 2). Choose a line to fix a ledger yourself; “Use rules” returns it to the template's rules. Every change is logged in Change history.</div>
    <div class="panel tpanel"><div class="tbar">${U.seg('mfx', [['all', 'All ledgers'], ['unm', 'Not mapped'], ['you', 'Set by you']], S.f)}<label class="sch">${I.search}<input id="mq2" placeholder="Search ledger, group or line" value="${esc(S.q)}"></label><span class="sp"></span><span class="hint">${ls.length} ledgers</span></div>
    <div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Ledger</th><th class="l">Tally group</th><th class="l">Statutory head</th><th class="l">MIS line</th><th class="l">Set by</th><th>${bs ? 'Balance ' + esc(M.months[b].label) : 'YTD ' + esc(M.months[b].label)}</th></tr></thead><tbody>
    ${ls.slice(0, S.lim).map(l => { const li = A2.line[l.i]; return `<tr class="${li < 0 ? 'flag' : ''}"><td class="nm">${esc(l.n)}</td><td class="l nr" style="white-space:normal">${esc(l.path.slice(0, -1).reverse().join(' › ') || l.prim || '–')}</td><td class="l nr">${esc(E.HEADS[l.head].l)}</td><td class="l"><select class="sm ml" data-n="${esc(l.n)}" data-cur="${li >= 0 ? esc(T.lines[li].k) : ''}">${opts(li)}</select></td><td class="l nr">${A2.how[l.i] === 'ledger' ? '<span class="pill p-acc">You</span>' : A2.how[l.i] === 'rule' ? `<span title="${esc(BM.ruleText(A2.rule[l.i]))}">Rule: ${esc(BM.ruleText(A2.rule[l.i]).slice(0, 40))}</span>` : '<span class="pill p-bad">None</span>'}</td><td>${U.inr(amt(l))}</td></tr>`; }).join('') || '<tr><td class="empty" colspan="6">Nothing here</td></tr>'}
    </tbody></table>${ls.length > S.lim ? `<div class="more">Showing ${S.lim} of ${ls.length} <button class="btn sm" id="mm2">Show more</button></div>` : ''}</div></div>`;
    el.querySelectorAll('.ml').forEach(s => { if (T.lmap && T.lmap[s.dataset.n]) s.value = T.lmap[s.dataset.n]; s.onchange = () => { const n = s.dataset.n; T.lmap = T.lmap || {}; const from = s.dataset.cur; if (s.value) T.lmap[n] = s.value; else delete T.lmap[n]; A.log('Ledger → MIS line', `${T.name}: ${n}`, from && (T.lines.find(x => x.k === from) || {}).l, s.value ? (T.lines.find(x => x.k === s.value) || {}).l : 'rules'); A.tplSave(T, 'Mapping saved'); draw(); }; });
    U.bindSeg(el, 'mfx', v => { S.f = v; S.lim = 200; draw(); });
    $('#mq2').oninput = e => { S.q = e.target.value; S.lim = 200; const p = e.target.selectionStart; draw(); const i2 = $('#mq2'); i2.focus(); i2.setSelectionRange(p, p); };
    const mm = $('#mm2'); if (mm) mm.onclick = () => { S.lim += 300; draw(); };
  };
  draw();
};
const cfgValues = (el, T) => {
  const M = A.M; const ms = T.lines.filter(x => x.t === 'manual');
  if (!ms.length) { el.innerHTML = '<div class="notice">This template has no entered lines. Add a line of type “Entered (not in Tally)” for figures Tally does not hold, such as MRP value of sales.</div>'; return; }
  el.innerHTML = `<div class="help">Figures Tally does not hold. They show with an “entered” tag, feed only this template's formulas, and never change the books.</div><div class="panel tpanel"><div class="tscroll"><table class="dt flat ed"><thead><tr><th class="l">Line</th>${M.months.map(m => `<th>${esc(m.label)}</th>`).join('')}</tr></thead><tbody>${ms.map(x => `<tr><td class="nm">${esc(x.l)}<small class="mut">${esc(x.note || '')}</small></td>${M.months.map(m => `<td><input class="num mv" data-k="${esc(x.k)}" data-m="${esc(m.key)}" value="${esc((T.manual && T.manual[x.k] && T.manual[x.k][m.key]) ?? '')}" inputmode="decimal" aria-label="${esc(x.l)} ${esc(m.label)}" style="width:110px"></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  el.querySelectorAll('.mv').forEach(i => i.onchange = () => { const v = i.value.replace(/[,₹\s]/g, ''); if (v !== '' && isNaN(+v)) { U.toast('Enter a number'); return; } T.manual = T.manual || {}; const m = T.manual[i.dataset.k] = T.manual[i.dataset.k] || {}; const from = m[i.dataset.m] ?? ''; if (v === '') delete m[i.dataset.m]; else m[i.dataset.m] = +v; A.log('Entered value', `${T.name}: ${i.dataset.k} ${i.dataset.m}`, from, v); A.tplSave(T, 'Saved'); });
};
const cfgImport = (el, T) => {
  const M = A.M; const mm = M.ds.mismap;
  const res = r => `<div class="notice ${r.notFound.length || r.skipped.length ? 'warn' : 'good'}">Applied to <b>${esc(T.name)}</b>: ${r.groups} group rule(s), ${r.ledgers} ledger override(s), ${r.chan} channel-wise label(s).${r.notFound.length ? `<br>Not found in Tally (check spelling): ${r.notFound.map(esc).join(', ')}.` : ''}${r.skipped.length ? `<br>MIS head not in this template: ${r.skipped.map(esc).join('; ')}.` : ''}${r.formula.length ? `<br>Head is a formula, so its ledgers stay on the template's own lines: ${r.formula.map(esc).join('; ')}.` : ''}</div>`;
  el.innerHTML = `<div class="help">An MIS grouping sheet lists Tally groups or ledgers (Particulars) with a General MIS Head and, optionally, a Channelwise MIS Head. Applying it adds group rules and ledger overrides to the chosen template, and labels channel costs in the Channel P&L. Rows meant for the other statement are skipped.</div>
  <div class="panel"><div class="hd"><h2>From the last import</h2></div><div class="bd">${mm ? `<p style="margin:0 0 10px"><b>${esc(mm.name)}</b> · sheet ${esc(mm.sheet)} · ${mm.rows.length} rows</p><button class="btn sm" id="apl">Apply to ${esc(T.name)}</button>` : '<p class="hint" style="margin:0">No MIS grouping file came with the Tally exports. Add one below, or include it when you import.</p>'}<div id="ires"></div></div></div>
  <div class="panel"><div class="hd"><h2>Upload an MIS grouping sheet</h2></div><div class="bd"><label class="upl" id="mdrop"><input type="file" id="mfile" accept=".xls,.xlsx"><b>${I.up} Choose an Excel file</b><span>Columns: Particulars | General MIS Head | Channelwise MIS Head</span></label><div id="ires2"></div></div></div>`;
  const apply = (rows, name, out) => { const r = BM.applyMisMap(M, T, rows); A.log('MIS grouping applied', `${T.name}: ${name}`, '', `${r.groups} groups, ${r.ledgers} ledgers, ${r.chan} channel heads`); A.tplSave(T); out.innerHTML = res(r); };
  const ap = $('#apl'); if (ap) ap.onclick = () => apply(mm.rows, mm.name, $('#ires'));
  $('#mfile').onchange = async e => { const f = e.target.files[0]; if (!f) return; const p = T_.parseMisMap(new Uint8Array(await f.arrayBuffer())); if (!p) { $('#ires2').innerHTML = '<div class="notice bad">No “General MIS Head” column found in this file.</div>'; return; } apply(p.rows, f.name, $('#ires2')); };
};
const T_ = window.T;
const cfgHistory = el => P.auditTable(el, { k: 'map' });

/* ---------- Cash Flow Statement ---------- */
P.cfs = el => {
  const M = A.M, { a, b } = st; const S = P._cf = P._cf || { m: 'ind' };
  const ranges = []; if (b > a) for (let k = a; k <= b; k++) ranges.push([k, k]); ranges.push([a, b]);
  const cols = ranges.map(([x, y], i) => ({ l: i === ranges.length - 1 ? (b > a ? 'Total' : A.periodLabel()) : M.months[x].label, cls: i === ranges.length - 1 ? 'tc' : '' }));
  const drillR = fn => c => { const g = ranges[c]; if (g) { const lv = fn(g[0], g[1]); if (lv) U.drill(lv); } };
  const headLs = hs => M.L.filter(l => hs.includes(l.head)).map(l => l.i);
  const mvDrill = (title, hs) => (x, y) => A.groupLevel({ title, sub: A.rangeLabel(x, y), posts: E.postings(M, { ledgers: headLs(hs), a: x, b: y }), by: 'ledger', sign: -1, note: 'Cash effect of the movement: a rise in an asset uses cash, a rise in a liability provides it.' });
  let rows, chk;
  if (S.m === 'ind') {
    const C = ranges.map(([x, y]) => E.cfs(M, x, y)); const V = f => C.map(f);
    const WC = E.CF_WC.map(([h, l]) => ({ id: 'w' + h, l: `${E.HEADS[h].side === 'A' ? '(Increase) / decrease' : 'Increase / (decrease)'} in ${l}`, vals: V(c => c.wc[h]), drill: h === 'stock' ? null : drillR(mvDrill(l, h === 'gst' ? ['gst', 'dt'] : h === 'stat' ? ['stat', 'dt'] : [h])) })).filter(r => r.vals.some(v => Math.abs(v) >= 0.5));
    rows = [
      { id: 'sA', l: 'A. Cash flow from operating activities', cls: 'sect' },
      { id: 'pbt', l: 'Profit before tax', vals: V(c => c.pbt), drill: c => { st.a = ranges[c][0]; st.b = ranges[c][1]; location.hash = '#/pl'; } },
      { id: 'dep', l: 'Add: Depreciation', vals: V(c => c.dep), drill: drillR((x, y) => P.headDrill('dep', x, y)) },
      { id: 'fin', l: 'Add: Finance cost', vals: V(c => c.fin), drill: drillR((x, y) => P.headDrill('fin', x, y)) },
      { id: 'oi', l: 'Less: Interest and other income', vals: V(c => -c.oinc), drill: drillR((x, y) => P.headDrill('oinc', x, y)) },
      { id: 'opb', l: 'Operating profit before working capital changes', cls: 'tot', vals: V(c => c.opBefore) },
      ...WC,
      { id: 'tax', l: 'Less: Income tax', vals: V(c => -c.tax), drill: drillR((x, y) => P.headDrill('tax', x, y)) },
      { id: 'cfo', l: 'Net cash from operating activities', cls: 'tot strong', vals: V(c => c.cfo) },
      { id: 'sB', l: 'B. Cash flow from investing activities', cls: 'sect' },
      { id: 'capex', l: 'Purchase of fixed assets (net of sales)', vals: V(c => c.capex), drill: drillR(mvDrill('Fixed assets', ['fa'])) },
      { id: 'inv', l: 'Investments made (net)', vals: V(c => c.invest), drill: drillR(mvDrill('Investments', ['inv'])) },
      { id: 'oin', l: 'Interest and other income received', vals: V(c => c.oincIn), drill: drillR((x, y) => P.headDrill('oinc', x, y)) },
      { id: 'cfi', l: 'Net cash from investing activities', cls: 'tot strong', vals: V(c => c.cfi) },
      { id: 'sC', l: 'C. Cash flow from financing activities', cls: 'sect' },
      { id: 'borr', l: 'Borrowings raised / (repaid), net', vals: V(c => c.borr), drill: drillR(mvDrill('Borrowings', ['borr'])) },
      { id: 'cap', l: 'Share capital issued', vals: V(c => c.cap), drill: drillR(mvDrill('Share capital', ['cap'])) },
      { id: 'oeq', l: 'Other movements in equity', vals: V(c => c.oeq), drill: drillR(mvDrill('Reserves', ['res'])) },
      { id: 'finp', l: 'Finance cost paid', vals: V(c => c.finOut), drill: drillR((x, y) => P.headDrill('fin', x, y)) },
      { id: 'cff', l: 'Net cash from financing activities', cls: 'tot strong', vals: V(c => c.cff) },
      { id: 'net', l: 'Net increase / (decrease) in cash and bank (A + B + C)', cls: 'tot strong', vals: V(c => c.net) },
      { id: 'op', l: 'Cash and bank at the beginning', vals: V(c => c.open), drill: c => U.drill(P.cashLevel(ranges[c][0] - 1)) },
      { id: 'cl', l: 'Cash and bank at the end', cls: 'tot', vals: V(c => c.close), drill: c => U.drill(P.cashLevel(ranges[c][1])) }
    ];
    if (C.some(c => Math.abs(c.diff) >= 0.5)) rows.push({ id: 'df', l: 'Difference (balance-sheet difference carried in)', cls: 'soft', vals: V(c => c.diff) });
    chk = C.every(c => Math.abs(c.diff) < 1) ? 'good' : C.every(c => Math.abs(c.diff) < 1000) ? 'warn' : 'bad';
  } else {
    const D = ranges.map(([x, y]) => ({ x, y, ...E.cfsDirect(M, x, y) })); const C = ranges.map(([x, y]) => E.cfs(M, x, y));
    const heads = new Map(); D.forEach((d, c) => d.rows.forEach(r => { const h = M.L[r.i].head; const act = E.CF_ACT(h); const k = act + h; const e = heads.get(k) || { act, h, ls: new Map() }; const le = e.ls.get(r.i) || new Array(D.length).fill(0); le[c] += r.v; e.ls.set(r.i, le); heads.set(k, e); }));
    const LBL = { recv: 'Receipts from customers, net', pay: 'Paid to suppliers and vendors, net', dt: 'GST and duties paid, net', stat: 'Statutory dues paid (TDS, PF, ESI…)', emp: 'Salaries and staff costs paid directly' };
    const cashPosts = (i, x, y) => { const cs = new Set(M.L.filter(l => l.head === 'cash').map(l => l.i)); return M.byL[i].filter(p => { const m = M.P.m[p]; if (m < x || m > y) return false; return M.V[M.P.v[p]].l.some(([n]) => cs.has(M.LI[n])); }); };
    const block = (act, title) => { const hs = [...heads.values()].filter(e => e.act === act); const hrows = hs.map(e => { const vals = D.map((_, c) => [...e.ls.values()].reduce((s, v) => s + v[c], 0)); const ids = [...e.ls.keys()];
        return { id: 'd' + act + e.h, l: LBL[e.h] || E.HEADS[e.h].l, vals, drill: drillR((x, y) => A.groupLevel({ title: LBL[e.h] || E.HEADS[e.h].l, sub: `${A.rangeLabel(x, y)} · bank and cash vouchers`, posts: ids.flatMap(i => cashPosts(i, x, y)), by: 'ledger', sign: -1, note: 'Lines on the other side of bank and cash vouchers. Receipts show positive, payments negative.' })),
          kids: ids.map(i => ({ id: 'dl' + i, l: M.L[i].n, vals: e.ls.get(i), drill: drillR((x, y) => A.groupLevel({ title: M.L[i].n, sub: A.rangeLabel(x, y), posts: cashPosts(i, x, y), by: 'type', sign: -1 })) })).filter(k => k.vals.some(v => Math.abs(v) >= 0.5)).sort((p, q) => Math.abs(q.vals[q.vals.length - 1]) - Math.abs(p.vals[p.vals.length - 1])) }; }).filter(r => r.vals.some(v => Math.abs(v) >= 0.5)).sort((p, q) => Math.abs(q.vals[q.vals.length - 1]) - Math.abs(p.vals[p.vals.length - 1]));
      const tot = D.map((_, c) => hrows.reduce((s, r) => s + r.vals[c], 0));
      return [{ id: 's' + act, l: title, cls: 'sect' }, ...hrows, { id: 't' + act, l: `Net cash from ${title.split(' from ')[1] || act}`, cls: 'tot strong', vals: tot }];
    };
    rows = [...block('op', 'A. Cash flow from operating activities'), ...block('inv', 'B. Cash flow from investing activities'), ...block('fin', 'C. Cash flow from financing activities'),
      { id: 'net', l: 'Net increase / (decrease) in cash and bank', cls: 'tot strong', vals: D.map(d => d.tot) },
      { id: 'op', l: 'Cash and bank at the beginning', vals: C.map(c => c.open), drill: c => U.drill(P.cashLevel(ranges[c][0] - 1)) },
      { id: 'cl', l: 'Cash and bank at the end', cls: 'tot', vals: C.map(c => c.close), drill: c => U.drill(P.cashLevel(ranges[c][1])) }];
    const dd = D.map((d, c) => C[c].open + d.tot - C[c].close); if (dd.some(v => Math.abs(v) >= 0.5)) rows.push({ id: 'df', l: 'Difference', cls: 'soft', vals: dd });
    chk = dd.every(v => Math.abs(v) < 1) ? 'good' : 'warn';
  }
  rows = rows.map(r => r.cls === 'sect' ? Object.assign(r, { vals: cols.map(() => null), fmt: () => '' }) : r);
  el.innerHTML = `<div class="view">${head('Cash Flow Statement', `${esc(M.company)} · ${esc(A.periodLabel())}`)}
   <div class="notice ${chk}">${chk === 'good' ? 'Net cash flow equals the change in cash and bank balances in every column.' : 'Net cash flow differs from the change in cash and bank by the small balance-sheet difference that comes from the unbalanced vouchers in the Day Book export; see the Difference line.'}</div>
   <div class="panel tpanel"><div class="tbar">${U.seg('cfm', [['ind', 'Indirect method'], ['dir', 'Direct method (bank & cash vouchers)']], S.m)}<span class="sp"></span><button class="lnk" id="exp">Expand all</button>${xbtn()}</div><div id="cft"></div>
   <div class="tfoot">${S.m === 'ind' ? 'Built from balance-sheet movements between month-ends; Duties & Taxes are split into receivable and payable by the side of each ledger\'s balance. Interest and other income is shown as investing, finance cost as financing.' : 'Every bank and cash voucher, classified by the ledger on the other side: customers and expenses are operating, fixed assets and investments investing, loans, capital and interest financing. Contra entries between bank and cash ledgers cancel out.'} Click an amount for ledgers and vouchers.</div></div></div>`;
  const open = P._cfOpen || (P._cfOpen = new Set());
  const draw = () => U.stmt($('#cft'), { cols, rows, open });
  draw();
  U.bindSeg(el, 'cfm', v => { S.m = v; A.route(); });
  $('#exp').onclick = () => { rows.forEach(r => { if (r.kids && r.kids.length) open.add(r.id); }); draw(); };
  $('#xl').onclick = () => U.excel([{ name: 'Cash Flow', aoa: U.stmtAoa(cols, rows) }], `Cash Flow ${S.m === 'ind' ? 'indirect' : 'direct'} ${A.periodLabel()}`);
};
/* ---------- Customer-wise sales report ---------- */
const CS_COLS = [['inv', 'Invoices', 'n'], ['gross', 'Gross sales'], ['ret', 'Returns / credit notes'], ['disc', 'Discounts'], ['adj', 'Other sales adjustments', 'opt'], ['net', 'Net sales', 'b'], ['gst', 'GST'], ['oth', 'Other on invoice', 'opt'], ['tot', 'Total invoice value', 'b']];
const csCols = rows => CS_COLS.filter(c => c[2] !== 'opt' || rows.some(r => Math.abs(r[c[0]]) >= 0.5));
const csCell = (c, v) => c[2] === 'n' ? U.num(v) : U.inr(v);
const ksub = r => r.kind === 'grp' ? `<small class="mut">${r.n} ledger${r.n === 1 ? '' : 's'} with sales · <button class="vlink noexp" data-all="1">${r.auto ? 'all invoices' : 'customer page'}</button></small>` : KINDSUB[r.kind] ? `<small class="mut">${esc(KINDSUB[r.kind])}</small>` : '';
const KINDSUB = { adj: 'Entered in Adjustments, not from Tally', other: 'Not a debtor ledger (e.g. branch account)', cash: 'Sold against bank or cash', none: 'Journal entries with no customer' };
const CS_MEAS = [['net', 'Net sales'], ['gross', 'Gross sales'], ['ret', 'Returns / credit notes'], ['gst', 'GST'], ['tot', 'Total invoice value'], ['inv', 'Invoices']];
const CS_VIEWS = [['sum', 'Summary'], ['mom', 'Month on month'], ['qoq', 'Quarter on quarter'], ['cmp', 'vs previous period']];
/* financial-year quarter of month index k (April start) */
const fyQ = (M, k) => { const m = M.months[k]; const q = Math.floor(((m.m + 9) % 12) / 3) + 1; const fy = m.m >= 3 ? m.y + 1 : m.y; return { key: `${fy}-${q}`, l: `Q${q} FY${String(fy).slice(2)}` }; };
/* in-page period picker: any from/to month plus presets; it drives the same period as the header */
const csPicker = M => {
  const { a, b } = st; const opt = v => M.months.map((m, i) => `<option value="${i}"${i === v ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
  const fy = A.fyStart(b), q0 = (() => { let k = b; const qk = fyQ(M, b).key; while (k > 0 && fyQ(M, k - 1).key === qk) k--; return k; })();
  const pre = [['m', 'This month', b, b], ['3m', 'Last 3 months', Math.max(0, b - 2), b], ['q', 'This quarter', q0, b], ['ytd', 'Year to date', fy, b], ['all', 'All months', 0, M.NM - 1]];
  const cur = (pre.find(p => p[2] === a && p[3] === b) || [])[0] || '';
  return { html: `<div class="panel picker"><div class="pk">${I.cal}<div><b>From</b><small>books start ${esc(M.months[0].label)}</small></div><select id="csa" aria-label="From month">${opt(a)}</select></div>
    <div class="pk">${I.cal}<div><b>To</b><small>loaded up to ${esc(M.months[M.NM - 1].label)}</small></div><select id="csb" aria-label="To month">${opt(b)}</select></div>
    <div class="pks"><b>${esc(A.periodLabel())}</b><small>${b - a + 1} month${b > a ? 's' : ''} · custom period, or pick a preset</small></div>
    ${U.seg('cspre', pre.map(p => [p[0], p[1]]), cur)}</div>`,
    bind: el => { const go = (x, y) => { st.a = Math.min(x, y); st.b = Math.max(x, y); A.keepPer(); A.shell(); A.route(); };
      $('#csa', el).onchange = e => go(+e.target.value, Math.max(+e.target.value, st.b)); $('#csb', el).onchange = e => go(Math.min(st.a, +e.target.value), +e.target.value);
      U.bindSeg(el, 'cspre', v => { const p = pre.find(z => z[0] === v); go(p[2], p[3]); }); } };
};
P.custSales = el => {
  const M = A.M, { a, b } = st; const rowsOf = (x, y) => (window.PG ? PG.custRows : E.customerSales)(M, x, y); const all = rowsOf(a, b); const R = E.pl(M, a, b); const pgOn = !!(window.PG && PG.on('ar')); const prof = r => pgOn && !r.auto && (r.kind === 'grp' || r.kind === 'debtor');
  const S = P._cs = P._cs || { q: '', sort: 'net', dir: -1, view: 'sum', meas: 'net', vsort: 'tot', vdir: -1 }; S.open = S.open || new Set();
  const grps = all.filter(r => r.kind === 'grp'), nLed = grps.reduce((s, r) => s + r.n, 0); const tgOn = !!(window.PG && PG.any('ar'));
  /* one row per customer; a customer with several Tally ledgers opens to show them, in the same columns */
  const has = n => n.toLowerCase().includes(S.q.toLowerCase());
  const hit = r => !S.q || has(r.name) || !!(r.kids && r.kids.some(k => has(k.name)));
  const kidsOf = r => r.kind !== 'grp' ? [] : S.open.has(r.name) ? r.kids : S.q && !has(r.name) ? r.kids.filter(k => has(k.name)) : [];
  const row = (r, cells, o = {}) => { const g = r.kind === 'grp', ks = kidsOf(r), nm = x => o.go ? esc(x) : `<button class="vlink cn">${esc(x)}</button>`; const go = o.go ? 'go ' : '';
    return `<tr class="${go}${g ? 'cgrp' : ''}${ks.length ? ' on' : ''}" data-c="${esc(r.name)}"><td class="nm">${g ? `<button class="tg noexp${ks.length ? ' on' : ''}" aria-expanded="${ks.length > 0}" aria-label="${ks.length ? 'Hide' : 'Show'} the ledgers of ${esc(r.name)}">${I.chev}</button>` : ''}${nm(r.name)}${o.tag ? o.tag(r) : ''}${ksub(r)}</td>${cells(r)}</tr>`
      + ks.map(k => `<tr class="${go}kid d1" data-c="${esc(r.name)}" data-k="${esc(k.name)}"><td class="nm">${nm(k.name)}${o.tag ? o.tag(k) : ''}</td>${cells(k)}</tr>`).join(''); };
  const pick = (rows, tr) => { const r = rows.find(x => x.name === tr.dataset.c); return r && tr.dataset.k != null ? (r.kids || []).find(k => k.name === tr.dataset.k) : r; };
  const wire = (tr, open) => { const n = tr.dataset.c, kid = tr.dataset.k != null, g = tr.classList.contains('cgrp');
    const flip = e => { e.stopPropagation(); if (S.open.has(n)) S.open.delete(n); else S.open.add(n); draw(); const x = [...$('#cst').querySelectorAll('tr.cgrp')].find(t => t.dataset.c === n); if (x) x.querySelector('.tg').focus({ preventScroll: true }); };
    const nameB = tr.querySelector('.cn'), all1 = tr.querySelector('[data-all]'); const act = g ? flip : e => { e.stopPropagation(); open(kid); };
    if (nameB) nameB.onclick = act; else tr.onclick = act; if (g) tr.querySelector('.tg').onclick = flip; if (all1) all1.onclick = e => { e.stopPropagation(); open(false); }; };
  /* the ledger sheet of the Excel file: one line per Tally ledger, under its customer */
  const ledAoa = (hd, rs, xc) => grps.length ? [['Customer', 'Ledger', ...hd], ...rs.flatMap(r => (r.kids || [r]).map(k => [r.name, k.kind === 'debtor' || k.kind === 'other' ? k.name : '', ...xc(k)]))] : null;
  const T = k => all.reduce((s, r) => s + r[k], 0); const diff = T('net') - R.rev;
  const cols = csCols(all); const pk = csPicker(M);
  el.innerHTML = `<div class="view">${head('Customer-wise Sales', `${esc(M.company)} · ${esc(A.periodLabel())} · from sales invoices, credit notes and sales journals in Tally`)}
   ${pk.html}
   <div class="tiles t6">${U.tile('Customers', U.num(all.length), grps.length ? `${U.num(all.length - grps.length + nLed)} Tally ledgers with sales` : 'with sales in the period')}${U.tile('Invoices', U.num(T('inv')), `${U.num(all.reduce((s, r) => s + r.cn, 0))} credit notes`)}${U.tile('Gross sales', U.cmp(T('gross')))}${U.tile('Net sales', U.cmp(T('net')), `<span>equals P&L net revenue</span>${A.prevRange() && window.IN ? IN.vs(T('net'), E.pl(M, A.prevRange()[0], A.prevRange()[1]).rev, { lab: A.rangeLabel(...A.prevRange()), showPrev: false }) : ''}`, { go: '#/pl', v: T('net') })}${U.tile('GST', U.cmp(T('gst')), 'on invoices, net of credit notes')}${U.tile('Total invoice value', U.cmp(T('tot')))}</div>
   ${Math.abs(diff) < 1 ? `<div class="notice good">Reconciled: net sales of all customers (${U.inr(T('net'))}) equal net revenue in the Profit &amp; Loss for ${esc(A.periodLabel())}. Gross sales, returns, discounts and adjustments match the P&amp;L lines one for one.</div>` : `<div class="notice bad"><b>Does not reconcile:</b> customer net sales ${U.inr(T('net'))} vs P&amp;L net revenue ${U.inr(R.rev)} (difference ${U.inr(diff)}).</div>`}
   ${window.PG && !tgOn ? PG.hint(M, 'ar') : ''}<div class="panel tpanel"><div class="tbar">${U.seg('csv', CS_VIEWS, S.view)}<select class="sm" id="csm" aria-label="Measure"${S.view === 'sum' ? ' hidden' : ''}>${CS_MEAS.map(([k, l]) => `<option value="${k}"${k === S.meas ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${window.PG ? PG.toggle('ar', tgOn) : ''}<label class="sch">${I.search}<input id="csq" placeholder="Search customer or ledger" value="${esc(S.q)}"></label><span class="sp"></span><span class="hint" id="cscnt"></span>${xbtn()}</div><div id="csnote"></div><div class="tscroll" id="cst"></div>
   <p class="tfoot" id="csfoot"></p></div></div>`;
  pk.bind(el);
  const footSum = `${grps.length ? 'A customer with several Tally ledgers, for example one per GST registration, is one row: click it to list them. Grouping follows the groups under Sundry Debtors in Tally, and Settings › Customer & vendor groups where you have set one. ' : 'Customer = the debtor ledger on the voucher. '} Gross sales are credits to sales ledgers; returns are credit notes and sales-return ledgers; GST is the output-tax lines of invoices and credit notes; total invoice value = net sales + GST${cols.some(c => c[0] === 'oth') ? ' + other lines such as round-off' : ''}. Click a ${grps.length ? 'ledger' : 'customer'} for its months, invoices and Tally vouchers.`;
  const th = (k, l, cur, dir, cls = '') => `<th class="${k === 'name' ? 'l' : ''}${cls}"><button class="lnk sortb${cur === k ? ' on' : ''}" data-s="${k}" aria-label="Sort by ${esc(l)}">${esc(l)}${cur === String(k) ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  let aoa = null, aoaL = null; const cls = `dt flat cs${grps.length ? ' hasg' : ''}`;
  const sumView = () => {
    const q = S.q; const rs = all.filter(hit); const by = (x, y) => S.sort === 'name' ? x.name.localeCompare(y.name) * -S.dir : (y[S.sort] - x[S.sort]) * -S.dir;
    rs.sort(by); rs.forEach(r => r.kids && r.kids.sort(by));
    const t = k => rs.reduce((s, r) => s + r[k], 0);
    $('#cscnt').textContent = `${rs.length} customers`; $('#csnote').innerHTML = ''; $('#csfoot').textContent = footSum;
    $('#cst').innerHTML = `<table class="${cls}"><thead><tr>${th('name', 'Customer', S.sort, S.dir)}${cols.map(c => th(c[0], c[1], S.sort, S.dir)).join('')}</tr></thead><tbody>${rs.map(r => row(r, x => cols.map(c => `<td class="${x[c[0]] < -0.5 ? 'neg' : ''}${c[2] === 'b' ? ' em' : ''}">${csCell(c, x[c[0]])}</td>`).join(''), { go: 1 })).join('') || `<tr><td class="empty" colspan="${cols.length + 1}">No customer matches</td></tr>`}</tbody>
      <tfoot><tr><td>Total${q ? ' (filtered)' : ''}</td>${cols.map(c => `<td>${csCell(c, t(c[0]))}</td>`).join('')}</tr></tfoot></table>`;
    $('#cst').querySelectorAll('tr[data-c]').forEach(tr => wire(tr, kid => { const r = pick(all, tr); if (!kid && prof(r)) location.hash = PG.href('ar', r.name); else U.drill(P.custLevel(r, a, b)); }));
    $('#cst').querySelectorAll('.sortb').forEach(x => x.onclick = () => { S.dir = S.sort === x.dataset.s ? -S.dir : -1; S.sort = x.dataset.s; draw(); });
    aoaL = ledAoa(cols.map(c => c[1]), rs, r => cols.map(c => Math.round(r[c[0]])));
    aoa = [['Customer', ...cols.map(c => c[1])], ...rs.map(r => [r.name, ...cols.map(c => Math.round(r[c[0]]))]), ['Total', ...cols.map(c => Math.round(t(c[0])))]];
  };
  /* month-on-month / quarter-on-quarter: one column per month or FY quarter in the period */
  const perView = () => {
    const mk = S.meas, ml = CS_MEAS.find(x => x[0] === mk)[1], isN = mk === 'inv'; const fmt = v => isN ? U.num(v) : U.inr(v);
    const val = (x, k) => k === 'inv' ? (M.V[x.v].bt === 'sales' ? 1 : 0) : x[k];
    const bk = []; for (let k = a; k <= b; k++) { const key = S.view === 'mom' ? String(k) : fyQ(M, k).key; const l = S.view === 'mom' ? M.months[k].label : fyQ(M, k).l; const last = bk[bk.length - 1]; if (last && last.key === key) last.b = k; else bk.push({ key, l, a: k, b: k }); }
    if (S.view === 'qoq') bk.forEach(q => { const full = [0, 1, 2].every(d => { const k = q.a + d; return k <= q.b; }) && q.b - q.a === 2; if (!full) q.l += ' (part)'; });
    const bi = {}; bk.forEach((q, i) => { for (let k = q.a; k <= q.b; k++) bi[k] = i; });
    const mk1 = r => { const vals = bk.map(() => 0); r.vs.forEach(x => vals[bi[M.V[x.v].m]] += val(x, mk)); const tot = vals.reduce((s, v) => s + v, 0); const n = vals.length; const chg = n > 1 ? U.chg(vals[n - 1], vals[n - 2]) : null; return { name: r.name, kind: r.kind, auto: r.auto, n: r.n, vals, tot, chg, kids: r.kids && r.kids.map(mk1) }; };
    const rows = all.map(mk1); const q = S.q; const rs = rows.filter(hit);
    const key = x => S.vsort === 'name' ? 0 : S.vsort === 'tot' ? x.tot : S.vsort === 'chg' ? (x.chg ?? -Infinity) : x.vals[+S.vsort] ?? 0;
    const by = (x, y) => S.vsort === 'name' ? x.name.localeCompare(y.name) * -S.vdir : (key(y) - key(x)) * -S.vdir; rs.sort(by); rs.forEach(r => r.kids && r.kids.sort(by));
    const t = i => rs.reduce((s, r) => s + (i === 'tot' ? r.tot : r.vals[i]), 0);
    const word = S.view === 'mom' ? 'month' : 'quarter'; const lastL = bk.length > 1 ? `${bk[bk.length - 1].l.replace(' (part)', '')} vs ${bk[bk.length - 2].l.replace(' (part)', '')}` : '';
    $('#cscnt').textContent = `${rs.length} customers · ${bk.length} ${word}${bk.length > 1 ? 's' : ''}`;
    $('#csnote').innerHTML = bk.length < 2 ? `<div class="notice" style="margin:12px 16px">The period has one ${word}. Choose a longer period above to compare ${word} on ${word}.</div>` : '';
    $('#csfoot').textContent = `${ml} by ${word}${S.view === 'qoq' ? ' (financial-year quarters, April start; “part” = the period covers only some months of it)' : ''}. Change compares the last two ${word}s. Click a customer for its detail, or a figure for that ${word}'s invoices.`;
    const plRow = mk === 'net' && !q ? bk.map(x => E.pl(M, x.a, x.b).rev) : null;
    $('#cst').innerHTML = `<table class="${cls}"><thead><tr>${th('name', 'Customer', S.vsort, S.vdir)}${bk.map((x, i) => th(String(i), x.l, S.vsort, S.vdir)).join('')}${th('tot', 'Total', S.vsort, S.vdir)}${bk.length > 1 ? th('chg', `Change ${lastL}`, S.vsort, S.vdir) : ''}</tr></thead><tbody>
      ${rs.map(x => row(x, r => `${r.vals.map((v, i) => `<td class="${v < -0.5 ? 'neg' : ''}">${Math.abs(v) >= 0.5 ? `<span class="amt" role="button" tabindex="0" data-i="${i}">${fmt(v)}</span>` : '–'}</td>`).join('')}<td class="em${r.tot < -0.5 ? ' neg' : ''}">${fmt(r.tot)}</td>${bk.length > 1 ? `<td>${U.delta(r.chg, mk === 'ret' ? 'down' : 'up')}</td>` : ''}`)).join('') || `<tr><td class="empty" colspan="${bk.length + 3}">No customer matches</td></tr>`}</tbody>
      <tfoot><tr><td>Total${q ? ' (filtered)' : ''}</td>${bk.map((x, i) => `<td>${fmt(t(i))}</td>`).join('')}<td>${fmt(t('tot'))}</td>${bk.length > 1 ? `<td>${U.delta(U.chg(t(bk.length - 1), t(bk.length - 2)), mk === 'ret' ? 'down' : 'up')}</td>` : ''}</tr>
      ${plRow ? `<tr class="plrec"><td>P&amp;L net revenue</td>${plRow.map((v, i) => `<td title="${Math.abs(v - t(i)) < 1 ? 'Matches the customer total' : 'Differs from the customer total'}">${U.inr(v)} ${Math.abs(v - t(i)) < 1 ? '<span class="ok">✓</span>' : '<span class="dn">≠</span>'}</td>`).join('')}<td>${U.inr(plRow.reduce((s, v) => s + v, 0))}</td>${bk.length > 1 ? '<td></td>' : ''}</tr>` : ''}</tfoot></table>`;
    $('#cst').querySelectorAll('tr[data-c]').forEach(tr => { wire(tr, kid => { const r = pick(all, tr); if (!kid && prof(r)) location.hash = PG.href('ar', r.name); else U.drill(P.custLevel(r, a, b)); });
      tr.querySelectorAll('.amt').forEach(s => { const go = () => { const x = bk[+s.dataset.i]; const rr = pick(rowsOf(x.a, x.b), tr); if (rr) U.drill(P.custLevel(rr, x.a, x.b)); }; s.onclick = go; s.onkeydown = e => { if (e.key === 'Enter') go(); }; }); });
    $('#cst').querySelectorAll('.sortb').forEach(x => x.onclick = () => { S.vdir = S.vsort === x.dataset.s ? -S.vdir : -1; S.vsort = x.dataset.s; draw(); });
    const hd = [...bk.map(x => x.l), 'Total', ...(bk.length > 1 ? [`Change % ${lastL}`] : [])], xc = r => [...r.vals.map(v => Math.round(v)), Math.round(r.tot), ...(bk.length > 1 ? [r.chg == null ? '' : +r.chg.toFixed(1)] : [])]; aoaL = ledAoa(hd, rs, xc);
    aoa = [['Customer', ...hd], ...rs.map(r => [r.name, ...xc(r)]), ['Total', ...bk.map((x, i) => Math.round(t(i))), Math.round(t('tot'))]];
    if (plRow) aoa.push(['P&L net revenue', ...plRow.map(v => Math.round(v)), Math.round(plRow.reduce((s, v) => s + v, 0))]);
  };
  /* this period against the previous period of the same length */
  const cmpView = () => {
    const mk = S.meas, ml = CS_MEAS.find(x => x[0] === mk)[1], isN = mk === 'inv'; const fmt = v => isN ? U.num(v) : U.inr(v);
    const pr = A.prevRange();
    if (!pr) { $('#cscnt').textContent = ''; $('#csfoot').textContent = ''; $('#cst').innerHTML = ''; $('#csnote').innerHTML = `<div class="notice warn" style="margin:12px 16px">No earlier period to compare: the books start ${esc(M.months[0].label)} and the selected period (${esc(A.periodLabel())}) has no ${A.span()}-month period before it. Pick a later or shorter period above, for example Last 3 months.</div>`; aoa = aoaL = null; return; }
    const prev = rowsOf(pr[0], pr[1]);
    const join = (cs, ps, deep) => { const pm = new Map(ps.map(r => [r.name, r])), cm = new Map(cs.map(r => [r.name, r])); return [...new Set([...cm.keys(), ...pm.keys()])].map(n => { const c = cm.get(n), p = pm.get(n); const kids = deep && (c || p).kind === 'grp' ? join(c ? c.kids : [], p ? p.kids : [], false) : undefined; const cv = c ? c[mk] : 0, pv = p ? p[mk] : 0; return { name: n, kind: (c || p).kind, auto: (c || p).auto, n: kids ? kids.length : 1, kids, cv, pv, d: cv - pv, chg: U.chg(cv, pv), tag: !p ? 'New' : !c ? 'No sales now' : '' }; }); };
    const rows = join(all, prev, true); const q = S.q; const rs = rows.filter(hit);
    const key = x => ({ cv: x.cv, pv: x.pv, d: x.d, chg: x.chg ?? -Infinity, tot: x.cv })[S.vsort] ?? x.cv;
    const by = (x, y) => S.vsort === 'name' ? x.name.localeCompare(y.name) * -S.vdir : (key(y) - key(x)) * -S.vdir; rs.sort(by); rs.forEach(r => r.kids && r.kids.sort(by));
    const t = k => rs.reduce((s, r) => s + r[k], 0); const curL = A.periodLabel(), prL = A.rangeLabel(pr[0], pr[1]);
    $('#cscnt').textContent = `${rs.length} customers · ${rows.filter(r => r.tag === 'New').length} new · ${rows.filter(r => r.tag === 'No sales now').length} with no sales now`;
    $('#csnote').innerHTML = ''; $('#csfoot').textContent = `${ml}: ${curL} against ${prL}, the ${A.span()} month${A.span() > 1 ? 's' : ''} before it. “New” = no sales in the previous period. Click a figure for that period's invoices.`;
    const good = mk === 'ret' ? 'down' : 'up';
    $('#cst').innerHTML = `<table class="${cls}"><thead><tr>${th('name', 'Customer', S.vsort, S.vdir)}${th('cv', curL, S.vsort, S.vdir)}${th('pv', prL, S.vsort, S.vdir)}${th('d', 'Change', S.vsort, S.vdir)}${th('chg', 'Change %', S.vsort, S.vdir)}</tr></thead><tbody>
      ${rs.map(x => row(x, r => `<td class="em${r.cv < -0.5 ? ' neg' : ''}">${Math.abs(r.cv) >= 0.5 ? `<span class="amt" role="button" tabindex="0" data-p="c">${fmt(r.cv)}</span>` : '–'}</td><td class="${r.pv < -0.5 ? 'neg' : ''}">${Math.abs(r.pv) >= 0.5 ? `<span class="amt" role="button" tabindex="0" data-p="p">${fmt(r.pv)}</span>` : '–'}</td><td class="${r.d < -0.5 ? 'neg' : ''}">${fmt(r.d)}</td><td>${U.delta(r.chg, good)}</td>`, { tag: r => r.tag ? ` <span class="pill ${r.tag === 'New' ? 'p-good' : 'p-mute'}">${r.tag}</span>` : '' })).join('') || '<tr><td class="empty" colspan="5">No customer matches</td></tr>'}</tbody>
      <tfoot><tr><td>Total${q ? ' (filtered)' : ''}</td><td>${fmt(t('cv'))}</td><td>${fmt(t('pv'))}</td><td>${fmt(t('d'))}</td><td>${U.delta(U.chg(t('cv'), t('pv')), good)}</td></tr></tfoot></table>`;
    $('#cst').querySelectorAll('tr[data-c]').forEach(tr => { const c = pick(all, tr), p = pick(prev, tr); wire(tr, kid => { const r = c || p; if (!kid && prof(r)) { location.hash = PG.href('ar', r.name); return; } U.drill(P.custLevel(r, c ? a : pr[0], c ? b : pr[1])); });
      tr.querySelectorAll('.amt').forEach(s => { const go = () => s.dataset.p === 'c' ? U.drill(P.custLevel(c, a, b)) : U.drill(P.custLevel(p, pr[0], pr[1])); s.onclick = go; s.onkeydown = e => { if (e.key === 'Enter') go(); }; }); });
    $('#cst').querySelectorAll('.sortb').forEach(x => x.onclick = () => { S.vdir = S.vsort === x.dataset.s ? -S.vdir : -1; S.vsort = x.dataset.s; draw(); });
    const hd = [curL, prL, 'Change', 'Change %', 'Note'], xc = r => [Math.round(r.cv), Math.round(r.pv), Math.round(r.d), r.chg == null ? '' : +r.chg.toFixed(1), r.tag]; aoaL = ledAoa(hd, rs, xc);
    aoa = [['Customer', ...hd], ...rs.map(r => [r.name, ...xc(r)]), ['Total', Math.round(t('cv')), Math.round(t('pv')), Math.round(t('d')), '']];
  };
  const draw = () => { $('#csm').hidden = S.view === 'sum'; (S.view === 'sum' ? sumView : S.view === 'cmp' ? cmpView : perView)(); };
  draw(); if (window.PG) PG.bindToggle(el, 'ar');
  U.bindSeg(el, 'csv', v => { S.view = v; if (v === 'cmp' && !['cv', 'pv', 'd', 'chg', 'name'].includes(S.vsort)) S.vsort = 'cv'; if (v !== 'cmp' && ['cv', 'pv', 'd'].includes(S.vsort)) S.vsort = 'tot'; el.querySelectorAll('#csv button').forEach(x => x.classList.toggle('on', x.dataset.v === v)); draw(); });
  $('#csm').onchange = e => { S.meas = e.target.value; draw(); };
  $('#csq').oninput = e => { S.q = e.target.value; draw(); };
  $('#xl').onclick = () => { const vl = CS_VIEWS.find(x => x[0] === S.view)[1]; const sheets = []; if (aoa) sheets.push({ name: vl.slice(0, 28), aoa }); const xl = aoaL ? { name: S.view === 'sum' ? 'Ledgers' : `${vl} ledgers`.slice(0, 31), aoa: aoaL } : null; if (xl && S.view !== 'sum') sheets.push(xl);
    sheets.push({ name: 'Summary', aoa: [['Customer', ...cols.map(c => c[1])], ...all.slice().sort((x, y) => y.net - x.net).map(r => [r.name, ...cols.map(c => Math.round(r[c[0]]))]), ['Total', ...cols.map(c => Math.round(T(c[0])))]] });
    if (xl && S.view === 'sum') sheets.push(xl);
    sheets.push({ name: 'Invoices', aoa: [['Customer', 'Ledger', 'Date', 'Voucher type', 'Voucher no.', ...CS_COLS.slice(1).map(c => c[1])], ...all.flatMap(r => r.vs.map(x => { const v = M.V[x.v]; return [r.name, (r.kids ? (r.kids.find(k => k.vs.includes(x)) || {}).name : r.name) || '', v.d, v.t, v.n, ...CS_COLS.slice(1).map(c => +x[c[0]].toFixed(2))]; }))] });
    U.excel(S.view === 'sum' ? sheets.slice(1) : sheets, `Customer-wise sales ${vl} ${A.periodLabel()}`); };
};
/* one customer: months, then every invoice / credit note, then the Tally voucher */
P.custLevel = (r, a, b) => {
  const M = A.M; const cols = CS_COLS.slice(1).filter(c => c[2] !== 'opt' || Math.abs(r[c[0]]) >= 0.5);
  const months = []; for (let k = a; k <= b; k++) { const vs = r.vs.filter(x => M.V[x.v].m === k); if (!vs.length) continue; const o = { l: M.months[k].label, inv: vs.filter(x => M.V[x.v].bt === 'sales').length }; cols.forEach(c => { if (c[0] !== 'inv') o[c[0]] = vs.reduce((s, x) => s + x[c[0]], 0); }); months.push(o); }
  const vcols = cols.filter(c => c[0] !== 'inv');
  return { kind: 'html', title: r.name, crumb: r.name, sub: `${KINDSUB[r.kind] || 'Customer'} · ${A.rangeLabel(a, b)}`,
    stats: `<div class="dstats"><div><span>Invoices</span><b>${U.num(r.inv)}</b></div><div><span>Credit notes</span><b>${U.num(r.cn)}</b></div><div><span>Net sales</span><b class="${r.net < 0 ? 'neg' : ''}">${U.cmp(r.net)}</b></div><div><span>Total invoice value</span><b>${U.cmp(r.tot)}</b></div></div>`,
    html() {
      const lvl = this;
      lvl._aoa = () => [['Date', 'Voucher type', 'Voucher no.', ...vcols.map(c => c[1])], ...r.vs.map(x => { const v = M.V[x.v]; return [v.d, v.t, v.n, ...vcols.map(c => +x[c[0]].toFixed(2))]; })];
      const q = (lvl.q || '').toLowerCase(); const vs = r.vs.filter(x => { const v = M.V[x.v]; return !q || (v.t + ' ' + v.n + ' ' + v.d).toLowerCase().includes(q); });
      return `${r.li != null ? `<div class="dtools"><button class="btn sm" data-led="1">Open ledger statement</button><button class="btn sm" data-lines="1">All ledger lines on these vouchers</button><span class="sp" style="flex:1"></span><button class="btn sm" data-x="1">${I.dl}Excel</button></div>` : `<div class="dtools"><button class="btn sm" data-lines="1">All ledger lines on these vouchers</button><span class="sp" style="flex:1"></span><button class="btn sm" data-x="1">${I.dl}Excel</button></div>`}
      <h4 class="dsec">By month</h4>
      <div class="tscroll"><table class="dt"><thead><tr><th class="l">Month</th>${cols.map(c => `<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${months.map(o => `<tr><td class="l">${esc(o.l)}</td>${cols.map(c => `<td class="${o[c[0]] < -0.5 ? 'neg' : ''}">${csCell(c, o[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td>${cols.map(c => `<td>${csCell(c, r[c[0]])}</td>`).join('')}</tr></tfoot></table></div>
      <h4 class="dsec">Invoices and credit notes <span class="mut">· ${U.num(r.vs.length)} voucher${r.vs.length === 1 ? '' : 's'}</span></h4>
      <div class="dtools"><input type="search" placeholder="Search voucher no., type or date" value="${esc(lvl.q || '')}" aria-label="Search vouchers"></div>
      <div class="tscroll"><table class="dt lines"><thead><tr><th>Date</th><th class="l">Voucher</th>${vcols.map(c => `<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${vs.slice(0, 500).map(x => { const v = M.V[x.v]; return `<tr class="go" data-v="${v.i}"><td>${U.date(v.d)}</td><td class="l tx"><button class="vlink" data-v="${v.i}">${esc(v.t)}${v.n ? ' · ' + esc(v.n) : ''}</button></td>${vcols.map(c => `<td class="${x[c[0]] < -0.5 ? 'neg' : ''}">${U.inr(x[c[0]])}</td>`).join('')}</tr>`; }).join('') || `<tr><td class="empty" colspan="${vcols.length + 2}">No voucher matches</td></tr>`}</tbody></table></div>
      ${vs.length > 500 ? `<p class="dfoot">Showing 500 of ${vs.length}; use search or Excel for the rest.</p>` : ''}<p class="dfoot">Click a voucher for every ledger line and its Day Book row in the Tally export.</p>`;
    },
    bind(el) {
      const lvl = this; const led = el.querySelector('[data-led]'); if (led) led.onclick = () => U.drill(A.ledgerLevel(r.li, a, b), false);
      el.querySelector('[data-lines]').onclick = () => { const ps = []; const set = new Set(r.vs.map(x => x.v)); for (let p = 0; p < M.P.n; p++) if (set.has(M.P.v[p])) ps.push(p); U.drill({ kind: 'list', title: `${r.name}: ledger lines`, crumb: 'Ledger lines', sub: A.rangeLabel(a, b), posts: ps }, false); };
      const inp = el.querySelector('.db input[type=search]'); if (inp) inp.oninput = () => { lvl.q = inp.value; const pos = inp.selectionStart; U.drillRender(); const i2 = document.querySelector('#drill .db input[type=search]'); i2.focus(); i2.setSelectionRange(pos, pos); };
    } };
};
P.thinMonth = (M, b) => { if (b < 3) return ''; const g = ['purch', 'dexp', 'emp', 'rent'].filter(h => Math.abs(E.pl(M, b, b)[h]) < 1 && [1, 2, 3].every(k => Math.abs(E.pl(M, b - k, b - k)[h]) > 1)).map(h => E.HEADS[h].l.toLowerCase()); return g.join(', '); };
P.cashLevel = b => { const M = A.M; const ids = M.L.filter(l => l.head === 'cash').map(l => l.i); const t = b < 0 ? `Cash and bank, opening ${U.date(M.months[0].from)}` : `Cash and bank as at ${U.date(M.months[b].to)}`;
  return { kind: 'list', title: t, crumb: 'Cash and bank', word: 'Ledgers', col: 'Ledger', rows: ids.map(i => ({ l: M.L[i].n, sub: M.L[i].parent, v: BM.closeOf(M, i, b), n: null, go: () => A.ledgerLevel(i, b < 0 ? 0 : A.fyStart(b), Math.max(0, b)) })).filter(r => Math.abs(r.v) >= 0.5).sort((p, q) => Math.abs(q.v) - Math.abs(p.v)) }; };
})();
