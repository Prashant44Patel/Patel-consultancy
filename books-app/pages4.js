/* GST & Tax Compliance pages: dashboard, tracker, upload & verify, document repository, calendar & alerts,
   reports and setup. Data and rules live in comp.js (window.CM). */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON;
const head = (t, p, right = '') => `<div class="phx"><div class="ph"><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
const fld = (id, label, ctl, hint) => `<label class="fl" for="${id}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ''}</label>`;
const when = s => s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const opt = (v, l, cur) => `<option value="${esc(v)}"${String(v) === String(cur ?? '') ? ' selected' : ''}>${esc(l)}</option>`;
const sel = (id, opts, cur, attrs = '') => `<select id="${id}" class="in"${attrs}>${opts.map(([v, l]) => opt(v, l, cur)).join('')}</select>`;
const amt = s => { s = String(s ?? '').replace(/[,₹\s]/g, ''); return s === '' ? null : /^\d+(\.\d{1,2})?$/.test(s) ? +s : NaN; };
const inr = v => v == null || v === '' ? '' : U.inr2(+v).replace(/\.00$/, '');
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const fyNow = () => CM.fyOf(new Date());
const S = () => P._ccs || (P._ccs = { fy: fyNow(), cl: '', cat: '', st: '', per: '', q: '', sort: 'due', dir: 1, view: 'm', mine: 0, calM: null, calV: 'm', win: 15, rep: 'summary', stab: 'regs', setCl: '' });
const TONE = { good: 'p-good', warn: 'p-warn', bad: 'p-bad', mute: 'p-warn', grey: 'p-mute' };
const pill = it => { const [l, t] = CM.ST[it.st]; return `<span class="pill cst ${TONE[t]}"><i></i>${l}${it.st === 'verify' && it.late ? ' · late' : ''}${it.esc ? ' · escalated' : ''}</span>`; };
const CONF = { high: ['Read', 'p-good', 'Read from a labelled field on the document'], med: ['Check', 'p-warn', 'Read from the document without a clear label: check it'], low: ['Verify', 'p-bad', 'Unclear or inferred: verify it against the document'], none: ['Not found', 'p-mute', 'Not found on the document: enter it if it applies'] };
const conf = c => { const x = CONF[c || 'none']; return `<span class="pill cf ${x[1]}" title="${esc(x[2])}">${x[0]}</span>`; };
const refOf = it => it.rec.ack || it.rec.challan || it.rec.cin || '';
const regNo = it => it.reg.kind === 'co' ? (it.reg.no || 'Company') : it.reg.no;
const mine = it => CM.isMine(it.cid, it.t.cat);
const FYS = () => { const n = fyNow(); const ys = new Set([n + 1, n, n - 1, n - 2, n - 3, n - 4]); Object.values(CM.C).forEach(C => Object.keys(C.recs || {}).forEach(k => ys.add(CM.period(k.split('|')[2]).fy))); return [...ys].sort((a, b) => b - a); };
const noRight = what => `<div class="notice">Your role, ${esc(A.user().role)}, can see ${what} but not change ${/s$/.test(what) ? 'them' : 'it'}. Switch person at the top right.</div>`;
const save = async (msg) => { await CM.saveG(); if (CM.mem) U.toast((CM.memWhy || 'This browser blocks storage here.') + ' Changes last until the page closes.'); else if (msg) U.toast(msg); };
const DL = (blob, name) => X.save(blob, name);

/* ---------- filters ---------- */
const perOk = (it, per) => { if (!per) return true; const [k, v] = per.split(':'); if (k === 'm') return (it.p.f === 'M') && it.p.a === +v; const qa = it.p.fy * 12 + 3 + (+v - 1) * 3; return it.p.a >= qa && it.p.b <= qa + 2; };
const stOk = (it, st) => !st || (st === 'filed' ? ['ontime', 'late'].includes(it.st) : st === 'pending' ? ['overdue', 'due', 'open', 'verify'].includes(it.st) : st === 'upcoming' ? ['due', 'open'].includes(it.st) && CM.days(CM.today(), it.due) <= 30 : it.st === st);
const filtered = (o = {}) => { const s = S(); const q = (s.q || '').toLowerCase().trim();
  return CM.items(o.fy ?? s.fy, { client: o.cl ?? s.cl }).filter(it => (!s.cat || it.t.cat === s.cat) && (o.noSt || stOk(it, s.st)) && perOk(it, o.per ?? s.per) && (!s.mine || mine(it)) && (!q || [it.client, it.t.n, it.p.l, it.p.ll, regNo(it), refOf(it), it.rec.note].join(' ').toLowerCase().includes(q))); };
const fbar = (o = {}) => { const s = S(); const y0 = s.fy;
  const pers = [['', 'Whole year'], ...[1, 2, 3, 4].map(q => ['q:' + q, CM.period(`q:${y0}:${q}`).ll]), ...Array.from({ length: 12 }, (_, i) => ['m:' + (y0 * 12 + 3 + i), CM.mLong(y0 * 12 + 3 + i)])];
  return `<div class="cbar" role="group" aria-label="Filters">
   ${sel('fcl', [['', 'All clients'], ...CM.clients().map(c => [c.id, c.name])], s.cl, ' aria-label="Client"')}
   ${sel('ffy', FYS().map(y => [y, `FY ${CM.fyLabel(y)} · AY ${CM.ayLabel(y)}`]), y0, ' aria-label="Financial year"')}
   ${o.noPer ? '' : sel('fper', pers, s.per, ' aria-label="Month or quarter"')}
   ${sel('fcat', [['', 'All categories'], ...CM.CATS], s.cat, ' aria-label="Category"')}
   ${o.noSt ? '' : sel('fst', [['', 'Any status'], ['filed', 'Filed'], ['ontime', 'Filed on time'], ['late', 'Filed late'], ['verify', 'Pending verification'], ['pending', 'Pending (all)'], ['upcoming', 'Due in 30 days'], ['overdue', 'Overdue'], ['na', 'Not applicable']], s.st, ' aria-label="Filing status"')}
   ${o.search ? `<input type="search" id="fq" class="in" placeholder="Search client, type, period, ARN / challan no." value="${esc(s.q)}" aria-label="Search">` : ''}
   <label class="cko"><input type="checkbox" id="fmine"${s.mine ? ' checked' : ''}> Assigned to me</label></div>`; };
const bindBar = (el, redraw) => { const s = S();
  [['fcl', 'cl'], ['ffy', 'fy'], ['fper', 'per'], ['fcat', 'cat'], ['fst', 'st']].forEach(([id, k]) => { const x = el.querySelector('#' + id); if (x) x.onchange = () => { s[k] = k === 'fy' ? +x.value : x.value; if (k === 'fy') s.per = ''; redraw(); }; });
  const q = el.querySelector('#fq'); if (q) { let h; q.oninput = () => { clearTimeout(h); h = setTimeout(() => { s.q = q.value; redraw(true); }, 250); }; }
  const m = el.querySelector('#fmine'); if (m) m.onchange = () => { s.mine = m.checked ? 1 : 0; redraw(); }; };
const TABS = [['', 'Dashboard'], ['tracker', 'Tracker'], ['upload', 'Upload & verify'], ['docs', 'Documents'], ['calendar', 'Calendar & alerts'], ['reports', 'Reports'], ['setup', 'Setup']];
const tabs = cur => `<nav class="tabs" aria-label="Compliance">${TABS.map(([k, l]) => `<a href="#/comp${k ? '/' + k : ''}" class="${cur === k ? 'on' : ''}">${l}${k === 'upload' && inbox().length ? ` <span class="cnt">${inbox().length}</span>` : ''}</a>`).join('')}</nav>`;
const inbox = () => Object.values(CM.D).filter(d => d.state === 'inbox' && !d.del);
const noRegs = () => !CM.clients().some(c => (CM.client(c.id).regs || []).some(r => !r.off));
const setupNote = () => noRegs() ? `<div class="notice acc">No registrations yet. Add each client's GSTINs, TAN, PAN, PT, PF and ESIC numbers in <a class="lnk" href="#/comp/setup/regs">Compliance setup</a>. Entries and due dates are generated from them; nothing is generated for a registration a client does not have.</div>` : '';

/* ---------- entry ---------- */
P.comp = (el, tab, a, b) => {
  if (!CM.G) { el.innerHTML = '<div class="view"><p class="mut">Loading compliance records…</p></div>'; const h = location.hash; CM.load().then(() => { if (location.hash === h) A.route(); P.compBadge(); }); return; }
  if (tab === 'audit') { tab = 'setup'; a = 'audit'; }
  const fn = { '': dash, tracker, upload, docs, calendar, reports, setup }[tab] || dash;
  fn(el, a, b);
};
P.compBadge = () => { if (!CM.G) return; const a = document.querySelector('#nav a[href="#/comp"]'); if (!a) return; const its = CM.items(fyNow()).concat(CM.items(fyNow() - 1)); const n = its.filter(i => i.st === 'overdue').length; let b = a.querySelector('.nb'); if (!n) { if (b) b.remove(); const g = document.querySelector('#nav .gnb'); if (g) g.remove(); return; } if (!b) { b = document.createElement('i'); b.className = 'nb'; a.appendChild(b); } b.textContent = n; b.title = n + ' overdue compliance' + (n > 1 ? 's' : ''); const h = document.querySelector('#nav button.grp[data-g="comp"]'); if (h && !h.querySelector('.nb')) { const c = b.cloneNode(true); c.classList.add('gnb'); h.insertBefore(c, h.querySelector('.cv')); } };

/* ---------- 1. dashboard ---------- */
const dash = el => {
  const s = S(); const items = filtered(); const k = CM.kpis(items);
  const tile = (l, v, sub, tone, st) => `<a class="tile click" href="#/comp/tracker" data-st="${st}"><span class="tl">${l}</span><span class="tv ${tone || ''}">${v}</span><span class="ts">${sub || ''}</span></a>`;
  const byCat = CM.CATS.map(([c, l]) => { const its = items.filter(i => i.t.cat === c); return { c, l, its, k: CM.kpis(its) }; }).filter(x => x.its.length);
  const byCl = CM.clients().map(c => { const its = items.filter(i => i.cid === c.id); return { c, its, k: CM.kpis(its) }; }).filter(x => x.its.length);
  const bar = kk => { const t = kk.total || 1; const seg = (n, cls) => n ? `<i class="${cls}" style="width:${n / t * 100}%"></i>` : ''; return `<span class="sbar" aria-hidden="true">${seg(kk.filed - kk.late, 'g')}${seg(kk.late, 'r')}${seg(kk.overdue, 'r2')}${seg(kk.pending - kk.overdue, 'y')}</span>`; };
  const up = items.filter(i => ['due', 'open'].includes(i.st) && CM.days(CM.today(), i.due) <= 15).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 10);
  const od = items.filter(i => i.st === 'overdue').sort((a, b) => b.delay - a.delay).slice(0, 10);
  const li = it => `<li><button class="vlink" data-rec="${esc(it.cid)}|${esc(it.id)}"><b>${esc(it.t.n)}</b> · ${esc(it.p.l)}<small>${esc(it.client)} · ${esc(regNo(it))}</small></button><span>${it.st === 'overdue' ? `<span class="pill p-bad">${it.delay} day${it.delay > 1 ? 's' : ''} overdue</span>` : `due ${CM.fmtD(it.due)}`}</span></li>`;
  el.innerHTML = `<div class="view">${head('GST & Tax Compliance', `${s.cl ? esc(CM.cname(s.cl)) : 'All clients'} · FY ${CM.fyLabel(s.fy)} (AY ${CM.ayLabel(s.fy)})`)}${tabs('')}${fbar({ noSt: 1 })}${setupNote()}
  <div class="tiles t7">
   ${tile('Total applicable', k.total, k.na ? `${k.na} marked not applicable` : 'for the selection', '', '')}
   ${tile('Filed', k.filed, 'filed and verified', 'good', 'filed')}
   ${tile('Pending', k.pending, k.verify ? `${k.verify} waiting for verification` : 'not yet filed', k.pending ? 'warn' : '', 'pending')}
   ${tile('Upcoming due dates', k.upcoming, 'in the next 30 days', k.upcoming ? 'warn' : '', 'upcoming')}
   ${tile('Overdue', k.overdue, 'past due, no verified filing', k.overdue ? 'bad' : '', 'overdue')}
   ${tile('Filed after due date', k.late, 'verified, filed late', k.late ? 'bad' : '', 'late')}
   ${tile('On-time filing', k.pct == null ? '–' : U.pct(k.pct, 0), k.filed ? `${k.filed - k.late} of ${k.filed} filings` : 'no verified filings yet', k.pct != null && k.pct < 90 ? 'bad' : 'good', 'ontime')}
  </div>
  <div class="legend cleg"><span><i class="g"></i>Filed within due date</span><span><i class="y"></i>Due shortly / pending</span><span><i class="r"></i>Overdue / filed late</span><span><i class="n"></i>Not applicable</span></div>
  <div class="grid g2x">
   <div class="panel"><div class="hd"><h2>By category</h2></div><div class="tscroll"><table class="dt flat ctab"><thead><tr><th class="l">Category</th><th>Applicable</th><th>Filed</th><th>Late</th><th>Pending</th><th>Overdue</th><th>On time</th><th class="l"></th></tr></thead><tbody>${byCat.map(x => `<tr class="go" data-cat="${x.c}"><td class="nm">${esc(x.l)}</td><td>${x.k.total}</td><td>${x.k.filed}</td><td class="${x.k.late ? 'neg' : ''}">${x.k.late || '–'}</td><td>${x.k.pending || '–'}</td><td class="${x.k.overdue ? 'neg' : ''}">${x.k.overdue || '–'}</td><td>${x.k.pct == null ? '–' : U.pct(x.k.pct, 0)}</td><td class="l">${bar(x.k)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Nothing for this selection.</td></tr>'}</tbody></table></div></div>
   <div class="panel"><div class="hd"><h2>By client</h2></div><div class="tscroll"><table class="dt flat ctab"><thead><tr><th class="l">Client</th><th>Applicable</th><th>Filed</th><th>Pending</th><th>Overdue</th><th>On time</th><th class="l"></th></tr></thead><tbody>${byCl.map(x => `<tr class="go" data-cl="${esc(x.c.id)}"><td class="nm">${esc(x.c.name)}</td><td>${x.k.total}</td><td>${x.k.filed}</td><td>${x.k.pending || '–'}</td><td class="${x.k.overdue ? 'neg' : ''}">${x.k.overdue || '–'}</td><td>${x.k.pct == null ? '–' : U.pct(x.k.pct, 0)}</td><td class="l">${bar(x.k)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No client has registrations yet.</td></tr>'}</tbody></table></div></div>
  </div>
  <div class="grid g2x">
   <div class="panel"><div class="hd"><h2>Overdue</h2><a class="lnk" href="#/comp/calendar">Calendar & alerts</a></div><ul class="clist">${od.map(li).join('') || '<li class="mut">Nothing overdue.</li>'}</ul></div>
   <div class="panel"><div class="hd"><h2>Due in the next 15 days</h2><a class="lnk" href="#/comp/tracker" data-st="upcoming">All upcoming</a></div><ul class="clist">${up.map(li).join('') || '<li class="mut">Nothing due in the next 15 days.</li>'}</ul></div>
  </div></div>`;
  bindBar(el, () => dash(el));
  el.querySelectorAll('a[data-st]').forEach(a => a.onclick = () => { s.st = a.dataset.st; });
  el.querySelectorAll('tr[data-cat]').forEach(r => r.onclick = () => { s.cat = r.dataset.cat; location.hash = '#/comp/tracker'; });
  el.querySelectorAll('tr[data-cl]').forEach(r => r.onclick = () => { s.cl = r.dataset.cl; location.hash = '#/comp/tracker'; });
  bindRecs(el, () => dash(el));
};
const bindRecs = (el, after) => el.querySelectorAll('[data-rec]').forEach(b => b.onclick = e => { e.preventDefault(); const [cid, ...rest] = b.dataset.rec.split('|'); const it = CM.findItem(cid, rest.join('|')); if (it) recModal(it).then(ch => { if (ch && after) after(); }); });

/* ---------- 2. tracker ---------- */
const COLS = [['client', 'Client', 1], ['cat', 'Category', 1], ['type', 'Compliance', 1], ['reg', 'GSTIN / TAN / code', 1], ['fy', 'FY'], ['per', 'Tax period', 1], ['due', 'Due date'], ['filed', 'Filing date'], ['paid', 'Payment date'], ['amt', 'Amount paid'], ['ref', 'Ack. / challan no.', 1], ['st', 'Status', 1], ['delay', 'Delay (days)'], ['doc', 'Document', 1], ['ver', 'Verification', 1]];
const sortKey = { due: i => i.due, filed: i => i.rec.filedOn || i.rec.paidOn || '9', st: i => ['overdue', 'due', 'verify', 'open', 'late', 'ontime', 'na'].indexOf(i.st), client: i => i.client, type: i => i.t.n, delay: i => i.delay || 0 };
const tracker = el => {
  const s = S(); let items = filtered(); const f = sortKey[s.sort] || sortKey.due;
  items.sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : a.due < b.due ? -1 : 1) * s.dir; });
  const grp = it => s.view === 'y' ? `FY ${CM.fyLabel(it.p.fy)}` : s.view === 'q' ? CM.period(CM.pkOf('Q', it.p.b)).ll : (it.p.f === 'M' || it.p.f === 'E') ? CM.mLong(it.p.a) : it.p.ll;
  const grpKey = it => s.view === 'y' ? it.p.fy : s.view === 'q' ? CM.pkOf('Q', it.p.b) : it.p.f === 'M' ? 'm' + it.p.a : it.p.k;
  if (s.sort === 'due' && s.view !== 'none') items.sort((a, b) => (a.p.b - b.p.b) || (a.p.f === b.p.f ? 0 : a.p.f === 'M' ? -1 : 1) || (a.due < b.due ? -1 : 1));
  const can = CM.can('edit'); const showCl = !s.cl && CM.clients().length > 1; const cols = showCl ? COLS : COLS.slice(1);
  let last = null; const rows = items.map(it => { const g = s.sort === 'due' && s.view !== 'none' ? grpKey(it) : null; const hdr = g != null && g !== last ? `<tr class="sect"><td colspan="${cols.length + 1}">${esc(grp(it))}</td></tr>` : ''; last = g;
    const d = it.docs; const r = it.rec;
    return hdr + `<tr class="cr st-${it.st}">${showCl ? `<td class="nm">${esc(it.client)}</td>` : ''}<td class="l">${esc(CM.CATL[it.t.cat])}</td><td class="l"><button class="vlink cn" data-rec="${esc(it.cid)}|${esc(it.id)}">${esc(it.t.n)}</button></td><td class="l mono">${esc(regNo(it))}${it.reg.label ? `<small>${esc(it.reg.label)}</small>` : ''}</td><td>${CM.fyLabel(it.p.fy)}</td><td class="l">${esc(it.p.f === 'M' || it.p.f === 'E' ? it.p.l : it.p.ll)}</td>
     <td>${CM.fmtD(it.due)}${it.dueWhy ? `<small class="mut" title="${esc(it.dueWhy)}">was ${CM.fmtD(it.dueStd)}</small>` : ''}</td><td>${CM.fmtD(r.filedOn) || '<span class="na">–</span>'}</td><td>${it.t.need.includes('paid') || it.t.pay ? CM.fmtD(r.paidOn) || '<span class="na">–</span>' : '<span class="na">n/a</span>'}</td><td>${r.amount != null ? inr(r.amount) : '<span class="na">–</span>'}</td>
     <td class="l mono">${esc(refOf(it)) || '<span class="na">–</span>'}</td><td class="l">${pill(it)}</td><td class="${it.delay > 0 && it.st !== 'na' ? 'neg' : ''}">${it.delay > 0 && it.st !== 'na' ? it.delay : '<span class="na">–</span>'}</td>
     <td class="l">${d.length ? `<button class="lnk" data-dl="${esc(d[d.length - 1].id)}" title="Download ${esc(d[d.length - 1].name)}">${I.dl}PDF${d.length > 1 ? ` (${d.length})` : ''}</button>` : '<span class="pill p-mute">Not uploaded</span>'}</td>
     <td class="l">${r.ver ? `<span class="pill p-good" title="${esc(r.ver.by + ' · ' + when(r.ver.at))}">Verified</span>` : it.st === 'na' ? '<span class="na">–</span>' : d.length || r.filedOn || r.paidOn ? '<span class="pill p-warn">Pending</span>' : '<span class="na">–</span>'}</td>
     <td class="l nr acts"><button class="lnk" data-rec="${esc(it.cid)}|${esc(it.id)}">${can ? 'Edit' : 'Open'}</button>${can && it.st !== 'na' ? `<button class="lnk" data-up="${esc(it.cid)}|${esc(it.id)}">Upload</button>` : ''}</td></tr>`; }).join('');
  const sortH = (k, l) => `<button class="sorth${s.sort === k ? ' on' : ''}" data-sort="${k}">${l}${s.sort === k ? (s.dir > 0 ? ' ↑' : ' ↓') : ''}</button>`;
  const evTypes = CM.types().filter(t => t.f === 'E');
  el.innerHTML = `<div class="view">${head('Compliance tracker', `${s.cl ? esc(CM.cname(s.cl)) : 'All clients'} · FY ${CM.fyLabel(s.fy)} · ${items.length} entr${items.length === 1 ? 'y' : 'ies'}`)}${tabs('tracker')}${fbar({ search: 1 })}${setupNote()}
  <div class="panel tpanel"><div class="tbar"><span class="cap">Group</span>${U.seg('tview', [['m', 'Month-wise'], ['q', 'Quarter-wise'], ['y', 'Year-wise'], ['none', 'No grouping']], s.view)}<span class="cap">Sort</span>${sortH('due', 'Due date')}${sortH('filed', 'Filing date')}${sortH('st', 'Status')}<span class="sp"></span>${can && evTypes.length ? `<button class="btn sm" id="tev">+ Add event entry</button>` : ''}<button class="btn sm" id="txl">${I.dl}Excel</button></div>
  <div class="tscroll"><table class="dt flat ctrk"><thead><tr>${cols.map(([k, l, left]) => `<th class="${left ? 'l' : ''}">${l}</th>`).join('')}<th class="l"></th></tr></thead><tbody>${rows || `<tr><td colspan="${cols.length + 1}" class="empty">No entries for this selection.</td></tr>`}</tbody></table></div>
  <div class="tfoot">Entries are generated from each client's registrations and the compliance types switched on for them. A filing counts as filed only after a reviewer verifies it against the uploaded document. Payment and filing dates are tracked separately.</div></div></div>`;
  const redraw = () => tracker(el);
  bindBar(el, (soft) => { if (soft) { const p = el.querySelector('#fq').selectionStart; redraw(); const q = el.querySelector('#fq'); q.focus(); q.setSelectionRange(p, p); } else redraw(); });
  U.bindSeg(el, 'tview', v => { s.view = v; redraw(); });
  el.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { if (s.sort === b.dataset.sort) s.dir = -s.dir; else { s.sort = b.dataset.sort; s.dir = 1; } redraw(); });
  bindRecs(el, redraw); bindDl(el);
  el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const [cid, ...r] = b.dataset.up.split('|'); P._cupTo = { cid, id: r.join('|') }; location.hash = '#/comp/upload'; });
  $('#txl').onclick = () => U.excel([{ name: 'Compliance tracker', aoa: trackerAoa(items) }], `Compliance tracker FY ${CM.fyLabel(s.fy)}`);
  const ev = $('#tev'); if (ev) ev.onclick = () => addEvent().then(ok => ok && redraw());
};
const trackerAoa = items => [['Client', 'Category', 'Compliance', 'GSTIN / TAN / code', 'Financial year', 'Tax period', 'Due date', 'Filing date', 'Payment date', 'Amount paid', 'Acknowledgement / ARN', 'Challan / CPIN / TRRN', 'CIN', 'Status', 'Delay (days)', 'Documents', 'Verified by', 'Remarks'],
  ...items.map(it => [it.client, CM.CATL[it.t.cat], it.t.n, regNo(it), CM.fyLabel(it.p.fy), it.p.f === 'M' ? it.p.l : it.p.ll, CM.fmtD(it.due), CM.fmtD(it.rec.filedOn), CM.fmtD(it.rec.paidOn), it.rec.amount != null ? +it.rec.amount : '', it.rec.ack || '', it.rec.challan || '', it.rec.cin || '', CM.ST[it.st][0] + (it.st === 'verify' && it.late ? ' (late)' : ''), it.delay > 0 && it.st !== 'na' ? it.delay : '', it.docs.length || '', it.rec.ver ? it.rec.ver.by + ' · ' + when(it.rec.ver.at) : '', it.rec.note || ''])];
