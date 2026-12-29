window.__ait = (async () => {
  const L = []; const ok = (c, m) => L.push((c ? 'PASS ' : 'FAIL ') + m);
  const W8 = ms => new Promise(r => setTimeout(r, ms)); const $ = s => document.querySelector(s); const $$ = s => [...document.querySelectorAll(s)];
  const M = A.M, a = A.st.a, b = A.st.b; const T = n => AIX.TOOLS.find(t => t.name === n); const ctx = { charts: {} };
  const run = (n, i) => { try { return T(n).run(i || {}, ctx); } catch (e) { return { error: 'THREW ' + e.message }; } };
  // every tool runs
  ok(AIX.TOOLS.length <= 16, 'at most 16 tools (service limit), have ' + AIX.TOOLS.length); { const fl = run('expense_ledgers', { search: 'sales' }); ok(fl.matches && fl.matches.length > 0, 'ledger search via expense_ledgers'); const e2 = run('expense_ledgers', { head: 'mkt' }); ok(e2.largest && e2.ledgers_counted >= 0, 'expense ledgers by head still works'); }
  const calls = { get_context: {}, profit_and_loss: {}, compare_periods: {}, expense_ledgers: { head: 'mkt' }, balance_sheet: {}, cash_flow: { monthly: true }, channels: {}, customers: {}, receivables_payables: { kind: 'ar' }, unit_economics: {}, sku_profitability: {}, kpis: { ids: ['dso', 'nwc', 'burn', 'mkp'] }, scenario: { changes: [{ item: 'mkt', change_pct: -10 }] }, planning: { kind: 'break_even', target_ebitda_margin_pct: 10 }, recommendations: {}, show_chart: { kind: 'pl_trend' } };
  Object.entries(calls).forEach(([n, i]) => { const r = run(n, i); const s = JSON.stringify(r); ok(r && !(r.error && /THREW/.test(r.error)) && s.length < 60000, `tool ${n} runs (${s.length} chars)${r && r.error ? ' error: ' + r.error : ''}`); ok(!/NaN|undefined/.test(s.replace(/"[^"]*":undefined/g, '')), `tool ${n}: no NaN`); });
  // figures equal the engine
  const R = E.pl(M, a, b); const p = run('profit_and_loss');
  ok(p.net_revenue === Math.round(R.rev) && p.ebitda === Math.round(R.ebitda) && p.profit_after_tax === Math.round(R.pat), 'P&L tool = engine (rev, EBITDA, PAT)');
  const pm = run('profit_and_loss', { monthly: true }); ok(pm.months.length === b - a + 1 && Math.abs(pm.months.reduce((s, x) => s + x.net_revenue, 0) - R.rev) <= pm.months.length, 'monthly rows sum to the period');
  const B = E.bs(M, b); const bs = run('balance_sheet'); ok(bs.total_assets === Math.round(B.assets) && bs.cash_and_bank === Math.round(B.cash), 'balance sheet tool = engine');
  const cf = run('cash_flow'); ok(cf.net_cash_flow === Math.round(E.cfs(M, a, b).net), 'cash flow tool = engine');
  const ch = run('channels'); ok(Math.abs(ch.channels.reduce((s, x) => s + x.net_sales, 0) - ch.total_net_sales) <= ch.channels.length, 'channel rows sum to total');
  const sc = run('scenario', { changes: [{ item: 'mkt', change_pct: -10 }] }); ok(Math.abs(sc.change.ebitda - Math.round(R.mkt * 0.1)) <= 1, `marketing −10% raises EBITDA by 10% of marketing (${sc.change.ebitda})`); ok(/ESTIMATE/.test(sc.kind) && sc.assumptions.length >= 2, 'scenario labelled estimate with assumptions');
  const sc2 = run('scenario', { changes: [{ item: 'cogs', change_pct: 10 }] }); ok(Math.abs(sc2.change.gross_profit + Math.round(R.cogs * 0.1)) <= 1, 'COGS +10% lowers gross profit by 10% of COGS');
  const sc3 = run('scenario', { changes: [{ item: 'log', per_unit: -5 }] }); ok(sc3.not_applied.length === 1 && /units/.test(sc3.not_applied[0]), 'per-unit change refused when units are not available');
  const sc4 = run('scenario', { changes: [{ item: 'channel_revenue', channel: 'Blinkit', change_pct: 20 }] }); ok(sc4.change.net_revenue > 0 && sc4.assumptions.some(x => /Blinkit/.test(x)), 'channel +20% scenario');
  const be = run('planning', { kind: 'break_even', target_ebitda_margin_pct: 10 }); const vc = R.cogs + R.log, fx = R.opex - R.log, cmr = (R.rev - vc) / R.rev;
  ok(be.break_even_revenue === Math.round(fx / cmr), 'break-even = fixed ÷ contribution margin'); ok(be.target && be.target.revenue_needed === Math.round(fx / (cmr - 0.1)), '10% EBITDA target revenue = fixed ÷ (CM − 10%)');
  const wc = run('planning', { kind: 'working_capital', sales_growth_pct: 30 }); ok(wc.extra_working_capital_needed === Math.round(wc.operating_working_capital * 0.3) || Math.abs(wc.extra_working_capital_needed - wc.operating_working_capital * 0.3) <= 1, 'working capital +30%');
  const ar = run('receivables_payables', { kind: 'ar' }); ok(ar.total === Math.round(E.ageing(M, 'ar', b).total) && (ar.overdue === null) === (E.ageing(M, 'ar', b).src === 'none'), 'receivables tool = engine; overdue only when ageing data exists');
  const sk = run('sku_profitability'); ok(sk.available === false && /not available/.test(sk.reason), 'SKU tool says not available without item lines');
  const bad = run('profit_and_loss', { from: '2019-01', to: '2019-03' }); ok(/not in the loaded books/.test(bad.error || ''), 'months outside the books are refused, not guessed');
  ok(run('kpis').kpis.length > 50, 'KPI list'); const kv = run('kpis', { ids: ['rev'] }); ok(kv.values[0].value === Math.round(R.rev), 'KPI tool rev = engine'); ok(A.st.a === a && A.st.b === b, 'KPI tool restores the period');
  // markdown safety
  const h = AIX.md('**Bold** <script>alert(1)</script> [P&L](#/pl) [x](https://evil.example) [y](#/evil)\n| A | B |\n|---|---|\n| 1 | 2 |\n- one\n- two\n[[chart:c1]]', { c1: { title: 't', cats: [], series: [] } });
  ok(!/<script/.test(h) && /&lt;script&gt;/.test(h), 'answer HTML is escaped'); ok(/<a class="lnk" href="#\/pl">P&amp;L<\/a>/.test(h) && !/evil\.example/.test(h.replace(/>x</, '')) && !/href="#\/evil"/.test(h), 'only in-app report links are linked'); ok(/<table/.test(h) && /<ul>/.test(h) && /class="aich"/.test(h), 'tables, lists and chart slots render');
  // findings and suggestions
  const F = AIX.findings(); ok(F.length > 0 && F.every(f => f.t && f.d && !/NaN|undefined/.test(f.t + f.d)), `findings computed (${F.length})`); ok(AIX.suggest().length >= 6, 'suggested questions');
  // nav and page
  ok(!!$('#nav a[href="#/ai"]') && /AI Assistant/.test($('#nav a[href="#/ai"]').textContent), 'AI Assistant in the main navigation');
  location.hash = '#/ai'; await W8(500);
  ok(!!$('#aiq') && $('#aiq').placeholder === 'Ask anything about your business...', 'chat input');
  ok($$('.aisq .chip').length >= 6 && $$('.aif').length > 0, 'suggested questions and findings on the home screen');
  // chat with a stand-in for Claude
  let seen = []; let mode = 'ok';
  const mock = async (msgs, o) => { seen.push(msgs); if (mode === 'rate') throw { code: 'rate_limited', message: 'busy' };
    const t = n => o.tools.find(x => x.name === n); const c = await t('get_context').execute({}); const pl = await t('profit_and_loss').execute({}); const g = await t('show_chart').execute({ kind: 'pl_trend' });
    o.onText({ text: 'Thinking...' }); const text = `**Current position** Net revenue ${U.cmp(pl.net_revenue)} for ${c.selected_period.label}. <img src=x onerror=alert(1)>\n[[chart:${g.id}]]\nSee [Profit & Loss](#/pl).`; o.onText({ text }); return { text, truncated: false }; };
  window.claude = window.claude || {}; window.claude.use = async n => n === 'sample' ? mock : null;
  $('#aiq').value = 'How is revenue?'; $('#aiform').requestSubmit(); await W8(900);
  const am = $$('.aimx.a'); ok(am.length === 1 && /Net revenue/.test(am[0].textContent), 'answer shown');
  ok(!!am[0].querySelector('.aich svg'), 'chart in the answer drawn from the books'); ok(!am[0].querySelector('img'), 'HTML in an answer is not rendered');
  ok(/3 reads/.test(am[0].querySelector('.aitr summary').textContent), 'data used: 3 reads traced'); ok(!!am[0].querySelector('[data-copy]'), 'copy button');
  const cvs = A.cfg().ai[A.user().id]; ok(cvs.length === 1 && cvs[0].m.length === 2, 'conversation saved for this company and person');
  ok($$('.aihi').length === 1, 'conversation listed in history');
  $('#aiq').value = 'And last month?'; $('#aiform').requestSubmit(); await W8(900);
  const last = seen[seen.length - 1]; ok(last.some(m => m.role === 'assistant' && /Net revenue/.test(m.content)) && last[last.length - 1].content === 'And last month?', 'follow-up keeps context (previous answer sent)');
  ok(/Never invent/.test(last[0].content) && last[0].content.includes(M.company), 'instructions sent: tools only, this company');
  mode = 'rate'; $('#aiq').value = 'Again'; $('#aiform').requestSubmit(); await W8(600);
  ok(/rate limit/.test($$('.aimx.a').pop().textContent), 'rate-limit error shown');
  $('#ainew').click(); await W8(400); ok(!!$('.aihome') && $$('.aihi').length === 1, 'new conversation starts empty; history kept');
  $('.aiho').click(); await W8(400); ok($$('.aimx').length >= 5, 'reopen a past conversation');
  // explain this report: from a report's notes tray
  mode = 'ok'; location.hash = '#/mis'; await W8(500); $('.ntb').click(); $('.ntray .ntf button').click(); await W8(1200);
  ok(location.hash === '#/ai' && /Explain the MIS report/.test(($$('.aimx.u').pop() || {}).textContent || ''), 'Explain this report opens AI Assistant with the question');
  // company segregation: conversations live in the company record
  ok(!!A.co.cfg.ai, 'history is stored with this company only');
  return L;
})();
