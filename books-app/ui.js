/* UI kit: Indian formatting, charts, statement tables, universal drill-down panel, Excel export. */
(() => {
'use strict';
const U = window.U = {};
const $ = (s, el = document) => el.querySelector(s); U.$ = $;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
U.esc = esc;

/* ---------- Indian number formats ---------- */
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
U.inr = (v, o = {}) => { if (v == null || !isFinite(v)) return '–'; const r = Math.round(v); if (r === 0 && !o.zero) return o.dash === false ? '₹0' : '–'; const s = '₹' + nf0.format(Math.abs(r)); return r < 0 ? (o.minus ? '−' + s : '(' + s + ')') : s; };
U.inr2 = v => (v < 0 ? '−' : '') + '₹' + nf2.format(Math.abs(v));
U.num = v => nf0.format(Math.round(v));
U.cmp = (v, o = {}) => { if (v == null || !isFinite(v)) return '–'; const a = Math.abs(v), s = v < 0 ? '−' : ''; if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(a >= 1e9 ? 0 : 2)} Cr`; if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(a >= 1e6 ? 1 : 2)} L`; if (a >= 1e3) return `${s}₹${nf0.format(a)}`; return `${s}₹${Math.round(a)}`; };
U.ax = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; if (a >= 1e7) return `${s}${+(a / 1e7).toFixed(1)} Cr`; if (a >= 1e5) return `${s}${+(a / 1e5).toFixed(1)} L`; if (a >= 1e3) return `${s}${+(a / 1e3).toFixed(0)}K`; return s + Math.round(a); };
U.pct = (v, d = 1) => v == null || !isFinite(v) ? '–' : `${v.toFixed(d)}%`;
U.chg = (cur, prev) => prev ? (cur - prev) / Math.abs(prev) * 100 : null;
U.delta = (d, good = 'up') => { if (d == null || !isFinite(d)) return '<span class="na">–</span>'; if (Math.abs(d) < 0.05) return '<span class="na">0.0%</span>'; const ok = good === 'up' ? d >= 0 : d <= 0; return `<span class="${ok ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d) >= 1000 ? 'over 999' : Math.abs(d).toFixed(1)}%</span>`; };
U.date = d => { if (!d) return '–'; const [y, m, dd] = d.split('-'); return `${+dd} ${E.MON[+m - 1]} ${y.slice(2)}`; };

const ICON = U.ICON = {
  dash: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="8" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="3.5" y="14.5" width="7" height="6" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/></svg>',
  agent: '<svg viewBox="0 0 24 24"><rect x="4.5" y="8" width="15" height="11" rx="3"/><path d="M12 8V4.5M2.5 12v3.5M21.5 12v3.5M9 12.5v1.5M15 12.5v1.5"/></svg>',
  cos: '<svg viewBox="0 0 24 24"><path d="M4 20.5V5.5L13 3.5v17M13 9l7 2v9.5M2.5 20.5h19M7.5 8.5h2M7.5 12h2M7.5 15.5h2M16 14h1.5M16 17h1.5"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M9 11h6M9 14.5h6M9 18h4"/></svg>',
  mis: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  ar: '<svg viewBox="0 0 24 24"><path d="M4 12h13m0 0-4-4m4 4-4 4M20 5v14"/></svg>',
  ap: '<svg viewBox="0 0 24 24"><path d="M20 12H7m0 0 4-4m-4 4 4 4M4 5v14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
  adj: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/></svg>',
  rep: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14.2c1.8.8 3 2.7 3 5.8"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H9l-5 4z"/></svg>',
  comp: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6z"/><path d="m9 12 2 2 4-4"/></svg>', gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 20V9m0 0-4 4m4-4 4 4M5 4h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  sync: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 13a8 8 0 0 0 14.3 4.9L20 16M4 4v4h4M20 20v-4h-4"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
};
U.C = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', '#C2417A', '#5E8C31', '#2A8FBD', '#B07A2E', '#6E6A9E', '#8C5A3C', 'var(--t3)'];

