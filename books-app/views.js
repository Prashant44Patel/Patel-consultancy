/* Report views: the KPI and chart strip at the top of each report, customisable the same way as the dashboard.
   Each report keeps its own layout, per person and per company (saved with the company in this browser):
   add KPIs and charts from the library (suggested ones for that report first), remove, move by dragging,
   resize by dragging the corner (width and height) or with S / M / L / Full, change settings, reset.
   Built-in report widgets are computed by the report itself (insights.js); library widgets by lib.js.
   Nothing here changes a report's table, formulas, drills or exports. */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON;
const SZ = { s: 3, m: 4, l: 6, f: 12 }, SZL = { s: 'Small', m: 'Medium', l: 'Large', f: 'Full width' };
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
const RV = window.RV = {};

/* report presets: library categories suggested first, and library widgets added to the default layout
   where the report's own strip lacks a KPI the report is expected to show */
const K = (m, extra) => ['k:d-' + m, { m, per: 'sel', cmp: 'prev', p: {}, ...(extra || {}) }];
const G = (id, cfg) => ['g:d-' + id, cfg];
const PRE = {
  pl: { cats: ['A', 'D', 'B'], add: [K('gpp'), K('ebitdap'), K('patp'), K('mom')] },
  'pl-vendors': { cats: ['D', 'C'] },
  'pl-channels': { cats: ['B', 'A', 'H'], chart: { dim: 'chan', mm: 'sales', ty: 'bar' } },
  bs: { cats: ['C', 'F', 'E', 'A'] },
  cfs: { cats: ['F', 'A'], add: [K('ncf')] },
  mis: { cats: ['A', 'D', 'B'] },
  bmis: { cats: ['A', 'D', 'B'] },
  chanpl: { cats: ['B', 'H', 'A'], add: [K('gmv'), K('mom')], chart: { dim: 'chan', mm: 'sales', ty: 'bar' } },
  sales: { cats: ['B', 'C'], chart: { dim: 'cust', mm: 'sales', ty: 'bar' } },
  ar: { cats: ['C', 'F'] }, /* overdue and above 90 days are already the report's own cards */
  ap: { cats: ['C', 'D'], add: [K('apod')] },
  'ar-age': { cats: ['C'], add: [K('ar'), K('arod'), K('ar90'), K('dso')] }, 'ap-age': { cats: ['C'], add: [K('ap'), K('apod'), K('dpo')] },
  ue: { cats: ['H', 'A', 'S'], add: [K('cm1'), K('cm1p'), K('cm2'), K('cm3'), K('ue_asp'), K('ue_cogsu'), G('cm', { t: 'CM1, CM2 and CM3 by month', ty: 'column', dim: 'mo', ms: ['cm1', 'cm2', 'cm3'], per: 'ytd', cmp: 'none' })] },
  'ue-channels': { cats: ['H', 'B'], add: [K('ue_commp'), K('ue_cm2p'), K('ue_cm3p'), G('chs', { t: 'Net sales by channel', ty: 'bar', dim: 'chan', mm: 'sales', per: 'sel', cmp: 'none', n: 10 })], chart: { dim: 'chan', mm: 'sales', ty: 'bar' } },
  'ue-customers': { cats: ['B', 'C', 'H'], add: [K('aov'), K('conc', { p: { n: 5 } }), G('cus', { t: 'Net sales by customer', ty: 'bar', dim: 'cust', mm: 'sales', per: 'sel', cmp: 'none', n: 10 })], chart: { dim: 'cust', mm: 'sales', ty: 'bar' } },
  'ue-products': { cats: ['S', 'H'], add: [K('sk_units'), K('sk_mrp'), K('sk_gpp'), G('skgp', { t: 'Gross profit by SKU', ty: 'bar', dim: 'skud', mm: 'gp', per: 'sel', cmp: 'none', n: 10 })], chart: { dim: 'skud', mm: 'gp', ty: 'bar' } },
  'ue-volumes': { cats: ['H', 'S', 'B'], add: [K('ue_gmv'), K('ue_asp'), K('ue_aov'), K('sk_units')] },
  sku: { cats: ['S', 'E', 'D', 'A'], add: [K('cogs'), K('gpp'), K('cs'), K('sk_mrp'), K('sk_cogs'), K('sk_gpp'), G('skgp', { t: 'Gross profit by SKU', ty: 'bar', dim: 'skud', mm: 'gp', per: 'sel', cmp: 'none', n: 10 }), G('cogsm', { t: 'COGS and gross profit by month', ty: 'column', dim: 'mo', ms: ['cogs', 'gp'], per: 'ytd', cmp: 'none' })], chart: { dim: 'skud', mm: 'gp', ty: 'bar' } }
};
const preOf = key => PRE[key] || PRE[String(key).split('-')[0]] || { cats: ['A'] };