const bindDl = el => el.querySelectorAll('[data-dl]').forEach(b => b.onclick = async e => { e.stopPropagation(); const d = CM.D[b.dataset.dl]; const blob = await CM.blob(d.id); if (!blob) return U.toast('The document is not stored here.'); const p = CM.docPath(d); DL(blob, p ? `${p.it.client} - ${p.it.p.l} - ${CM.docName(d, p.it)}` : d.name); CM.log('Document downloaded', d.name, '', '', '', d.link ? d.link.cid : ''); CM.saveG(); });
const addEvent = async () => {
  const s = S(); const cls = CM.clients(); const evs = CM.types().filter(t => t.f === 'E');
  const v = await U.modal({ title: 'Add an event-based entry', ok: 'Add entry', body: `<p class="mlead">For compliances that arise when something happens, such as Form 26QB on a property purchase or a PT registration renewal.</p><div class="fgrid">${fld('ec', 'Client', sel('ec', cls.map(c => [c.id, c.name]), s.cl || (A.co && A.co.id)))}${fld('et', 'Compliance', sel('et', evs.map(t => [t.c, t.n])))}${fld('er', 'Registration', '<select id="er" class="in"></select>')}${fld('em', 'Month it arose', `<input id="em" class="in" type="month" value="${CM.today().slice(0, 7)}">`)}</div>`,
    bind: bx => { const fill = () => { const C = CM.client(bx.querySelector('#ec').value), t = CM.type(bx.querySelector('#et').value); const rs = (C.regs || []).filter(r => r.kind === t.reg && !r.off); bx.querySelector('#er').innerHTML = rs.length ? rs.map(r => opt(r.id, CM.regLabel(r))).join('') : opt('', 'No ' + CM.REGS[t.reg] + ' for this client'); }; bx.querySelector('#ec').onchange = fill; bx.querySelector('#et').onchange = fill; fill(); },
    submit: bx => { const r = bx.querySelector('#er').value, m = bx.querySelector('#em').value; if (!r) return 'Add the registration in Compliance setup first.'; if (!/^\d{4}-\d{2}$/.test(m)) return 'Pick the month.'; return { cid: bx.querySelector('#ec').value, c: bx.querySelector('#et').value, r, m }; } });
  if (!v) return false; const C = CM.client(v.cid); const reg = C.regs.find(r => r.id === v.r); const t = CM.type(v.c); if (!CM.isOn(reg, t)) { reg.on = Object.assign({}, reg.on, { [t.c]: true }); }
  const id = CM.recId(v.c, v.r, 'm:' + v.m); if (C.recs[id]) { U.toast('That entry already exists'); return false; }
  C.recs[id] = { ev: 1, upd: { by: A.who(), at: new Date().toISOString() } }; CM.log('Entry added', `${CM.cname(v.cid)} · ${t.n} · ${CM.mLabel(+v.m.slice(0, 4) * 12 + +v.m.slice(5) - 1)}`, '', '', '', v.cid);
  await CM.saveClient(v.cid); await save('Entry added'); return true;
};

/* ---------- record: details, documents, verification ---------- */
const recModal = async (it) => {
  const r = it.rec, t = it.t; const canE = CM.can('edit'), canV = CM.can('verify'), canA = CM.can('admin');
  const showPaid = t.need.includes('paid') || t.pay; const showFiled = t.need.includes('filed');
  const F = [showFiled && ['filedOn', 'Filing date', 'date'], showPaid && ['paidOn', 'Payment date', 'date'], showPaid && ['amount', 'Amount paid (₹)', 'amt'], ['ack', t.ref && /ARN|Token|ack|SRN/i.test(t.ref) ? t.ref : 'Acknowledgement no.', 'text'], showPaid && ['challan', /CPIN|TRRN|Challan/i.test(t.ref) ? t.ref : 'Challan no.', 'text'], ['TDSPAY', 'ADVTAX', '26QB'].includes(t.c) && ['cin', 'CIN', 'text'], ['TDSPAY', 'ADVTAX'].includes(t.c) && ['bsr', 'BSR code', 'text'], ['TDSPAY', 'ADVTAX'].includes(t.c) && ['serial', 'Challan serial no.', 'text']].filter(Boolean);
  const docs = (r.docs || []).map(d => CM.D[d]).filter(Boolean);
  const hist = (CM.G.hist || []).filter(h => h.target.startsWith(CM.label(it))).slice(-12).reverse();
  const ro = canE ? '' : ' disabled';
  const body = `<div class="rsum"><div><span class="cap">Client</span>${esc(it.client)}</div><div><span class="cap">Registration</span><span class="mono">${esc(CM.regLabel(it.reg))}</span></div><div><span class="cap">Period</span>${esc(it.p.ll)}${t.ay ? ` · AY ${CM.ayLabel(it.p.fy)}` : ''}</div><div><span class="cap">Due date</span>${CM.fmtD(it.due)}${it.dueWhy ? ` <small class="mut">(standard ${CM.fmtD(it.dueStd)}; ${esc(it.dueWhy)})</small>` : ''}</div><div><span class="cap">Status</span>${pill(it)}${it.delay > 0 && it.st !== 'na' ? ` <small class="mut">${it.delay} day${it.delay > 1 ? 's' : ''} ${it.st === 'overdue' ? 'overdue' : 'late'}</small>` : ''}</div><div><span class="cap">Verification</span>${r.ver ? `Verified by ${esc(r.ver.by)} · ${esc(when(r.ver.at))}` : r.rej ? `<span class="warn">Sent back by ${esc(r.rej.by)}: ${esc(r.rej.why)}</span>` : 'Not verified'}</div></div>
  ${t.hint ? `<p class="hint">${esc(t.hint)}</p>` : ''}
  <div class="fgrid">${F.map(([k, l, ty]) => fld('r_' + k, l, `<input id="r_${k}" class="in${ty === 'text' ? ' mono' : ''}" ${ty === 'date' ? 'type="date"' : 'type="text"'} value="${esc(r[k] ?? '')}"${ty === 'amt' ? ' inputmode="decimal"' : ''}${ro}>`)).join('')}
   ${canA ? fld('r_due', 'Due date for this entry', `<input id="r_due" class="in" type="date" value="${esc(r.due || '')}" placeholder="${it.due}">`, `Standard ${CM.fmtD(it.dueStd)}. Leave empty for the standard date.`) : ''}
   ${fld('r_note', 'Remarks', `<input id="r_note" class="in" value="${esc(r.note || '')}"${ro}>`)}</div>
  ${canV ? `<label class="cko"><input type="checkbox" id="r_na"${r.na ? ' checked' : ''}> Not applicable for this period</label>` : r.na ? '<p class="hint">Marked not applicable.</p>' : ''}
  ${canE ? fld('r_why', 'Reason for the change', '<textarea id="r_why" class="in" rows="2" placeholder="Required when you change details, the due date or applicability"></textarea>') : ''}
  <div class="cap" style="margin-top:12px">Documents (${docs.filter(d => !d.del).length})</div>
  <table class="dt flat cdocs"><tbody>${docs.map(d => `<tr class="${d.del ? 'del' : ''}"><td class="l">${esc(d.name)}<small>${d.role === 'challan' ? 'Challan' : d.role === 'support' ? 'Supporting' : 'Acknowledgement'} · v${d.ver || 1} · ${kb(d.size)} · ${esc(d.by)} · ${esc(when(d.at))}${d.del ? ` · removed by ${esc(d.del.by)}: ${esc(d.del.why)}` : ''}</small></td><td class="l acts">${d.del ? '' : `<button type="button" class="lnk" data-pv="${d.id}">Preview</button><button type="button" class="lnk" data-dl="${d.id}">Download</button>`}</td></tr>`).join('') || '<tr><td class="empty">No document yet.</td></tr>'}</tbody></table>
  ${canE && !r.na ? `<div class="radd"><label class="btn sm">${I.up}Upload a document<input type="file" id="r_file" accept="application/pdf,image/*" hidden></label>${sel('r_role', [['ack', 'Acknowledgement'], ['challan', 'Challan / payment receipt'], ['support', 'Supporting document']], showPaid && !showFiled ? 'challan' : 'ack', ' aria-label="Document role"')}<span class="hint">Attached as it is; details are not read from it here. Use Upload & verify to read details from a document.</span></div>` : ''}
  ${hist.length ? `<details class="rh"><summary>History (${hist.length})</summary><ul>${hist.map(h => `<li><b>${esc(h.kind)}</b> ${esc(h.target.slice(CM.label(it).length).replace(/^ · /, ''))} ${h.from || h.to ? `${esc(h.from || '–')} → ${esc(h.to || '–')}` : ''} <small>${esc(h.who)} · ${esc(when(h.at))}${h.note ? ' · ' + esc(h.note) : ''}</small></li>`).join('')}</ul></details>` : ''}
  ${canV && it.st === 'verify' ? `<div class="vbox"><b>Ready for verification.</b> Check the details above against the document, then verify. ${docs.some(d => !d.del) ? '' : '<span class="warn">Attach the filed acknowledgement or challan first.</span>'}<div class="vbtn"><button type="button" class="btn sm" id="r_back">Send back</button><button type="button" class="btn sm pri" id="r_ver"${docs.some(d => !d.del) ? '' : ' disabled'}>Verify</button></div></div>` : ''}`;
  let changed = false;
  const res = await U.modal({ title: `${t.n} · ${it.p.l}`, wide: true, ok: canE ? 'Save changes' : '', cancel: 'Close', body,
    bind: bx => {
      bx.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => preview(CM.D[b.dataset.pv]));
      bindDl(bx);
      const fi = bx.querySelector('#r_file'); if (fi) fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const d = await CM.addDoc(f); await attachDoc(d, it, bx.querySelector('#r_role').value, {}, 'Attached from the tracker'); changed = true; U.toast('Attached ' + f.name); $('#modal [data-c]').click(); };
      const v = bx.querySelector('#r_ver'); if (v) v.onclick = async () => { await CM.setRec(it, { ver: { by: A.who(), at: new Date().toISOString() }, rej: '' }, 'Checked against the document', 'Verified'); await save('Verified'); changed = true; $('#modal [data-c]').click(); };
      const bk = bx.querySelector('#r_back'); if (bk) bk.onclick = async () => { const why = bx.querySelector('#r_why') && bx.querySelector('#r_why').value.trim(); if (!why) { const er = bx.querySelector('.merr'); er.textContent = 'Write what needs fixing in “Reason for the change”, then send back.'; er.hidden = false; return; } await CM.setRec(it, { rej: { by: A.who(), at: new Date().toISOString(), why } }, why, 'Sent back'); await save('Sent back to the accountant'); changed = true; $('#modal [data-c]').click(); };
    },
    submit: bx => { const p = {}; for (const [k, , ty] of F) { const v = bx.querySelector('#r_' + k).value.trim(); if (ty === 'amt') { const n = amt(v); if (Number.isNaN(n)) return 'Enter the amount as a number, like 12500 or 12500.50.'; p[k] = n == null ? '' : n; } else if (ty === 'date') { if (v && !CM.validD(v)) return 'Enter a valid date.'; if (v && v > CM.today()) return `${k === 'paidOn' ? 'Payment' : 'Filing'} date cannot be in the future.`; p[k] = v; } else p[k] = v; }
      p.note = bx.querySelector('#r_note').value.trim(); const du = bx.querySelector('#r_due'); if (du) { if (du.value && !CM.validD(du.value)) return 'Enter a valid due date.'; p.due = du.value; if (du.value) p.dueNote = 'changed for this entry'; }
      const na = bx.querySelector('#r_na'); if (na) p.na = na.checked ? 1 : '';
      const diff = Object.keys(p).filter(k => String(r[k] ?? '') !== String(p[k] ?? '') && k !== 'dueNote'); if (!diff.length) return null;
      const why = bx.querySelector('#r_why').value.trim(); const needWhy = diff.some(k => k === 'due' || k === 'na' || (r[k] != null && r[k] !== '')) || r.ver; if (needWhy && !why) return 'Give a reason: you are changing recorded details, the due date or applicability.';
      if (diff.includes('due') && !CM.can('admin')) return 'Only an admin can change due dates.'; if (diff.includes('na') && !CM.can('verify')) return 'Only a reviewer can mark an entry not applicable.';
      return { p, why: why || 'Entered by hand' }; } });
  if (res && res.p) { await CM.setRec(it, res.p, res.why, res.p.na ? 'Marked not applicable' : 'Record updated'); await save('Saved'); return true; }
  return changed;
};
const attachDoc = async (d, it, role, patch, why, verify) => {
  const C = CM.client(it.cid); const rec = C.recs[it.id] || (C.recs[it.id] = {});
  const same = (rec.docs || []).map(x => CM.D[x]).filter(x => x && (x.role || 'ack') === role);
  d.link = { cid: it.cid, id: it.id }; d.role = role; d.ver = same.length + 1; d.state = 'attached'; await CM.saveDoc(d);
  const docs = (rec.docs || []).concat(d.id);
  CM.log('Document attached', CM.label(it), same.length ? same[same.length - 1].name + ' (kept as earlier version)' : '', `${d.name} (v${d.ver})`, why, it.cid);
  await CM.setRec(it, Object.assign({ docs, rej: '' }, patch), why, 'Details from document');
  if (verify) await CM.setRec(CM.findItem(it.cid, it.id), { ver: { by: A.who(), at: new Date().toISOString() } }, 'Verified while attaching', 'Verified');
  await save();
};