/* ---------- chart (bars, stacked bars, lines; one y-axis) ---------- */
const nice = (lo, hi, n = 4) => { if (lo === hi) hi = lo + 1; const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag; const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag; const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step; const t = []; for (let v = a; v <= b + step / 2; v += step) t.push(Math.abs(v) < step / 1e6 ? 0 : v); return t; };
U.chart = (el, cfg) => {
  const { cats, series, stacked } = cfg; const H = cfg.h || 240; const fmt = cfg.fmt || U.ax, tfmt = cfg.tfmt || U.cmp;
  el.classList.add('chart'); el._cx = { kind: 'chart', cats, series: series.map(x => ({ name: x.name, type: x.type, values: x.values.slice(), color: typeof x.color === 'string' ? x.color : null })), stacked: !!stacked, pct: cfg.fmt && /%/.test(cfg.fmt(1)) };
  el.innerHTML = `<svg role="img" aria-label="${esc(cfg.label || 'Chart')}"></svg><div class="tip" aria-hidden="true"></div>`;
  const svg = el.firstChild, tip = el.lastChild;
  const draw = () => {
    const W = el.clientWidth || 600; if (W < 40) return;
    const padL = 56, padR = 10, padT = 10, padB = 26, pw = W - padL - padR, ph = H - padT - padB;
    const bars = series.filter(s => s.type === 'bar'), lines = series.filter(s => s.type !== 'bar');
    let lo = 0, hi = 0;
    cats.forEach((_, i) => {
      if (stacked) { let p = 0, n = 0; bars.forEach(s => { const v = s.values[i] || 0; if (v >= 0) p += v; else n += v; }); hi = Math.max(hi, p); lo = Math.min(lo, n); }
      else bars.forEach(s => { const v = s.values[i] || 0; hi = Math.max(hi, v); lo = Math.min(lo, v); });
      lines.forEach(s => { const v = s.values[i]; if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    });
    const ticks = nice(lo, hi); const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const Y = v => padT + ph - (v - y0) / (y1 - y0) * ph;
    const band = pw / cats.length, X = i => padL + band * (i + .5);
    let s = '<g class="grid">';
    ticks.forEach(t => { s += `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}"${t === 0 ? ' style="stroke:var(--line2);stroke-dasharray:none"' : ''}/><text x="${padL - 8}" y="${Y(t) + 3.5}" text-anchor="end">${esc(fmt(t))}</text>`; });
    s += '</g>';
    const every = Math.max(1, Math.ceil(cats.length / Math.max(2, Math.floor(pw / 58))));
    cats.forEach((c, i) => { if (i % every === 0) s += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(c)}</text>`; });
    const nb = stacked ? 1 : bars.length; const bw = Math.max(3, Math.min(cfg.bw || 28, band * .7 / Math.max(1, nb) - 2));
    const rr = (x, y, w, h, up) => { const r = Math.min(4, w / 2, Math.abs(h)); if (h <= 0) return ''; return up ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z` : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`; };
    cats.forEach((_, i) => {
      if (stacked) {
        let p = 0, n = 0; const x = X(i) - bw / 2;
        bars.forEach((b, k) => { const v = b.values[i] || 0; if (!v) return; const top = bars.slice(k + 1).every(o => !(o.values[i] > 0));
          if (v > 0) { const ya = Y(p + v), yb = Y(p); s += top ? `<path d="${rr(x, ya, bw, Math.max(0, yb - ya - (p ? 2 : 0)), 1)}" style="fill:${b.color}"/>` : `<rect x="${x}" y="${ya}" width="${bw}" height="${Math.max(0, yb - ya - 2)}" style="fill:${b.color}"/>`; p += v; }
          else { const ya = Y(n), yb = Y(n + v); s += `<path d="${rr(x, ya, bw, yb - ya, 0)}" style="fill:${b.color}"/>`; n += v; } });
      } else {
        bars.forEach((b, k) => { const v = b.values[i] || 0; const x = X(i) - (nb * (bw + 2)) / 2 + k * (bw + 2) + 1; const col = typeof b.color === 'function' ? b.color(v, i) : b.color;
          if (v >= 0) s += `<path d="${rr(x, Y(v), bw, Y(0) - Y(v), 1)}" style="fill:${col}"/>`; else s += `<path d="${rr(x, Y(0), bw, Y(v) - Y(0), 0)}" style="fill:${col}"/>`; });
      }
    });
    lines.forEach(l => {
      const pts = cats.map((_, i) => l.values[i] == null ? null : [X(i), Y(l.values[i])]);
      const d = pts.reduce((a, p, i) => p ? a + (a && pts[i - 1] ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1) : a, '');
      s += `<path d="${d}" style="fill:none;stroke:${l.color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round${l.dash ? ';stroke-dasharray:5 4' : ''}"/>`;
      if (cats.length <= 24) pts.forEach(p => { if (p) s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" style="fill:var(--surface);stroke:${l.color};stroke-width:2"/>`; });
    });
    s += `<line class="xh" x1="0" x2="0" y1="${padT}" y2="${padT + ph}" style="stroke:var(--t4);stroke-width:1;opacity:0"/>`;
    cats.forEach((_, i) => { s += `<rect class="hit" data-i="${i}" x="${padL + band * i}" y="${padT}" width="${band}" height="${ph}" style="fill:transparent;cursor:${cfg.onClick ? 'pointer' : 'default'}"/>`; });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = s;
    const xh = svg.querySelector('.xh');
    svg.querySelectorAll('.hit').forEach(r => {
      const i = +r.dataset.i;
      r.addEventListener('mouseenter', () => {
        xh.setAttribute('x1', X(i)); xh.setAttribute('x2', X(i)); xh.style.opacity = 1;
        tip.innerHTML = `<b>${esc(cfg.tipCats ? cfg.tipCats[i] : cats[i])}</b>` + series.map(se => se.values[i] == null || (stacked && se.type === 'bar' && !se.values[i]) ? '' : `<div><span><i class="key${se.type === 'bar' ? '' : ' ln'}" style="background:${typeof se.color === 'function' ? se.color(se.values[i], i) : se.color}"></i>${esc(se.name)}</span><span>${esc((se.tfmt || tfmt)(se.values[i]))}</span></div>`).join('') + (cfg.tipExtra ? cfg.tipExtra(i) : '') + (cfg.onClick ? `<div class="tiph">${esc(cfg.clickHint || 'Click for details')}</div>` : '');
        tip.style.opacity = 1; const tw = tip.offsetWidth; let left = X(i) + 14; if (left + tw > W) left = X(i) - tw - 14; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = padT + 'px';
      });
      r.addEventListener('mouseleave', () => { xh.style.opacity = 0; tip.style.opacity = 0; });
      if (cfg.onClick) r.addEventListener('click', () => cfg.onClick(i));
    });
  };
  draw();
  if (el._ro) el._ro.disconnect();
  el._ro = new ResizeObserver(() => draw()); el._ro.observe(el);
};
/* waterfall: steps [{l, v, kind:'total'|'step'}] */
U.waterfall = (el, steps, opts = {}) => {
  const H = opts.h || 240; el.classList.add('chart'); el._cx = { kind: 'waterfall', cats: steps.map(x => x.l), series: [{ name: 'Amount', type: 'bar', values: steps.map(x => x.v) }] };
  el.innerHTML = `<svg role="img" aria-label="${esc(opts.label || 'Bridge')}"></svg><div class="tip" aria-hidden="true"></div>`;
  const svg = el.firstChild, tip = el.lastChild;
  const draw = () => {
    const W = el.clientWidth || 600; if (W < 40) return;
    const lab0 = x => x.l.length > 16 ? x.l.slice(0, 15) + '…' : x.l; const crowd = (W - 66) / steps.length < Math.max(...steps.map(x => lab0(x).length)) * 6.3 + 6; /* crowded: stagger labels, values on totals only */
    const padL = 56, padR = 10, padT = 18, padB = crowd ? 44 : 30, pw = W - padL - padR, ph = H - padT - padB;
    let run = 0; const bars = steps.map(s => { if (s.kind === 'total') { const b = { a: 0, b: s.v, s }; run = s.v; return b; } const b = { a: run, b: run + s.v, s }; run += s.v; return b; });
    const lo = Math.min(0, ...bars.map(b => Math.min(b.a, b.b))), hi = Math.max(...bars.map(b => Math.max(b.a, b.b)));
    const ticks = nice(lo, hi), y0 = ticks[0], y1 = ticks[ticks.length - 1]; const Y = v => padT + ph - (v - y0) / (y1 - y0) * ph;
    const band = pw / bars.length, bw = Math.min(64, band * .62);
    let s = '<g class="grid">' + ticks.map(t => `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${padL - 8}" y="${Y(t) + 3.5}" text-anchor="end">${esc(U.ax(t))}</text>`).join('') + '</g>';
    bars.forEach((b, i) => { const x = padL + band * i + (band - bw) / 2, top = Y(Math.max(b.a, b.b)), h = Math.max(1.5, Math.abs(Y(b.a) - Y(b.b)));
      const col = b.s.kind === 'total' ? 'var(--c1)' : b.s.v < 0 ? 'var(--bad)' : 'var(--good)';
      s += `<rect x="${x}" y="${top}" width="${bw}" height="${h}" rx="3" style="fill:${col}"/>`;
      if (i < bars.length - 1) s += `<line x1="${x + bw}" x2="${x + band}" y1="${Y(b.b)}" y2="${Y(b.b)}" style="stroke:var(--t4);stroke-dasharray:2 2"/>`;
      if (!crowd || b.s.kind === 'total') s += `<text x="${x + bw / 2}" y="${top - 5}" text-anchor="middle" style="fill:var(--t2);font-weight:500">${esc(U.ax(b.s.v))}</text>`;
      s += `<text x="${x + bw / 2}" y="${crowd && i % 2 ? H - 8 : crowd ? H - 24 : H - 10}" text-anchor="middle">${esc(lab0(b.s))}</text>`;
      s += `<rect class="hit" data-i="${i}" x="${padL + band * i}" y="${padT}" width="${band}" height="${ph}" style="fill:transparent;cursor:${opts.onClick ? 'pointer' : 'default'}"/>`; });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = s;
    svg.querySelectorAll('.hit').forEach(r => { const i = +r.dataset.i, b = bars[i];
      r.onmouseenter = () => { tip.innerHTML = `<b>${esc(b.s.l)}</b><div><span>Amount</span><span>${esc(U.inr(b.s.v, { minus: true, zero: true }))}</span></div>${b.s.note ? `<div class="tiph">${esc(b.s.note)}</div>` : ''}${opts.onClick && b.s.kind !== 'total' ? '<div class="tiph">Click for the vouchers</div>' : ''}`; tip.style.opacity = 1; const tw = tip.offsetWidth; let left = padL + band * (i + 1); if (left + tw > W) left = padL + band * i - tw; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = padT + 'px'; };
      r.onmouseleave = () => tip.style.opacity = 0; if (opts.onClick) r.onclick = () => opts.onClick(b.s, i); });
  };
  draw(); if (el._ro) el._ro.disconnect(); el._ro = new ResizeObserver(draw); el._ro.observe(el);
};
U.legend = items => `<div class="legend">${items.map(([n, c, line]) => `<span><i class="key${line ? ' ln' : ''}" style="background:${c}"></i>${esc(n)}</span>`).join('')}</div>`;
U.hbars = (rows, o = {}) => { const max = Math.max(1, ...rows.map(r => Math.abs(r.v))); return `<div class="blist">${rows.map((r, i) => `<button class="bl" data-i="${i}"${isFinite(r.v) ? ` data-v="${r.v}"` : ''}><span class="bln">${esc(r.l)}</span><span class="blv">${esc(o.fmt ? o.fmt(r.v) : U.cmp(r.v))}${r.sub ? ` <small class="mut">${esc(r.sub)}</small>` : ''}</span><span class="blt"><i style="width:${Math.max(1.5, Math.abs(r.v) / max * 100)}%;background:${r.c || 'var(--c1)'}"></i></span></button>`).join('')}</div>`; };