/* saved layouts: cfg.rv[person][report] = { w: [[id, size, {cfg, w, h}]], at } */
const store = () => { const c = A.cfg(); c.rv = c.rv || {}; const u = A.user().id; c.rv[u] = c.rv[u] || {}; return c.rv[u]; };
const saved = key => { const c = A.cfg(); const s = c.rv && c.rv[A.user().id] && c.rv[A.user().id][key]; return s && Array.isArray(s.w) ? s.w : null; };
RV.saved = saved;

/* hide KPIs / charts, per report, per browser (kept from the earlier strip) */
let mem = {};
const prefs = () => { try { return JSON.parse(localStorage.getItem(A.prefKey('cb-ins')) || '{}'); } catch (e) { return mem; } };
const savePrefs = p => { mem = p; try { localStorage.setItem(A.prefKey('cb-ins'), JSON.stringify(p)); } catch (e) { } };

/* the edit session: only for the page (hash), company and person it was opened on */
const edFor = key => { const e = P._rEdit; return e && e.key === key && e.hash === location.hash && e.co === (A.co && A.co.id) && e.u === A.user().id ? e : null; };
window.addEventListener('hashchange', () => { if (P._rEdit && P._rEdit.hash !== location.hash) P._rEdit = null; });

IN.mount = (el, key, o) => {
  o = o || {};
  const view = el.classList && el.classList.contains('view') ? el : el.querySelector('.view') || el;
  view.querySelectorAll(':scope > .ins').forEach(x => x.remove());
  /* built-in widgets of this report */
  const B = []; const seen = {}; const uniq = id => { let n = id, k = 2; while (seen[n]) n = id + '-' + k++; seen[n] = 1; return n; };
  const tileW = n => { const lab = ((n.querySelector('.tl') || n).textContent || '').trim(); B.push({ id: uniq('b:k-' + slug(lab)), kind: 'kpi', title: lab || 'KPI', node: n, sizes: ['s', 'm', 'l'] }); };
  (o.tiles || []).filter(Boolean).forEach(h => { const t = document.createElement('div'); t.innerHTML = h; const n = t.firstElementChild; if (n) tileW(n); });
  if (o.moveTiles) [...o.moveTiles.querySelectorAll(':scope > .tile')].forEach(n => tileW(n));
  (o.panels || []).filter(Boolean).forEach(p => { const t = p.title || (p.node && p.node.querySelector('h2') ? p.node.querySelector('h2').textContent : 'Chart'); B.push({ id: uniq('b:c-' + slug(t)), kind: 'chart', title: String(t).trim(), p, wide: !!p.wide, sizes: ['m', 'l', 'f'] }); });
  if (o.moveTiles) { [...o.moveTiles.querySelectorAll(':scope > .tile')].forEach(n => n.remove()); if (!o.moveTiles.children.length) o.moveTiles.remove(); }
  const BI = Object.fromEntries(B.map(b => [b.id, b]));
  const pre = preOf(key); const lib = !!window.LB;
  const wOf = (id, w) => BI[id] || (lib && LB.isLib(id) ? LB.meta(id, w && w.cfg) : null);
  /* default library widgets are left out when this company's data cannot give them a value */
  const usable = ([id, cfg]) => { try { if (id[0] === 'k') return !LB.value(cfg.m, 'sel', cfg.p).na; if (['skud', 'prod'].includes(cfg.dim)) return !!(window.SK && SK.lines(A.M).all.length); return true; } catch (e) { return false; } };
  const def = () => { const add = lib ? (pre.add || []).filter(usable) : []; return [...B.filter(b => b.kind === 'kpi').map(b => [b.id, 's', {}]), ...add.filter(x => x[0][0] === 'k').map(([id, cfg]) => [id, 's', { cfg }]), ...B.filter(b => b.kind !== 'kpi').map(b => [b.id, b.wide ? 'f' : 'l', {}]), ...add.filter(x => x[0][0] === 'g').map(([id, cfg]) => [id, 'l', { cfg }])]; };
  const norm = L => L.filter(([id, z, w]) => wOf(id, w)).map(([id, z, w]) => { const m = wOf(id, w); return [id, m.sizes.includes(z) ? z : m.sizes[0], w && typeof w === 'object' ? w : {}]; });
  const ed = edFor(key);
  const sv = saved(key);
  const L = ed ? ed.w : norm(sv || def());
  if (!L.length && !ed && !B.length && !(pre.add && pre.add.length)) return null;
  const pr = prefs()[key] || {};
  /* tidy rows: widgets whose size the person has not set are packed so every row is full:
     KPIs share a row evenly (up to 4 a row, equal heights), charts go in pairs, an odd chart takes the full width */
  const fixed = w => !!(w && (w.w || w.fix)); const EW = L.map(() => null);
  for (let i = 0; i < L.length;) {
    if (fixed(L[i][2])) { i++; continue; }
    const isK = wOf(L[i][0], L[i][2]).kind === 'kpi'; let j = i; while (j < L.length && !fixed(L[j][2]) && (wOf(L[j][0], L[j][2]).kind === 'kpi') === isK) j++;
    if (isK) { const n = j - i, rows = Math.ceil(n / 4), base = Math.floor(n / rows), extra = n % rows; let k = i; for (let r = 0; r < rows; r++) { const c = base + (r < extra ? 1 : 0); for (let t = 0; t < c; t++) EW[k++] = 12 / c; } }
    else { let pend = []; const flush = () => { if (pend.length === 1) EW[pend[0]] = 12; pend = []; }; for (let k = i; k < j; k++) { const b = BI[L[k][0]]; if ((b && b.wide) || L[k][1] === 'f') { flush(); EW[k] = 12; } else { pend.push(k); if (pend.length === 2) { EW[pend[0]] = EW[pend[1]] = 6; pend = []; } } } flush(); }
    i = j;
  }
  const hasK = L.some(([id, z, w]) => wOf(id, w).kind === 'kpi'), hasC = L.some(([id, z, w]) => wOf(id, w).kind !== 'kpi');
  const hidden = B.filter(b => !L.some(([id]) => id === b.id));
  const sec = document.createElement('section'); sec.className = 'ins rv' + (ed ? ' dedit' : '') + (pr.k && !ed ? ' nok' : '') + (pr.c && !ed ? ' noc' : ''); sec.dataset.k = key;
  const tools = ed ? `<div class="dtools on" role="toolbar" aria-label="Customise this report"><b>Customising this report</b><span class="hint">Drag a widget by its title bar to move it; drag the corner to resize, or use S, M, L, Full. Saved for ${esc(A.user().name)}, on this report only.</span><span class="sp"></span><button class="btn sm" data-rv="reset">Reset to default</button><button class="btn sm" data-rv="cancel">Cancel</button><button class="btn sm pri" data-rv="save">Save layout</button></div>
    <div class="dadd"><span class="cap">Add</span>${lib ? '<button class="btn sm" data-rv="addk">+ Add KPI</button><button class="btn sm" data-rv="addg">+ Add chart</button>' : ''}${hidden.map(b => `<button class="chip" data-add="${esc(b.id)}">+ ${esc(b.title)}</button>`).join('')}</div>` : '';
  sec.innerHTML = `<div class="insh"><h2 class="cap">Key figures${ed ? ' and charts' : ''}</h2>${!ed && o.basis && !/no earlier/i.test(o.basis) ? `<span class="insb">${o.basis}</span>` : ''}<span class="sp"></span>${ed ? '' : `${hasC && hasK && !pr.c ? '<button class="lnk insj" data-jump>Charts ↓</button>' : ''}${hasK ? `<button class="lnk" data-t="k" aria-pressed="${!pr.k}">${pr.k ? 'Show' : 'Hide'} KPIs</button>` : ''}${hasC ? `<button class="lnk" data-t="c" aria-pressed="${!pr.c}">${pr.c ? 'Show' : 'Hide'} charts</button>` : ''}<button class="btn sm rvc" data-rv="edit" title="Add, remove, move and resize KPIs and charts on this report">${I.adj || ''}Customise view</button>`}</div>
    ${tools}<div class="dgrid rvg">${L.length ? L.map(([id, z, w], i) => { w = w || {}; const m = wOf(id, w); const ew = w.w || EW[i]; return `<section class="dw z-${z} k-${m.kind}${ew ? ' dwx' : ''}${w.h ? ' dwy' : ''}" data-id="${esc(id)}" aria-label="${esc(m.title)}" style="${ew ? '--w:' + ew + ';' : ''}${w.h ? '--h:' + w.h + 'px' : ''}">${ed ? `<div class="dwbar"><span class="dh" title="Drag to move" aria-hidden="true">⋮⋮</span><span class="dwt">${esc(m.title)}</span><span class="sp"></span><button data-mv="-1" aria-label="Move ${esc(m.title)} earlier" ${i === 0 ? 'disabled' : ''}>←</button><button data-mv="1" aria-label="Move ${esc(m.title)} later" ${i === L.length - 1 ? 'disabled' : ''}>→</button><span class="dsz" role="group" aria-label="Width">${m.sizes.map(s => `<button data-sz="${s}" class="${s === z && w.fix && !w.w ? 'on' : ''}" title="${SZL[s]}">${s === 'f' ? 'Full' : s.toUpperCase()}</button>`).join('')}</span>${w.h || w.w || w.fix ? '<button data-auto title="Back to automatic width and height">Auto</button>' : ''}${m.lib ? `<button data-cfg aria-label="Settings for ${esc(m.title)}" title="Settings: KPI or chart, title, type, period, comparison">⚙</button><button data-dup aria-label="Duplicate ${esc(m.title)}" title="Add another copy">⧉</button>` : ''}<button data-hide aria-label="Remove ${esc(m.title)}" title="Remove">×</button></div>` : ''}<div class="dwc"></div>${ed ? `<button class="drs" aria-label="Resize ${esc(m.title)}: arrow keys change width and height" title="Drag to resize"></button><span class="dsl" aria-hidden="true">${ew || SZ[z]} of 12 columns${fixed(w) ? '' : ' (auto)'}${w.h ? ' · ' + w.h + ' px high' : ''}</span>` : ''}</section>`; }).join('') : '<p class="hint rvempty">Nothing on this report yet. Add a KPI or a chart.</p>'}</div>
    ${o.foot ? `<p class="insf">${o.foot}</p>` : ''}`;
  /* anchor: before the first block after the title, tabs, pickers and filter bars */
  const skip = n => n.matches('.phx, .ph, nav.tabs, .picker, .cbar, .notice.ovn, .ctabs, .fbar, .ins, .ntray');
  let at = [...view.children].find(n => !skip(n));
  if (o.before) at = o.before;
  if (at) view.insertBefore(sec, at); else view.appendChild(sec);
  /* fill the widgets */
  const secs = [...sec.querySelectorAll('.rvg > .dw')];
  const HO = id => { const e = L.find(x => x[0] === id); return e && e[2] && e[2].h ? e[2].h : null; };
  const HH = (id, d, off, f = 1, min = 110) => HO(id) ? Math.max(min, Math.round((HO(id) - off) * f)) : d;
  secs.forEach((s, i) => {
    const [id, , w] = L[i]; const m = wOf(id, w); const c = s.querySelector('.dwc');
    if (m.lib) { c.innerHTML = LB.html(id, w && w.cfg); return; }
    if (m.kind === 'kpi') { c.appendChild(m.node); return; }
    const p = m.p;
    if (p.node) { c.appendChild(p.node); return; }
    const d = document.createElement('div'); d.className = 'panel ip';
    d.innerHTML = `<div class="hd"><h2>${esc(p.title)}${p.sub ? ` <span class="mut">· ${esc(p.sub)}</span>` : ''}</h2>${p.legend || ''}</div><div class="bd"><div class="ich"></div>${p.note ? `<p class="hint inote">${p.note}</p>` : ''}</div>`;
    c.appendChild(d);
    IN._h = HO(id) ? Math.max(120, HO(id) - 110) : null;
    try { p.fn(d.querySelector('.ich')); } catch (e) { console.error(e); d.querySelector('.ich').innerHTML = `<p class="hint">This chart could not be drawn: ${esc(e.message)}</p>`; }
    IN._h = null;
  });
  if (lib) { try { LB.mount(sec, L, { ed: !!ed, HH }); } catch (e) { console.error(e); } }
  /* reading order: key figures, the report's own table, then the charts. Nothing is hidden, so print and exports keep everything */
  let chs = null; const cW = ed ? [] : secs.filter(s => !s.classList.contains('k-kpi')); const after = at && [...view.children].slice([...view.children].indexOf(at)).some(n => n.matches('.panel, .grid, .tpanel, table') || n.querySelector('table'));
  const plain = L.findIndex(([id, z, w]) => wOf(id, w).kind !== 'kpi') >= L.filter(([id, z, w]) => wOf(id, w).kind === 'kpi').length; /* someone's own mixed order stays as saved */
  if (cW.length && hasK && after && plain) { chs = document.createElement('section'); chs.className = 'ins rv rvch' + (pr.c ? ' noc' : ''); chs.innerHTML = '<div class="insh"><h2 class="cap">Charts</h2><span class="sp"></span><button class="lnk" data-top>Back to top ↑</button></div><div class="dgrid rvg"></div>'; cW.forEach(x => chs.lastElementChild.appendChild(x)); view.appendChild(chs);
    const go = y => $('#main').scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); chs.querySelector('[data-top]').onclick = () => go(0); const j = sec.querySelector('[data-jump]'); if (j) j.onclick = () => go($('#main').scrollTop + chs.getBoundingClientRect().top - $('#main').getBoundingClientRect().top - ($('#rbar') ? 58 : 8)); }
  else { const j = sec.querySelector('[data-jump]'); if (j) j.remove(); }
  /* view mode */
  sec.querySelectorAll('button[data-t]').forEach(bt => bt.onclick = () => {
    const t = bt.dataset.t; const p = prefs(); const cur = p[key] || {}; cur[t] = !cur[t]; p[key] = cur; savePrefs(p);
    sec.classList.toggle(t === 'k' ? 'nok' : 'noc', !!cur[t]); if (chs && t === 'c') { chs.classList.toggle('noc', !!cur[t]); const j = sec.querySelector('[data-jump]'); if (j) j.hidden = !!cur[t]; }
    bt.textContent = `${cur[t] ? 'Show' : 'Hide'} ${t === 'k' ? 'KPIs' : 'charts'}`; bt.setAttribute('aria-pressed', String(!cur[t]));
  });
  const redraw = () => { const m = $('#main'); const y = m.scrollTop; A.route(); m.scrollTop = y; };
  const q = s => sec.querySelector(s);
  if (!ed) { const b = q('[data-rv=edit]'); if (b) b.onclick = () => { P._rEdit = { key, hash: location.hash, co: A.co.id, u: A.user().id, w: L.map(x => [x[0], x[1], JSON.parse(JSON.stringify(x[2] || {}))]), base: sv }; redraw(); }; return sec; }
  /* customise mode: the same controls as the dashboard */
  const g = q('.rvg');
  const zOf = (m, n) => { const ok = m.sizes; const want = n <= 3 ? 's' : n <= 4 ? 'm' : n <= 6 ? 'l' : 'f'; return ok.includes(want) ? want : ok.reduce((p, x) => Math.abs(SZ[x] - n) < Math.abs(SZ[p] - n) ? x : p, ok[0]); };
  const setSize = (i, nw, nh) => { const m = wOf(ed.w[i][0], ed.w[i][2]); const w = Object.assign({}, ed.w[i][2]); if (nw != null) { w.w = nw; ed.w[i][1] = zOf(m, nw); } if (nh != null) w.h = nh; ed.w[i][2] = w; };
  const startMove = (e, s, i) => {
    if (e.button > 0) return; const r0 = s.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let ghost = null, tgt = null, after = false; const mn = $('#main');
    const move = ev => {
      if (!ghost) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return; ghost = s.cloneNode(true); ghost.classList.add('dghost'); Object.assign(ghost.style, { width: r0.width + 'px', height: Math.min(r0.height, 260) + 'px', left: r0.left + 'px', top: r0.top + 'px' }); document.body.appendChild(ghost); s.classList.add('drag'); }
      ev.preventDefault(); ghost.style.transform = `translate(${ev.clientX - x0}px,${ev.clientY - y0}px)`;
      ghost.style.display = 'none'; const hit = document.elementFromPoint(ev.clientX, ev.clientY); ghost.style.display = '';
      secs.forEach(x => x.classList.remove('dropa', 'dropb')); tgt = null;
      const t = hit && hit.closest('.dw'); if (t && t !== s && g.contains(t)) { const r = t.getBoundingClientRect(); after = r.width > g.clientWidth * 0.9 ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2; t.classList.add(after ? 'dropa' : 'dropb'); tgt = secs.indexOf(t); }
      const mr = mn.getBoundingClientRect(); if (ev.clientY < mr.top + 50) mn.scrollTop -= 14; else if (ev.clientY > mr.bottom - 50) mn.scrollTop += 14;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (ghost) ghost.remove(); s.classList.remove('drag'); secs.forEach(x => x.classList.remove('dropa', 'dropb'));
      if (tgt != null) { const it = ed.w.splice(i, 1)[0]; const to = tgt - (i < tgt ? 1 : 0) + (after ? 1 : 0); ed.w.splice(to, 0, it); redraw(); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const startSize = (e, s, i) => {
    e.preventDefault(); e.stopPropagation(); const gap = parseFloat(getComputedStyle(g).columnGap) || 14; const colW = (g.clientWidth - 11 * gap) / 12; const r0 = s.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    const m = wOf(ed.w[i][0], ed.w[i][2]); const minW = m.kind === 'kpi' ? 2 : 3, minH = m.kind === 'kpi' ? 110 : 220; let nw = null, nh = null; const lab = s.querySelector('.dsl');
    s.classList.add('dwx', 'dwy', 'sizing');
    const move = ev => { ev.preventDefault(); nw = Math.max(minW, Math.min(12, Math.round((r0.width + ev.clientX - x0 + gap) / (colW + gap)))); nh = Math.max(minH, Math.round((r0.height + ev.clientY - y0) / 10) * 10); s.style.setProperty('--w', nw); s.style.setProperty('--h', nh + 'px'); if (lab) lab.textContent = `${nw} of 12 columns · ${nh} px high`; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); s.classList.remove('sizing'); if (nw != null) setSize(i, nw, nh); redraw(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  secs.forEach((s, i) => {
    const m = wOf(ed.w[i][0], ed.w[i][2]);
    s.querySelectorAll('[data-sz]').forEach(x => x.onclick = () => { ed.w[i][1] = x.dataset.sz; const w = Object.assign({}, ed.w[i][2]); delete w.w; w.fix = 1; ed.w[i][2] = w; redraw(); });
    const au = s.querySelector('[data-auto]'); if (au) au.onclick = () => { const cf = ed.w[i][2] && ed.w[i][2].cfg; ed.w[i][2] = cf ? { cfg: cf } : {}; redraw(); };
    const cg = s.querySelector('[data-cfg]'); if (cg) cg.onclick = async () => { const id = ed.w[i][0]; const w = ed.w[i][2] || {}; const nc = await (id[0] === 'k' ? LB.editKpi(w.cfg, pre) : LB.editChart(w.cfg, pre)); if (nc) { ed.w[i][2] = Object.assign({}, w, { cfg: nc }); redraw(); } };
    const dp = s.querySelector('[data-dup]'); if (dp) dp.onclick = () => { const it = ed.w[i]; ed.w.splice(i + 1, 0, [LB.newId(it[0][0] === 'k' ? 'kpi' : 'chart'), it[1], JSON.parse(JSON.stringify(it[2] || {}))]); redraw(); };
    s.querySelectorAll('[data-mv]').forEach(x => x.onclick = () => { const j = i + +x.dataset.mv; if (j < 0 || j >= ed.w.length) return; [ed.w[i], ed.w[j]] = [ed.w[j], ed.w[i]]; redraw(); });
    s.querySelector('[data-hide]').onclick = () => { ed.w.splice(i, 1); redraw(); };
    s.querySelector('.dwbar').onpointerdown = e => { if (e.target.closest('button')) return; startMove(e, s, i); };
    const rz = s.querySelector('.drs'); rz.onpointerdown = e => startSize(e, s, i);
    rz.onkeydown = e => { const w = ed.w[i][2] || {}; const cw = w.w || SZ[ed.w[i][1]]; const chh = w.h || Math.round(s.getBoundingClientRect().height / 10) * 10; const mp = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 20], ArrowUp: [0, -20] }; const d = mp[e.key]; if (!d) return; e.preventDefault();
      setSize(i, Math.max(m.kind === 'kpi' ? 2 : 3, Math.min(12, cw + d[0])), d[1] ? Math.max(m.kind === 'kpi' ? 110 : 220, chh + d[1]) : w.h || null); redraw(); setTimeout(() => { const n = document.querySelectorAll('.rv .rvg .drs')[i]; if (n) n.focus(); }, 0); };
  });
  const scrollLast = () => setTimeout(() => { const n = document.querySelector('.rv .rvg > .dw:last-child'); if (n) n.scrollIntoView({ block: 'nearest' }); }, 30);
  sec.querySelectorAll('[data-add]').forEach(x => x.onclick = () => { const b = BI[x.dataset.add]; ed.w.push([b.id, b.kind === 'kpi' ? 's' : b.wide ? 'f' : 'l', {}]); redraw(); scrollLast(); });
  const lbAdd = async kind => { const c = await (kind === 'kpi' ? LB.editKpi(null, pre) : LB.editChart(null, pre)); if (!c) return; ed.w.push([LB.newId(kind), kind === 'kpi' ? 's' : 'l', { cfg: c }]); redraw(); scrollLast(); };
  if (q('[data-rv=addk]')) { q('[data-rv=addk]').onclick = () => lbAdd('kpi'); q('[data-rv=addg]').onclick = () => lbAdd('chart'); }
  q('[data-rv=cancel]').onclick = () => { P._rEdit = null; redraw(); };
  q('[data-rv=reset]').onclick = async () => { const ok = await U.modal({ title: 'Reset this report’s KPIs and charts?', ok: 'Reset to default', body: '<p class="mlead">Puts this report’s default KPIs and charts back in their default places and sizes. Other reports and the dashboard are not affected. Your saved layout is replaced when you press Save layout.</p>' }); if (ok) { ed.w = def(); redraw(); } };
  q('[data-rv=save]').onclick = async () => {
    /* keep saved built-in widgets that this period does not show (they come back when the data does) */
    const keep = (ed.base || []).filter(([id]) => id.startsWith('b:') && !BI[id] && !ed.w.some(x => x[0] === id));
    store()[key] = { w: ed.w.concat(keep), at: new Date().toISOString() }; P._rEdit = null; await A.saveCfg(); redraw(); U.toast(`Layout saved for ${A.user().name} · this report only`);
  };
  return sec;
};

/* reports without a strip of their own get one built from the library */
const wrap = (name, fn) => { const o = P[name]; if (!o) return; P[name] = function (el, ...args) { const r = o.call(this, el, ...args); try { if (A.M) fn(el, ...args); } catch (e) { console.error(e); if (window.__err) __err.push('views ' + name + ': ' + e.message); } return r; }; };
wrap('ageing', (el, kind) => { if (!el.querySelector('.rv')) IN.mount(el, kind + '-age', { basis: 'as at ' + U.date(A.M.months[A.st.b].to) }); });
wrap('ue', (el, tab) => { if (!tab) IN.mount(el, 'ue', { basis: esc(A.periodLabel()) }); else if (['channels', 'customers', 'products', 'volumes'].includes(tab)) IN.mount(el, 'ue-' + tab, { basis: esc(A.periodLabel()) }); });
wrap('sku', (el, tab) => { if (tab === 'sales' || tab === 'recon') IN.mount(el, 'sku-' + tab, { basis: esc(A.periodLabel()) }); });

/* ---------- notes tray: report pages show figures; explanations move behind one Notes button ----------
   Kept on the page: errors, reconciliation differences and "data not available" messages.
   Moved (not deleted) into the tray: data warnings (counted on the button), reconciliation confirmations,
   descriptions and instructions, and calculation notes. AI Assistant explains a report on request. */
const TRAY = r => ['pl', 'bs', 'cfs', 'mis', 'sales', 'ar', 'ap', 'party'].includes(r[0]) || (r[0] === 'bmis' && r[1] !== 'config') || (r[0] === 'ue' && !['setup', 'adjust'].includes(r[1] || '')) || (r[0] === 'sku' && ['sales', 'recon'].includes(r[1]));
const INLINE = n => n.matches('.bad, .age-need, .keep') || /\bdiffer|does not (match|tie|agree)|mismatch|unbalanced|not reconcil|cannot be reconciled/i.test(n.textContent);
const INSTR = /\b(choose|click|select|hover|drag|use the|see the|enter |upload)\b/i;
let open = {};
RV.tidy = r => {
  const view = document.querySelector('#view > .view'); if (!view || !TRAY(r)) return;
  view.querySelectorAll(':scope > .ntray, .ntb').forEach(x => x.remove());
  const G = { w: [], r: [], a: [], c: [] };
  const p = view.querySelector(':scope > .phx .ph p');
  if (p) { const parts = p.innerHTML.split(' · '); const keep = [], move = []; parts.forEach((x, i) => { const t = x.replace(/<[^>]*>/g, ''); (i < 2 || (t.length <= 60 && !INSTR.test(t)) ? keep : move).push(x); }); if (move.length) { p.innerHTML = keep.join(' · '); const d = document.createElement('p'); d.className = 'ntx'; d.innerHTML = move.join(' · '); G.a.push(d); } }
  const out = n => n.closest('.ntray, .dtools, .modal, .tile, .ich, .lbx, form, table, .insh, .brec, .drill');
  view.querySelectorAll('.notice').forEach(n => { if (out(n) || INLINE(n)) return; (n.classList.contains('warn') ? G.w : n.classList.contains('good') ? G.r : G.a).push(n); });
  view.querySelectorAll('.help').forEach(n => { if (!out(n)) G.a.push(n); });
  view.querySelectorAll('.insf, .tfoot, p.hint').forEach(n => { if (out(n) || !n.textContent.trim() || n.classList.contains('rvempty')) return; G.c.push(n); });
  const n = G.w.length + G.r.length + G.a.length + G.c.length; if (!n) return;
  const key = location.hash;
  const tray = document.createElement('div'); tray.className = 'ntray'; tray.id = 'ntray'; tray.hidden = !open[key];
  const sec = (t, list) => { if (!list.length) return; const d = document.createElement('section'); d.innerHTML = `<h3 class="cap">${t}</h3>`; list.forEach(x => d.appendChild(x)); tray.appendChild(d); };
  sec('Data warnings', G.w); sec('Reconciliation', G.r); sec('About this report', G.a); sec('How the figures are calculated', G.c);
  const ft = document.createElement('div'); ft.className = 'ntf'; ft.innerHTML = `<button class="btn sm" type="button">${I.chat || ''}Ask the AI Assistant to explain this report</button>`; tray.appendChild(ft);
  const title = (view.querySelector('.ph h1') || {}).textContent || 'this report';
  ft.querySelector('button').onclick = () => { try { sessionStorage.setItem(A.prefKey('cb-ai-q'), `Explain the ${title} for ${A.periodLabel()}: what stands out, why it happened, and what we should do about it.`); } catch (e) { } location.hash = '#/ai'; };
  const phx = view.querySelector(':scope > .phx'); if (!phx) return;
  phx.after(tray);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm ntb'; b.setAttribute('aria-controls', 'ntray'); b.setAttribute('aria-expanded', String(!tray.hidden));
  b.title = 'Notes, data warnings and how the figures are calculated';
  b.innerHTML = `${I.info || 'ⓘ'}<span>Notes</span>${G.w.length ? `<span class="ntw" title="${G.w.length} data warning${G.w.length > 1 ? 's' : ''}">⚠ ${G.w.length}</span>` : `<span class="ntc">${n}</span>`}`;
  b.onclick = () => { tray.hidden = !tray.hidden; open[key] = !tray.hidden; b.setAttribute('aria-expanded', String(!tray.hidden)); };
  /* the button sits with the report's other view controls when the report has a KPI strip, else in the title row */
  const cv = view.querySelector('.rv .insh .rvc'); const right = phx.children.length > 1 ? phx.lastElementChild : null;
  if (cv) cv.before(b); else if (right) right.prepend(b); else phx.appendChild(b);
};
{ const pa = P.after; P.after = r => { if (pa) pa(r); try { RV.tidy(r); } catch (e) { console.error(e); if (window.__err) __err.push('tidy: ' + e.message); } }; }
})();
