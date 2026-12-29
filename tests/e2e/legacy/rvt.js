window.__rvt = (async () => {
  const L = []; const ok = (c, m) => L.push((c ? 'PASS ' : 'FAIL ') + m);
  const W8 = ms => new Promise(r => setTimeout(r, ms)); const $ = s => document.querySelector(s); const $$ = s => [...document.querySelectorAll(s)];
  const ids = () => $$('.rv .rvg > .dw').map(d => d.dataset.id);
  const sub = async () => { $('#modal form').requestSubmit(); await W8(150); };
  const ptr = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1, isPrimary: true }));
  const winP = (type, x, y) => window.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1 }));
  try { localStorage.setItem('cb-ins', '{}'); } catch (e) { }
  const dash0 = JSON.stringify(A.cfg().dash || null);
  location.hash = '#/pl'; await W8(500);
  const d0 = ids(); ok(d0.length >= 8, 'P&L default layout: ' + d0.length + ' widgets');
  ok(!!$('.rv [data-rv=edit]'), 'Customise view button present');
  $('.rv [data-rv=edit]').click(); await W8(300);
  ok(!!$('.rv.dedit') && !!$('.rv .dtools'), 'edit mode opens with toolbar');
  ok($$('.rv .dwbar').length === d0.length && $$('.rv .drs').length === d0.length, 'every widget has a title bar and a resize handle');
  $('.rv .rvg > .dw [data-hide]').click(); await W8(250);
  ok(ids().length === d0.length - 1 && ids()[0] === d0[1], 'remove deletes the widget');
  ok(!!$('.rv [data-add="' + d0[0] + '"]'), 'removed built-in widget offered under Add');
  $('.rv [data-add="' + d0[0] + '"]').click(); await W8(250);
  ok(ids()[ids().length - 1] === d0[0], 'add built-in widget back (at the end)');
  const a0 = ids(); $('.rv .rvg > .dw [data-mv="1"]').click(); await W8(250);
  ok(ids()[0] === a0[1] && ids()[1] === a0[0], 'move later (→) swaps order');
  $('.rv .rvg > .dw [data-sz="l"]').click(); await W8(250);
  ok($('.rv .rvg > .dw').classList.contains('z-l'), 'size button L applies');
  { const s = $('.rv .rvg > .dw:nth-child(2)'); const h = s.querySelector('.drs'); const r = h.getBoundingClientRect(); const x = r.left + 5, y = r.top + 5;
    ptr(h, 'pointerdown', x, y); winP('pointermove', x + 300, y + 120); winP('pointerup', x + 300, y + 120); await W8(300);
    const e = P._rEdit.w[1][2]; ok(e.w > 3 && e.h > 100, 'drag corner resizes width and height (w=' + e.w + ', h=' + e.h + ')');
    ok($('.rv .rvg > .dw:nth-child(2)').classList.contains('dwy'), 'resized widget keeps its height'); }
  { const h = $('.rv .rvg > .dw:nth-child(3) .drs'); const w0 = P._rEdit.w[2][2].w || 3; h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await W8(250); ok((P._rEdit.w[2][2].w || 0) === w0 + 1, 'arrow key widens'); }
  { const b4 = ids(); const s0 = $('.rv .rvg > .dw:nth-child(1) .dwbar'); $('.rv .rvg').scrollIntoView(); await W8(100); const t = $('.rv .rvg > .dw:nth-child(3)'); const r0 = s0.getBoundingClientRect(), rt = t.getBoundingClientRect();
    ptr(s0, 'pointerdown', r0.left + 40, r0.top + 8); winP('pointermove', r0.left + 60, r0.top + 20); winP('pointermove', rt.right - 10, rt.top + rt.height / 2); winP('pointerup', rt.right - 10, rt.top + rt.height / 2); await W8(300);
    const af = ids(); ok(af[0] !== b4[0] && af.indexOf(b4[0]) > 0, 'drag by title bar moves the widget (to position ' + af.indexOf(b4[0]) + ')'); }
  $('.rv [data-rv=addk]').click(); await W8(250);
  ok(!!$('#modal .lbpick'), 'Add KPI opens the library');
  ok(/suggested for this report/.test($('#modal .lblist .cap').textContent), 'report-suggested category listed first');
  $('#modal input[name=lbm][value=dso]').checked = true; $('#modal input[name=lbm][value=dso]').dispatchEvent(new Event('change')); await sub();
  const nk = ids().filter(i => i.startsWith('k:') && !d0.includes(i)); ok(nk.length === 1, 'new KPI added');
  ok(/Debtor days/i.test($('.rv .rvg > .dw:last-child').textContent), 'new KPI renders its value');
  $('.rv [data-rv=addg]').click(); await W8(300); await sub(); await W8(200);
  const last = $('.rv .rvg > .dw:last-child'); ok(last.dataset.id.startsWith('g:') && !!last.querySelector('svg'), 'new chart added and drawn');
  last.querySelector('[data-cfg]').click(); await W8(300); $('#modal #lb_t').value = 'My revenue chart'; await sub(); await W8(200);
  ok(/My revenue chart/.test($('.rv .rvg > .dw:last-child').textContent), 'chart settings saved (title)');
  const n1 = ids().length; $('.rv .rvg > .dw:last-child [data-dup]').click(); await W8(250); ok(ids().length === n1 + 1, 'duplicate adds a copy');
  const want = ids(); $('.rv [data-rv=save]').click(); await W8(500);
  ok(!$('.rv.dedit'), 'save leaves edit mode');
  ok(JSON.stringify(ids()) === JSON.stringify(want), 'saved layout renders in the same order');
  const sv = A.cfg().rv[A.user().id].pl.w; ok(sv.length === want.length && sv.some(x => x[2].h > 100), 'layout stored with sizes for this person');
  ok(JSON.stringify(A.cfg().dash || null) === dash0, 'dashboard layout untouched');
  location.hash = '#/bs'; await W8(500); ok(!A.cfg().rv[A.user().id].bs && ids().length >= 5, 'Balance Sheet keeps its own default layout');
  location.hash = '#/pl/vendors'; await W8(500); ok(ids().length >= 3 && !ids().includes(nk[0]), 'P&L vendors tab independent');
  location.hash = '#/pl'; await W8(500); ok(JSON.stringify(ids()) === JSON.stringify(want), 'layout persists across navigation');
  $('.rv [data-t=k]').click(); await W8(100); ok(getComputedStyle($('.rv .rvg > .dw.k-kpi')).display === 'none', 'Hide KPIs hides KPI widgets'); $('.rv [data-t=k]').click(); await W8(100);
  $('.rv [data-rv=edit]').click(); await W8(250); $('.rv .rvg > .dw [data-hide]').click(); await W8(250); $('.rv [data-rv=cancel]').click(); await W8(300);
  ok(JSON.stringify(ids()) === JSON.stringify(want), 'cancel discards changes');
  $('.rv [data-rv=edit]').click(); await W8(250); location.hash = '#/mis'; await W8(500); ok(!$('.rv.dedit'), 'edit mode ends when you leave the page');
  location.hash = '#/pl'; await W8(500); ok(!$('.rv.dedit'), 'and is not resumed on return');
  const us = A.users(); const u0 = A.user();
  if (us.length < 2) us.push({ id: 'u2t', name: 'Test Two', role: 'Accountant' });
  A.setUser(us.find(u => u.id !== u0.id).id); A.route(); await W8(500);
  ok(JSON.stringify(ids()) === JSON.stringify(d0), 'another person sees the default layout');
  A.setUser(u0.id); A.route(); await W8(500); ok(JSON.stringify(ids()) === JSON.stringify(want), 'switching back restores the saved layout');
  $('.rv [data-rv=edit]').click(); await W8(250); $('.rv [data-rv=reset]').click(); await W8(200); await sub(); await W8(200);
  ok(JSON.stringify(ids()) === JSON.stringify(d0), 'reset restores defaults'); $('.rv [data-rv=save]').click(); await W8(400);
  ok(JSON.stringify(ids()) === JSON.stringify(d0), 'reset saved');
  for (const r of ['pl', 'pl/vendors', 'pl/channels', 'bs', 'cfs', 'mis', 'bmis', 'bmis/channels', 'sales', 'ar', 'ap', 'ar/ageing', 'ap/ageing', 'ue', 'sku/sales', 'sku/recon']) { location.hash = '#/' + r; await W8(450); ok(!!$('.rv [data-rv=edit]'), 'Customise view on #/' + r); }
  return L;
})();