U.tile = (label, value, sub, o = {}) => `<${o.go ? 'a href="' + o.go + '"' : 'div'} class="tile${o.go ? ' click' : ''}"${o.v != null && isFinite(o.v) ? ` data-v="${o.v}" data-f="${o.f || 'inr'}"` : ''}><span class="tl">${esc(label)}</span><span class="tv${o.tone ? ' ' + o.tone : ''}">${value}</span><span class="ts">${sub || ''}</span></${o.go ? 'a' : 'div'}>`;
U.toast = msg => { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 2800); };
U.seg = (id, opts, cur) => `<div class="seg" id="${id}" role="group">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
U.bindSeg = (el, id, fn) => { const s = $('#' + id, el); if (s) s.querySelectorAll('button').forEach(b => b.onclick = () => fn(b.dataset.v)); };

/* ---------- Excel export ---------- */
U.excel = (sheets, name) => X.aoaBook(sheets, name); /* formatted workbook, saved through claude.ai downloads: export.js */

/* ---------- statement table with expandable rows ----------
   rows: [{id, l, vals:[], kids:[rows], cls:'tot'|'pct'|'strong'|'soft', fmt, drill:(colIdx)=>void, note}] */
U.stmt = (el, { cols, rows, open = new Set(), sub, onToggle }) => {
  const f = (r, v) => r.fmt ? r.fmt(v) : (r.cls === 'pct' ? U.pct(v) : U.inr(v));
  const line = (r, d) => {
    const has = r.kids && r.kids.length; const on = open.has(r.id);
    let h = `<tr class="d${d} ${r.cls || ''}" data-id="${esc(r.id)}"><td class="li">${has ? `<button class="tg${on ? ' on' : ''}" data-t="${esc(r.id)}" aria-label="${on ? 'Collapse' : 'Expand'} ${esc(r.l)}" aria-expanded="${on}">${ICON.chev}</button>` : '<span class="tgs"></span>'}<span class="lt">${esc(r.l)}</span>${r.tag ? `<em>${esc(r.tag)}</em>` : ''}</td>`;
    r.vals.forEach((v, c) => { const neg = v < -0.5 && r.cls !== 'pct' && !r.posneg; const dr = r.drill && v != null && Math.abs(v) >= 0.5 && !(cols[c] && cols[c].nodrill);
      h += `<td class="${neg ? 'neg' : ''}${cols[c] && cols[c].cls ? ' ' + cols[c].cls : ''}">${dr ? `<span class="amt" role="button" tabindex="0" data-r="${esc(r.id)}" data-c="${c}">${f(r, v)}</span>` : (cols[c] && cols[c].fmtRow ? cols[c].fmtRow(r, v) : f(r, v))}</td>`; });
    h += '</tr>';
    if (has && on) r.kids.forEach(k => h += line(k, d + 1));
    return h;
  };
  const idx = {}; const walk = rs => rs.forEach(r => { idx[r.id] = r; if (r.kids) walk(r.kids); }); walk(rows);
  el.innerHTML = `<div class="tscroll"><table class="st"><thead><tr><th class="li">${esc(sub || 'Particulars')}</th>${cols.map(c => `<th class="${c.cls || ''}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => line(r, 0)).join('')}</tbody></table></div>`;
  el.querySelectorAll('.tg').forEach(b => b.onclick = () => { const id = b.dataset.t; open.has(id) ? open.delete(id) : open.add(id); onToggle ? onToggle(open) : null; U.stmt(el, { cols, rows, open, sub, onToggle }); });
  el.querySelectorAll('.amt').forEach(a => { const go = () => idx[a.dataset.r].drill(+a.dataset.c); a.onclick = go; a.onkeydown = e => { if (e.key === 'Enter') go(); }; });
};
U.stmtAoa = (cols, rows) => { const out = [['Particulars', ...cols.map(c => c.l)]]; out.meta = [{ cls: 'head' }]; const walk = (rs, d) => rs.forEach(r => { out.meta.push({ cls: r.cls || '', lvl: d }); out.push([r.l, ...(r.vals || []).map(v => v == null ? '' : /pct|xr/.test(r.cls || '') ? +(+v).toFixed(2) : Math.round(v))]); if (r.kids) walk(r.kids, d + 1); }); walk(rows, 0); return out; };

/* ---------- universal drill-down panel ----------
   A level: { title, sub, kind:'list'|'voucher'|'html', ... }. Levels stack; breadcrumbs go back. */
const DR = U.DR = { stack: [] };
U.drill = (lvl, reset = true) => { if (reset) DR.stack = []; DR.stack.push(Object.assign({ q: '', page: 0 }, lvl)); open(); render(); };
const open = () => { $('#drill').classList.add('open'); $('#dim').classList.add('open'); $('#drill').setAttribute('aria-hidden', 'false'); };
U.closeDrill = () => { $('#drill').classList.remove('open'); $('#dim').classList.remove('open'); $('#drill').setAttribute('aria-hidden', 'true'); DR.stack = []; };
const render = () => {
  const lvl = DR.stack[DR.stack.length - 1]; const el = $('#drill'); const M = A.M;
  const crumbs = DR.stack.map((s, i) => i === DR.stack.length - 1 ? `<span class="cur">${esc(s.crumb || s.title)}</span>` : `<button data-i="${i}">${esc(s.crumb || s.title)}</button><span class="sep">›</span>`).join('');
  let body = '', stats = '';
  if (lvl.kind === 'list') {
    /* lvl.rows: [{key, l, sub, dr, cr, n, go:()=>level}] grouped list OR lvl.posts: posting indices */
    if (lvl.posts) {
      const q = lvl.q.toLowerCase();
      let ps = lvl.posts.map(p => { const v = M.V[M.P.v[p]]; return { p, v, led: M.L[M.P.l[p]].n, a: M.P.a[p], party: lvl.party ? lvl.party(v) : (v.party || '') }; });
      ps.sort((x, y) => x.v.d < y.v.d ? -1 : x.v.d > y.v.d ? 1 : x.p - y.p);
      if (q) ps = ps.filter(x => (x.led + ' ' + x.v.t + ' ' + x.v.n + ' ' + x.party).toLowerCase().includes(q));
      const dr = ps.reduce((s, x) => s + Math.max(0, x.a), 0), cr = ps.reduce((s, x) => s + Math.max(0, -x.a), 0);
      stats = `<div class="dstats"><div><span>Entries</span><b>${U.num(ps.length)}</b></div><div><span>Debit</span><b>${U.cmp(dr)}</b></div><div><span>Credit</span><b>${U.cmp(cr)}</b></div><div><span>Net (Dr − Cr)</span><b class="${dr - cr < 0 ? 'neg' : ''}">${U.cmp(dr - cr)}</b></div></div>`;
      const PG = 200, shown = ps.slice(0, (lvl.page + 1) * PG);
      let run = lvl.running != null ? lvl.running : null;
      body = `${lvl.note ? `<div class="dnote">${lvl.note}</div>` : ''}<div class="dtools"><input type="search" placeholder="Search ledger, voucher no., type or party" value="${esc(lvl.q)}" aria-label="Search entries"><button class="btn sm" data-x="1">${ICON.dl}Excel</button></div>
      <table class="dt lines"><thead><tr><th>Date</th><th class="l">Voucher</th><th class="l">Ledger</th>${lvl.party !== false ? '<th class="l">Party</th>' : ''}<th>Debit</th><th>Credit</th>${run != null ? '<th>Balance</th>' : ''}</tr></thead><tbody>
      ${run != null ? `<tr><td>${U.date(lvl.runFrom)}</td><td class="l" colspan="${lvl.party !== false ? 3 : 2}"><i class="mut">Opening balance</i></td><td></td><td></td><td>${U.inr(Math.abs(run))} ${run >= 0 ? 'Dr' : 'Cr'}</td></tr>` : ''}
      ${shown.map(x => { if (run != null) run += x.a; return `<tr class="go" data-v="${x.v.i}"><td>${U.date(x.v.d)}</td><td class="l tx"><button class="vlink" data-v="${x.v.i}">${esc(x.v.t)}${x.v.n ? ' · ' + esc(x.v.n) : ''}</button></td><td class="l tx" title="${esc(x.led)}">${esc(x.led)}</td>${lvl.party !== false ? `<td class="l tx" title="${esc(x.party)}">${esc(x.party)}</td>` : ''}<td>${x.a > 0 ? U.inr(x.a) : ''}</td><td>${x.a < 0 ? U.inr(-x.a) : ''}</td>${run != null ? `<td>${U.inr(Math.abs(run))} ${run >= 0 ? 'Dr' : 'Cr'}</td>` : ''}</tr>`; }).join('') || `<tr><td class="empty" colspan="7">No entries in this period</td></tr>`}
      </tbody></table>${ps.length > shown.length ? `<div class="more">Showing ${shown.length} of ${ps.length} <button class="btn sm" data-more="1">Show more</button></div>` : ''}<p class="dfoot">Click a voucher to see every ledger line and its Tally reference.</p>`;
      lvl._aoa = () => [['Date', 'Voucher type', 'Voucher no.', 'Ledger', 'Party', 'Debit', 'Credit'], ...ps.map(x => [x.v.d, x.v.t, x.v.n, x.led, x.party, x.a > 0 ? x.a : '', x.a < 0 ? -x.a : ''])];
    } else {
      const q = lvl.q.toLowerCase(); let rows = lvl.rows; if (q) rows = rows.filter(r => r.l.toLowerCase().includes(q));
      const tot = rows.reduce((s, r) => s + r.v, 0);
      stats = `<div class="dstats"><div><span>${esc(lvl.word || 'Lines')}</span><b>${U.num(rows.length)}</b></div><div><span>Total</span><b class="${tot < 0 ? 'neg' : ''}">${U.cmp(tot)}</b></div><div><span>Largest</span><b>${rows.length ? U.cmp(Math.max(...rows.map(r => r.v))) : '–'}</b></div><div><span>Entries</span><b>${U.num(rows.reduce((s, r) => s + (r.n || 0), 0))}</b></div></div>`;
      const max = Math.max(1, ...rows.map(r => Math.abs(r.v)));
      body = `${lvl.note ? `<div class="dnote">${lvl.note}</div>` : ''}<div class="dtools"><input type="search" placeholder="Search" value="${esc(lvl.q)}" aria-label="Search"><button class="btn sm" data-x="1">${ICON.dl}Excel</button></div>
      <table class="dt"><thead><tr><th class="l">${esc(lvl.col || 'Name')}</th>${lvl.extra ? lvl.extra.map(e => `<th>${esc(e.l)}</th>`).join('') : ''}<th>Entries</th><th>Amount</th><th class="shr">Share</th><th></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="go" data-g="${i}"><td class="nm">${esc(r.l)}${r.sub ? `<small class="mut">${esc(r.sub)}</small>` : ''}</td>${lvl.extra ? lvl.extra.map(e => `<td>${e.f(r)}</td>`).join('') : ''}<td>${r.n != null ? U.num(r.n) : ''}</td><td class="${r.v < 0 ? 'neg' : ''}">${U.inr(r.v)}</td><td class="shr"><span class="sb"><i style="width:${Math.abs(r.v) / max * 100}%"></i></span>${tot ? (r.v / tot * 100).toFixed(1) + '%' : ''}</td><td class="ch">${ICON.chev}</td></tr>`).join('') || '<tr><td class="empty" colspan="6">Nothing in this period</td></tr>'}
      </tbody><tfoot><tr><td>Total</td>${lvl.extra ? lvl.extra.map(() => '<td></td>').join('') : ''}<td></td><td>${U.inr(tot)}</td><td></td><td></td></tr></tfoot></table>`;
      lvl._rows = rows; lvl._aoa = () => [[lvl.col || 'Name', 'Entries', 'Amount'], ...rows.map(r => [r.l, r.n || '', Math.round(r.v)])];
    }
  } else if (lvl.kind === 'voucher') {
    const v = M.V[lvl.v]; const dr = v.l.filter(x => x[1] > 0).reduce((s, x) => s + x[1], 0), cr = -v.l.filter(x => x[1] < 0).reduce((s, x) => s + x[1], 0);
    stats = `<div class="dstats"><div><span>Date</span><b>${U.date(v.d)}</b></div><div><span>Type</span><b style="font-size:14px">${esc(v.t)}</b></div><div><span>Debit</span><b>${U.cmp(dr)}</b></div><div><span>Credit</span><b>${U.cmp(cr)}</b></div></div>`;
    const ad = v.adj ? ((A.cfg().adj || []).find(x => x.id === v.adj) || {}) : null;
    body = (ad ? `<div class="dnote warn"><b>Manual adjustment, not a Tally voucher.</b> Entered in this tool; the Tally data is unchanged.</div><dl class="kv"><dt>Adjustment</dt><dd>${esc(v.n)} · ${esc(M.months[v.m].long)}</dd><dt>Reason</dt><dd>${esc(ad.note || '–')}</dd><dt>Entered by</dt><dd>${esc(ad.by || '–')} · ${ad.at ? new Date(ad.at).toLocaleString('en-IN') : ''}</dd>${ad.updAt ? `<dt>Last revised</dt><dd>${esc(ad.updBy || '')} · ${new Date(ad.updAt).toLocaleString('en-IN')}</dd>` : ''}<dt>Entry</dt><dd><a class="vlink" href="#/adjust/entries/${encodeURIComponent(v.adj)}">Open this adjustment</a></dd></dl>` : `<dl class="kv"><dt>Tally voucher</dt><dd>${esc(v.t)} · No. ${esc(v.n || '(no number)')} · ${U.date(v.d)}</dd><dt>Voucher class</dt><dd>${esc(E.BT[v.bt])}</dd><dt>Party</dt><dd>${esc(v.party || '–')}</dd>${v.nar ? `<dt>Narration</dt><dd>${esc(v.nar)}</dd>` : ''}${M.ds.live ? '<dt>Source</dt><dd>TallyPrime, read live</dd></dl>' : `<dt>Day Book entry</dt><dd>${esc(v.f != null && M.ds.files[v.f] ? M.ds.files[v.f].name : M.ds.source)}${v.f != null && M.ds.files[v.f] && M.ds.files[v.f].sheet ? ' · sheet ' + esc(M.ds.files[v.f].sheet) : ''} · row ${v.r}</dd></dl>`}`) + `
    ${Math.abs(dr - cr) > 0.05 ? `<div class="dnote warn">Debits and credits differ by ${U.inr2(dr - cr)} in the export of this voucher. Check it in Tally.</div>` : ''}
    <table class="dt"><thead><tr><th class="l">Ledger</th><th class="l">Statement head</th><th>Debit</th><th>Credit</th><th></th></tr></thead><tbody>
    ${v.l.map(([n, a]) => { const l = M.L[M.LI[n]]; return `<tr class="go" data-l="${l.i}"><td class="nm">${esc(n)}<small class="mut">${esc(l.path.slice(0, 2).join(' › '))}</small></td><td class="l nr">${esc(E.HEADS[l.head].l)}</td><td>${a > 0 ? U.inr2(a) : ''}</td><td>${a < 0 ? U.inr2(-a) : ''}</td><td class="ch">${ICON.chev}</td></tr>`; }).join('')}
    </tbody><tfoot><tr><td>Total</td><td></td><td>${U.inr2(dr)}</td><td>${U.inr2(cr)}</td><td></td></tr></tfoot></table><p class="dfoot">Click a ledger to open its ledger statement for the selected period.</p>${v.it && v.it.length ? `<h3 class="cap" style="margin-top:18px">Item lines (stock items)</h3><table class="dt"><thead><tr><th class="l">Stock item</th><th class="l">SKU</th><th>Quantity</th><th>Value</th></tr></thead><tbody>${v.it.map(([it, q, a]) => { const r = window.SK ? SK.resolve(M, it) : null; return `<tr><td class="l tx">${esc(it)}</td><td class="l">${r ? esc(r.c) : '<span class="neg">not mapped</span>'}</td><td>${U.num(q)}</td><td>${U.inr2(+a || 0)}</td></tr>`; }).join('')}</tbody></table>` : ''}`;
    lvl._aoa = () => [['Ledger', 'Debit', 'Credit'], ...v.l.map(([n, a]) => [n, a > 0 ? a : '', a < 0 ? -a : ''])];
  } else if (lvl.kind === 'html') { body = lvl.html(); stats = lvl.stats || ''; }
  el.innerHTML = `<div class="dh"><div class="crumbs">${DR.stack.length > 1 ? `<button class="ib sm" data-back="1" aria-label="Back" style="width:26px;height:26px">${ICON.back}</button>` : ''}${crumbs}</div><div class="dtt"><h3>${esc(lvl.title)}</h3><button class="ib x" aria-label="Close">${ICON.x}</button></div>${lvl.sub ? `<div class="hint">${esc(lvl.sub)}</div>` : ''}${stats}</div><div class="db">${body}</div>`;
  el.querySelector('.x').onclick = U.closeDrill;
  const bk = el.querySelector('[data-back]'); if (bk) bk.onclick = () => { DR.stack.pop(); render(); };
  el.querySelectorAll('.crumbs button[data-i]').forEach(b => b.onclick = () => { DR.stack.length = +b.dataset.i + 1; render(); });
  const inp = el.querySelector('.dtools input'); if (inp) { inp.oninput = () => { lvl.q = inp.value; lvl.page = 0; const pos = inp.selectionStart; render(); const i2 = $('#drill .dtools input'); i2.focus(); i2.setSelectionRange(pos, pos); }; }
  const xb = el.querySelector('[data-x]'); if (xb) xb.onclick = () => U.excel([{ name: lvl.title.slice(0, 28), aoa: lvl._aoa() }], lvl.title);
  const mb = el.querySelector('[data-more]'); if (mb) mb.onclick = () => { lvl.page++; render(); };
  el.querySelectorAll('tr[data-v]').forEach(t => t.onclick = () => U.drill({ kind: 'voucher', v: +t.dataset.v, title: voucherTitle(+t.dataset.v), crumb: voucherTitle(+t.dataset.v) }, false));
  el.querySelectorAll('tr[data-l]').forEach(t => t.onclick = () => U.drill(A.ledgerLevel(+t.dataset.l), false));
  el.querySelectorAll('tr[data-g]').forEach(t => t.onclick = () => { const r = lvl._rows[+t.dataset.g]; if (r.go) U.drill(r.go(), false); });
  if (lvl.bind) lvl.bind(el);
};
U.drillRender = render;
const voucherTitle = i => { const v = A.M.V[i]; return `${v.t}${v.n ? ' ' + v.n : ''}`; };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#drill') && $('#drill').classList.contains('open')) U.closeDrill(); });
})();