/* ---------- preview ---------- */
const preview = async d => {
  let ov = $('#cprev'); if (!ov) { ov = document.createElement('div'); ov.id = 'cprev'; ov.className = 'cprev'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="cpbox" role="dialog" aria-modal="true" aria-label="Preview ${esc(d.name)}"><div class="cph"><b>${esc(d.name)}</b><span class="mut">${kb(d.size)}${d.sha ? ' · SHA-256 ' + d.sha.slice(0, 16) + '…' : ''}</span><span class="sp"></span><button class="btn sm" data-dl="${d.id}">${I.dl}Download</button><button class="mx" aria-label="Close preview">×</button></div><div class="cpb"><p class="mut">Opening…</p></div></div>`;
  ov.hidden = false; const close = () => { ov.hidden = true; ov.innerHTML = ''; document.removeEventListener('keydown', key, true); }; const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true); ov.querySelector('.mx').onclick = close; ov.onclick = e => { if (e.target === ov) close(); }; bindDl(ov);
  const b = ov.querySelector('.cpb'); const blob = await CM.blob(d.id); if (!blob) { b.innerHTML = '<p class="notice bad">This document is not stored here.</p>'; return; }
  try {
    if (/^image\//.test(d.type)) { const u = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); b.innerHTML = `<img alt="${esc(d.name)}" src="${u}">`; return; }
    const pdf = await CM.pdfDoc(blob); b.innerHTML = ''; const n = Math.min(pdf.numPages, 15);
    for (let i = 1; i <= n; i++) { const pg = await pdf.getPage(i); const w = Math.min(900, b.clientWidth - 24 || 800); const vp0 = pg.getViewport({ scale: 1 }); const sc = w / vp0.width * (devicePixelRatio || 1); const vp = pg.getViewport({ scale: sc }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = w + 'px'; b.appendChild(cv); await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; if (ov.hidden) return; }
    if (pdf.numPages > n) b.insertAdjacentHTML('beforeend', `<p class="mut">Showing ${n} of ${pdf.numPages} pages. Download for the rest.</p>`);
  } catch (e) { b.innerHTML = `<p class="notice warn">This file cannot be previewed here (${esc(e.message)}). Download it to open it.</p>`; }
};
P.compPreview = preview;

/* ---------- 3. upload & verify ---------- */
const upload = async (el, docId) => {
  const can = CM.can('upload'), canV = CM.can('verify'); const box = inbox().sort((a, b) => a.at < b.at ? 1 : -1);
  const pend = []; Object.entries(CM.C).forEach(([cid, C]) => Object.keys(C.recs || {}).forEach(id => { const r = C.recs[id]; if (r.ver || r.na || !(r.docs || []).length) return; const it = CM.findItem(cid, id); if (it && it.st === 'verify') pend.push(it); }));
  pend.sort((a, b) => a.due < b.due ? -1 : 1);
  const to = P._cupTo ? CM.findItem(P._cupTo.cid, P._cupTo.id) : null;
  const sel0 = docId && CM.D[docId] ? CM.D[docId] : null;
  el.innerHTML = `<div class="view">${head('Upload & verify', 'Upload filed acknowledgements and challans; check what was read; a reviewer verifies before anything counts as filed')}${tabs('upload')}${setupNote()}
  ${can ? `<label class="upl" id="cdrop"><input type="file" id="cfile" accept="application/pdf,image/png,image/jpeg" multiple><b>${I.up}Upload documents</b><span>${to ? `For <b>${esc(to.t.n)} · ${esc(to.p.l)} · ${esc(to.client)}</b> <button type="button" class="lnk" id="cto">clear</button> · ` : ''}PDF acknowledgements, challans and returns, or photos and scans. Drop several at once. Originals are kept unchanged.</span></label>` : noRight('uploads')}
  <div class="grid cup">
   <div class="panel"><div class="hd"><h2>To review</h2><span class="mut">${box.length} document${box.length === 1 ? '' : 's'}</span></div><ul class="ilist">${box.map(d => { const x = d.ext; const ok = x && x.ready; return `<li class="${sel0 && sel0.id === d.id ? 'on' : ''}"><a href="#/comp/upload/${d.id}"><b>${esc(d.name)}</b><small>${x ? (x.err ? `<span class="warn">${esc(x.err)}</span>` : `${esc(x.x.tl || 'Type not recognised')}${x.m && x.m.cid ? ' · ' + esc(CM.cname(x.m.cid)) : ''}`) : 'Reading…'} · ${esc(when(d.at))}</small></a>${x && !x.err ? `<span class="pill ${ok ? 'p-good' : 'p-warn'}">${ok ? 'Details found' : 'Needs checking'}</span>` : ''}</li>`; }).join('') || '<li class="mut">Nothing waiting. Uploaded documents appear here until they are attached to the tracker.</li>'}</ul></div>
   <div class="panel" id="crev">${sel0 ? '<div class="bd"><p class="mut">Opening…</p></div>' : '<div class="bd"><p class="mut">Pick a document on the left to check the details read from it, then attach it to its tracker entry.</p></div>'}</div>
  </div>
  <div class="panel"><div class="hd"><h2>Waiting for verification</h2><span class="mut">${pend.length}</span></div>${canV ? '' : '<p class="hint" style="padding:0 16px">A reviewer (Finance Manager or Super Admin) verifies these.</p>'}
   <table class="dt flat"><thead><tr><th class="l">Client</th><th class="l">Compliance</th><th class="l">Period</th><th>Due</th><th>Filed / paid</th><th class="l">Reference</th><th class="l">Uploaded by</th><th class="l"></th></tr></thead><tbody>${pend.map(it => { const d = it.docs[it.docs.length - 1]; return `<tr><td class="nm">${esc(it.client)}</td><td class="l">${esc(it.t.n)}</td><td class="l">${esc(it.p.l)}</td><td>${CM.fmtD(it.due)}</td><td class="${it.late ? 'neg' : ''}">${CM.fmtD(it.doneOn)}${it.late ? ` <small>${it.delay}d late</small>` : ''}</td><td class="l mono">${esc(refOf(it))}</td><td class="l nr">${esc(d ? d.by : '')}</td><td class="l acts"><button class="lnk" data-rec="${esc(it.cid)}|${esc(it.id)}">${canV ? 'Review & verify' : 'Open'}</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">Nothing waiting for verification.</td></tr>'}</tbody></table></div></div>`;
  const redraw = () => upload(el, docId);
  bindRecs(el, redraw);
  const ct = $('#cto'); if (ct) ct.onclick = e => { e.preventDefault(); P._cupTo = null; redraw(); };
  const fi = $('#cfile'), dz = $('#cdrop');
  const take = async files => { const list = [...files].filter(f => /pdf|image\/(png|jpe?g)/i.test(f.type) || /\.(pdf|png|jpe?g)$/i.test(f.name)); if (!list.length) return U.toast('Upload PDF, PNG or JPG files'); let first = null;
    for (const f of list) { const d = await CM.addDoc(f); if (to) d.pref = { cid: to.cid, id: to.id }; first = first || d; await readDoc(d); }
    U.toast(`${list.length} document${list.length > 1 ? 's' : ''} read`); location.hash = '#/comp/upload/' + first.id; if (location.hash === '#/comp/upload/' + first.id) redraw(); };
  if (fi) { fi.onchange = () => take(fi.files); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files); }; }
  if (sel0) review($('#crev'), sel0, redraw);
};
const readDoc = async d => {
  try {
    let text = ''; if (/pdf/i.test(d.type) || /\.pdf$/i.test(d.name)) { const r = await CM.pdfText(await CM.blob(d.id)); text = r.text; d.pages = r.pages; }
    const x = CM.extract(text, d.name); if (!text.trim()) { x.notes.unshift(/^image\//.test(d.type) ? 'This is an image, so there is no text to read. Read it with Claude or enter the details.' : 'This PDF has no text layer (a scan). Read it with Claude or enter the details.'); x.scan = 1; }
    d.ext = { x, m: CM.match(x), src: 'text', at: new Date().toISOString() }; d.ext.ready = readyOf(d.ext); d.textLen = text.length; d._text = text;
  } catch (e) { d.ext = { err: 'Could not read: ' + e.message, x: { f: {}, c: {}, notes: [] }, m: { notes: [] } }; }
  await CM.saveDoc(Object.assign({}, d, { _text: undefined }));
};
const readyOf = e => { const x = e.x, m = e.m; const t = m.code && CM.type(m.code); if (!t || !m.cid || !m.pk) return false; const dateOk = t.need.some(k => x.f[k + 'On']); const refOk = x.f.ack || x.f.challan || x.f.cin; return !!(dateOk && refOk && x.tconf !== 'none'); };
const review = async (box, d, redraw) => {
  const e = d.ext || { x: { f: {}, c: {}, notes: [] }, m: { notes: [] } }; const x = e.x, m = Object.assign({}, e.m);
  if (d.pref) { const pit = CM.findItem(d.pref.cid, d.pref.id); if (pit) { if (!m.code) m.code = pit.t.c; if (!m.cid) { m.cid = pit.cid; m.regId = pit.reg.id; } if (!m.pk) m.pk = pit.p.k; } }
  const can = CM.can('upload'), canV = CM.can('verify'); const ai = await aiOk();
  const cl = CM.clients(); const types = CM.types();
  const f = x.f;
  const FLD = [['filedOn', 'Filing date', 'date'], ['paidOn', 'Payment date', 'date'], ['amount', 'Amount paid (₹)', 'amt'], ['ack', 'Acknowledgement / ARN / token no.', 'text'], ['challan', 'Challan no. / CPIN / TRRN', 'text'], ['cin', 'CIN', 'text'], ['bsr', 'BSR code', 'text'], ['serial', 'Challan serial no.', 'text']];
  box.innerHTML = `<div class="hd"><h2>${esc(d.name)}</h2><span class="mut">${kb(d.size)}${d.pages ? ' · ' + d.pages + ' page' + (d.pages > 1 ? 's' : '') : ''} · ${e.ai ? 'read by Claude' : e.src === 'text' ? 'read from the PDF text' : ''}</span></div>
  <div class="bd rvw"><div class="rvp"><div id="rpv" class="rpv"></div><button class="lnk" id="rbig">Open full preview</button></div><form class="rvf" novalidate>
   ${d.dup ? `<div class="notice warn">The same file was uploaded before (${esc((CM.D[d.dup] || {}).name || '')}).</div>` : ''}
   ${(x.notes.concat(m.notes || [])).length ? `<ul class="rnotes">${x.notes.concat(m.notes || []).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
   ${ai ? `<div class="aibox"><button type="button" class="btn sm" id="rai">Read with Claude</button><span class="hint">${x.scan ? 'Recommended for scans and photos.' : 'For a second reading when details are missing or unclear.'} Sends ${/pdf/.test(d.type) ? 'the first two pages as images' : 'the image'}${d.textLen ? ' and the text' : ''} to Claude in your account.</span></div>` : ''}
   <div class="fgrid">
    ${fld('v_type', `Document type ${conf(x.tconf)}`, `<select id="v_type" class="in">${opt('', 'Choose…', m.code)}${CM.CATS.map(([c, l]) => `<optgroup label="${esc(l)}">${types.filter(t => t.cat === c).map(t => opt(t.c, t.n, m.code)).join('')}</optgroup>`).join('')}</select>`, x.tl ? 'Recognised as: ' + esc(x.tl) : '')}
    ${fld('v_role', 'Document is', sel('v_role', [['ack', 'Filing acknowledgement'], ['challan', 'Challan / payment receipt'], ['support', 'Supporting document only']], /challan|pay/i.test(x.tl || '') ? 'challan' : 'ack'))}
    ${fld('v_cl', `Client ${conf(m.cid ? m.cconf : 'none')}`, sel('v_cl', [['', 'Choose…'], ...cl.map(c => [c.id, c.name])], m.cid), f.name ? 'Name on document: ' + esc(f.name) : '')}
    ${fld('v_reg', 'Registration', '<select id="v_reg" class="in"></select>', [f.gstin && 'GSTIN ' + f.gstin, f.tan && 'TAN ' + f.tan, f.pan && 'PAN ' + f.pan, f.pf && 'PF ' + f.pf, f.esic && 'ESIC ' + f.esic].filter(Boolean).map(esc).join(' · ') || 'No identifier found on the document')}
    ${fld('v_fy', 'Financial year', sel('v_fy', FYS().map(y => [y, 'FY ' + CM.fyLabel(y)]), m.pk ? CM.period(m.pk).fy : (f.fy || S().fy)))}
    ${fld('v_per', `Tax period ${conf(m.pk ? m.pconf : 'none')}`, '<select id="v_per" class="in"></select>')}
   </div>
   <div class="fgrid" id="v_flds">${FLD.map(([k, l, ty]) => fld('v_' + k, `${l} ${conf(x.c[k] || (f[k] == null ? 'none' : 'med'))}`, `<input id="v_${k}" class="in${ty === 'text' ? ' mono' : ''}" type="${ty === 'date' ? 'date' : 'text'}" value="${esc(f[k] ?? '')}"${ty === 'amt' ? ' inputmode="decimal"' : ''}>`, `<span data-cur="${k}"></span>`)).join('')}</div>
   <div id="v_tgt" class="vtgt"></div>
   ${fld('v_why', 'Remarks', '<input id="v_why" class="in" placeholder="Optional; required when replacing recorded details">')}
   <label class="cko"><input type="checkbox" id="v_ok"> I have checked these details against the document</label>
   ${canV ? '<label class="cko"><input type="checkbox" id="v_ver"> Verify now as reviewer (counts as filed)</label>' : ''}
   <div class="merr" role="alert" hidden></div>
   <div class="mf">${can ? '<button type="button" class="btn" id="v_del">Discard document</button>' : ''}<span class="sp"></span>${can ? '<button type="submit" class="btn pri">Attach to tracker</button>' : ''}</div>
  </form></div>`;
  /* small preview */
  (async () => { const pv = box.querySelector('#rpv'); try { const blob = await CM.blob(d.id); if (/^image\//.test(d.type)) { const u = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); pv.innerHTML = `<img alt="" src="${u}">`; return; } const pdf = await CM.pdfDoc(blob); const pg = await pdf.getPage(1); const w = pv.clientWidth || 320; const vp = pg.getViewport({ scale: w / pg.getViewport({ scale: 1 }).width * (devicePixelRatio || 1) }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = '100%'; pv.appendChild(cv); await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; } catch (er) { pv.innerHTML = '<p class="mut">No preview.</p>'; } })();
  box.querySelector('#rbig').onclick = () => preview(d);
  const q = s => box.querySelector(s);
  const fillReg = () => { const t = CM.type(q('#v_type').value); const C = q('#v_cl').value ? CM.client(q('#v_cl').value) : null; const rs = C ? (C.regs || []).filter(r => !r.off && (!t || r.kind === t.reg)) : []; q('#v_reg').innerHTML = rs.length ? rs.map(r => opt(r.id, CM.regLabel(r), m.regId)).join('') : opt('', C ? (t ? 'No ' + CM.REGS[t.reg] + ' for this client' : 'Choose the type first') : 'Choose the client first'); fillPer(); };
  const fillPer = () => { const t = CM.type(q('#v_type').value); const C = q('#v_cl').value ? CM.client(q('#v_cl').value) : null; const reg = C && (C.regs || []).find(r => r.id === q('#v_reg').value); const y = +q('#v_fy').value; if (!t) { q('#v_per').innerHTML = opt('', 'Choose the type first'); return tgt(); } const fq = CM.freqOf(t, reg); const ps = CM.periodsIn(fq === 'E' ? 'M' : fq, y).filter(p => !(t.skip && t.skip(p))); q('#v_per').innerHTML = ps.map(p => opt(p.k, p.ll, m.pk)).join(''); tgt(); };
  const cur = () => { const t = CM.type(q('#v_type').value); const C = q('#v_cl').value && CM.client(q('#v_cl').value); const reg = C && (C.regs || []).find(r => r.id === q('#v_reg').value); return t && reg && q('#v_per').value ? CM.item(C.id, reg, t, CM.period(q('#v_per').value)) : null; };
  const tgt = () => { const it = cur(); const t = CM.type(q('#v_type').value);
    box.querySelectorAll('#v_flds .fl').forEach(l => { const k = l.htmlFor.slice(2); const pay = t && (t.need.includes('paid') || t.pay && q('#v_role').value === 'challan'); const use = !t || ({ filedOn: t.need.includes('filed'), paidOn: pay, amount: pay, challan: pay || t.c === 'PFECR', cin: ['TDSPAY', 'ADVTAX', '26QB', 'PMT06'].includes(t.c), bsr: ['TDSPAY', 'ADVTAX'].includes(t.c), serial: ['TDSPAY', 'ADVTAX'].includes(t.c) }[k] ?? true); l.hidden = !use; });
    box.querySelectorAll('[data-cur]').forEach(s => { const k = s.dataset.cur; const v = it && it.rec[k]; s.textContent = v != null && v !== '' ? 'On record: ' + (/On$/.test(k) ? CM.fmtD(v) : k === 'amount' ? inr(v) : v) : ''; });
    q('#v_tgt').innerHTML = it ? `<div class="notice ${it.rec.ver ? 'warn' : 'acc'}">Will attach to <b>${esc(it.t.n)} · ${esc(it.p.ll)}</b> for ${esc(it.client)} (${esc(CM.regLabel(it.reg))}), due ${CM.fmtD(it.due)}. Now: ${CM.ST[it.st][0]}${it.docs.length ? `, ${it.docs.length} document${it.docs.length > 1 ? 's' : ''} already attached (kept as earlier versions)` : ''}.${it.rec.ver ? ' It is already verified: replacing details clears the verification.' : ''}${!CM.isOn(it.reg, it.t) ? ' This compliance is switched off for the registration; attaching switches it on.' : ''}</div>` : ''; };
  q('#v_type').onchange = fillReg; q('#v_cl').onchange = fillReg; q('#v_reg').onchange = fillPer; q('#v_fy').onchange = fillPer; q('#v_per').onchange = tgt; q('#v_role').onchange = tgt; fillReg();
  const rai = q('#rai'); if (rai) rai.onclick = async () => { rai.disabled = true; rai.textContent = 'Reading…'; try { const ax = await CM.aiRead(d, d._text || (d.textLen ? (await CM.pdfText(await CM.blob(d.id))).text : '')); ax.notes.unshift('Read by Claude. Check every value against the document.'); d.ext = { x: ax, m: CM.match(ax), src: 'ai', ai: 1, at: new Date().toISOString() }; d.ext.ready = readyOf(d.ext); await CM.saveDoc(d); CM.log('Document read by Claude', d.name, '', '', '', ''); await CM.saveG(); redraw(); } catch (er) { rai.disabled = false; rai.textContent = 'Read with Claude'; U.toast(er.code === 'rate_limited' ? 'Claude is busy: try again in a minute.' : er.code === 'not_granted' ? 'Reading with Claude was not allowed.' : er.message); } };
  if (q('#v_del')) q('#v_del').onclick = async () => { const why = ((await U.modal({ title: 'Discard this document?', ok: 'Discard', danger: true, body: `<p class="mlead">${esc(d.name)} leaves the review list. It is kept in Documents › Removed, and can be restored.</p>${fld('dw', 'Reason', '<input id="dw" class="in">')}`, submit: bx => { const v = bx.querySelector('#dw').value.trim(); return v ? { v } : 'Give a reason.'; } })) || {}).v; if (!why) return; d.del = { by: A.who(), at: new Date().toISOString(), why }; d.state = 'removed'; await CM.saveDoc(d); CM.log('Document discarded', d.name, '', '', why, ''); await save('Discarded'); location.hash = '#/comp/upload'; };
  q('form').onsubmit = async ev => { ev.preventDefault(); const er = q('.merr'); const fail = s => { er.textContent = s; er.hidden = false; };
    const t = CM.type(q('#v_type').value); if (!t) return fail('Choose the document type. A document is attached only once its type is identified.'); const it = cur(); if (!it) return fail('Choose the client, registration and tax period.');
    const role = q('#v_role').value; const p = {}; for (const [k, , ty] of FLD) { const l = q('#v_' + k); if (l.closest('.fl').hidden) continue; const v = l.value.trim(); if (ty === 'amt') { const n = amt(v); if (Number.isNaN(n)) return fail('Enter the amount as a number.'); if (n != null) p[k] = n; } else if (ty === 'date') { if (v && !CM.validD(v)) return fail('Enter valid dates.'); if (v > CM.today()) return fail('A filing or payment date cannot be in the future.'); if (v) p[k] = v; } else if (v) p[k] = v; }
    const pp = CM.patchFrom(p, t);
    if (role !== 'support') { if (!t.need.some(k => pp[k + 'On'])) return fail(`Enter the ${t.need.map(k => k === 'filed' ? 'filing' : 'payment').join(' or ')} date shown on the document.`); if (!(pp.ack || pp.challan || pp.cin)) return fail(`Enter the ${t.ref} from the document.`); }
    if (!q('#v_ok').checked) return fail('Tick “I have checked these details against the document”.');
    const why = q('#v_why').value.trim(); const over = role === 'support' ? [] : Object.keys(pp).filter(k => it.rec[k] != null && it.rec[k] !== '' && String(it.rec[k]) !== String(pp[k])); if (over.length && !why) return fail(`This replaces recorded ${over.map(k => CM.FL[k].toLowerCase()).join(', ')}. Give the reason in Remarks.`);
    if (!CM.isOn(it.reg, it.t)) { it.reg.on = Object.assign({}, it.reg.on, { [it.t.c]: true }); CM.log('Compliance switched on', `${it.client} · ${CM.regLabel(it.reg)} · ${it.t.n}`, 'Off', 'On', 'A document was attached', it.cid); }
    if (t.f === 'E' && !CM.client(it.cid).recs[it.id]) CM.client(it.cid).recs[it.id] = { ev: 1 };
    await attachDoc(d, it, role, role === 'support' ? {} : pp, why || (e.ai ? 'Read by Claude, checked by ' + A.user().name : 'Read from the document, checked by ' + A.user().name), canV && q('#v_ver') && q('#v_ver').checked);
    P._cupTo = null; U.toast(canV && q('#v_ver') && q('#v_ver').checked ? 'Attached and verified' : 'Attached: waiting for verification'); const nx = inbox()[0]; location.hash = nx ? '#/comp/upload/' + nx.id : '#/comp/upload'; };
};
let aiP = null; const aiOk = async () => { if (!window.claude || !window.claude.use) return false; try { aiP = aiP || Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 4000))]); return !!(await aiP); } catch (e) { return false; } };

/* ---------- 4. document repository ---------- */
const docs = (el) => {
  const s = S(); const q = (s.dq || '').toLowerCase().trim();
  const all = Object.values(CM.D); const linked = all.filter(d => d.link && !d.del).map(d => Object.assign({ d }, CM.docPath(d) || {})).filter(x => x.it);
  const vis = linked.filter(x => (!s.cl || x.it.cid === s.cl) && (!s.cat || x.it.t.cat === s.cat) && (s.dfy === 'all' || x.it.p.fy === s.fy) && perOk(x.it, s.per) && (!q || [x.it.client, x.it.t.n, x.it.p.ll, x.d.name, x.it.rec.ack, x.it.rec.challan, x.it.rec.cin, regNo(x.it)].join(' ').toLowerCase().includes(q)));
  const tree = {}; vis.forEach(x => { let n = tree; x.path.forEach((p, i) => { n[p] = n[p] || (i === x.path.length - 1 ? [] : {}); n = n[p]; }); n.push(x); });
  const sortK = (o, lvl) => Object.keys(o).sort((a, b) => { if (lvl === 3) { const pa = vis.find(x => x.path[3] === a), pb = vis.find(x => x.path[3] === b); return (pa ? pa.it.p.a * 10 + 'MEQHY'.indexOf(pa.it.p.f) : 0) - (pb ? pb.it.p.a * 10 + 'MEQHY'.indexOf(pb.it.p.f) : 0); } return lvl === 2 ? (a < b ? 1 : -1) : a.localeCompare(b); });
  const count = n => Array.isArray(n) ? n.length : Object.values(n).reduce((s, c) => s + count(c), 0);
  const node = (n, lvl, key) => Array.isArray(n) ? `<ul class="dfiles">${n.sort((a, b) => (b.d.ver || 1) - (a.d.ver || 1)).map(x => `<li><span class="fi">${/^image/.test(x.d.type) ? '🖼' : '📄'}</span><span class="fn">${esc(CM.docName(x.d, x.it))}<small>${esc(x.d.name)} · ${kb(x.d.size)} · ${esc(x.d.by)} · ${esc(when(x.d.at))}${x.it.rec.ack || x.it.rec.challan ? ' · ' + esc(x.it.rec.ack || x.it.rec.challan) : ''}${x.it.rec.ver ? ' · verified' : ' · not verified'}</small></span><span class="acts"><button class="lnk" data-pv="${x.d.id}">Preview</button><button class="lnk" data-dl="${x.d.id}">Download</button><button class="lnk" data-rec="${esc(x.it.cid)}|${esc(x.it.id)}">Entry</button>${CM.can('remove') ? `<button class="lnk" data-rm="${x.d.id}">Remove</button>` : ''}</span></li>`).join('')}</ul>`
    : sortK(n, lvl).map(k => `<details${lvl < 2 || q ? ' open' : ''}><summary><span>${esc(k)}</span><span class="mut">${count(n[k])}</span>${lvl >= 1 ? `<button class="lnk zipb" data-zip="${esc(key.concat(k).join('\u0001'))}">${I.dl}ZIP</button>` : ''}</summary>${node(n[k], lvl + 1, key.concat(k))}</details>`).join('');
  const removed = all.filter(d => d.del); const unl = all.filter(d => !d.del && d.state === 'inbox');
  el.innerHTML = `<div class="view">${head('Document repository', 'Client › category › financial year › period › compliance. Originals, unchanged, with every version kept')}${tabs('docs')}${fbar({ noSt: 1 })}
  <div class="panel tpanel"><div class="tbar"><input type="search" id="dq" class="in sch" placeholder="Search client, compliance, period or acknowledgement no." value="${esc(s.dq || '')}">${U.seg('dfy', [['fy', 'Selected year'], ['all', 'All years']], s.dfy === 'all' ? 'all' : 'fy')}<span class="sp"></span><span class="mut">${vis.length} document${vis.length === 1 ? '' : 's'}</span><button class="btn sm" id="dzip"${vis.length ? '' : ' disabled'}>${I.dl}Download all shown (ZIP)</button></div>
  <div class="dtree">${vis.length ? node(tree, 0, []) : '<p class="empty">No documents for this selection.</p>'}</div></div>
  ${unl.length ? `<div class="notice">${unl.length} uploaded document${unl.length > 1 ? 's are' : ' is'} not attached yet. <a class="lnk" href="#/comp/upload">Review them</a></div>` : ''}
  ${removed.length ? `<details class="panel rmv"><summary class="hd"><h2>Removed documents</h2><span class="mut">${removed.length}</span></summary><table class="dt flat"><tbody>${removed.map(d => `<tr><td class="l">${esc(d.name)}<small>${esc(d.del.by)} · ${esc(when(d.del.at))} · ${esc(d.del.why)}</small></td><td class="l acts"><button class="lnk" data-pv="${d.id}">Preview</button>${CM.can('remove') ? `<button class="lnk" data-rs="${d.id}">Restore</button>` : ''}${CM.can('purge') ? `<button class="lnk" data-pg="${d.id}">Delete permanently</button>` : ''}</td></tr>`).join('')}</tbody></table></details>` : ''}</div>`;
  const redraw = () => docs(el);
  bindBar(el, redraw); bindDl(el); bindRecs(el, redraw);
  U.bindSeg(el, 'dfy', v => { s.dfy = v === 'all' ? 'all' : ''; redraw(); });
  const dq = $('#dq'); let h; dq.oninput = () => { clearTimeout(h); h = setTimeout(() => { s.dq = dq.value; const p = dq.selectionStart; redraw(); const n = $('#dq'); n.focus(); n.setSelectionRange(p, p); }, 250); };
  el.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => preview(CM.D[b.dataset.pv]));
  const zipOf = async (xs, name) => { if (!xs.length) return; try { U.toast('Preparing ZIP…'); const Z = await CM.lib('zip'); const z = new Z(); const used = new Set(); for (const x of xs) { const b = await CM.blob(x.d.id); if (!b) continue; let p = x.path.map(s => s.replace(/[\\/:*?"<>|]+/g, '-')).join('/') + '/' + CM.docName(x.d, x.it); while (used.has(p)) p = p.replace(/(\.\w+)$/, ' (2)$1'); used.add(p); z.file(p, b); } const blob = await z.generateAsync({ type: 'blob' }); await DL(blob, name.replace(/[\\/:*?"<>|]+/g, '-') + '.zip'); CM.log('Documents downloaded (ZIP)', name, '', '', xs.length + ' documents', ''); CM.saveG(); } catch (e) { U.toast('ZIP failed: ' + e.message); } };
  $('#dzip').onclick = () => zipOf(vis, `Compliance documents - ${s.cl ? CM.cname(s.cl) : 'All clients'} - ${s.dfy === 'all' ? 'All years' : 'FY ' + CM.fyLabel(s.fy)}${s.per ? ' - ' + (s.per[0] === 'm' ? CM.mLabel(+s.per.slice(2)) : 'Q' + s.per.slice(2)) : ''}`);
  el.querySelectorAll('[data-zip]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const key = b.dataset.zip.split('\u0001'); zipOf(vis.filter(x => key.every((k, i) => x.path[i] === k)), 'Compliance documents - ' + key.join(' - ')); });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { const d = CM.D[b.dataset.rm]; const why = ((await U.modal({ title: 'Remove this document?', ok: 'Remove', danger: true, body: `<p class="mlead">${esc(d.name)} is taken off its entry and kept under Removed documents. If it was the entry's only document, the entry goes back to pending verification.</p>${fld('dw', 'Reason', '<input id="dw" class="in">')}`, submit: bx => { const v = bx.querySelector('#dw').value.trim(); return v ? { v } : 'Give a reason.'; } })) || {}).v; if (!why) return; d.del = { by: A.who(), at: new Date().toISOString(), why }; await CM.saveDoc(d); const p = CM.docPath(Object.assign({}, d, { del: null })); if (p) { const left = (p.it.rec.docs || []).filter(x => x !== d.id && CM.D[x] && !CM.D[x].del); if (!left.length && p.it.rec.ver) await CM.setRec(p.it, { ver: '' }, 'Its only document was removed', 'Verification cleared'); } CM.log('Document removed', d.name, '', '', why, d.link ? d.link.cid : ''); await save('Removed'); redraw(); });
  el.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { const d = CM.D[b.dataset.rs]; const was = d.del; delete d.del; if (d.state === 'removed') d.state = 'inbox'; await CM.saveDoc(d); CM.log('Document restored', d.name, 'Removed by ' + was.by, 'Restored', '', d.link ? d.link.cid : ''); await save('Restored'); redraw(); });
  el.querySelectorAll('[data-pg]').forEach(b => b.onclick = async () => { const d = CM.D[b.dataset.pg]; const ok = await U.modal({ title: 'Delete permanently?', ok: 'Delete permanently', danger: true, body: `<p class="mlead">${esc(d.name)} will be erased${A.team ? ' for everyone' : ' from this browser'}. This cannot be undone. The audit trail keeps a record that it existed (name and SHA-256 fingerprint).</p>${fld('dw', 'Type DELETE to confirm', '<input id="dw" class="in">')}`, submit: bx => bx.querySelector('#dw').value.trim() === 'DELETE' || 'Type DELETE to confirm.' }); if (!ok) return; CM.log('Document deleted permanently', d.name, d.sha ? 'SHA-256 ' + d.sha : '', '', 'Removed earlier: ' + d.del.why, d.link ? d.link.cid : ''); await CM.del('docb', d.id); await CM.del('docm', d.id); delete CM.D[d.id]; if (d.link) { const C = CM.client(d.link.cid); const r = C.recs[d.link.id]; if (r) { r.docs = (r.docs || []).filter(x => x !== d.id); await CM.saveClient(d.link.cid); } } await save('Deleted'); redraw(); });
};

/* ---------- 5. calendar & alerts ---------- */
const calendar = el => {
  const s = S(); const today = CM.today(); const t0 = +today.slice(0, 4) * 12 + +today.slice(5, 7) - 1; if (s.calM == null) s.calM = t0;
  const span = s.calV === 'q' ? 3 : 1; const m0 = s.calV === 'q' ? s.calM - ((s.calM % 12 + 9) % 3) : s.calM;
  const fys = new Set(); for (let k = m0; k < m0 + span; k++) { fys.add(k % 12 >= 3 ? Math.floor(k / 12) : Math.floor(k / 12) - 1); fys.add((k % 12 >= 3 ? Math.floor(k / 12) : Math.floor(k / 12) - 1) - 1); }
  const fyT = CM.fyOf(new Date()); [fyT, fyT - 1].forEach(y => fys.add(y));
  const s0 = s.st; s.st = ''; let all = []; fys.forEach(y => { all = all.concat(filtered({ fy: y, per: '' })); }); s.st = s0;
  const seen = new Set(); all = all.filter(i => !seen.has(i.cid + i.id) && seen.add(i.cid + i.id));
  const tone = it => ({ ontime: 'g', late: 'r', overdue: 'r', due: 'y', open: 'y', verify: 'y', na: 'n' })[it.st];
  const month = mi => { const y = Math.floor(mi / 12), m = mi % 12; const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); const n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); const lead = (first + 6) % 7; const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const its = all.filter(i => i.due.startsWith(key)); const by = {}; its.forEach(i => (by[+i.due.slice(8)] = by[+i.due.slice(8)] || []).push(i));
    let cells = ''; for (let i = 0; i < lead; i++) cells += '<div class="cd x"></div>';
    for (let d = 1; d <= n; d++) { const ds = `${key}-${String(d).padStart(2, '0')}`; const L = by[d] || []; const grp = {}; L.forEach(i => { const k = i.t.n + '|' + tone(i); (grp[k] = grp[k] || []).push(i); });
      cells += `<div class="cd${ds === today ? ' today' : ''}${L.length ? ' has' : ''}"><span class="dn">${d}</span>${Object.entries(grp).slice(0, span > 1 ? 2 : 4).map(([k, g]) => `<button class="cchip ${tone(g[0])}" data-rec="${esc(g[0].cid)}|${esc(g[0].id)}" title="${esc(g.map(i => `${i.client} · ${i.t.n} · ${i.p.l} · ${CM.ST[i.st][0]}`).join('\n'))}">${esc(g[0].t.n.replace(/\s*\(.*\)/, ''))}${g.length > 1 ? ' ×' + g.length : ''}</button>`).join('')}${Object.keys(grp).length > (span > 1 ? 2 : 4) ? `<span class="more">+${Object.keys(grp).length - (span > 1 ? 2 : 4)} more</span>` : ''}</div>`; }
    return `<div class="cmon"><div class="cmh">${CM.MONL[m]} ${y}</div><div class="cgrid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cw">${d}</div>`).join('')}${cells}</div></div>`; };
  const win = s.win; const upc = all.filter(i => ['due', 'open'].includes(i.st) && CM.days(today, i.due) >= 0 && CM.days(today, i.due) <= win).sort((a, b) => a.due < b.due ? -1 : 1);
  const od = all.filter(i => i.st === 'overdue').sort((a, b) => b.delay - a.delay);
  const me = A.user().name; const myIt = all.filter(i => mine(i) && (i.st === 'overdue' || (['due', 'open'].includes(i.st) && CM.days(today, i.due) <= 7) || (i.rec.rej && !i.rec.ver)));
  const escd = od.filter(i => i.esc); const canV = CM.can('verify');
  const byCl = CM.clients().map(c => { const its = all.filter(i => i.cid === c.id); return { c, ov: its.filter(i => i.st === 'overdue').length, ver: its.filter(i => i.st === 'verify').length, up: its.filter(i => ['due', 'open'].includes(i.st) && CM.days(today, i.due) <= 30).length, who: [...new Set(CM.CATS.map(([k]) => CM.assignee(c.id, k)).filter(Boolean).map(p => p.name))].join(', ') }; }).filter(x => x.ov + x.ver + x.up);
  const row = i => `<tr><td class="l"><button class="vlink cn" data-rec="${esc(i.cid)}|${esc(i.id)}">${esc(i.t.n)}</button><small>${esc(i.client)} · ${esc(regNo(i))}</small></td><td class="l">${esc(i.p.l)}</td><td>${CM.fmtD(i.due)}</td><td class="l">${pill(i)}${i.st === 'overdue' ? ` <small class="neg">${i.delay}d</small>` : ` <small class="mut">in ${CM.days(today, i.due)}d</small>`}</td><td class="l nr">${esc((CM.assignee(i.cid, i.t.cat) || { name: 'Unassigned' }).name)}</td></tr>`;
  el.innerHTML = `<div class="view">${head('Calendar & alerts', `Due dates for ${s.cl ? esc(CM.cname(s.cl)) : 'all clients'}`)}${tabs('calendar')}${fbar({ noSt: 1, noPer: 1 })}
  ${myIt.length ? `<div class="notice acc"><b>For you, ${esc(me)}:</b> ${myIt.filter(i => i.st === 'overdue').length} overdue, ${myIt.filter(i => i.st !== 'overdue' && !i.rec.rej).length} due within 7 days${myIt.some(i => i.rec.rej) ? `, ${myIt.filter(i => i.rec.rej && !i.rec.ver).length} sent back by a reviewer` : ''}. <button class="lnk" id="cmine">Show only mine</button></div>` : ''}
  ${escd.length && canV ? `<div class="notice bad"><b>Escalated:</b> ${escd.length} compliance${escd.length > 1 ? 's are' : ' is'} overdue by more than ${CM.G.esc || 7} days: ${escd.slice(0, 4).map(i => esc(`${i.client} ${i.t.n} ${i.p.l}`)).join('; ')}${escd.length > 4 ? '…' : ''}</div>` : ''}
  <div class="panel"><div class="tbar"><button class="btn sm" id="cprv" aria-label="Previous">‹</button><b class="cml">${s.calV === 'q' ? `${CM.mLabel(m0)} – ${CM.mLabel(m0 + 2)}` : CM.mLong(m0)}</b><button class="btn sm" id="cnxt" aria-label="Next">›</button><button class="btn sm" id="ctdy">Today</button>${U.seg('cv', [['m', 'Month'], ['q', 'Quarter']], s.calV)}<span class="sp"></span><div class="legend cleg"><span><i class="g"></i>Filed on time</span><span><i class="y"></i>Due / pending</span><span><i class="r"></i>Overdue / late</span><span><i class="n"></i>Not applicable</span></div></div>
   <div class="cal ${s.calV === 'q' ? 'q' : ''}">${Array.from({ length: span }, (_, i) => month(m0 + i)).join('')}</div></div>
  <div class="grid g2x">
   <div class="panel"><div class="hd"><h2>Upcoming</h2>${U.seg('cwin', [[7, 'Next 7 days'], [15, '15 days'], [30, '30 days']], win)}</div><div class="tscroll"><table class="dt flat calt"><tbody>${upc.map(row).join('') || `<tr><td class="empty">Nothing due in the next ${win} days.</td></tr>`}</tbody></table></div></div>
   <div class="panel"><div class="hd"><h2>Overdue alerts</h2><span class="mut">${od.length}</span></div><div class="tscroll"><table class="dt flat calt"><tbody>${od.slice(0, 40).map(row).join('') || '<tr><td class="empty">Nothing overdue.</td></tr>'}</tbody></table></div></div>
  </div>
  <div class="panel"><div class="hd"><h2>Client-wise pending</h2></div><table class="dt flat"><thead><tr><th class="l">Client</th><th>Overdue</th><th>Waiting for verification</th><th>Due in 30 days</th><th class="l">Assigned</th></tr></thead><tbody>${byCl.map(x => `<tr class="go" data-cl="${esc(x.c.id)}"><td class="nm">${esc(x.c.name)}</td><td class="${x.ov ? 'neg' : ''}">${x.ov || '–'}</td><td>${x.ver || '–'}</td><td>${x.up || '–'}</td><td class="l nr">${esc(x.who || 'Unassigned')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nothing pending.</td></tr>'}</tbody></table>
  <div class="tfoot">Alerts show here and as the count beside GST & Tax Compliance in the menu, for the person working (top right). Assign people per client and category in Setup › Assignments. This app sends no emails or messages.</div></div></div>`;
  const redraw = () => calendar(el); bindBar(el, redraw); bindRecs(el, redraw);
  $('#cprv').onclick = () => { s.calM = m0 - span; redraw(); }; $('#cnxt').onclick = () => { s.calM = m0 + span; redraw(); }; $('#ctdy').onclick = () => { s.calM = t0; redraw(); };
  U.bindSeg(el, 'cv', v => { s.calV = v; redraw(); }); U.bindSeg(el, 'cwin', v => { s.win = +v; redraw(); });
  const cm = $('#cmine'); if (cm) cm.onclick = () => { s.mine = 1; redraw(); };
  el.querySelectorAll('tr[data-cl]').forEach(r => r.onclick = () => { s.cl = r.dataset.cl; redraw(); });
};

/* ---------- 6. reports (Excel and PDF) ---------- */
const REPS = [['summary', 'Client-wise compliance summary'], ['gst', 'Monthly GST filing tracker'], ['tds', 'Quarterly TDS filing tracker'], ['pt', 'PT payment and filing tracker'], ['pfesic', 'PF & ESIC compliance tracker'], ['late', 'Late filing report'], ['pending', 'Pending and overdue compliance report'], ['history', 'Financial year-wise compliance history'], ['register', 'Document-wise acknowledgement register']];
const cellSt = it => it ? (it.st === 'ontime' ? '✓ ' + CM.fmtD(it.doneOn).replace(/ \d{4}$/, '') : it.st === 'late' ? `Late ${it.delay}d` : it.st === 'verify' ? 'To verify' : it.st === 'overdue' ? `Overdue ${it.delay}d` : it.st === 'na' ? 'N/A' : 'Due ' + CM.fmtD(it.due).replace(/ \d{4}$/, '')) : '';
const matrix = (items, cols) => { const rows = new Map(); items.forEach(it => { const k = it.cid + '|' + it.reg.id + '|' + it.t.c; if (!rows.has(k)) rows.set(k, { it, by: {} }); rows.get(k).by[it.p.k] = it; });
  return [['Client', 'Registration', 'Compliance', ...cols.map(p => p.l)], ...[...rows.values()].sort((a, b) => (a.it.client + a.it.t.n).localeCompare(b.it.client + b.it.t.n)).map(r => [r.it.client, regNo(r.it), r.it.t.n, ...cols.map(p => cellSt(r.by[p.k]))])]; };
const listAoa = items => [['Client', 'Compliance', 'Registration', 'Period', 'Due date', 'Filing date', 'Payment date', 'Amount paid', 'Reference', 'Status', 'Delay (days)', 'Verified'], ...items.map(it => [it.client, it.t.n, regNo(it), it.p.f === 'M' ? it.p.l : it.p.ll, CM.fmtD(it.due), CM.fmtD(it.rec.filedOn), CM.fmtD(it.rec.paidOn), it.rec.amount != null ? +it.rec.amount : '', refOf(it), CM.ST[it.st][0], it.delay > 0 && it.st !== 'na' ? it.delay : '', it.rec.ver ? it.rec.ver.by : ''])];
const repData = (k) => {
  const s = S(); const its = () => { const s0 = s.st; s.st = ''; const x = filtered(); s.st = s0; return x; };
  const y = s.fy; const ms = CM.periodsIn('M', y), qs = CM.periodsIn('Q', y);
  if (k === 'summary') { const x = its(); const out = [['Client', 'Category', 'Applicable', 'Filed on time', 'Filed late', 'Waiting for verification', 'Overdue', 'Due in 30 days', 'Not applicable', 'On-time %']]; CM.clients().forEach(c => CM.CATS.forEach(([cat, l]) => { const g = x.filter(i => i.cid === c.id && i.t.cat === cat); if (!g.length) return; const kk = CM.kpis(g); out.push([c.name, l, kk.total, kk.filed - kk.late, kk.late, kk.verify, kk.overdue, kk.upcoming, kk.na, kk.pct == null ? '' : Math.round(kk.pct * 10) / 10]); })); return [{ name: 'Summary', aoa: out }]; }
  if (k === 'gst') { const x = its().filter(i => i.t.cat === 'GST'); return [{ name: 'Monthly', aoa: matrix(x.filter(i => i.p.f === 'M'), ms) }, { name: 'Quarterly', aoa: matrix(x.filter(i => i.p.f === 'Q'), qs) }, { name: 'Annual', aoa: listAoa(x.filter(i => i.p.f === 'Y')) }].filter(t => t.aoa.length > 1); }
  if (k === 'tds') { const x = its().filter(i => i.t.cat === 'TDS'); return [{ name: 'Quarterly returns', aoa: matrix(x.filter(i => i.p.f === 'Q' && i.t.c !== 'ADVTAX'), qs) }, { name: 'TDS payments', aoa: matrix(x.filter(i => i.t.c === 'TDSPAY'), ms) }, { name: 'Advance tax', aoa: matrix(x.filter(i => i.t.c === 'ADVTAX'), qs) }, { name: 'Annual', aoa: listAoa(x.filter(i => i.p.f === 'Y' || i.p.f === 'E')) }].filter(t => t.aoa.length > 1); }
  if (k === 'pt') return [{ name: 'Professional tax', aoa: listAoa(its().filter(i => i.t.cat === 'PT')) }];
  if (k === 'pfesic') return [{ name: 'PF and ESIC', aoa: listAoa(its().filter(i => i.t.cat === 'PF' || i.t.cat === 'ESIC')) }];
  if (k === 'late') return [{ name: 'Late filings', aoa: listAoa(its().filter(i => i.late && i.st !== 'na').sort((a, b) => b.delay - a.delay)) }];
  if (k === 'pending') return [{ name: 'Pending and overdue', aoa: listAoa(its().filter(i => ['overdue', 'due', 'open', 'verify'].includes(i.st)).sort((a, b) => a.due < b.due ? -1 : 1)) }];
  if (k === 'history') { const out = [['Financial year', 'Client', 'Applicable', 'Filed on time', 'Filed late', 'Pending', 'Overdue', 'On-time %', 'Documents']]; FYS().forEach(fy => { const s0 = s.st; s.st = ''; const x = filtered({ fy, per: '' }); s.st = s0; CM.clients().filter(c => !s.cl || c.id === s.cl).forEach(c => { const g = x.filter(i => i.cid === c.id); if (!g.length) return; const kk = CM.kpis(g); out.push(['FY ' + CM.fyLabel(fy), c.name, kk.total, kk.filed - kk.late, kk.late, kk.pending, kk.overdue, kk.pct == null ? '' : Math.round(kk.pct * 10) / 10, g.reduce((n, i) => n + i.docs.length, 0)]); }); }); return [{ name: 'History', aoa: out }]; }
  if (k === 'register') { const out = [['Client', 'Category', 'Compliance', 'Registration', 'Period', 'Document', 'Role', 'Version', 'Acknowledgement / ARN', 'Challan / CIN', 'Filing date', 'Payment date', 'Uploaded by', 'Uploaded at', 'Verified by', 'SHA-256']];
    Object.values(CM.D).filter(d => d.link && !d.del).map(d => ({ d, p: CM.docPath(d) })).filter(x => x.p && (!s.cl || x.p.it.cid === s.cl) && (!s.cat || x.p.it.t.cat === s.cat) && x.p.it.p.fy === s.fy && perOk(x.p.it, s.per)).sort((a, b) => (a.p.it.client + a.p.it.p.a + a.p.it.t.n).localeCompare(b.p.it.client + b.p.it.p.a + b.p.it.t.n))
      .forEach(({ d, p }) => { const it = p.it; out.push([it.client, CM.CATL[it.t.cat], it.t.n, regNo(it), it.p.f === 'M' ? it.p.l : it.p.ll, d.name, d.role === 'challan' ? 'Challan' : d.role === 'support' ? 'Supporting' : 'Acknowledgement', d.ver || 1, it.rec.ack || '', it.rec.challan || it.rec.cin || '', CM.fmtD(it.rec.filedOn), CM.fmtD(it.rec.paidOn), d.by, when(d.at), it.rec.ver ? it.rec.ver.by : '', d.sha]); });
    return [{ name: 'Register', aoa: out }]; }
  return [];
};
const reports = el => {
  const s = S(); const rk = REPS.find(r => r[0] === s.rep) ? s.rep : 'summary'; const title = REPS.find(r => r[0] === rk)[1];
  const data = repData(rk); const fmt = (v, h) => typeof v === 'number' ? (/%/.test(h) ? v.toFixed(1) + '%' : /Amount/.test(h) ? inr(v) : U.num(v)) : esc(v);
  const tcls = v => /^Overdue|^Late/.test(v) ? 'neg' : /^✓/.test(v) ? 'pos' : /^To verify/.test(v) ? 'wrn' : '';
  el.innerHTML = `<div class="view">${head(title, `${s.cl ? esc(CM.cname(s.cl)) : 'All clients'} · FY ${CM.fyLabel(s.fy)} (AY ${CM.ayLabel(s.fy)})${s.cat ? ' · ' + esc(CM.CATL[s.cat]) : ''}`)}${tabs('reports')}
  <div class="cbar">${sel('rsel', REPS, rk, ' aria-label="Report"')}</div>${fbar({ noSt: 1, noPer: ['summary', 'history', 'gst', 'tds'].includes(rk) })}
  ${data.map(t => `<div class="panel tpanel"><div class="tbar"><b>${esc(t.name)}</b><span class="mut">${t.aoa.length - 1} row${t.aoa.length === 2 ? '' : 's'}</span><span class="sp"></span></div><div class="tscroll"><table class="dt flat crep"><thead><tr>${t.aoa[0].map((h, i) => `<th class="${i < 3 || typeof (t.aoa[1] || [])[i] === 'string' ? 'l' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.aoa.slice(1).map(r => `<tr>${r.map((v, i) => `<td class="${typeof v === 'string' ? 'l ' + tcls(v) : ''}${i === 0 ? ' nm' : ''}">${v === '' ? '<span class="na">–</span>' : fmt(v, t.aoa[0][i])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${t.aoa[0].length}" class="empty">Nothing for this selection.</td></tr>`}</tbody></table></div></div>`).join('')}
  <div class="rbtns"><button class="btn" id="rxl">${I.dl}Excel</button><button class="btn" id="rpdf">${I.dl}PDF</button></div></div>`;
  try { repIns(el, rk, data); } catch (e) { console.error(e); if (window.__err) __err.push('compliance insights: ' + e.message); }
  const redraw = () => reports(el); bindBar(el, redraw);
  $('#rsel').onchange = e => { s.rep = e.target.value; redraw(); };
  const nm = `${title} - ${s.cl ? CM.cname(s.cl) : 'All clients'} - FY ${CM.fyLabel(s.fy)}`;
  $('#rxl').onclick = () => X.aoaBook(data, nm);
  $('#rpdf').onclick = () => pdfReport(title, `${s.cl ? CM.cname(s.cl) : 'All clients'} · FY ${CM.fyLabel(s.fy)} (AY ${CM.ayLabel(s.fy)})${s.cat ? ' · ' + CM.CATL[s.cat] : ''}`, data, nm);
};
/* KPI cards and charts for each compliance report, from the same filtered entries as its table */
const SSER = [['ontime', 'Filed on time', 'var(--good)'], ['late', 'Filed late', '#D9777F'], ['verify', 'Waiting for verification', 'var(--c4)'], ['pend', 'Pending or due soon', 'var(--warn)'], ['overdue', 'Overdue', 'var(--bad)']];
const stK = it => ['due', 'open'].includes(it.st) ? 'pend' : it.st;
const nFmt = v => Number.isInteger(v) ? String(v) : v.toFixed(1);
const stackChart = (items, keyOf, cats) => { const ser = SSER.map(([k, n, c]) => ({ name: n, type: 'bar', color: c, values: cats.map(ct => items.filter(i => keyOf(i) === ct.k && stK(i) === k).length) })).filter(x => x.values.some(v => v));
  return ser.length ? { legend: IN.leg(ser.map(x => [x.name, x.color])), fn: IN.ch({ cats: cats.map(c => c.l), stacked: true, series: ser, fmt: nFmt, tfmt: v => U.num(v), label: 'Compliance status' }) } : null; };
const REPF = { summary: () => true, gst: i => i.t.cat === 'GST', tds: i => i.t.cat === 'TDS', pt: i => i.t.cat === 'PT', pfesic: i => i.t.cat === 'PF' || i.t.cat === 'ESIC' };
const repIns = (el, rk, data) => {
  if (!window.IN) return; const s = S(); const all = o => { const s0 = s.st; s.st = ''; const x = filtered(o); s.st = s0; return x; };
  const fyL = 'FY ' + CM.fyLabel(s.fy - 1); const c = v => U.num(v); let tiles = [], panels = [], foot = '';
  if (REPF[rk]) {
    const g = all().filter(REPF[rk]), k = CM.kpis(g), kp = CM.kpis(all({ fy: s.fy - 1 }).filter(REPF[rk]));
    tiles = [U.tile('Applicable', c(k.total), k.na ? `${c(k.na)} not applicable` : 'compliances in this selection', { v: k.total, f: 'int' }),
      U.tile('Filed', c(k.filed), k.late ? `${c(k.late)} after the due date` : 'all on or before the due date', { v: k.filed, f: 'int' }),
      U.tile('Waiting for verification', c(k.verify), 'documents in, not yet verified', { v: k.verify, f: 'int', tone: k.verify ? 'warn' : '' }),
      U.tile('Overdue', c(k.overdue), `${c(k.upcoming)} due in the next 30 days`, { v: k.overdue, f: 'int', tone: k.overdue ? 'bad' : '' }),
      U.tile('On-time rate', k.pct == null ? '–' : U.pct(k.pct), k.pct != null && kp.pct != null ? `${IN.arrow(k.pct - kp.pct, 'up', 1)}<span>vs ${fyL} (${U.pct(kp.pct)})</span>` : 'of compliances filed', { v: k.pct == null ? null : k.pct / 100, f: 'pct', tone: k.pct != null && k.pct < 100 ? 'warn' : k.pct != null ? 'good' : '' })];
    const ap = g.filter(i => i.st !== 'na');
    if (rk === 'summary') { const cats = CM.CATS.filter(([k0]) => ap.some(i => i.t.cat === k0)).map(([k0, l]) => ({ k: k0, l })); const sc = stackChart(ap, i => i.t.cat, cats); if (sc) panels.push(Object.assign({ title: 'Status by category', sub: 'number of compliances' }, sc));
      const cl = CM.clients().filter(x => ap.some(i => i.cid === x.id)); if (cl.length > 1) panels.push({ title: 'Overdue and pending by client', sub: 'number of compliances', fn: IN.hb(cl.map(x => { const gi = ap.filter(i => i.cid === x.id); return { l: x.name, v: gi.filter(i => ['overdue', 'due', 'open', 'verify'].includes(i.st)).length, sub: `${gi.filter(i => i.st === 'overdue').length} overdue`, c: 'var(--warn)' }; }).sort((x, y) => y.v - x.v), { fmt: v => U.num(v) }) }); }
    else { const f = rk === 'tds' ? 'Q' : 'M'; const ps = CM.periodsIn(f, s.fy); const keyOf = i => { const p = ps.find(x => i.p.b >= x.a && i.p.b <= x.b); return p ? p.k : ''; }; const sc = stackChart(ap, keyOf, ps.map(p => ({ k: p.k, l: f === 'Q' ? 'Q' + p.q : p.l }))); if (sc) panels.push(Object.assign({ title: `Status by ${f === 'Q' ? 'quarter' : 'month'}`, sub: `period the compliance is for · FY ${CM.fyLabel(s.fy)}`, wide: true }, sc)); }
    foot = 'Counts exclude compliances marked not applicable. On-time rate = filed on or before the due date ÷ all filed. Filed counts only after a reviewer verifies.';
  } else if (rk === 'late') {
    const g = all().filter(i => i.late && i.st !== 'na'); const d = g.map(i => i.delay || 0); const mx = g.slice().sort((a, b) => b.delay - a.delay)[0];
    tiles = [U.tile('Late filings', c(g.length), `FY ${CM.fyLabel(s.fy)}`, { v: g.length, f: 'int', tone: g.length ? 'bad' : 'good' }),
      U.tile('Average delay', g.length ? `${(d.reduce((a, b) => a + b, 0) / g.length).toFixed(1)} days` : '–', 'after the due date'),
      U.tile('Longest delay', mx ? `${mx.delay} days` : '–', mx ? `${esc(mx.t.n)} · ${esc(mx.client)}` : ''),
      U.tile('Clients affected', c(new Set(g.map(i => i.cid)).size), `of ${c(CM.clients().length)}`)];
    const by = new Map(); g.forEach(i => { const e = by.get(i.t.n) || { l: i.t.n, v: 0, d: 0 }; e.v++; e.d += i.delay || 0; by.set(i.t.n, e); });
    if (by.size) panels.push({ title: 'Late filings by compliance', sub: 'number, with average delay', fn: IN.hb([...by.values()].sort((a, b) => b.v - a.v).map(e => ({ l: e.l, v: e.v, sub: `avg ${(e.d / e.v).toFixed(0)} days late`, c: '#D9777F' })), { fmt: v => U.num(v) }) });
  } else if (rk === 'pending') {
    const g = all().filter(i => ['overdue', 'due', 'open', 'verify'].includes(i.st)); const t = CM.today(); const dd = i => CM.days(t, i.due);
    const ov = g.filter(i => i.st === 'overdue'), w7 = g.filter(i => ['due', 'open'].includes(i.st) && dd(i) >= 0 && dd(i) <= 7), w30 = g.filter(i => ['due', 'open'].includes(i.st) && dd(i) >= 0 && dd(i) <= 30), vf = g.filter(i => i.st === 'verify');
    tiles = [U.tile('Overdue', c(ov.length), ov.length ? `oldest ${Math.max(...ov.map(i => i.delay || 0))} days past due` : 'nothing overdue', { v: ov.length, f: 'int', tone: ov.length ? 'bad' : 'good' }),
      U.tile('Due in 7 days', c(w7.length), 'not yet filed', { v: w7.length, f: 'int', tone: w7.length ? 'warn' : '' }),
      U.tile('Due in 30 days', c(w30.length), 'including the next 7 days', { v: w30.length, f: 'int' }),
      U.tile('Waiting for verification', c(vf.length), 'documents in, not yet verified', { v: vf.length, f: 'int', tone: vf.length ? 'warn' : '' })];
    const cats = CM.CATS.filter(([k0]) => g.some(i => i.t.cat === k0)).map(([k0, l]) => ({ k: k0, l })); const sc = stackChart(g, i => i.t.cat, cats); if (sc) panels.push(Object.assign({ title: 'Open items by category', sub: 'number of compliances' }, sc));
    const cl = CM.clients().filter(x => g.some(i => i.cid === x.id)); if (cl.length > 1) panels.push({ title: 'Open items by client', sub: 'overdue first', fn: IN.hb(cl.map(x => { const gi = g.filter(i => i.cid === x.id); return { l: x.name, v: gi.length, sub: `${gi.filter(i => i.st === 'overdue').length} overdue`, c: 'var(--warn)' }; }).sort((x, y) => y.v - x.v), { fmt: v => U.num(v) }) });
  } else if (rk === 'history') {
    const rows = (data[0] ? data[0].aoa.slice(1) : []); const by = new Map(); rows.forEach(r => { const e = by.get(r[0]) || { l: r[0], app: 0, ot: 0, late: 0, pend: 0, ov: 0, docs: 0 }; e.app += r[2]; e.ot += r[3]; e.late += r[4]; e.pend += r[5] - r[6]; e.ov += r[6]; e.docs += r[8]; by.set(r[0], e); });
    const ys = [...by.values()].reverse(); const pct = e => e.ot + e.late ? e.ot / (e.ot + e.late) * 100 : null; const cur = by.get('FY ' + CM.fyLabel(s.fy)), prv = by.get(fyL);
    tiles = [U.tile('Years with entries', c(ys.length), ys.length ? `${ys[0].l} to ${ys[ys.length - 1].l}` : ''),
      U.tile(`Applicable · FY ${CM.fyLabel(s.fy)}`, cur ? c(cur.app) : '–', prv ? `${fyL}: ${c(prv.app)}` : '', { v: cur ? cur.app : null, f: 'int' }),
      U.tile(`On-time rate · FY ${CM.fyLabel(s.fy)}`, cur && pct(cur) != null ? U.pct(pct(cur)) : '–', cur && prv && pct(cur) != null && pct(prv) != null ? `${IN.arrow(pct(cur) - pct(prv), 'up', 1)}<span>vs ${fyL} (${U.pct(pct(prv))})</span>` : 'of compliances filed', { v: cur && pct(cur) != null ? pct(cur) / 100 : null, f: 'pct' }),
      U.tile('Documents on file', c(ys.reduce((a, e) => a + e.docs, 0)), 'across these years')];
    if (ys.length) panels.push({ title: 'Compliance history', sub: 'by financial year', wide: true, legend: IN.leg([['Filed on time', 'var(--good)'], ['Filed late', '#D9777F'], ['Pending', 'var(--warn)'], ['Overdue', 'var(--bad)']]), fn: IN.ch({ cats: ys.map(e => e.l), stacked: true, series: [{ name: 'Filed on time', type: 'bar', values: ys.map(e => e.ot), color: 'var(--good)' }, { name: 'Filed late', type: 'bar', values: ys.map(e => e.late), color: '#D9777F' }, { name: 'Pending', type: 'bar', values: ys.map(e => e.pend), color: 'var(--warn)' }, { name: 'Overdue', type: 'bar', values: ys.map(e => e.ov), color: 'var(--bad)' }], fmt: nFmt, tfmt: v => U.num(v), tipExtra: i => `<div><span>On-time rate</span><span>${U.pct(pct(ys[i]))}</span></div>`, label: 'Compliance by financial year' }) });
  } else if (rk === 'register') {
    const rows = data[0] ? data[0].aoa.slice(1) : []; const ver = rows.filter(r => r[14]).length;
    tiles = [U.tile('Documents', c(rows.length), `FY ${CM.fyLabel(s.fy)}`, { v: rows.length, f: 'int' }),
      U.tile('On verified entries', c(ver), rows.length ? `${(ver / rows.length * 100).toFixed(0)}% of documents` : '', { v: ver, f: 'int' }),
      U.tile('Clients', c(new Set(rows.map(r => r[0])).size), 'with documents'),
      U.tile('Compliances covered', c(new Set(rows.map(r => r[0] + r[2] + r[4])).size), 'entries with a document')];
    const by = new Map(); rows.forEach(r => by.set(r[1], (by.get(r[1]) || 0) + 1));
    if (by.size) panels.push({ title: 'Documents by category', sub: 'number', fn: IN.hb([...by.entries()].sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ l, v, c: 'var(--c1)' })), { fmt: v => U.num(v) }) });
  }
  IN.mount(el, 'comp-' + rk, { tiles, panels, before: el.querySelector('.view > .panel.tpanel'), basis: `${s.cl ? esc(CM.cname(s.cl)) : 'All clients'} · FY ${CM.fyLabel(s.fy)}${s.cat ? ' · ' + esc(CM.CATL[s.cat]) : ''}`, foot });
};
const pdfReport = async (title, sub, tables, name) => {
  tables = tables.map(t => ({ ...t, aoa: X.anonAoa(t.aoa) }));
  try { U.toast('Preparing PDF…'); const J = await CM.lib('jspdf'); const doc = new J({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(); const txt = v => String(v ?? '').replace(/₹/g, 'Rs ').replace(/✓/g, 'Filed').replace(/[–—]/g, '-').replace(/·/g, '|').replace(/[^\x20-\x7E]/g, '');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(20, 33, 61); doc.text(txt(title), 36, 44);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(100, 112, 138); doc.text(txt(`${sub} · generated ${new Date().toLocaleString('en-IN')}`), 36, 60);
    doc.setFillColor(47, 95, 208); doc.rect(36, 68, 40, 2.5, 'F');
    let y = 84; if (document.querySelector('#view .ins')) y = X.pdfInsights(doc, X.scrape(), y);
    tables.forEach((t, n) => { if (y > 460) { doc.addPage(); y = 44; } doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(20, 33, 61); doc.text(txt(t.name), 36, y + 4);
      const fmtP = (v, h) => typeof v === 'number' ? (/%/.test(h) ? v.toFixed(1) + '%' : /Amount/.test(h) ? 'Rs ' + new Intl.NumberFormat('en-IN').format(v) : String(v)) : txt(v);
      doc.autoTable({ startY: y + 12, head: [t.aoa[0].map(txt)], body: t.aoa.slice(1).map(r => r.map((v, i) => fmtP(v, t.aoa[0][i]))), margin: { left: 36, right: 36 }, styles: { font: 'helvetica', fontSize: t.aoa[0].length > 12 ? 6.5 : 8, cellPadding: 3, textColor: [20, 33, 61], lineColor: [217, 223, 234], lineWidth: 0.4, overflow: 'linebreak' }, headStyles: { fillColor: [233, 239, 250], textColor: [20, 33, 61], fontStyle: 'bold' }, alternateRowStyles: { fillColor: [248, 250, 253] },
        didParseCell: c => { if (c.section === 'body' && /^(Overdue|Late)/.test(c.cell.raw)) c.cell.styles.textColor = [194, 58, 77]; if (c.section === 'body' && typeof t.aoa[c.row.index + 1][c.column.index] === 'number') c.cell.styles.halign = 'right'; } });
      y = doc.lastAutoTable.finalY + 26; });
    const n = doc.internal.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(100, 112, 138); doc.text(`Page ${i} of ${n}`, W - 36, doc.internal.pageSize.getHeight() - 18, { align: 'right' }); }
    await DL(doc.output('blob'), name.replace(/[\\/:*?"<>|]+/g, '-') + '.pdf');
  } catch (e) { console.error(e); U.toast('PDF export failed: ' + e.message); }
};
P.compPdf = pdfReport; P.compRep = repData;

/* ---------- 7. setup ---------- */
const STABS = [['regs', 'Registrations & applicability'], ['due', 'Due dates'], ['types', 'Custom compliance types'], ['assign', 'Assignments & roles'], ['audit', 'Audit trail'], ['backup', 'Backup & storage']];
const setup = (el, sub = 'regs') => {
  if (!STABS.some(x => x[0] === sub)) sub = 'regs';
  el.innerHTML = `<div class="view">${head('Compliance setup', 'Registrations, applicability, due dates, custom compliances, people and the audit trail')}${tabs('setup')}<nav class="tabs sm">${STABS.map(([k, l]) => `<a href="#/comp/setup/${k}" class="${sub === k ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="csb"></div></div>`;
  ({ regs: setRegs, due: setDue, types: setTypes, assign: setAssign, audit: setAudit, backup: setBackup })[sub]($('#csb'));
};
const REGV = { gstin: [/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, '15 characters, like 27ABCDE1234F1Z5'], tan: [/^[A-Z]{4}\d{5}[A-Z]$/, '10 characters, like MUMA12345B'], pan: [/^[A-Z]{5}\d{4}[A-Z]$/, '10 characters, like ABCDE1234F'], pf: [/^[A-Z]{5}\d{7,10}$/, 'Establishment code, like MHBAN0012345000'], esic: [/^\d{17}$/, '17 digits'], pt: [/^[A-Z0-9\/-]{5,25}$/, 'PTRC / PTEC or enrolment number'], co: [/^$|^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, 'Optional: CIN, 21 characters'] };
const rule = (t, r, y0) => { const fq = CM.freqOf(t, r); if (fq === 'E') return t.hint || 'When it occurs'; const p = CM.periodsIn(fq, y0)[0]; return `${CM.FREQL[fq]} · e.g. ${p.l} → ${CM.fmtD(t.due(p, r))}`; };
const setRegs = el => {
  const s = S(); const cl = s.setCl || (A.co && A.co.id) || (CM.clients()[0] || {}).id; if (!cl) { el.innerHTML = '<p class="notice">Add a company first in Settings › Data.</p>'; return; }
  s.setCl = cl; const C = CM.client(cl); const can = CM.can('admin'); const y0 = s.fy;
  const regs = (C.regs || []);
  el.innerHTML = `${can ? '' : noRight('registrations and applicability')}<div class="cbar">${sel('scl', CM.clients().map(c => [c.id, c.name]), cl, ' aria-label="Client"')}<span class="hint">Clients are the companies in this tool. One client can have several GSTINs, TANs, PT registrations and PF / ESIC codes.</span><span class="sp"></span>${can ? '<button class="btn sm pri" id="radd">+ Add registration</button>' : ''}</div>
  ${regs.length ? '' : '<div class="notice acc">No registrations for this client yet. Add one to generate its compliance calendar.</div>'}
  ${regs.map(r => { const ts = CM.types().filter(t => t.reg === r.kind); return `<div class="panel creg${r.off ? ' off' : ''}"><div class="hd"><h2><span class="pill p-acc">${esc(CM.REGS[r.kind])}</span> <span class="mono">${esc(r.no || (r.kind === 'co' ? 'Company' : ''))}</span>${r.label ? ` <span class="mut">· ${esc(r.label)}</span>` : ''}${r.off ? ' <span class="pill p-mute">Inactive</span>' : ''}</h2><span class="mut">${[r.scheme && { regular: 'Regular, monthly', qrmp: 'QRMP, quarterly', comp: 'Composition' }[r.scheme], r.audit && { none: 'No tax audit', audit: 'Tax audit', tp: 'Transfer pricing' }[r.audit], r.state, r.from && 'from ' + r.from, r.to && 'to ' + r.to].filter(Boolean).map(esc).join(' · ')}</span>${can ? `<button class="lnk" data-re="${esc(r.id)}">Edit</button>` : ''}</div>
   <div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Applies</th><th class="l">Compliance</th><th class="l">Frequency and due date</th><th class="l">Needs</th><th class="l">Note</th></tr></thead><tbody>${ts.map(t => `<tr class="${CM.isOn(r, t) ? '' : 'mutd'}"><td class="l"><input type="checkbox" data-on="${esc(r.id)}|${t.c}"${CM.isOn(r, t) ? ' checked' : ''}${can ? '' : ' disabled'} aria-label="${esc(t.n)} applies"></td><td class="l">${esc(t.n)}${t.custom ? ' <span class="pill p-acc">custom</span>' : ''}</td><td class="l nr">${esc(rule(t, r, y0))}</td><td class="l nr">${t.need.map(k => k === 'filed' ? 'Filing' : 'Payment').join(' + ')}${t.pay && !t.need.includes('paid') ? ' (payment recorded)' : ''}</td><td class="l nr">${esc(t.hint || '')}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('')}`;
  $('#scl').onchange = e => { s.setCl = e.target.value; setRegs(el); };
  el.querySelectorAll('[data-on]').forEach(x => x.onchange = async () => { const [rid, c] = x.dataset.on.split('|'); const r = C.regs.find(z => z.id === rid); const t = CM.type(c); const why = ((await U.modal({ title: `${x.checked ? 'Switch on' : 'Switch off'} ${t.n}?`, ok: x.checked ? 'Switch on' : 'Switch off', body: `<p class="mlead">${x.checked ? 'Entries and due dates are generated' : 'No entries are generated'} for ${esc(CM.regLabel(r))} from now on. ${x.checked ? '' : 'Recorded filings and documents stay in the repository and history.'}</p>${fld('w', 'Reason', '<input id="w" class="in">')}`, submit: bx => { const v = bx.querySelector('#w').value.trim(); return v ? { v } : 'Give a reason.'; } })) || {}).v; if (!why) { x.checked = !x.checked; return; } r.on = Object.assign({}, r.on, { [c]: x.checked }); CM.log('Applicability changed', `${CM.cname(cl)} · ${CM.regLabel(r)} · ${t.n}`, x.checked ? 'Off' : 'On', x.checked ? 'On' : 'Off', why, cl); await CM.saveClient(cl); await save('Saved'); setRegs(el); });
  const ed = async r => {
    const isNew = !r; r = r || { kind: 'gstin', scheme: 'regular', audit: 'none', state: '', f: 'M', n: 1, day: 15, from: `${fyNow()}-04` };
    const v = await U.modal({ title: isNew ? 'Add registration' : 'Edit registration', ok: isNew ? 'Add' : 'Save', wide: true, body: `<div class="fgrid">${fld('gk', 'Type', sel('gk', Object.entries(CM.REGS), r.kind, isNew ? '' : ' disabled'))}${fld('gn', 'Number', `<input id="gn" class="in mono" value="${esc(r.no || '')}" autocomplete="off">`, '<span id="gnh"></span>')}${fld('gl', 'Label', `<input id="gl" class="in" value="${esc(r.label || '')}" placeholder="Branch, state or warehouse (optional)">`)}
      ${fld('gs', 'GST scheme', sel('gs', [['regular', 'Regular (monthly GSTR-1 and GSTR-3B)'], ['qrmp', 'QRMP (quarterly returns, monthly payment)'], ['comp', 'Composition (CMP-08, GSTR-4)']], r.scheme))}
      ${fld('ga', 'Income tax filing', sel('ga', [['none', 'No tax audit (ITR due 31 July)'], ['audit', 'Tax audit (ITR due 31 October)'], ['tp', 'Transfer pricing (ITR due 30 November)']], r.audit || 'none'))}
      ${fld('gst', 'State', sel('gst', [['', 'Choose…'], ...Object.keys(CM.PT_STATES).map(k => [k, k])], r.state), '<span id="gsth"></span>')}
      ${fld('gf', 'PT payment frequency', sel('gf', [['M', 'Monthly'], ['Q', 'Quarterly'], ['H', 'Half-yearly'], ['Y', 'Yearly']], r.f || 'M'))}
      ${fld('gd', 'PT due: months after period, day', `<span class="pair"><input id="gnm" class="in" type="number" min="0" max="12" value="${esc(r.n ?? 1)}" aria-label="Months after period"><input id="gd" class="in" value="${esc(r.day ?? 15)}" aria-label="Day (L = last day)"></span>`, 'Day: a number, or L for the last day')}
      ${fld('gr', 'PT return due: months after year end, day', `<span class="pair"><input id="grn" class="in" type="number" min="0" max="12" value="${esc(r.rn ?? 1)}" aria-label="Months after year end"><input id="gr" class="in" value="${esc(r.rday ?? 30)}" aria-label="Day"></span>`)}
      ${fld('gfrom', 'Applies from (month)', `<input id="gfrom" class="in" type="month" value="${esc(r.from || '')}">`, 'Registration date, or when you start tracking here. Set it earlier to track past years; empty = all years')}${fld('gto', 'Applies until (month)', `<input id="gto" class="in" type="month" value="${esc(r.to || '')}">`, 'Cancellation / surrender; empty = active')}</div>
      ${isNew ? '' : `<label class="cko"><input type="checkbox" id="goff"${r.off ? ' checked' : ''}> Inactive (no entries generated; history kept)</label>`}${fld('gw', 'Reason', '<input id="gw" class="in" placeholder="Required when editing">')}`,
      bind: bx => { const q = s => bx.querySelector(s); const sync = () => { const k = q('#gk').value; const show = (id, on) => { q('#' + id).closest('.fl').hidden = !on; }; show('gs', k === 'gstin'); show('ga', k === 'pan'); show('gst', k === 'pt' || k === 'pf' || k === 'esic'); show('gf', k === 'pt'); show('gd', k === 'pt'); show('gr', k === 'pt'); q('#gnh').textContent = REGV[k][1]; }; q('#gk').onchange = sync; sync();
        q('#gst').onchange = () => { const p = CM.PT_STATES[q('#gst').value]; if (p && q('#gk').value === 'pt') { q('#gf').value = p.f; q('#gnm').value = p.n; q('#gd').value = p.day; } q('#gsth').textContent = p && p.note ? p.note : p ? 'Default rule filled in: check it against the state notification' : ''; }; },
      submit: bx => { const q = s => bx.querySelector(s); const k = q('#gk').value; const no = q('#gn').value.trim().toUpperCase().replace(/\s+/g, ''); if (!REGV[k][0].test(no)) return `${CM.REGS[k]}: ${REGV[k][1]}.`; if (k !== 'co' && !no) return 'Enter the number.';
        const id = isNew ? CM.regIdOf(k, no || 'company-' + Date.now().toString(36)) : r.id; if (isNew && CM.clients().some(c => (CM.client(c.id).regs || []).some(g => g.id === id))) return 'This number is already registered for a client.';
        const day = q('#gd').value.trim().toUpperCase(), rday = q('#gr').value.trim().toUpperCase(); if (k === 'pt' && !(day === 'L' || (+day >= 1 && +day <= 31))) return 'PT due day: 1–31 or L.';
        const fr = q('#gfrom').value, to = q('#gto').value; if (fr && to && to < fr) return '“Until” is before “from”.';
        const why = q('#gw').value.trim(); if (!isNew && !why) return 'Give a reason for the change.';
        return { id, kind: k, no, label: q('#gl').value.trim(), scheme: k === 'gstin' ? q('#gs').value : undefined, audit: k === 'pan' ? q('#ga').value : undefined, state: q('#gst').value || undefined, f: k === 'pt' ? q('#gf').value : undefined, n: k === 'pt' ? +q('#gnm').value : undefined, day: k === 'pt' ? (day === 'L' ? 'L' : +day) : undefined, rn: k === 'pt' ? +q('#grn').value : undefined, rday: k === 'pt' ? (rday === 'L' ? 'L' : +rday || 30) : undefined, from: fr || undefined, to: to || undefined, off: q('#goff') && q('#goff').checked ? 1 : undefined, why }; } });
    if (!v) return; const why = v.why; delete v.why; Object.keys(v).forEach(k => v[k] === undefined && delete v[k]);
    if (isNew) { C.regs.push(v); CM.log('Registration added', `${CM.cname(cl)} · ${CM.regLabel(v)}`, '', CM.REGS[v.kind], '', cl); }
    else { const old = CM.regLabel(r) + (r.scheme ? ' · ' + r.scheme : '') + (r.off ? ' · inactive' : ''); v.on = r.on; Object.keys(r).forEach(k => delete r[k]); Object.assign(r, v); CM.log('Registration changed', `${CM.cname(cl)} · ${CM.regLabel(r)}`, old, CM.regLabel(r) + (r.scheme ? ' · ' + r.scheme : '') + (r.off ? ' · inactive' : ''), why, cl); }
    await CM.saveClient(cl); await save('Saved'); setRegs(el); };
  const ra = $('#radd'); if (ra) ra.onclick = () => ed(null);
  el.querySelectorAll('[data-re]').forEach(b => b.onclick = () => ed(C.regs.find(r => r.id === b.dataset.re)));
};
const setDue = el => {
  const s = S(); const y0 = s.fy; const can = CM.can('admin'); const used = new Set(); CM.clients().forEach(c => (CM.client(c.id).regs || []).forEach(r => CM.types().forEach(t => { if (t.reg === r.kind && CM.isOn(r, t)) used.add(t.c); })));
  const ts = CM.types().filter(t => t.f !== 'E' && t.f !== 'R' && (s.dueAll || used.has(t.c)));
  el.innerHTML = `${can ? '' : noRight('due dates')}<div class="cbar">${sel('dfy', FYS().map(y => [y, 'FY ' + CM.fyLabel(y)]), y0, ' aria-label="Financial year"')}<label class="cko"><input type="checkbox" id="dall"${s.dueAll ? ' checked' : ''}> Show every compliance type</label><span class="hint">Standard dates follow the statutory rules. When the government extends a date, change it here: it applies to every client. One client's entry can be changed from the tracker. Professional tax follows each registration's state rule.</span></div>
  ${ts.map(t => { const ps = CM.periodsIn(t.f, y0).filter(p => !(t.skip && t.skip(p))); return `<div class="panel"><div class="hd"><h2>${esc(t.n)}</h2><span class="mut">${CM.FREQL[t.f]}${t.hint ? ' · ' + esc(t.hint) : ''}</span></div><div class="dues">${ps.map(p => { const k = t.c + '|' + p.k; const ext = CM.G.ext[k]; const std = t.due(p, { audit: 'none' }); return `<div class="due${ext ? ' ext' : ''}"><span class="mut">${esc(p.f === 'M' ? p.l : p.ll)}</span><b>${CM.fmtD(ext || std)}</b>${ext ? `<small>standard ${CM.fmtD(std)}</small>` : ''}${can ? `<button class="lnk" data-dx="${esc(k)}">${ext ? 'Change' : 'Extend'}</button>` : ''}</div>`; }).join('')}</div></div>`; }).join('') || '<p class="notice">No compliance types are switched on yet.</p>'}`;
  $('#dfy').onchange = e => { s.fy = +e.target.value; setDue(el); }; $('#dall').onchange = e => { s.dueAll = e.target.checked; setDue(el); };
  el.querySelectorAll('[data-dx]').forEach(b => b.onclick = async () => { const k = b.dataset.dx; const [c, pk] = k.split('|'); const t = CM.type(c); const p = CM.period(pk); const std = t.due(p, { audit: 'none' }); const cur = CM.G.ext[k];
    const v = await U.modal({ title: `Due date: ${t.n} · ${p.ll}`, ok: 'Save', body: `<p class="mlead">Standard due date ${CM.fmtD(std)}. The new date applies to every client.</p>${fld('dd', 'New due date', `<input id="dd" class="in" type="date" value="${esc(cur || std)}">`, 'Clear it to go back to the standard date')}${fld('dn', 'Notification / circular and reason', '<input id="dn" class="in" placeholder="e.g. CBIC Notification No. 12/2026-CT, extension for GSTR-3B">')}`, submit: bx => { const d = bx.querySelector('#dd').value, n = bx.querySelector('#dn').value.trim(); if (d && !CM.validD(d)) return 'Enter a valid date.'; if (!n) return 'Give the notification or reason.'; return { d: d === std ? '' : d, n }; } });
    if (!v) return; CM.log('Due date changed', `${t.n} · ${p.ll} (all clients)`, CM.fmtD(cur || std), CM.fmtD(v.d || std), v.n, ''); if (v.d) CM.G.ext[k] = v.d; else delete CM.G.ext[k]; await save('Due date saved'); setDue(el); });
};
const setTypes = el => {
  const can = CM.can('admin'); const ts = CM.G.types || [];
  el.innerHTML = `${can ? '' : noRight('compliance types')}<div class="panel tpanel"><div class="tbar"><span class="hint">Your own compliance types, such as MCA filings not listed, labour-law returns, state filings or client-specific ones. Switch them on per client under Registrations (they attach to a registration type, usually “Company”).</span><span class="sp"></span>${can ? '<button class="btn sm pri" id="tadd">+ New type</button>' : ''}</div>
  <table class="dt flat"><thead><tr><th class="l">Compliance</th><th class="l">Category</th><th class="l">Registration</th><th class="l">Frequency</th><th class="l">Due</th><th class="l">Needs</th><th class="l">Documents required</th><th class="l">Recognise by</th><th class="l"></th></tr></thead><tbody>${ts.map(t => `<tr class="${t.off ? 'mutd' : ''}"><td class="nm">${esc(t.n)}${t.off ? ' <span class="pill p-mute">Off</span>' : ''}</td><td class="l">${esc(CM.CATL[t.cat])}</td><td class="l">${esc(CM.REGS[t.reg])}</td><td class="l">${CM.FREQL[t.f]}</td><td class="l nr">${t.f === 'E' ? 'When it occurs' : `${+t.mo || 0} month(s) after period end, day ${esc(t.day)}`}</td><td class="l">${t.paid ? 'Payment' : 'Filing'}</td><td class="l nr">${esc(t.docs || '')}</td><td class="l nr">${esc(t.kw || '')}</td><td class="l acts">${can ? `<button class="lnk" data-te="${esc(t.c)}">Edit</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No custom types yet.</td></tr>'}</tbody></table></div>`;
  const ed = async t => { const isNew = !t; t = t || { cat: 'OTH', reg: 'co', f: 'Y', mo: 1, day: 'L', paid: 0 };
    const v = await U.modal({ title: isNew ? 'New compliance type' : 'Edit ' + t.n, ok: 'Save', wide: true, body: `<div class="fgrid">${fld('tn', 'Name', `<input id="tn" class="in" value="${esc(t.n || '')}" placeholder="e.g. Shops & Establishment renewal">`)}${fld('tc', 'Category', sel('tc', CM.CATS, t.cat))}${fld('tr', 'Registration it belongs to', sel('tr', Object.entries(CM.REGS), t.reg))}${fld('tf', 'Frequency', sel('tf', [['M', 'Monthly'], ['Q', 'Quarterly'], ['H', 'Half-yearly'], ['Y', 'Yearly'], ['E', 'When it occurs']], t.f))}${fld('tm', 'Due: months after period end', `<input id="tm" class="in" type="number" min="0" max="18" value="${esc(t.mo ?? 1)}">`)}${fld('td', 'Due: day', `<input id="td" class="in" value="${esc(t.day ?? 'L')}">`, '1–31, or L for the last day')}${fld('tp', 'Completed by', sel('tp', [['0', 'Filing (filing date)'], ['1', 'Payment (payment date)']], t.paid ? '1' : '0'))}${fld('tref', 'Reference number name', `<input id="tref" class="in" value="${esc(t.ref || 'Acknowledgement no.')}">`)}${fld('tdoc', 'Documents required', `<input id="tdoc" class="in" value="${esc(t.docs || '')}" placeholder="e.g. Acknowledgement, challan">`)}${fld('tkw', 'Recognise documents by (words, comma-separated)', `<input id="tkw" class="in" value="${esc(t.kw || '')}" placeholder="e.g. Shops and Establishment, Form F">`)}</div>${isNew ? '' : `<label class="cko"><input type="checkbox" id="toff"${t.off ? ' checked' : ''}> Switched off (no new entries; history kept)</label>`}${fld('tw', 'Reason', '<input id="tw" class="in">')}`,
      submit: bx => { const q = s => bx.querySelector(s); const n = q('#tn').value.trim(); if (!n) return 'Name the compliance.'; const day = q('#td').value.trim().toUpperCase(); if (!(day === 'L' || (+day >= 1 && +day <= 31))) return 'Day: 1–31 or L.'; const why = q('#tw').value.trim(); if (!why) return 'Give a reason.'; return { n, cat: q('#tc').value, reg: q('#tr').value, f: q('#tf').value, mo: +q('#tm').value || 0, day: day === 'L' ? 'L' : +day, paid: q('#tp').value === '1' ? 1 : 0, ref: q('#tref').value.trim() || 'Reference no.', docs: q('#tdoc').value.trim(), kw: q('#tkw').value.trim(), off: q('#toff') && q('#toff').checked ? 1 : 0, why }; } });
    if (!v) return; const why = v.why; delete v.why;
    if (isNew) { v.c = 'X' + (++CM.G.seq || (CM.G.seq = 1)) + Date.now().toString(36).slice(-3).toUpperCase(); CM.G.types.push(v); CM.log('Compliance type added', v.n, '', CM.FREQL[v.f], why, ''); } else { const old = `${t.n} · ${CM.FREQL[t.f]} · ${t.mo}m/${t.day}${t.off ? ' · off' : ''}`; Object.assign(t, v); CM.log('Compliance type changed', t.n, old, `${t.n} · ${CM.FREQL[t.f]} · ${t.mo}m/${t.day}${t.off ? ' · off' : ''}`, why, ''); }
    await save('Saved'); setTypes(el); };
  const ta = $('#tadd'); if (ta) ta.onclick = () => ed(null); el.querySelectorAll('[data-te]').forEach(b => b.onclick = () => ed(ts.find(t => t.c === b.dataset.te)));
};
const setAssign = el => {
  const can = CM.can('admin'); const cl = CM.clients();
  el.innerHTML = `${can ? '' : noRight('assignments')}<div class="panel tpanel"><div class="tbar"><b>Who looks after each client's compliances</b><span class="sp"></span><label class="cko">Escalate overdue items after <input id="aesc" class="in" type="number" min="1" max="90" value="${CM.G.esc || 7}" style="width:64px"${can ? '' : ' disabled'}> days</label></div>
  <div class="tscroll"><table class="dt flat"><thead><tr><th class="l">Client</th>${CM.CATS.map(([, l]) => `<th class="l">${esc(l)}</th>`).join('')}</tr></thead><tbody>${cl.map(c => { const us = CM.people(c.id); return `<tr><td class="nm">${esc(c.name)}</td>${CM.CATS.map(([k]) => `<td class="l"><select class="in sm" data-as="${esc(c.id)}|${k}"${can ? '' : ' disabled'}>${(p => { const cur = p ? (p.id ? 'id:' + p.id : p.v) : ''; return opt('', 'Unassigned', cur) + us.map(u => opt('id:' + u.id, u.name, cur)).join('') + (p && !p.id ? opt(p.v, p.name + ' (not in the list)', cur) : ''); })(CM.assignee(c.id, k))}</select></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
  <div class="tfoot">People are the ones set up for each client under Settings › People. The person working (top right) sees alerts for what is assigned to them on Calendar & alerts; reviewers see escalations.</div></div>
  <div class="panel"><div class="hd"><h2>What each role can do in compliance</h2></div><table class="dt flat"><thead><tr><th class="l">Role</th><th class="l">Can</th><th>Upload / edit</th><th>Verify</th><th>Remove documents</th><th>Due dates, types, registrations</th><th>Delete permanently</th></tr></thead><tbody>${A.ROLES.map((r, i) => `<tr><td class="nm">${esc(r)}</td><td class="l nr" style="white-space:normal">${esc(CM.ROLEDESC[r])}</td>${['upload', 'verify', 'remove', 'admin', 'purge'].map(a => `<td>${[[0, 1, 2], [0, 1], [0, 1], [0], [0]][['upload', 'verify', 'remove', 'admin', 'purge'].indexOf(a)].includes(i) ? '✓' : '<span class="na">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="hint" style="padding:0 16px 14px">${A.team ? 'Compliance types and due dates apply to every company, so only the owner can change them.' : 'People are profiles kept in this browser, not password logins: anyone using this browser can switch person.'}</p></div>`;
  el.querySelectorAll('[data-as]').forEach(x => x.onchange = async () => { const [cid, cat] = x.dataset.as.split('|'); const C = CM.client(cid); C.assign = C.assign || {}; const nameOf = () => (CM.assignee(cid, cat) || { name: 'Unassigned' }).name; const old = nameOf(); if (x.value) C.assign[cat] = x.value; else delete C.assign[cat]; CM.log('Assignment changed', `${CM.cname(cid)} · ${CM.CATL[cat]}`, old, nameOf(), '', cid); await CM.saveClient(cid); await save('Saved'); });
  const e = $('#aesc'); e.onchange = async () => { const v = Math.max(1, Math.min(90, +e.value || 7)); CM.log('Escalation changed', 'Escalate overdue after', (CM.G.esc || 7) + ' days', v + ' days', '', ''); CM.G.esc = v; await save('Saved'); };
};
const setAudit = el => {
  const s = S(); const kinds = { all: 'All', doc: 'Documents', rec: 'Records & status', ver: 'Verification', due: 'Due dates & applicability', set: 'Setup' };
  const kindOf = h => /Document/.test(h.kind) ? 'doc' : /Verif|Sent back/.test(h.kind) ? 'ver' : /Due date|Applicab|not applicable|switched/i.test(h.kind) ? 'due' : /Registration|type|Assignment|Escalation|Backup/i.test(h.kind) ? 'set' : 'rec';
  const k = s.auK || 'all', q = (s.auQ || '').toLowerCase();
  const rows = (CM.G.hist || []).slice().reverse().filter(h => (k === 'all' || kindOf(h) === k) && (!s.cl || !h.client || h.client === s.cl) && (!q || [h.kind, h.target, h.from, h.to, h.who, h.note].join(' ').toLowerCase().includes(q)));
  el.innerHTML = `<div class="panel tpanel"><div class="tbar">${U.seg('auk', Object.entries(kinds), k)}<input type="search" id="auq" class="in sch" placeholder="Search" value="${esc(s.auQ || '')}"><span class="sp"></span><span class="mut">${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}</span><button class="btn sm" id="auxl">${I.dl}Excel</button></div>
  <div class="tscroll"><table class="dt flat aud"><thead><tr><th class="l">When</th><th class="l">Who</th><th class="l">What</th><th class="l">Item</th><th class="l">Previous</th><th class="l">Revised</th><th class="l">Reason</th></tr></thead><tbody>${rows.slice(0, 500).map(h => `<tr><td class="l nr">${esc(when(h.at))}</td><td class="l">${esc(h.who)}</td><td class="l">${esc(h.kind)}</td><td class="l tx" title="${esc(h.target)}">${esc(h.target)}</td><td class="l nr">${esc(h.from) || '<span class="na">–</span>'}</td><td class="l">${esc(h.to) || '<span class="na">–</span>'}</td><td class="l nr">${esc(h.note)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div>${rows.length > 500 ? '<div class="tfoot">Showing the latest 500. Excel has all of them.</div>' : ''}</div>`;
  U.bindSeg(el, 'auk', v => { s.auK = v; setAudit(el); }); const aq = $('#auq'); let h; aq.oninput = () => { clearTimeout(h); h = setTimeout(() => { s.auQ = aq.value; setAudit(el); const n = $('#auq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  $('#auxl').onclick = () => U.excel([{ name: 'Compliance audit trail', aoa: [['When', 'Who', 'What', 'Item', 'Previous', 'Revised', 'Reason'], ...rows.map(h => [new Date(h.at).toLocaleString('en-IN'), h.who, h.kind, h.target, h.from, h.to, h.note])] }], 'Compliance audit trail');
};
const setBackup = async el => {
  const n = Object.keys(CM.D).length; const bytes = Object.values(CM.D).reduce((s, d) => s + (d.size || 0), 0); const ask = (f) => { try { return navigator.storage && navigator.storage[f] ? Promise.race([navigator.storage[f]().catch(() => null), new Promise(r => setTimeout(() => r(null), 1500))]) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } };
  const [est, per] = await Promise.all([ask('estimate'), ask('persisted')]);
  el.innerHTML = `${CM.mem ? `<div class="notice bad">${esc(CM.memWhy || 'This browser blocks storage here.')} Compliance records and documents last only until the page closes. Download a backup before closing.</div>` : ''}
  <div class="grid g2x"><div class="panel"><div class="hd"><h2>Where documents are kept</h2></div><div class="bd"><p>${n} document${n === 1 ? '' : 's'} (${kb(bytes)}) and every compliance record are stored ${A.team ? 'on the office computer. Only people with access to a company see its documents. A document not yet matched to a company is seen by the person who uploaded it and the owner.' : 'in this browser, on this computer, in their own storage apart from the Tally data. Nothing is uploaded to a server. Other people and other browsers do not see them.'} Each document keeps its SHA-256 fingerprint, so you can show a file has not changed since it was uploaded.</p>
   <p class="hint">${est ? `Browser storage used: ${kb(est.usage || 0)} of about ${kb(est.quota || 0)} available.` : ''} ${per === true ? 'Storage is marked persistent: the browser will not clear it to free space.' : per === false ? 'The browser may clear storage when space runs low.' : ''}</p>
   ${per === false ? '<button class="btn sm" id="bper">Ask the browser to keep this storage</button>' : ''}
   <p class="hint">Clearing this site's browsing data deletes them. Keep regular backups for retention, for example monthly and after each filing season.</p></div></div>
  <div class="panel"><div class="hd"><h2>Backup and restore</h2></div><div class="bd"><p>The backup is one ZIP with every registration, record, due-date change, custom type, the audit trail and all original documents. Restoring adds what is missing and never overwrites what is here.</p>
   <div class="rbtns"><button class="btn pri" id="bdl">${I.dl}Download backup</button>${CM.can('admin') ? `<label class="btn">${I.up}Restore from backup<input type="file" id="brs" accept=".zip,application/zip" hidden></label>` : ''}</div></div></div></div>`;
  $('#bdl').onclick = async () => { try { U.toast('Preparing backup…'); const b = await CM.backup(); const ok = await DL(b, `Compliance backup ${CM.today()}.zip`); if (ok) { CM.log('Backup downloaded', 'All compliance data', '', '', `${n} documents`, ''); await CM.saveG(); } } catch (e) { U.toast('Backup failed: ' + e.message); } };
  const rs = $('#brs'); if (rs) rs.onchange = async () => { const f = rs.files[0]; if (!f) return; try { const r = await CM.restore(f); U.toast(`Restored ${r.nd} documents and ${r.nr} records`); setBackup(el); } catch (e) { U.toast('Restore failed: ' + e.message); } };
  const bp = $('#bper'); if (bp) bp.onclick = async () => { try { const ok = await navigator.storage.persist(); U.toast(ok ? 'The browser will keep this storage' : 'The browser declined; keep regular backups'); setBackup(el); } catch (e) { } };
};

/* ---------- dashboard widget (main dashboard) ---------- */
P.compWidget = () => {
  if (!CM.G) { CM.load().then(() => { const w = document.querySelector('#cw-body'); if (w) w.innerHTML = P.compWidgetBody(); P.compBadge(); }); return '<div class="bd" id="cw-body"><p class="mut">Loading…</p></div>'; }
  return `<div class="bd" id="cw-body">${P.compWidgetBody()}</div>`;
};
P.compWidgetBody = () => {
  const id = A.co && A.co.id; const C = CM.client(id); if (!(C.regs || []).length) return `<p class="hint">No registrations for ${esc(A.co ? A.co.name : 'this company')} yet. <a class="lnk" href="#/comp/setup/regs">Set up compliance</a></p>`;
  const fy = CM.fyOf(new Date()); const its = CM.items(fy, { client: id }).concat(CM.items(fy - 1, { client: id }).filter(i => i.st === 'overdue')); const k = CM.kpis(CM.items(fy, { client: id }));
  const od = its.filter(i => i.st === 'overdue').length; const up = its.filter(i => ['due', 'open'].includes(i.st) && CM.days(CM.today(), i.due) <= 15).sort((a, b) => a.due < b.due ? -1 : 1);
  return `<div class="cwk"><a href="#/comp"><b class="${od ? 'neg' : ''}">${od}</b><span>Overdue</span></a><a href="#/comp/upload"><b>${k.verify}</b><span>To verify</span></a><a href="#/comp/calendar"><b>${up.length}</b><span>Due in 15 days</span></a><a href="#/comp"><b>${k.pct == null ? '–' : U.pct(k.pct, 0)}</b><span>On time, FY ${CM.fyLabel(fy)}</span></a></div>
  <ul class="clist">${up.slice(0, 4).map(i => `<li><span><b>${esc(i.t.n)}</b> · ${esc(i.p.l)}<small>${esc(regNo(i))}</small></span><span>due ${CM.fmtD(i.due)}</span></li>`).join('') || '<li class="mut">Nothing due in the next 15 days.</li>'}</ul>`;
};
})();
