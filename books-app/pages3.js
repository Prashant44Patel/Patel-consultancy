/* Pages: stock updates, manual adjustments, audit trail, bank balances, users and the customisable dashboard.
   Manual values never touch the Tally data: they live in the company's settings (cfg.stock, cfg.adj) and the
   engine adds them as their own ledgers and vouchers, so every report counts them once. */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON, st = A.st;
const now = () => new Date().toISOString();
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const when = s => s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const amt = s => { s = String(s ?? '').replace(/[,₹\s]/g, '').replace(/^[−–]/, '-'); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : NaN; };
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${U.inr(Math.abs(v), { zero: true })}`;
const clone = o => JSON.parse(JSON.stringify(o || null));
const draftM = patch => E.model(A.co.ds, Object.assign({}, A.cfg(), patch));
const noRight = what => `<div class="notice">Your role, ${esc(A.user().role)}, can see ${what} but not change them. Super Admin, Finance Manager and Accountant can. Switch person at the top right.</div>`;

/* ---------- modal: a small form or confirmation; resolves the submit value, or null when cancelled ---------- */
U.modal = ({ title, body, ok = 'Save', cancel = 'Cancel', danger, wide, bind, submit }) => new Promise(res => {
  const m = $('#modal'), bx = m.querySelector('.mbox'); const prev = document.activeElement;
  bx.className = 'mbox' + (wide ? ' wide' : '');
  bx.innerHTML = `<div class="mh"><h2 id="mtitle">${esc(title)}</h2><button type="button" class="mx" aria-label="Close">×</button></div><form class="mb" novalidate>${body}<div class="merr" role="alert" hidden></div><div class="mf"><button type="button" class="btn" data-c>${esc(cancel)}</button>${ok ? `<button type="submit" class="btn pri${danger ? ' danger' : ''}">${esc(ok)}</button>` : ''}</div></form>`;
  m.hidden = false; document.body.classList.add('modalopen');
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  const done = v => { m.hidden = true; document.body.classList.remove('modalopen'); bx.innerHTML = ''; document.removeEventListener('keydown', key, true); m.onclick = null; if (prev && prev.focus) try { prev.focus(); } catch (e) { } res(v); };
  document.addEventListener('keydown', key, true);
  bx.querySelector('.mx').onclick = () => done(null); bx.querySelector('[data-c]').onclick = () => done(null);
  m.onclick = e => { if (e.target === m) done(null); };
  if (bind) bind(bx);
  bx.querySelector('form').onsubmit = e => { e.preventDefault(); const v = submit ? submit(bx) : true; if (typeof v === 'string') { const er = bx.querySelector('.merr'); er.textContent = v; er.hidden = false; return; } done(v); };
  const f = bx.querySelector('input,select,textarea') || bx.querySelector('button[type=submit]'); if (f) f.focus();
});
const fld = (id, label, ctl, hint) => `<label class="fl" for="${id}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ''}</label>`;
const cmpRows = rows => `<table class="dt flat mcmp"><thead><tr><th class="l"></th><th>Now</th><th>After</th><th>Change</th></tr></thead><tbody>${rows.map(([l, x, y, pct]) => { const d = (y ?? 0) - (x ?? 0); return `<tr class="${Math.abs(d) >= (pct ? 0.05 : 0.5) ? 'chg' : ''}"><td class="l">${esc(l)}</td><td>${pct ? U.pct(x) : U.inr(x, { zero: true })}</td><td>${pct ? U.pct(y) : U.inr(y, { zero: true })}</td><td>${pct ? (x == null || y == null ? '–' : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pts`) : Math.abs(d) < 0.5 ? '–' : signed(d)}</td></tr>`; }).join('')}</tbody></table>`;

/* ---------- Adjustments area ---------- */
P.adjust = (el, tab = 'entries', id) => {
  const T = [['stock', 'Stock updates'], ['entries', 'Manual adjustments'], ['audit', 'Audit trail']];
  const sub = { stock: 'Opening and closing stock per month: the Tally value, any value you enter, and the one the reports use.', entries: `Figures as Tally has them, your adjustments, and the final figures every report shows · ${esc(A.periodLabel())}`, audit: 'Every change to stock values, adjustments, mapping, templates and people, newest first.' }[tab] || '';
  el.innerHTML = `<div class="view">${head({ stock: 'Stock updates', entries: 'Manual adjustments', audit: 'Audit trail' }[tab] || 'Adjustments', sub)}<nav class="tabs" aria-label="Adjustments">${T.map(([k, l]) => `<a href="#/adjust/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="adjb"></div></div>`;
  const b = $('#adjb');
  if (tab === 'stock') return stockPage(b);
  if (tab === 'audit') return P.auditTable(b);
  return entriesPage(b, id);
};

/* ----- stock ----- */
const stockPage = el => {
  const M = A.M, M0 = A.sysM(), c = A.cfg(), so = c.stock || {}, can = A.can('stock');
  const gp = M.months.map((_, k) => E.pl(M, k, k).gp - E.pl(M0, k, k).gp);
  const tag = (v, man) => man != null ? '<span class="pill p-acc">entered</span>' : v == null ? '<span class="pill p-mute">not in Tally</span>' : '';
  const last = k => { const x = k < 0 ? so.open0 : so.close && so.close[M.months[k].key]; return x && x.v != null ? `${esc(x.by || '')}<small class="mut">${esc(when(x.at))}${x.note ? ' · ' + esc(x.note) : ''}</small>` : '<span class="na">–</span>'; };
  const rows = M.months.map((m, k) => {
    const oT = k === 0 ? M.stockSys.open0 : M0.stockOpenAt(k), oU = M.stockOpenAt(k), oMan = k === 0 ? M.stockMan.open0 : null;
    const cT = M.stockSys.close[k], cMan = M.stockMan.close[k], cU = M.stockCloseAt(k);
    const eb = (w, t) => can ? `<button class="btn sm sted" data-e="${w}" data-k="${k}" title="${esc(t)}" aria-label="${esc(t)}">${I.edit || ''}Edit</button>` : '';
    return `<tr class="${cMan != null || oMan != null ? 'man' : ''}"><td class="nm">${esc(m.long)}</td>
     <td>${U.inr(oT, { zero: true })}</td><td>${k === 0 ? (oMan != null ? U.inr(oMan, { zero: true }) : '<span class="na">–</span>') : `<span class="na" title="A month opens with the previous month's closing stock">= ${esc(M.months[k - 1].label)} closing</span>`}${eb('open', k === 0 ? 'Change the opening stock of ' + m.long : 'Opening stock of ' + m.long + ' is the closing stock of ' + M.months[k - 1].long + ': this changes that value')}</td><td class="u">${U.inr(oU, { zero: true })}${k === 0 ? tag(oT, oMan) : ''}</td>
     <td>${cT == null ? '<span class="na">not supplied</span>' : U.inr(cT, { zero: true })}</td><td>${cMan != null ? U.inr(cMan, { zero: true }) : '<span class="na">–</span>'}${eb('close', 'Change the closing stock of ' + m.long)}</td><td class="u">${U.inr(cU, { zero: true })}${tag(cT, cMan)}</td>
     <td class="${gp[k] < -0.5 ? 'neg' : ''}">${Math.abs(gp[k]) < 0.5 ? '<span class="na">–</span>' : signed(gp[k])}</td>
     <td class="l nr who2">${k === 0 && oMan != null ? last(-1) + '<br>' : ''}${last(k)}</td>
     <td class="l nr acts">${can ? `${cMan != null ? `<button class="lnk" data-r="close" data-k="${k}">Closing: use Tally</button>` : ''}${k === 0 && oMan != null ? `<button class="lnk" data-r="open" data-k="0">Opening: use Tally</button>` : ''}` : ''}</td></tr>`;
  }).join('');
  el.innerHTML = `${can ? '' : noRight('stock values')}
  ${M.stockKnown ? '' : '<div class="notice warn">Tally supplied no closing stock for these months, so cost of goods sold has no change in inventory until you enter closing stock here.</div>'}
  <div class="panel tpanel"><div class="tbar"><span class="hint">Use <b>Edit</b> under Opening or Closing stock on any month. A month's opening stock is the previous month's closing stock, so editing a later month's opening updates that closing value and both months change together.</span><span class="sp"></span><button class="btn sm" id="xl">${I.dl}Excel</button></div>
  <div class="tscroll"><table class="dt flat stk"><thead><tr><th class="l" rowspan="2">Month</th><th colspan="3" class="grp">Opening stock</th><th colspan="3" class="grp">Closing stock</th><th rowspan="2">Effect on gross profit</th><th class="l" rowspan="2">Last change</th><th class="l" rowspan="2"></th></tr>
  <tr><th>Tally</th><th>Entered</th><th>Used</th><th>Tally</th><th>Entered</th><th>Used</th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="tfoot">“Used” flows into the P&L (change in inventory and cost of goods sold), gross profit and margins, MIS, Company MIS, the balance sheet (inventory, and reserves for a revised opening stock) and the cash flow statement. Tally's own values are never changed.</div></div>`;
  el.querySelectorAll('[data-e]').forEach(x => x.onclick = () => { const k = +x.dataset.k; if (x.dataset.e === 'open' && k > 0) editStock('close', k - 1, false, k); else editStock(x.dataset.e, k); });
  el.querySelectorAll('[data-r]').forEach(x => x.onclick = () => editStock(x.dataset.r, +x.dataset.k, true));
  $('#xl').onclick = () => U.excel([{ name: 'Stock values', aoa: [['Month', 'Opening (Tally)', 'Opening (entered)', 'Opening used', 'Closing (Tally)', 'Closing (entered)', 'Closing used', 'Effect on gross profit'], ...M.months.map((m, k) => [m.long, Math.round(k === 0 ? M.stockSys.open0 : M0.stockOpenAt(k)), k === 0 && M.stockMan.open0 != null ? Math.round(M.stockMan.open0) : '', Math.round(M.stockOpenAt(k)), M.stockSys.close[k] == null ? '' : Math.round(M.stockSys.close[k]), M.stockMan.close[k] == null ? '' : Math.round(M.stockMan.close[k]), Math.round(M.stockCloseAt(k)), Math.round(gp[k])])] }], 'Stock values');
};
const editStock = async (which, k, revert, forOpen) => {
  if (!A.can('stock')) return U.toast('Your role cannot change stock values');
  const M = A.M, m = M.months[k], c = A.cfg(); const isO = which === 'open';
  const tally = isO ? M.stockSys.open0 : M.stockSys.close[k], cur = isO ? M.stockOpenAt(0) : M.stockCloseAt(k), man = isO ? M.stockMan.open0 : M.stockMan.close[k];
  const what = forOpen != null ? `Opening stock · ${M.months[forOpen].long} (= closing stock · ${m.long})` : `${isO ? 'Opening' : 'Closing'} stock · ${m.long}`;
  const info = `<dl class="mdl"><dt>Tally value</dt><dd>${tally == null ? 'not supplied' : U.inr(tally, { zero: true })}</dd><dt>Value used now</dt><dd>${U.inr(cur, { zero: true })}${man != null ? ' (entered)' : ''}</dd></dl>`;
  const f = await U.modal({ title: revert ? `Go back to the Tally value: ${what}` : `Update ${what.replace(/^./, s => s.toLowerCase())}`, ok: 'Review',
    body: info + (revert ? '' : fld('sv', 'New value (₹)', `<input id="sv" class="in" inputmode="decimal" autocomplete="off" value="${man != null ? Math.round(man) : ''}" placeholder="${tally == null ? '' : Math.round(tally)}">`, 'Stock at cost, as at the last day of the month' + (isO ? ' before this month' : ''))) + fld('sr', 'Remarks', '<textarea id="sr" class="in" rows="3" placeholder="Why this value: physical count, valuation report, auditor\'s figure…"></textarea>', 'Required. Kept in the audit trail.'),
    submit: bx => { const note = bx.querySelector('#sr').value.trim(); let v = null; if (!revert) { v = amt(bx.querySelector('#sv').value); if (!isFinite(v)) return 'Enter the stock value as a number.'; if (v < 0) return 'Stock cannot be negative.'; if (Math.abs(v - cur) < 0.5 && man != null) return 'That is the value already in use.'; } if (note.length < 4) return 'Add remarks: say where this value comes from.'; return { v, note }; } });
  if (!f) return;
  const so = clone(c.stock) || {}; so.close = so.close || {};
  if (revert) { if (isO) delete so.open0; else delete so.close[m.key]; }
  else { const rec = { v: f.v, by: A.who(), at: now(), note: f.note }; if (isO) so.open0 = rec; else so.close[m.key] = rec; }
  const Md = draftM({ stock: so }); const newV = isO ? Md.stockOpenAt(0) : Md.stockCloseAt(k);
  const f0 = A.fyStart(k); const a1 = E.pl(M, k, k), b1 = E.pl(Md, k, k), ay = E.pl(M, f0, M.NM - 1), by = E.pl(Md, f0, M.NM - 1);
  const nxt = !isO && k < M.NM - 1 ? `<p class="hint">${esc(M.months[k + 1].long)} opens with this value, so its cost of goods sold moves the other way: across the year the change only shifts profit between months.</p>` : '';
  const ok = await U.modal({ title: 'Check and apply', ok: revert ? 'Use the Tally value' : 'Apply stock value', wide: true,
    body: `<p class="mlead"><b>${esc(what)}</b>: ${U.inr(cur, { zero: true })} → <b>${U.inr(newV, { zero: true })}</b>${revert ? ' (Tally value)' : ''}</p>
    ${cmpRows([[`Cost of goods sold · ${m.label}`, a1.cogs, b1.cogs], [`Gross profit · ${m.label}`, a1.gp, b1.gp], [`Gross margin · ${m.label}`, a1.gpp, b1.gpp, 1], [`Profit after tax · ${m.label}`, a1.pat, b1.pat], [`Profit after tax · ${M.months[f0].label} – ${M.months[M.NM - 1].label}`, ay.pat, by.pat], [`Inventory on the balance sheet · ${m.label}`, E.bs(M, k).stock, E.bs(Md, k).stock]])}
    ${nxt}<p class="hint">Remarks: ${esc(f.note)}</p>` });
  if (!ok) return;
  c.stock = so; A.log('Stock update', what, U.inr(cur, { zero: true }) + (man != null ? ' (entered)' : ' (Tally)'), U.inr(newV, { zero: true }) + (revert ? ' (Tally)' : ' (entered)'), f.note);
  await A.saveCfg(); A.rebuild(true); A.route(); U.toast(`${what} ${revert ? 'set back to Tally' : 'updated'}`);
};

/* ----- adjustments ----- */
const PLH = Object.keys(E.HEADS).filter(h => E.HEADS[h].st === 'pl'), BSH = Object.keys(E.HEADS).filter(h => E.HEADS[h].st === 'bs' && h !== 'dt');
const groupsOf = (M, h) => { const n = {}; M.L.forEach(l => { if (l.head === h && l.src !== 'adj' && l.parent) n[l.parent] = (n[l.parent] || 0) + 1 + M.byL[l.i].length / 1000; }); return Object.keys(n).sort((x, y) => n[y] - n[x]); };
const defOff = h => E.HEADS[h].st === 'bs' ? 'ocl' : ['sales', 'oinc', 'disc', 'ret'].includes(h) ? 'recv' : 'prov';
const headVal = (M, h, k) => E.HEADS[h].st === 'pl' ? E.ledgersOf(M, h).reduce((s, l) => s + E.sumL(M, l.i, k, k), 0) * (E.CR_HEADS.includes(h) ? -1 : 1) : E.bs(M, k)[h];
const desc = (M, x) => `${signed(+x.amt)} to ${E.HEADS[x.h].l}${x.grp ? ' (' + x.grp + ')' : ''}, ${(M.months.find(m => m.key === x.mk) || {}).long || x.mk}, offset ${E.HEADS[x.off].l}${x.offGrp ? ' (' + x.offGrp + ')' : ''}`;
const PLR = [['gross', 'Gross sales', 'sales'], ['disc', 'Less: sales discounts', 'disc'], ['ret', 'Less: sales returns', 'ret'], ['cn', 'Less: credit notes'], ['adj', 'Less: other sales adjustments'], ['rev', 'Net revenue', 0, 'tot'], ['purch', 'Purchases', 'purch'], ['dexp', 'Direct expenses', 'dexp'], ['dstock', 'Change in inventory'], ['cogs', 'Cost of goods sold', 0, 'tot'], ['gp', 'Gross profit', 0, 'tot'], ['gpp', 'Gross margin %', 0, 'pct'], ...E.OPEX.map(h => [h, E.HEADS[h].l, h]), ['opex', 'Total operating expenses', 0, 'tot'], ['ebitda', 'EBITDA', 0, 'tot'], ['ebitdap', 'EBITDA margin %', 0, 'pct'], ['oinc', 'Other income', 'oinc'], ['dep', 'Depreciation', 'dep'], ['ebit', 'EBIT', 0, 'tot'], ['fin', 'Finance cost', 'fin'], ['pbt', 'Profit before tax', 0, 'tot'], ['tax', 'Tax expense', 'tax'], ['pat', 'Profit after tax', 0, 'tot'], ['patp', 'Net margin %', 0, 'pct']];
P.origAdjTable = (a, b) => {
  const M = A.M, M0 = A.sysM(); const R0 = E.pl(M0, a, b), R1 = E.pl(M, a, b); const B0 = E.bs(M0, b), B1 = E.bs(M, b);
  const line = (id, l, x, y, cls, h) => { const pct = cls === 'pct'; const d = (y ?? 0) - (x ?? 0); const ch = Math.abs(d) >= (pct ? 0.05 : 0.5);
    return `<tr class="${cls || ''}${ch ? ' chg' : ''}${h ? ' go' : ''}"${h ? ` data-h="${h}"` : ''}><td class="nm">${esc(l)}</td><td>${pct ? U.pct(x) : U.inr(x)}</td><td>${!ch ? '<span class="na">–</span>' : pct ? `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pts` : signed(d)}</td><td class="tc">${pct ? U.pct(y) : U.inr(y)}</td></tr>`; };
  const pl = PLR.filter(([k, , , cls]) => cls || Math.abs(R0[k] || 0) >= 0.5 || Math.abs(R1[k] || 0) >= 0.5).map(([k, l, h, cls]) => line(k, l, R0[k], R1[k], cls, h)).join('');
  const bs = [...E.ASSETS.map(h => [h, E.HEADS[h].l]), ['assets', 'Total assets', 'tot'], ...E.LIABS.map(h => [h, E.HEADS[h].l]), ['liabs', 'Total equity and liabilities', 'tot'], ['diff', 'Difference', 'soft']].filter(([h, , cls]) => cls || Math.abs(B0[h]) >= 0.5 || Math.abs(B1[h]) >= 0.5).map(([h, l, cls]) => line(h, l, B0[h], B1[h], cls, cls ? 0 : h)).join('');
  return { pl, bs, R0, R1, B0, B1 };
};
const entriesPage = (el, hid) => {
  const M = A.M, c = A.cfg(), { a, b } = st, can = A.can('adjust'), canDel = A.can('delete');
  const list = (c.adj || []).slice(); const mk = M.months.map(m => m.key);
  const inP = x => { const k = mk.indexOf(x.mk); return k >= a && k <= b; };
  if (hid && !list.some(x => x.id === hid && inP(x))) P._adjAll = true;
  const all = !!P._adjAll; const shown = list.filter(x => all || inP(x)).sort((x, y) => x.mk < y.mk ? -1 : x.mk > y.mk ? 1 : x.id < y.id ? -1 : 1);
  const T = P.origAdjTable(a, b);
  const vOf = id => { const v = M.V.find(v => v.adj === id); return v ? v.i : -1; };
  el.innerHTML = `${can ? '' : noRight('adjustments')}
  <div class="tbar0">${can ? `<button class="btn pri" id="anew">${I.plus || '+'} New adjustment</button>` : ''}<span class="hint">Each adjustment is a balanced entry: the amount goes to the head you pick and the same amount, opposite side, to its offset head, so the balance sheet still balances. Tally's vouchers are never changed.</span></div>
  <div class="panel tpanel"><div class="tbar"><b class="tt">Adjustments</b>${U.seg('aall', [['p', 'This period'], ['a', 'All months']], all ? 'a' : 'p')}<span class="sp"></span><span class="hint">${shown.length} of ${list.length}</span><button class="btn sm" id="xl">${I.dl}Excel</button></div>
  <div class="tscroll"><table class="dt flat adjl"><thead><tr><th class="l">Ref</th><th class="l">Month</th><th class="l">Head · Tally group</th><th>Amount</th><th class="l">Offset</th><th class="l">Reason</th><th class="l">Entered</th><th class="l">Revised</th><th class="l"></th></tr></thead>
  <tbody>${shown.map(x => `<tr id="adj-${esc(x.id)}" class="${x.id === hid ? 'hl' : ''}"><td class="l nr"><button class="vlink" data-v="${vOf(x.id)}">ADJ-${esc(x.id)}</button></td><td class="l nr">${esc((M.months.find(m => m.key === x.mk) || {}).long || x.mk)}</td><td class="l"><b>${esc(E.HEADS[x.h].l)}</b>${x.grp ? `<small class="mut">${esc(x.grp)}</small>` : ''}<small class="mut">${E.HEADS[x.h].st === 'pl' ? 'Profit & Loss' : 'Balance sheet'}</small></td><td class="${+x.amt < 0 ? 'neg' : ''}">${signed(+x.amt)}</td><td class="l">${esc(E.HEADS[x.off].l)}${x.offGrp ? `<small class="mut">${esc(x.offGrp)}</small>` : ''}</td><td class="l why">${esc(x.note)}</td><td class="l nr">${esc(x.by || '')}<small class="mut">${esc(when(x.at))}</small></td><td class="l nr">${x.updAt ? `${esc(x.updBy || '')}<small class="mut">${esc(when(x.updAt))}</small>` : '<span class="na">–</span>'}</td><td class="l nr acts">${can ? `<button class="lnk" data-ed="${esc(x.id)}">Edit</button>` : ''}${canDel ? `<button class="lnk bad" data-del="${esc(x.id)}">Delete</button>` : ''}</td></tr>`).join('') || `<tr><td class="empty" colspan="9">${list.length ? 'No adjustments in this period. Choose “All months” to see the others.' : 'No manual adjustments yet.'}</td></tr>`}</tbody></table></div></div>
  <div class="grid g2 wide">
   <div class="panel tpanel"><div class="hd"><h2>Profit & Loss <span class="mut">· ${esc(A.periodLabel())}</span></h2></div><div class="tscroll"><table class="dt flat oaf"><thead><tr><th class="l">Particulars</th><th>Original (Tally)</th><th>Manual adjustment</th><th class="tc">Final</th></tr></thead><tbody>${T.pl}</tbody></table></div><div class="tfoot">Click a head for its ledgers and entries; manual adjustments show as their own ledgers.</div></div>
   <div class="panel tpanel"><div class="hd"><h2>Balance sheet <span class="mut">· as at ${U.date(M.months[b].to)}</span></h2></div><div class="tscroll"><table class="dt flat oaf"><thead><tr><th class="l">Particulars</th><th>Original (Tally)</th><th>Manual adjustment</th><th class="tc">Final</th></tr></thead><tbody>${T.bs}</tbody></table></div><div class="tfoot">Includes manual stock values. Reserves move with profit and with a revised opening stock.</div></div>
  </div>`;
  U.bindSeg(el, 'aall', v => { P._adjAll = v === 'a'; A.route(); });
  el.querySelectorAll('.oaf tr[data-h]').forEach(t => t.onclick = () => { const h = t.dataset.h; if (E.HEADS[h].st === 'pl') U.drill(P.headDrill(h, a, b)); else U.drill(A.groupLevel({ title: E.HEADS[h].l, sub: `Entries to ${U.date(M.months[b].to)}`, posts: E.postings(M, { ledgers: E.ledgersOf(M, h).map(l => l.i), a: 0, b }), by: 'ledger' })); });
  el.querySelectorAll('[data-v]').forEach(x => x.onclick = () => { const v = +x.dataset.v; if (v >= 0) U.drill({ kind: 'voucher', v, title: x.textContent, crumb: x.textContent }); });
  el.querySelectorAll('[data-ed]').forEach(x => x.onclick = () => adjForm(list.find(z => z.id === x.dataset.ed)));
  el.querySelectorAll('[data-del]').forEach(x => x.onclick = () => adjDelete(list.find(z => z.id === x.dataset.del)));
  if ($('#anew')) $('#anew').onclick = () => adjForm(null);
  $('#xl').onclick = () => U.excel([{ name: 'Adjustments', aoa: [['Ref', 'Month', 'Statement', 'Head', 'Tally group', 'Amount', 'Offset head', 'Offset group', 'Reason', 'Entered by', 'Entered at', 'Revised by', 'Revised at'], ...list.map(x => ['ADJ-' + x.id, x.mk, E.HEADS[x.h].st === 'pl' ? 'Profit & Loss' : 'Balance sheet', E.HEADS[x.h].l, x.grp || '', +x.amt, E.HEADS[x.off].l, x.offGrp || '', x.note, x.by || '', x.at || '', x.updBy || '', x.updAt || ''])] },
    { name: 'P&L original vs final', aoa: (() => { const o = [['Particulars', 'Original (Tally)', 'Manual adjustment', 'Final']]; o.meta = [{ cls: 'head' }]; PLR.forEach(([k, l, , cls]) => { const x = T.R0[k], y = T.R1[k]; if (!cls && Math.abs(x || 0) < 0.5 && Math.abs(y || 0) < 0.5) return; o.meta.push({ cls: cls || '' }); o.push(cls === 'pct' ? [l, x == null ? '' : +x.toFixed(2), x == null || y == null ? '' : +(y - x).toFixed(2), y == null ? '' : +y.toFixed(2)] : [l, Math.round(x), Math.round(y - x), Math.round(y)]); }); return o; })() }], 'Manual adjustments');
  const hl = hid && document.getElementById('adj-' + hid); if (hl) setTimeout(() => hl.scrollIntoView({ block: 'center' }), 50);
};
const adjForm = async old => {
  if (!A.can('adjust')) return U.toast('Your role cannot enter adjustments');
  const M = A.M, c = A.cfg(); const x = old ? Object.assign({}, old) : { mk: M.months[st.b].key, h: 'mkt', amt: '', grp: '', off: 'prov', offGrp: '', note: '' };
  const hopt = (sel, hs) => hs.map(h => `<option value="${h}"${h === sel ? ' selected' : ''}>${esc(E.HEADS[h].l)}</option>`).join('');
  const gopt = (h, sel) => { const gs = groupsOf(M, h); if (sel && !gs.includes(sel)) gs.unshift(sel); return `<option value="">No Tally group</option>` + gs.map(g => `<option${g === sel ? ' selected' : ''}>${esc(g)}</option>`).join(''); };
  const rep = E.HEADS[x.h].st;
  const f = await U.modal({ title: old ? `Edit ADJ-${old.id}` : 'New manual adjustment', ok: 'Review', wide: true,
    body: `<div class="fgrid">
     ${fld('am', 'Month', `<select id="am" class="in">${M.months.map(m => `<option value="${m.key}"${m.key === x.mk ? ' selected' : ''}>${m.long}</option>`).join('')}</select>`, 'Posted on the last day of the month')}
     ${fld('ar', 'Report', `<select id="ar" class="in"><option value="pl"${rep === 'pl' ? ' selected' : ''}>Profit & Loss</option><option value="bs"${rep === 'bs' ? ' selected' : ''}>Balance sheet</option></select>`)}
     ${fld('ah', 'Head', `<select id="ah" class="in">${hopt(x.h, rep === 'pl' ? PLH : BSH)}</select>`)}
     ${fld('ag', 'Tally group', `<select id="ag" class="in">${gopt(x.h, old ? x.grp : groupsOf(M, x.h)[0] || '')}</select>`, 'Places it in MIS and Company MIS lines that follow this group')}
     ${fld('aa', 'Amount (₹)', `<input id="aa" class="in" inputmode="decimal" autocomplete="off" value="${x.amt === '' ? '' : +x.amt}" placeholder="e.g. 50000 or -50000">`, 'Positive raises the head as reported (more expense, income, asset or liability); negative lowers it')}
     ${fld('ao', 'Offset head', `<select id="ao" class="in">${hopt(x.off, PLH.concat(BSH))}</select>`, 'The other side of the entry, e.g. Provisions for an accrued expense')}
     ${fld('aog', 'Offset Tally group', `<select id="aog" class="in">${gopt(x.off, old ? x.offGrp : groupsOf(M, x.off)[0] || '')}</select>`)}
    </div>${fld('an', 'Reason', `<textarea id="an" class="in" rows="3" placeholder="Why: accrual, reclassification, auditor's entry…">${esc(old ? '' : x.note)}</textarea>`, old ? `Required: why this change. Original reason: ${esc(old.note)}` : 'Required. Shown wherever the adjustment appears and kept in the audit trail.')}`,
    bind: bx => {
      const r = bx.querySelector('#ar'), h = bx.querySelector('#ah'), g = bx.querySelector('#ag'), o = bx.querySelector('#ao'), og = bx.querySelector('#aog');
      r.onchange = () => { h.innerHTML = hopt(r.value === 'pl' ? 'mkt' : 'oca', r.value === 'pl' ? PLH : BSH); h.onchange(); };
      h.onchange = () => { g.innerHTML = gopt(h.value, groupsOf(M, h.value)[0] || ''); o.value = defOff(h.value); o.onchange(); };
      o.onchange = () => { og.innerHTML = gopt(o.value, groupsOf(M, o.value)[0] || ''); };
    },
    submit: bx => { const v = amt(bx.querySelector('#aa').value); const note = bx.querySelector('#an').value.trim(); const h = bx.querySelector('#ah').value, off = bx.querySelector('#ao').value, grp = bx.querySelector('#ag').value, offGrp = bx.querySelector('#aog').value;
      if (!isFinite(v) || Math.abs(v) < 0.01) return 'Enter an amount other than zero (use a minus sign to reduce the head).';
      if (h === off && grp === offGrp) return 'The offset must be a different head or group, or the entry cancels itself.';
      if (note.length < 4) return 'Add the reason for this adjustment.';
      return { mk: bx.querySelector('#am').value, h, grp, amt: Math.round(v * 100) / 100, off, offGrp, note }; } });
  if (!f) return;
  const k = M.months.findIndex(m => m.key === f.mk);
  const rec = old ? Object.assign({}, old, f, { note: f.note, updBy: A.who(), updAt: now() }) : Object.assign({ id: null, by: A.who(), at: now() }, f);
  if (old) rec.note = f.note;
  const id = old ? old.id : String((c.adjSeq = Math.max(c.adjSeq || 0, ...(c.adj || []).map(z => parseInt(z.id, 10) || 0)) + 1)).padStart(3, '0'); rec.id = id;
  const next = (c.adj || []).filter(z => z.id !== id).concat([rec]);
  const Md = draftM({ adj: next }); const R0 = E.pl(M, k, k), R1 = E.pl(Md, k, k);
  const hv0 = headVal(M, f.h, k), hv1 = headVal(Md, f.h, k), ov0 = headVal(M, f.off, k), ov1 = headVal(Md, f.off, k);
  const bd = E.bs(Md, k).diff - E.bs(M, k).diff;
  const ok = await U.modal({ title: `Check and ${old ? 'save' : 'post'} ADJ-${id}`, ok: old ? 'Save changes' : 'Post adjustment', wide: true,
    body: `<p class="mlead">${old ? `<s>${esc(desc(M, old))}</s><br>` : ''}<b>${esc(desc(M, rec))}</b></p>
    ${cmpRows([[`${E.HEADS[f.h].l} · ${M.months[k].label}${E.HEADS[f.h].st === 'bs' ? ' (closing)' : ''}`, hv0, hv1], [`${E.HEADS[f.off].l} · ${M.months[k].label}${E.HEADS[f.off].st === 'bs' ? ' (closing)' : ''} (offset)`, ov0, ov1], [`Net revenue · ${M.months[k].label}`, R0.rev, R1.rev], [`Gross profit · ${M.months[k].label}`, R0.gp, R1.gp], [`EBITDA · ${M.months[k].label}`, R0.ebitda, R1.ebitda], [`Profit after tax · ${M.months[k].label}`, R0.pat, R1.pat]])}
    <p class="hint">${Math.abs(bd) < 1 ? '✓ The balance sheet still balances.' : `The balance sheet difference moves by ${U.inr2(bd)}.`} Reason: ${esc(f.note)}</p>` });
  if (!ok) return;
  if (!old) c.adjSeq = parseInt(id, 10);
  c.adj = next;
  A.log(old ? 'Manual adjustment edited' : 'Manual adjustment added', `ADJ-${id} · ${E.HEADS[f.h].l} · ${M.months[k].long}`, `${E.HEADS[f.h].l} ${U.inr(hv0, { zero: true })}${old ? ' · was ' + desc(M, old) : ' (before)'}`, `${U.inr(hv1, { zero: true })} · ${desc(M, rec)}`, f.note);
  await A.saveCfg(); A.rebuild(true); location.hash = `#/adjust/entries/${id}`; A.route(); U.toast(`ADJ-${id} ${old ? 'saved' : 'posted'}`);
};
const adjDelete = async x => {
  if (!A.can('delete')) return U.toast('Only a Super Admin or Finance Manager can delete adjustments');
  const M = A.M, c = A.cfg(); const k = M.months.findIndex(m => m.key === x.mk);
  const next = (c.adj || []).filter(z => z.id !== x.id); const Md = draftM({ adj: next });
  const R0 = E.pl(M, k, k), R1 = E.pl(Md, k, k); const hv0 = headVal(M, x.h, k), hv1 = headVal(Md, x.h, k);
  const f = await U.modal({ title: `Delete ADJ-${x.id}?`, ok: 'Delete adjustment', danger: true, wide: true,
    body: `<p class="mlead">${esc(desc(M, x))}<br><small class="mut">Reason given: ${esc(x.note)}</small></p>${cmpRows([[`${E.HEADS[x.h].l} · ${M.months[k].label}`, hv0, hv1], [`Profit after tax · ${M.months[k].label}`, R0.pat, R1.pat]])}${fld('dn', 'Why delete it', '<textarea id="dn" class="in" rows="2"></textarea>', 'Required. The adjustment and this reason stay in the audit trail.')}`,
    submit: bx => { const n = bx.querySelector('#dn').value.trim(); return n.length < 4 ? 'Say why the adjustment is being deleted.' : { note: n }; } });
  if (!f) return;
  c.adj = next; A.log('Manual adjustment deleted', `ADJ-${x.id} · ${E.HEADS[x.h].l} · ${(M.months[k] || {}).long || x.mk}`, `${U.inr(hv0, { zero: true })} · ${desc(M, x)}`, `${U.inr(hv1, { zero: true })} (deleted)`, f.note);
  await A.saveCfg(); A.rebuild(true); A.route(); U.toast(`ADJ-${x.id} deleted`);
};

/* ----- audit trail (also the Company MIS change history) ----- */
const AK = [['all', 'All changes'], ['stock', 'Stock values'], ['adj', 'Adjustments'], ['map', 'Mapping & templates'], ['sku', 'SKU & item sales'], ['ppl', 'People & settings']];
const akind = k => /^(SKU|Item sales|Item →|COGS basis)/.test(k) ? 'sku' : /^Stock/.test(k) ? 'stock' : /^Manual adjustment/.test(k) ? 'adj' : /^(User|Person|Role|Bank account)/.test(k) ? 'ppl' : 'map';
P.auditTable = (el, o = {}) => {
  const au = P._au || (P._au = {}); const S = au[o.k || 'main'] || (au[o.k || 'main'] = { k: o.k || 'all', q: '' });
  const all = (A.cfg().hist || []).slice().reverse();
  el.innerHTML = `<div class="panel tpanel"><div class="tbar">${U.seg('auk', AK, S.k)}<label class="sch">${I.search}<input id="auq" placeholder="Search item, person or remarks" value="${esc(S.q)}"></label><span class="sp"></span><span class="hint" id="aun"></span><button class="btn sm" id="aux">${I.dl}Excel</button></div><div class="tscroll" id="aut"></div><div class="tfoot">Kept with the company in this browser. Entries cannot be edited or removed here.</div></div>`;
  const rows = () => { const q = S.q.toLowerCase(); return all.filter(x => (S.k === 'all' || akind(x.kind) === S.k) && (!q || [x.kind, x.target, x.from, x.to, x.who, x.note].join(' ').toLowerCase().includes(q))); };
  const draw = () => { const rs = rows(); $('#aun').textContent = `${rs.length} change${rs.length === 1 ? '' : 's'}`;
    $('#aut').innerHTML = `<table class="dt flat aud"><thead><tr><th class="l">When</th><th class="l">Who</th><th class="l">Change</th><th class="l">Item</th><th class="l">Previous value</th><th class="l">Revised value</th><th class="l">Remarks</th></tr></thead><tbody>${rs.slice(0, 500).map(x => { const ad = (x.target.match(/^ADJ-(\w+)/) || [])[1]; return `<tr><td class="l nr">${esc(when(x.at))}</td><td class="l nr">${esc(x.who || 'This browser')}</td><td class="l">${esc(x.kind)}</td><td class="l w">${ad && (A.cfg().adj || []).some(z => z.id === ad) ? `<a class="lnk" href="#/adjust/entries/${esc(ad)}">${esc(x.target)}</a>` : esc(x.target)}</td><td class="l w">${esc(x.from)}</td><td class="l w">${esc(x.to)}</td><td class="l w">${esc(x.note || '')}</td></tr>`; }).join('') || '<tr><td class="empty" colspan="7">No changes recorded yet</td></tr>'}</tbody></table>`; };
  draw(); U.bindSeg(el, 'auk', v => { S.k = v; el.querySelectorAll('#auk button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); draw(); });
  $('#auq').oninput = e => { S.q = e.target.value; draw(); };
  $('#aux').onclick = () => U.excel([{ name: 'Audit trail', aoa: [['When', 'Who', 'Change', 'Item', 'Previous value', 'Revised value', 'Remarks'], ...rows().map(x => [new Date(x.at).toLocaleString('en-IN'), x.who || '', x.kind, x.target, x.from, x.to, x.note || ''])] }], 'Audit trail');
};

/* ---------- report notices when manual values are in play ---------- */
P.after = r => {
  const M = A.M; if (!M) return;
  if (r[0] === 'settings' || (r[0] === 'bmis' && r[1] === 'config')) guardSettings(r);
  if (!M.overrides || !['', 'pl', 'bs', 'cfs', 'mis', 'bmis', 'sales'].includes(r[0]) || (r[0] === 'bmis' && r[1] === 'config')) return;
  const { a, b } = st; const bs = r[0] === 'bs'; const c = A.cfg(); const ks = M.months.map(m => m.key);
  const lo = bs ? 0 : a; const inR = mk => { const k = ks.indexOf(mk); return k >= lo && k <= b; };
  const nA = (c.adj || []).filter(x => inR(x.mk)).length;
  const nS = M.stockMan.close.filter((v, k) => v != null && k >= Math.max(0, lo - 1) && k <= b).length + (M.stockMan.open0 != null && lo === 0 ? 1 : 0);
  if (!nA && !nS) return;
  const M0 = A.sysM(); let eff;
  if (bs) { const d = E.bs(M, b).assets - E.bs(M0, b).assets; eff = Math.abs(d) >= 0.5 ? `total assets ${U.cmp(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'} than Tally's books` : 'totals unchanged'; }
  else { const d = E.pl(M, a, b).pat - E.pl(M0, a, b).pat; eff = Math.abs(d) >= 0.5 ? `profit after tax ${U.cmp(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'} than Tally's books` : 'profit unchanged'; }
  const parts = [nA ? `${nA} manual adjustment${nA > 1 ? 's' : ''}` : '', nS ? `${nS} entered stock value${nS > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
  const n = document.createElement('div'); n.className = 'notice acc ovn';
  n.innerHTML = `Includes ${parts} ${bs ? 'up to this date' : 'for this period'}, not in Tally: ${eff}. <a class="lnk" href="#/adjust/entries">Original vs adjusted</a>${nS ? '<a class="lnk" href="#/adjust/stock">Stock values</a>' : ''}`;
  const at = document.querySelector('#view .view > .phx, #view .view > .ph'); if (at) at.after(n);
};
const guardSettings = r => {
  const tab = r[0] === 'bmis' ? 'bmis' : r[1] || 'data'; if (!['mapping', 'channels', 'vouchers', 'terms', 'banks', 'companies', 'bmis', 'users'].includes(tab)) return;
  const need = tab === 'users' ? 'users' : 'mapping'; if (A.can(need)) return;
  const box = tab === 'bmis' ? document.querySelector('#view .view') : $('#setb'); if (!box) return;
  box.querySelectorAll('input,select,textarea,button:not(.lnk):not([data-keep])').forEach(x => { if (!x.closest('.tbar .sch')) x.disabled = true; });
  const n = document.createElement('div'); n.className = 'notice'; n.textContent = `Your role, ${A.user().role}, can view these settings but not change them.`;
  box.prepend(n);
};

/* ---------- bank accounts ---------- */
const typePill = t => `<span class="pill ${t === 'od' ? 'p-warn' : t === 'cash' ? 'p-mute' : t === 'none' ? 'p-mute' : 'p-acc'}">${esc({ cur: 'Current', sav: 'Savings', od: 'CC / OD', cash: 'Cash', none: 'Not a bank' }[t])}</span>`;
P.bankSection = (b, id = 'bk') => {
  const M = A.M, S = E.bankSummary(M, b); const reg = S.rows.filter(r => r.type !== 'od' && r.head === 'cash'), od = S.rows.filter(r => r.type === 'od');
  reg.sort((x, y) => (x.type === 'cash') - (y.type === 'cash') || Math.abs(y.bal) - Math.abs(x.bal)); od.sort((x, y) => x.bal - y.bal);
  const nm = r => `<td class="l nr"><b>${esc(r.bank || '—')}</b>${r.acct ? `<small class="mut">A/c ${esc(r.acct)}</small>` : ''}</td><td class="nm">${esc(r.n)}${r.tbg ? '<small class="mut">Opening balance the Trial Balance gave only as a group total</small>' : ''}</td>`;
  const overdrawn = reg.filter(r => r.type !== 'cash' && r.bal < -0.5);
  const html = `<div class="bsum">
    <div class="bs1"><span class="tl">Bank balance</span><b class="${S.bank < 0 ? 'neg' : ''}">${U.cmp(S.bank)}</b><small>Current and savings accounts${overdrawn.length ? `, after ${overdrawn.length} overdrawn` : ''}</small></div>
    <div class="bs1"><span class="tl">Cash in hand</span><b>${U.cmp(S.cash)}</b><small>Cash ledgers</small></div>
    <div class="bs1 od"><span class="tl">CC / OD drawn</span><b>${U.cmp(S.odDrawn)}</b><small>Owed to banks: a borrowing, not cash${S.odCredit >= 0.5 ? ` · ${U.cmp(S.odCredit)} in credit` : ''}</small></div></div>
   <div class="tscroll"><table class="dt flat bank" id="${id}"><thead><tr><th class="l">Bank</th><th class="l">Account / ledger</th><th class="l">Type</th><th>Closing balance</th></tr></thead><tbody>
    ${reg.map(r => `<tr class="go" data-i="${r.i}">${nm(r)}<td class="l nr">${typePill(r.type)}${r.type !== 'cash' && r.bal < -0.5 ? '<span class="pill p-bad" title="Credit balance in a bank account: overdrawn, or a cash-credit account kept under Bank Accounts. Set its type in Settings › Bank accounts.">Overdrawn</span>' : ''}</td><td class="${r.bal < -0.5 ? 'neg' : ''}">${U.inr(r.bal, { zero: true })}</td></tr>`).join('')}
    <tr class="tot"><td class="l" colspan="3">Bank and cash${S.other ? ' (incl. ledgers marked not a bank)' : ''}</td><td>${U.inr(S.bank + S.cash + S.other, { zero: true })}</td></tr>
    ${od.length ? `<tr class="sect"><td class="l" colspan="4">Cash credit and overdraft accounts · amount drawn (owed)</td></tr>${od.map(r => `<tr class="go" data-i="${r.i}">${nm(r)}<td class="l nr">${typePill('od')}${r.bal > 0.5 ? '<span class="pill p-good">In credit</span>' : ''}</td><td>${U.inr(-r.bal, { zero: true })}</td></tr>`).join('')}<tr class="tot"><td class="l" colspan="3">CC / OD drawn (net)</td><td>${U.inr(S.odDrawn - S.odCredit, { zero: true })}</td></tr>` : ''}
   </tbody></table></div>
   <p class="hint brec">${Math.abs(S.cashTie) < 1 ? '✓' : '≠'} Ties to the balance sheet: Cash and Bank ${U.inr(S.bsCash, { zero: true })} = bank ${U.inr(S.bank, { zero: true })} + cash ${U.inr(S.cash, { zero: true })}${S.other ? ` + other ${U.inr(S.other, { zero: true })}` : ''}${Math.abs(S.odInCash) >= 0.5 ? ` + CC/OD kept under Bank Accounts ${U.inr(S.odInCash, { zero: true })}` : ''}${Math.abs(S.adj) >= 0.5 ? ` + manual adjustments ${U.inr(S.adj, { zero: true })}` : ''}. ${Math.abs(S.odInBorr) >= 0.5 ? `CC/OD of ${U.inr(S.odInBorr, { zero: true })} sits in Borrowings (${U.inr(S.bsBorr, { zero: true })}).` : ''} Types: <a class="lnk" href="#/settings/banks">Settings › Bank accounts</a></p>`;
  return { html, S, bind: el => el.querySelectorAll(`#${id} tr[data-i]`).forEach(t => t.onclick = () => U.drill(A.ledgerLevel(+t.dataset.i, A.fyStart(b), b))) };
};
P.setBanks = el => {
  const M = A.M, b = M.NM - 1, c = A.cfg(); const rows = E.bankRows(M, b);
  el.innerHTML = `<div class="help">Which ledgers are bank accounts, cash, or cash credit / overdraft. The dashboard keeps CC and OD apart from the bank balance and never counts them as cash. “Auto” follows the Tally group and ledger name; balances are as at ${U.date(M.months[b].to)}.</div>
  <div class="panel tpanel"><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Ledger</th><th class="l">Tally group</th><th class="l">Bank</th><th class="l">Type</th><th>Closing balance</th></tr></thead><tbody>${rows.map(r => `<tr><td class="nm">${esc(r.n)}</td><td class="l nr">${esc(r.group || '–')}<small class="mut">${esc(E.HEADS[r.head].l)}</small></td><td class="l nr">${esc(r.bank || '–')}</td><td class="l"><select class="sm bt" data-n="${esc(r.n)}"><option value="">Auto: ${esc(E.BANK_TYPES[r.auto])}</option>${Object.entries(E.BANK_TYPES).map(([k, l]) => `<option value="${k}"${r.set && r.type === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td><td class="${r.bal < -0.5 ? 'neg' : ''}">${U.inr(r.bal, { zero: true })}</td></tr>`).join('') || '<tr><td class="empty" colspan="5">No bank or cash ledgers found</td></tr>'}</tbody></table></div>
  <div class="tfoot">Candidates: every ledger mapped to Cash and Bank, and Borrowings ledgers in an overdraft or cash-credit group (term loans stay out). A CC / OD account kept under Bank Accounts in Tally stays in the balance sheet's Cash and Bank; the dashboard shows it as owed.</div></div>`;
  el.querySelectorAll('.bt').forEach(s => s.onchange = async () => { const n = s.dataset.n, r = rows.find(x => x.n === n); c.bankType = c.bankType || {}; const from = E.BANK_TYPES[r.type]; if (s.value) c.bankType[n] = s.value; else delete c.bankType[n]; A.log('Bank account type', n, from, s.value ? E.BANK_TYPES[s.value] : `Auto (${E.BANK_TYPES[r.auto]})`); await A.saveCfg(); A.rebuild(true); A.route(); U.toast('Account type saved'); });
};

/* ---------- people and roles ---------- */
const RDESC = { 'Super Admin': 'Everything, including adding people and changing roles', 'Finance Manager': 'Reports, mapping, stock values and adjustments, and deleting adjustments', 'Accountant': 'Reports, mapping, stock values and adjustments; cannot delete adjustments', 'Management Viewer': 'Dashboard, statements, MIS and exports; read only' };
P.setUsers = el => {
  const us = A.users(), me = A.user(), adm = A.can('users');
  const cap = [['View dashboard, statements, MIS and reports', 1, 1, 1, 1], ['Drill to vouchers, export Excel and PowerPoint', 1, 1, 1, 1], ['Edit ledger, channel, voucher and bank mapping', 1, 1, 1, 0], ['Enter or revise stock values', 1, 1, 1, 0], ['Post and edit manual adjustments', 1, 1, 1, 0], ['Delete manual adjustments', 1, 1, 0, 0], ['Add people and change roles', 1, 0, 0, 0]];
  el.innerHTML = `<div class="notice">These are named profiles kept with the company in this browser, so every change records who made it and each role sees only what it may change. They are not password logins: anyone using this browser can switch profile at the top right.</div>
  <div class="panel tpanel"><div class="tbar"><b class="tt">People</b><span class="sp"></span>${adm ? `<button class="btn sm pri" id="uadd">${I.plus || '+'} Add person</button>` : ''}</div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Name</th><th class="l">Role</th><th class="l">Can</th><th class="l"></th></tr></thead><tbody>${us.map(u => `<tr><td class="nm">${esc(u.name)}${u.id === me.id ? ' <span class="pill p-acc">you</span>' : ''}</td><td class="l">${adm ? `<select class="sm ur" data-u="${esc(u.id)}">${A.ROLES.map(r => `<option${r === u.role ? ' selected' : ''}>${r}</option>`).join('')}</select>` : esc(u.role)}</td><td class="l w">${esc(RDESC[u.role])}</td><td class="l nr">${adm ? `<button class="lnk" data-rn="${esc(u.id)}">Rename</button>${us.length > 1 ? `<button class="lnk bad" data-rm="${esc(u.id)}">Remove</button>` : ''}` : ''}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="panel"><div class="hd"><h2>What each role can do</h2></div><div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Permission</th>${A.ROLES.map(r => `<th>${esc(r)}</th>`).join('')}</tr></thead><tbody>${cap.map(c => `<tr><td class="l">${esc(c[0])}</td>${c.slice(1).map(x => `<td>${x ? '<span class="pill p-good">Yes</span>' : '<span class="na">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  if (!adm) return;
  const admins = () => us.filter(u => u.role === 'Super Admin').length;
  const save = async (msg) => { await A.saveCfg(); A.route(); U.toast(msg); };
  $('#uadd').onclick = async () => { const f = await U.modal({ title: 'Add person', ok: 'Add', body: fld('un', 'Name', '<input id="un" class="in" autocomplete="off">') + fld('uro', 'Role', `<select id="uro" class="in">${A.ROLES.map(r => `<option${r === 'Accountant' ? ' selected' : ''}>${r}</option>`).join('')}</select>`), submit: bx => { const n = bx.querySelector('#un').value.trim(); if (!n) return 'Enter a name.'; if (/patel\s*consultancy|accupilot/i.test(n)) return 'Use the person\'s own name, not the firm\'s: it is shown on reports.'; if (us.some(u => u.name.toLowerCase() === n.toLowerCase())) return 'Someone with that name is already here.'; return { name: n, role: bx.querySelector('#uro').value }; } });
    if (!f) return; const id = 'u' + Date.now().toString(36); us.push({ id, name: f.name, role: f.role }); A.log('Person added', f.name, '', f.role); save(`${f.name} added`); };
  el.querySelectorAll('.ur').forEach(s => s.onchange = async () => { const u = us.find(x => x.id === s.dataset.u); if (u.role === 'Super Admin' && s.value !== 'Super Admin' && admins() < 2) { s.value = u.role; return U.toast('Keep at least one Super Admin'); } A.log('Role changed', u.name, u.role, s.value); u.role = s.value; await A.saveCfg(); A.shell(); A.route(); U.toast('Role saved'); });
  el.querySelectorAll('[data-rn]').forEach(x => x.onclick = async () => { const u = us.find(z => z.id === x.dataset.rn); const f = await U.modal({ title: `Rename ${u.name}`, ok: 'Save', body: fld('un', 'Name', `<input id="un" class="in" value="${esc(u.name)}">`), submit: bx => { const n = bx.querySelector('#un').value.trim(); return !n ? 'Enter a name.' : /patel\s*consultancy|accupilot/i.test(n) ? 'Use the person\'s own name, not the firm\'s: it is shown on reports.' : { n }; } }); if (!f || f.n === u.name) return; A.log('Person renamed', u.name, u.name, f.n); u.name = f.n; A.shell(); save('Saved'); });
  el.querySelectorAll('[data-rm]').forEach(x => x.onclick = async () => { const u = us.find(z => z.id === x.dataset.rm); if (u.role === 'Super Admin' && admins() < 2) return U.toast('Keep at least one Super Admin'); const ok = await U.modal({ title: `Remove ${u.name}?`, ok: 'Remove', danger: true, body: `<p class="mlead">${esc(u.name)} (${esc(u.role)}) will no longer be listed. Changes they made stay in the audit trail.</p>` }); if (!ok) return; us.splice(us.indexOf(u), 1); A.log('Person removed', u.name, u.role, ''); if (u.id === me.id) A.setUser(us[0].id); A.shell(); save(`${u.name} removed`); });
};

/* ---------- dashboard: widgets in a 12-column grid, laid out per person ---------- */
const SZ = { s: 3, m: 4, l: 6, f: 12 }, SZL = { s: 'Small', m: 'Medium', l: 'Large', f: 'Full width' };
const K = (id, title, sizes = ['s', 'm', 'l']) => ({ id, title, kind: 'kpi', sizes });
const W = [
  K('rev', 'Revenue'), K('gp', 'Gross profit'), K('gm', 'Gross margin'), K('ebitda', 'EBITDA'), K('ebm', 'EBITDA margin'), K('pat', 'Profit after tax'),
  K('ar', 'Receivables'), K('arod', 'Overdue receivables'), K('ap', 'Payables'), K('apod', 'Overdue payables'),
  K('bank', 'Bank balance'), K('ccod', 'CC / OD drawn'), K('cash', 'Cash and bank (balance sheet)'), K('inv', 'Inventory'),
  { id: 'c-rev', title: 'Revenue trend', kind: 'chart', sizes: ['m', 'l', 'f'] }, { id: 'c-prof', title: 'Profitability trend', kind: 'chart', sizes: ['m', 'l', 'f'] },
  { id: 'c-chan', title: 'Channel-wise sales', kind: 'chart', sizes: ['m', 'l', 'f'] }, { id: 'c-bridge', title: 'Revenue bridge', kind: 'chart', sizes: ['m', 'l', 'f'] },
  { id: 's-bank', title: 'Bank balances', kind: 'sec', sizes: ['l', 'f'] }, { id: 't-cust', title: 'Top 10 customers', kind: 'sec', sizes: ['l', 'f'] }, { id: 'c-age', title: 'Ageing', kind: 'sec', sizes: ['l', 'f'] }, { id: 's-comp', title: 'GST & tax compliance', kind: 'sec', sizes: ['m', 'l', 'f'] }
];
const WI = Object.fromEntries(W.map(w => [w.id, w]));
const DEF = [['rev', 's'], ['gp', 's'], ['gm', 's'], ['ebitda', 's'], ['ar', 's'], ['arod', 's'], ['ap', 's'], ['apod', 's'], ['bank', 's'], ['ccod', 's'], ['cash', 's'], ['inv', 's'], ['c-rev', 'l'], ['c-prof', 'l'], ['c-chan', 'l'], ['c-bridge', 'l'], ['s-bank', 'f'], ['t-cust', 'l'], ['c-age', 'l'], ['s-comp', 'l']];
const wOf = (id, o) => WI[id] || (window.LB && LB.isLib(id) ? LB.meta(id, o && o.cfg) : null);
const layoutOf = () => { const c = A.cfg(), u = A.user().id; const s = c.dash && c.dash[u]; const L = (s && Array.isArray(s.w) ? s.w : DEF).filter(([id, z, o]) => wOf(id, o)).map(([id, z, o]) => { const w = wOf(id, o); return [id, w.sizes.includes(z) ? z : w.sizes[0], o && typeof o === 'object' ? o : {}]; }); return L.length ? L : DEF.map(x => x.slice()); };
P.dashboard = el => {
  const M = A.M, { a, b } = st; const ed = P._dEdit; const L = ed ? ed.w : layoutOf(); if (window.LB) LB.reset();
  const HO = id => { const e = L.find(x => x[0] === id); return e && e[2] && e[2].h ? e[2].h : null; }; const HH = (id, def, off, f = 1, min = 110) => HO(id) ? Math.max(min, Math.round((HO(id) - off) * f)) : def;
  const lazy = {}; const G = (k, f) => k in lazy ? lazy[k] : (lazy[k] = f());
  const ctx = {
    get R() { return G('R', () => E.pl(M, a, b)); }, get pr() { return G('pr', () => A.prevRange()); }, get RP() { return G('RP', () => ctx.pr ? E.pl(M, ctx.pr[0], ctx.pr[1]) : null); },
    get B() { return G('B', () => E.bs(M, b)); }, get ar() { return G('ar', () => E.ageing(M, 'ar', b)); }, get ap() { return G('ap', () => E.ageing(M, 'ap', b)); }, get S() { return G('S', () => E.bankSummary(M, b)); }
  };
  const d = k => ctx.RP ? U.delta(U.chg(ctx.R[k], ctx.RP[k])) : '';
  const pp = k => { const R = ctx.R, RP = ctx.RP; if (RP && R[k] != null && RP[k] != null && Math.abs(R[k] - RP[k]) < 0.05) return '<span class="na">0.0 pts</span>'; return RP && R[k] != null && RP[k] != null ? `<span class="${R[k] >= RP[k] ? 'up' : 'dn'}">${R[k] >= RP[k] ? '▲' : '▼'} ${Math.abs(R[k] - RP[k]).toFixed(1)} pts</span>` : ''; };
  const asAt = U.date(M.months[b].to);
  const two = A.misM() !== (M.full || M), plGo = M.ict ? '#/mis' : '#/pl'; /* a card opens the report that shows the same figure */
  const KP = {
    rev: () => U.tile('Revenue', U.cmp(ctx.R.rev), d('rev'), { go: plGo, v: ctx.R.rev }),
    gp: () => U.tile('Gross profit', U.cmp(ctx.R.gp), d('gp'), { go: plGo, tone: ctx.R.gp < 0 ? 'bad' : '', v: ctx.R.gp }),
    gm: () => U.tile('Gross margin', U.pct(ctx.R.gpp), pp('gpp'), { go: plGo, v: ctx.R.gpp == null ? null : ctx.R.gpp / 100, f: 'pct' }),
    ebitda: () => U.tile('EBITDA', U.cmp(ctx.R.ebitda), d('ebitda'), { go: plGo, tone: ctx.R.ebitda < 0 ? 'bad' : '', v: ctx.R.ebitda }),
    ebm: () => U.tile('EBITDA margin', U.pct(ctx.R.ebitdap), pp('ebitdap'), { go: plGo, tone: ctx.R.ebitdap < 0 ? 'bad' : '', v: ctx.R.ebitdap == null ? null : ctx.R.ebitdap / 100, f: 'pct' }),
    pat: () => U.tile('Profit after tax', U.cmp(ctx.R.pat), `${U.pct(ctx.R.patp)} net margin ${d('pat')}`, { go: plGo, tone: ctx.R.pat < 0 ? 'bad' : '', v: ctx.R.pat }),
    ar: () => U.tile('Receivables', U.cmp(ctx.ar.total), `${ctx.ar.rows.filter(r => r.bal > 0.5).length} customers · ${asAt}`, { go: '#/ar', v: ctx.ar.total }),
    arod: () => { const ar = ctx.ar; return ar.src === 'none' ? U.tile('Overdue receivables', '–', 'Needs Tally bill-wise outstandings', { go: '#/ar/ageing' }) : U.tile(`Overdue receivables${ar.src === 'est' ? ' (estimate)' : ''}`, U.cmp(ar.overdue), ar.adv > 0.5 ? `${U.cmp(ar.adv)} receipts not yet matched` : (ar.total ? `${(ar.overdue / ar.total * 100).toFixed(0)}% of receivables` : ''), { go: '#/ar/ageing', tone: ar.overdue > 0 ? 'bad' : '', v: ar.overdue }); },
    ap: () => U.tile('Payables', U.cmp(ctx.ap.total), `${ctx.ap.rows.filter(r => r.bal > 0.5).length} vendors · ${asAt}`, { go: '#/ap', v: ctx.ap.total }),
    apod: () => { const ap = ctx.ap; return ap.src === 'none' ? U.tile('Overdue payables', '–', 'Needs Tally bill-wise outstandings', { go: '#/ap/ageing' }) : U.tile(`Overdue payables${ap.src === 'est' ? ' (estimate)' : ''}`, U.cmp(ap.overdue), ap.total ? `${(ap.overdue / ap.total * 100).toFixed(0)}% of payables` : '', { go: '#/ap/ageing', v: ap.overdue }); },
    bank: () => U.tile('Bank balance', U.cmp(ctx.S.bank), `Current and savings accounts · ${asAt}`, { tone: ctx.S.bank < 0 ? 'bad' : '', v: ctx.S.bank }),
    ccod: () => U.tile('CC / OD used', U.cmp(ctx.S.odDrawn), 'Borrowed from banks', { v: ctx.S.odDrawn }),
    cash: () => U.tile('Cash and bank', U.cmp(ctx.B.cash), ctx.B.cash < 0 ? 'Overdrawn across all accounts' : 'All bank and cash ledgers', { go: '#/bs', tone: ctx.B.cash < 0 ? 'bad' : '', v: ctx.B.cash }),
    inv: () => U.tile('Inventory', U.cmp(ctx.B.stock), 'Closing stock · ' + E.STOCK_SRC[M.stockSrc(b)].replace(/^./, x => x.toLowerCase()), { go: '#/adjust/stock', v: ctx.B.stock })
  };
  const f0 = A.fyStart(b); const fyM = []; for (let k = f0; k < M.NM && k < f0 + 12; k++) fyM.push(k);
  const PN = (t, sub, body, right = '') => `<div class="panel"><div class="hd"><h2>${t}${sub ? ` <span class="mut">· ${sub}</span>` : ''}</h2>${right}</div>${body}</div>`;
  const bank = () => G('bank', () => P.bankSection(b, 'dbk'));
  const SEC = {
    'c-rev': () => PN('Revenue trend', 'net revenue by month', '<div class="bd"><div id="ch-rev"></div><p class="hint" id="rev-note"></p></div>', '<span id="rtl"></span>'),
    'c-prof': () => PN('Profitability trend', '', `<div class="bd"><div id="ch-prof"></div><div class="hd2 cap" style="margin:10px 0 2px">Margins</div><div id="ch-marg"></div>${U.legend([['Gross margin %', 'var(--c1)', 1], ['EBITDA margin %', 'var(--c3)', 1]])}</div>`, U.legend([['Gross profit', 'var(--c1)'], ['EBITDA', 'var(--c3)']])),
    'c-chan': () => PN('Channel-wise sales', '', '<div class="bd"><div id="ch-chan"></div><div id="chan-list"></div></div>', '<span id="chl"></span>'),
    'c-bridge': () => PN('Revenue bridge', esc(A.periodLabel()), '<div class="bd"><div id="ch-bridge"></div><p class="hint">Gross sales are credits to sales ledgers; credit notes are debits to them in credit-note vouchers. Discount and return ledgers come from Settings › Ledger mapping.</p></div>'),
    't-cust': () => PN('Top 10 customers', esc(A.periodLabel()), '<div id="tcust"></div>'),
    'c-age': () => { const ar = ctx.ar, ap = ctx.ap; return PN('Ageing', `days past due${ar.src === 'est' ? ', estimated' : ''}`, `<div class="bd">${ar.src === 'none' && ap.src === 'none' ? P.ageNeed('both', true) : `<div class="grid g2x"><div><div class="cap">Receivables</div><div id="age-ar"></div></div><div><div class="cap">Payables</div><div id="age-ap"></div></div></div><p class="hint">${ar.src === 'bills' ? `From Tally bill-wise outstandings as at ${U.date(ar.asAt)}.` : `Estimate: due date = invoice date + credit days (${M.cfg.arDays ?? 30} for customers, ${M.cfg.apDays ?? 30} for vendors), receipts matched to the oldest bills.`}</p>`}</div>`); },
    's-comp': () => PN('GST & tax compliance', 'this company', P.compWidget ? P.compWidget() : '', '<a class="lnk" href="#/comp">Open</a>'),
    's-bank': () => PN('Bank balances', `as at ${asAt}`, `<div class="bd">${bank().html}</div>`)
  };
  const checks = A.checks(); const bad = checks.filter(c => !c.ok && !c.warn); const notes = checks.filter(c => !c.ok && c.warn);
  const vs = ctx.pr ? `compared with ${A.rangeLabel(ctx.pr[0], ctx.pr[1])}` : 'no earlier period loaded';
  const hidden = W.filter(w => !L.some(([id]) => id === w.id));
  const tools = ed ? `<div class="dtools on" role="toolbar" aria-label="Customise dashboard"><b>Customising your dashboard</b><span class="hint">Drag a widget by its title bar to move it. Drag the corner handle to change width and height, or use S, M, L, Full. Nothing overlaps: the others reflow.</span><span class="sp"></span><button class="btn sm" id="dreset">Reset to default</button><button class="btn sm" id="dcancel">Cancel</button><button class="btn sm pri" id="dsave">Save layout</button></div>
    <div class="dadd"><span class="cap">Add widgets</span>${window.LB ? '<button class="btn sm" id="lbaddk">+ Add KPI</button><button class="btn sm" id="lbaddg">+ Add chart</button>' : ''}${hidden.length ? hidden.map(w => `<button class="chip" data-add="${w.id}">+ ${esc(w.title)}</button>`).join('') : '<span class="hint">Every widget is on the dashboard.</span>'}</div>`
    : `<button class="btn sm" id="dcust">${I.adj || ''}Customise</button>`;
  el.innerHTML = `<div class="view${ed ? ' dedit' : ''}">${head('Dashboard', `${ed ? esc(M.company) : `<select id="dco" aria-label="Company on the dashboard">${A.cos.map(c => `<option value="${esc(c.id)}"${c.id === A.co.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__all">All companies…</option><option value="__add">+ Add a company…</option></select>`} ${esc(A.periodLabel())}, ${vs} · balances as at ${asAt}${two ? ` · ${M.ict ? 'without' : 'with'} branch transfers` : ' · no branch transfers found'}`, ed ? '' : `<div class="ctrls"><span class="dbt">Branch transfers</span>${U.seg('dbt', [['out', 'Without'], ['in', 'With']], two ? (M.ict ? 'out' : 'in') : A.dashIct())}${tools}</div>`)}
  ${A.dashboardDemo ? `<div class="notice good">Sample dashboard · Figures are illustrative. <a class="lnk" href="./">Open my workspace</a></div>` : bad.length ? `<div class="notice warn">${bad.length} reconciliation check${bad.length > 1 ? 's need' : ' needs'} a look: ${bad.map(c => esc(c.l)).join('; ')}. <a class="lnk" href="#/settings/data">See checks</a></div>` : `<div class="notice good">Matches Tally in every month: ledger balances, net profit and balance sheet.${notes.length ? ` ${notes.length} small note${notes.length > 1 ? 's' : ''} to review.` : ''} <a class="lnk" href="#/settings/data">See checks</a></div>`}
  ${ed ? tools : ''}
  <div class="dgrid" id="dgrid">${L.map(([id, z, o], i) => { o = o || {}; const w = wOf(id, o); return `<section class="dw z-${z} k-${w.kind}${o.w ? ' dwx' : ''}${o.h ? ' dwy' : ''}" data-id="${id}" aria-label="${esc(w.title)}" style="${o.w ? '--w:' + o.w + ';' : ''}${o.h ? '--h:' + o.h + 'px' : ''}">${ed ? `<div class="dwbar"><span class="dh" title="Drag to move" aria-hidden="true">⋮⋮</span><span class="dwt">${esc(w.title)}</span><span class="sp"></span><button data-mv="-1" aria-label="Move ${esc(w.title)} earlier" ${i === 0 ? 'disabled' : ''}>←</button><button data-mv="1" aria-label="Move ${esc(w.title)} later" ${i === L.length - 1 ? 'disabled' : ''}>→</button><span class="dsz" role="group" aria-label="Width">${w.sizes.map(s => `<button data-sz="${s}" class="${s === z && !o.w ? 'on' : ''}" title="${SZL[s]}">${s === 'f' ? 'Full' : s.toUpperCase()}</button>`).join('')}</span>${o.h || o.w ? '<button data-auto title="Back to the standard width and automatic height">Auto</button>' : ''}${w.lib ? `<button data-cfg aria-label="Settings for ${esc(w.title)}" title="Settings: title, type, period, comparison">⚙</button><button data-dup aria-label="Duplicate ${esc(w.title)}" title="Add another copy">⧉</button>` : ''}<button data-hide aria-label="${w.lib ? 'Remove' : 'Hide'} ${esc(w.title)}" title="${w.lib ? 'Remove' : 'Hide'}">×</button></div>` : ''}<div class="dwc">${w.lib ? LB.html(id, o.cfg) : w.kind === 'kpi' ? KP[id]() : SEC[id]()}</div>${ed ? `<button class="drs" aria-label="Resize ${esc(w.title)}: arrow keys change width and height" title="Drag to resize"></button><span class="dsl" aria-hidden="true">${o.w ? o.w : SZ[z]} of 12 columns${o.h ? ' · ' + o.h + ' px high' : ''}</span>` : ''}</section>`; }).join('')}</div></div>`;
  if (!ed) U.bindSeg(el, 'dbt', A.setDashIct); const dco = $('#dco'); if (dco) dco.onchange = () => { const v = dco.value; if (v.startsWith('__')) { dco.value = A.co.id; location.hash = v === '__add' ? '#/companies/new' : '#/companies'; } else A.useCompany(v); };
  let hero = false; if (!ed) { const g0 = $('#dgrid'), ws = [...g0.children], std = x => x && !/\bdw[xy]\b/.test(x.className), lead = []; for (const x of ws) { if (lead.length === 4 || !x.classList.contains('k-kpi') || !std(x)) break; lead.push(x); }
    if (lead.length > 1) { const box = document.createElement('div'), k = document.createElement('div'), tr = ws.find(x => x.dataset.id === 'c-rev'); box.className = 'dhero'; k.className = 'hk'; k.append(...lead); box.append(k); const s1 = ctx.pr && lead[0].querySelector('.ts'); if (s1) { const c = document.createElement('span'); c.textContent = `vs ${A.rangeLabel(ctx.pr[0], ctx.pr[1])}`; s1.append(' ', c); } if (std(tr)) { box.append(tr); hero = true; } else box.classList.add('solo'); g0.prepend(box); } }
  const on = id => L.some(([x]) => x === id);
  /* charts and tables, only for widgets on the page */
  const revs = (on('c-rev') || on('c-prof')) ? E.plMonths(M) : null;
  if (on('c-rev')) {
    const prevY = fyM.map(k => k - 12 >= 0 ? revs[k - 12].rev : null);
    const series = [{ name: 'Net revenue', type: 'bar', values: fyM.map(k => revs[k].rev), color: 'var(--c1)' }];
    if (prevY.some(v => v != null)) series.push({ name: 'Previous year', type: 'line', values: prevY, color: 'var(--t3)', dash: 1 });
    U.chart($('#ch-rev'), { cats: fyM.map(k => M.months[k].label), series, h: hero ? 168 : HH('c-rev', 230, 125), label: 'Monthly net revenue',
      tipExtra: i => { const k = fyM[i]; const g = k > 0 ? U.chg(revs[k].rev, revs[k - 1].rev) : null; return g == null ? '' : `<div><span>vs previous month</span><span>${g >= 0 ? '+' : ''}${g.toFixed(1)}%</span></div>`; },
      onClick: ed ? null : i => { st.a = st.b = fyM[i]; location.hash = '#/pl'; A.shell(); A.route(); }, clickHint: 'Click to open this month\'s P&L' });
    $('#rev-note').textContent = prevY.some(v => v != null) ? 'Dashed line: same month last year.' : `Previous-year comparison needs last year's vouchers; the loaded books start ${M.months[0].long}.`;
    $('#rtl').innerHTML = `<span class="hint">FY ${M.months[f0].y}-${String(M.months[f0].y + 1).slice(2)} · YTD ${U.cmp(fyM.filter(k => k <= b).reduce((s, k) => s + revs[k].rev, 0))}</span>`;
  }
  if (on('c-prof')) {
    U.chart($('#ch-prof'), { cats: fyM.map(k => M.months[k].label), series: [{ name: 'Gross profit', type: 'bar', values: fyM.map(k => revs[k].gp), color: 'var(--c1)' }, { name: 'EBITDA', type: 'bar', values: fyM.map(k => revs[k].ebitda), color: 'var(--c3)' }], h: HH('c-prof', 190, 185, 0.58), bw: 16, onClick: ed ? null : i => { st.a = st.b = fyM[i]; location.hash = '#/pl'; } });
    U.chart($('#ch-marg'), { cats: fyM.map(k => M.months[k].label), series: [{ name: 'Gross margin', type: 'line', values: fyM.map(k => revs[k].gpp), color: 'var(--c1)' }, { name: 'EBITDA margin', type: 'line', values: fyM.map(k => revs[k].ebitdap), color: 'var(--c3)' }], h: HH('c-prof', 140, 185, 0.42, 80), fmt: v => v.toFixed(0) + '%', tfmt: v => U.pct(v), pct: true });
  }
  if (on('c-chan')) {
    const cm = E.channelMonths(M, fyM[0], fyM[fyM.length - 1]); const tot = {}; Object.keys(cm).forEach(c => tot[c] = fyM.filter(k => k >= a && k <= b).reduce((s, k) => s + cm[c][k], 0));
    const chans = E.CHANNELS.filter(c => cm[c]).concat(Object.keys(cm).filter(c => !E.CHANNELS.includes(c)));
    const col = c => U.C[Math.max(0, E.CHANNELS.indexOf(c))] || U.C[10];
    U.chart($('#ch-chan'), { cats: fyM.map(k => M.months[k].label), stacked: true, series: chans.map(c => ({ name: c, type: 'bar', values: fyM.map(k => cm[c][k]), color: col(c) })), h: HH('c-chan', 220, 140, 0.55) });
    $('#chl').innerHTML = U.legend(chans.map(c => [c, col(c)]));
    const pt = Object.values(tot).reduce((s, v) => s + v, 0);
    const crow = chans.map(c => ({ l: c, v: tot[c], c: col(c), sub: pt ? (tot[c] / pt * 100).toFixed(1) + '%' : '' })).sort((x, y) => y.v - x.v);
    $('#chan-list').innerHTML = `<div class="cap" style="margin:12px 0 2px">${esc(A.periodLabel())} · share of sales</div>` + U.hbars(crow);
    if (!ed) $('#chan-list').querySelectorAll('.bl').forEach(x => x.onclick = () => P.channelDrill(crow[+x.dataset.i].l, a, b));
  }
  if (on('c-bridge')) {
    const R = ctx.R; const steps = [{ l: 'Gross sales', v: R.gross, kind: 'total', part: 'gross' }];
    if (R.disc) steps.push({ l: 'Discounts', v: -R.disc, h: 'disc' }); if (R.ret) steps.push({ l: 'Returns', v: -R.ret, h: 'ret' });
    steps.push({ l: 'Credit notes', v: -R.cn, part: 'cn' }); if (Math.abs(R.adj) >= 1) steps.push({ l: 'Other adjustments', v: -R.adj, part: 'adj', note: 'Debits to sales ledgers outside credit notes (journals etc.)' });
    steps.push({ l: 'Net revenue', v: R.rev, kind: 'total' });
    U.waterfall($('#ch-bridge'), steps, { h: HH('c-bridge', 230, 125), onClick: ed ? () => { } : s => { if (s.part && s.kind !== 'total') U.drill(P.salesDrill(s.part, a, b)); else if (s.part === 'gross') U.drill(P.salesDrill('gross', a, b)); else if (s.h) U.drill(P.headDrill(s.h, a, b)); } });
  }
  if (on('t-cust')) {
    const pr = ctx.pr; const sb = o => window.PG ? PG.sumBy('ar', o) : o; const cur = sb(E.byCustomer(M, a, b)), prv = pr ? sb(E.byCustomer(M, pr[0], pr[1])) : null; const ct = Object.values(cur).reduce((s, v) => s + v, 0);
    const top = Object.entries(cur).sort((x, y) => y[1] - x[1]).slice(0, 10);
    $('#tcust').innerHTML = `<div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Customer</th><th>Sales</th><th>Share</th><th>${pr ? esc(A.rangeLabel(pr[0], pr[1])) : 'Previous period'}</th><th>Change</th></tr></thead><tbody>${top.map(([c, v], i) => `<tr class="go" data-i="${i}"><td class="nm">${esc(c)}</td><td>${U.inr(v)}</td><td>${ct ? (v / ct * 100).toFixed(1) + '%' : ''}</td><td>${prv ? U.inr(prv[c] || 0, { dash: true }) : '<span class="na">n/a</span>'}</td><td>${prv && prv[c] ? U.delta(U.chg(v, prv[c])) : '<span class="na">–</span>'}</td></tr>`).join('') || '<tr><td class="empty" colspan="5">No sales in this period</td></tr>'}</tbody></table></div><p class="hint" style="padding:0 20px 14px">Net of credit notes. A customer with several ledgers (one per GST registration) is shown once; click it for its ledgers and invoices. All customers: <a class="lnk" href="#/sales">Customer-wise Sales</a></p>`;
    if (!ed) $('#tcust').querySelectorAll('tr[data-i]').forEach(t => t.onclick = () => { const c = top[+t.dataset.i][0]; if (window.PG && PG.on('ar') && A.M.LI[c] != null || window.PG && PG.isGroup('ar', c) && PG.on('ar')) location.hash = PG.href('ar', c); else P.customerDrill(c, a, b); });
  }
  if (on('c-age')) {
    const ab = (id, ag, kind) => { if (!$(id)) return; if (ag.src === 'none') { $(id).innerHTML = P.ageNeed(kind, true); return; } const rows = E.BUCKETS.map((l, k) => ({ l: l === 'Not Due' ? 'Not due' : l + ' days', v: ag.buckets[k], c: k === 0 ? 'var(--good)' : k >= 4 ? 'var(--bad)' : 'var(--warn)' })); $(id).innerHTML = U.hbars(rows); if (!ed) $(id).querySelectorAll('.bl').forEach(x => x.onclick = () => { location.hash = `#/${kind}/ageing`; }); };
    ab('#age-ar', ctx.ar, 'ar'); ab('#age-ap', ctx.ap, 'ap');
  }
  if (on('s-bank') && !ed) bank().bind(el);
  if (window.LB) LB.mount(el, L, { ed, HH });
  if (!ed) { $('#dcust').onclick = () => { P._dEdit = { w: layoutOf().map(x => x.slice()) }; A.route(); }; return; }
  /* customise mode */
  const redraw = () => { const y = $('#main').scrollTop; P.dashboard(el); $('#main').scrollTop = y; };
  const g = $('#dgrid');
  const secs = [...g.querySelectorAll('.dw')];
  const zOf = (w, n) => { const ok = w.sizes; const want = n <= 3 ? 's' : n <= 4 ? 'm' : n <= 6 ? 'l' : 'f'; return ok.includes(want) ? want : ok.reduce((p, q) => Math.abs(SZ[q] - n) < Math.abs(SZ[p] - n) ? q : p, ok[0]); };
  const setSize = (i, nw, nh) => { const w = wOf(ed.w[i][0], ed.w[i][2]); const o = Object.assign({}, ed.w[i][2]); if (nw != null) { o.w = nw; ed.w[i][1] = zOf(w, nw); } if (nh != null) o.h = nh; ed.w[i][2] = o; };
  const startMove = (e, s, i) => {
    if (e.button > 0) return; const r0 = s.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let ghost = null, tgt = null, after = false; const m = $('#main');
    const move = ev => {
      if (!ghost) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return; ghost = s.cloneNode(true); ghost.classList.add('dghost'); Object.assign(ghost.style, { width: r0.width + 'px', height: Math.min(r0.height, 260) + 'px', left: r0.left + 'px', top: r0.top + 'px' }); document.body.appendChild(ghost); s.classList.add('drag'); }
      ev.preventDefault(); ghost.style.transform = `translate(${ev.clientX - x0}px,${ev.clientY - y0}px)`;
      ghost.style.display = 'none'; const hit = document.elementFromPoint(ev.clientX, ev.clientY); ghost.style.display = '';
      secs.forEach(x => x.classList.remove('dropa', 'dropb')); tgt = null;
      const t = hit && hit.closest('.dw'); if (t && t !== s && g.contains(t)) { const r = t.getBoundingClientRect(); after = r.width > g.clientWidth * 0.9 ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2; t.classList.add(after ? 'dropa' : 'dropb'); tgt = secs.indexOf(t); }
      const mr = m.getBoundingClientRect(); if (ev.clientY < mr.top + 50) m.scrollTop -= 14; else if (ev.clientY > mr.bottom - 50) m.scrollTop += 14;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (ghost) ghost.remove(); s.classList.remove('drag'); secs.forEach(x => x.classList.remove('dropa', 'dropb'));
      if (tgt != null) { const it = ed.w.splice(i, 1)[0]; const to = tgt - (i < tgt ? 1 : 0) + (after ? 1 : 0); ed.w.splice(to, 0, it); redraw(); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const startSize = (e, s, i) => {
    e.preventDefault(); e.stopPropagation(); const gap = parseFloat(getComputedStyle(g).columnGap) || 14; const colW = (g.clientWidth - 11 * gap) / 12; const r0 = s.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    const w = wOf(ed.w[i][0], ed.w[i][2]); const minW = w.kind === 'kpi' ? 2 : 3, minH = w.kind === 'kpi' ? 110 : 220; let nw = null, nh = null; const lab = s.querySelector('.dsl');
    s.classList.add('dwx', 'dwy', 'sizing');
    const move = ev => { ev.preventDefault(); nw = Math.max(minW, Math.min(12, Math.round((r0.width + ev.clientX - x0 + gap) / (colW + gap)))); nh = Math.max(minH, Math.round((r0.height + ev.clientY - y0) / 10) * 10); s.style.setProperty('--w', nw); s.style.setProperty('--h', nh + 'px'); if (lab) lab.textContent = `${nw} of 12 columns · ${nh} px high`; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); s.classList.remove('sizing'); if (nw != null) setSize(i, nw, nh); redraw(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  secs.forEach((s, i) => {
    const w = wOf(ed.w[i][0], ed.w[i][2]);
    s.querySelectorAll('[data-sz]').forEach(x => x.onclick = () => { ed.w[i][1] = x.dataset.sz; const o = Object.assign({}, ed.w[i][2]); delete o.w; ed.w[i][2] = o; redraw(); });
    const au = s.querySelector('[data-auto]'); if (au) au.onclick = () => { const cf = ed.w[i][2] && ed.w[i][2].cfg; ed.w[i][2] = cf ? { cfg: cf } : {}; redraw(); };
    const cg = s.querySelector('[data-cfg]'); if (cg) cg.onclick = async () => { const id = ed.w[i][0]; const o = ed.w[i][2] || {}; const nc = await (id[0] === 'k' ? LB.editKpi(o.cfg) : LB.editChart(o.cfg)); if (nc) { ed.w[i][2] = Object.assign({}, o, { cfg: nc }); redraw(); } };
    const dp = s.querySelector('[data-dup]'); if (dp) dp.onclick = () => { const it = ed.w[i]; ed.w.splice(i + 1, 0, [LB.newId(it[0][0] === 'k' ? 'kpi' : 'chart'), it[1], JSON.parse(JSON.stringify(it[2] || {}))]); redraw(); };
    s.querySelectorAll('[data-mv]').forEach(x => x.onclick = () => { const j = i + +x.dataset.mv; if (j < 0 || j >= ed.w.length) return; [ed.w[i], ed.w[j]] = [ed.w[j], ed.w[i]]; redraw(); });
    s.querySelector('[data-hide]').onclick = () => { ed.w.splice(i, 1); redraw(); };
    s.querySelector('.dwbar').onpointerdown = e => { if (e.target.closest('button')) return; startMove(e, s, i); };
    const rz = s.querySelector('.drs'); rz.onpointerdown = e => startSize(e, s, i);
    rz.onkeydown = e => { const o = ed.w[i][2] || {}; const cw = o.w || SZ[ed.w[i][1]]; const ch = o.h || Math.round(s.getBoundingClientRect().height / 10) * 10; const map = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 20], ArrowUp: [0, -20] }; const d = map[e.key]; if (!d) return; e.preventDefault();
      setSize(i, Math.max(w.kind === 'kpi' ? 2 : 3, Math.min(12, cw + d[0])), d[1] ? Math.max(w.kind === 'kpi' ? 110 : 220, ch + d[1]) : o.h || null); redraw(); setTimeout(() => { const n = g.querySelectorAll('.drs')[i]; if (n) n.focus(); }, 0); };
  });
  el.querySelectorAll('[data-add]').forEach(x => x.onclick = () => { const w = WI[x.dataset.add]; ed.w.push([w.id, w.kind === 'kpi' ? 's' : w.sizes.includes('l') ? 'l' : w.sizes[0]]); redraw(); setTimeout(() => { const n = g.lastElementChild; if (n) n.scrollIntoView({ block: 'nearest' }); }, 30); });
  const lbAdd = async kind => { const c = await (kind === 'kpi' ? LB.editKpi() : LB.editChart()); if (!c) return; ed.w.push([LB.newId(kind), kind === 'kpi' ? 's' : 'l', { cfg: c }]); redraw(); setTimeout(() => { const n = g.lastElementChild; if (n) n.scrollIntoView({ block: 'nearest' }); }, 30); };
  if ($('#lbaddk')) { $('#lbaddk').onclick = () => lbAdd('kpi'); $('#lbaddg').onclick = () => lbAdd('chart'); }
  $('#dcancel').onclick = () => { P._dEdit = null; A.route(); };
  $('#dreset').onclick = async () => { const ok = await U.modal({ title: 'Reset the dashboard?', ok: 'Reset to default', body: '<p class="mlead">Puts every default widget back in its default place and size. Your saved layout is replaced when you press Save layout.</p>' }); if (ok) { ed.w = DEF.map(x => x.slice()); redraw(); } };
  $('#dsave').onclick = async () => { const c = A.cfg(); c.dash = c.dash || {}; c.dash[A.user().id] = { w: ed.w, at: now() }; P._dEdit = null; await A.saveCfg(); A.route(); U.toast(`Layout saved for ${A.user().name}`); };
};
})();
