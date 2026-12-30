/* AI Assistant: ask anything about the selected company's books.
   Claude answers through tools that read the same engine the reports use (P&L, balance sheet, cash flow,
   channels, customers, receivables and payables, unit economics, SKUs, KPI library), for this company only.
   Numbers come from those tools, never from the model: every figure in an answer can be traced in "Data used".
   Scenarios and break-even are calculated here, deterministically, with their assumptions listed.
   Recommendations on the home screen are computed locally from the books. Nothing here changes any data. */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON, st = A.st;
const AIX = window.AIX = {};

/* ---------- helpers ---------- */
const r0 = v => v == null || !isFinite(v) ? null : Math.round(v);
const p1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const mIdx = s => {
  const M = A.M; if (s == null || s === '') return null; if (typeof s === 'number') return s;
  const t = String(s).trim().toLowerCase(); let y, m;
  let x = t.match(/^(\d{4})-(\d{1,2})/); if (x) { y = +x[1]; m = +x[2] - 1; }
  else if ((x = t.match(/^([a-z]{3})[a-z]*[\s'-]*(\d{2,4})$/))) { m = MON.indexOf(x[1]); y = +x[2]; if (y < 100) y += 2000; }
  const k = M.months.findIndex(o => o.y === y && o.m === m);
  if (m == null || m < 0 || k < 0) throw new Error(`Month "${s}" is not in the loaded books, which run ${M.months[0].long} to ${M.months[M.NM - 1].long}. Use YYYY-MM.`);
  return k;
};
const rng = (i, def) => { const a = mIdx(i && i.from), b = mIdx(i && i.to); let x = a == null ? (b == null ? (def ? def[0] : st.a) : b) : a, y = b == null ? (a == null ? (def ? def[1] : st.b) : Math.max(a, st.b >= a ? st.b : a)) : b; if (x > y) [x, y] = [y, x]; return [x, y]; };
const lab = (a, b) => A.rangeLabel(a, b);
const ym = k => A.M.months[k].key;
const HL = h => E.HEADS[h] ? E.HEADS[h].l : h;
const prevOf = (a, b) => { const n = b - a + 1; return a - n >= 0 ? [a - n, a - 1] : null; };
const sumBy = (o, kind) => window.PG ? PG.sumBy(kind, o) : o;
const withPeriod = (a, b, f) => { const sa = st.a, sb = st.b; st.a = a; st.b = b; if (window.LB) LB.reset(); try { return f(); } finally { st.a = sa; st.b = sb; if (window.LB) LB.reset(); } };
const tpl = () => A.tplActive ? A.tplActive('pl') : null;
const CA = ['stock', 'recv', 'cash', 'loans', 'gst', 'oca'], CL = ['pay', 'stat', 'prov', 'ocl'];

/* ---------- facts (also used by the home-screen recommendations) ---------- */
const plFacts = (a, b) => {
  const R = E.pl(A.M, a, b); const o = { period: lab(a, b), from: ym(a), to: ym(b), net_revenue: r0(R.rev), gross_sales: r0(R.gross), credit_notes: r0(R.cn), other_sales_adjustments: r0(R.adj), discounts: r0(R.disc), returns: r0(R.ret),
    purchases: r0(R.purch), direct_expenses: r0(R.dexp), stock_change_opening_minus_closing: r0(R.dstock), cogs: r0(R.cogs), gross_profit: r0(R.gp), gross_margin_pct: p1(R.gpp), operating_expenses: {} };
  E.OPEX.forEach(h => o.operating_expenses[HL(h)] = r0(R[h]));
  Object.assign(o, { total_operating_expenses: r0(R.opex), ebitda: r0(R.ebitda), ebitda_margin_pct: p1(R.ebitdap), other_income: r0(R.oinc), depreciation: r0(R.dep), ebit: r0(R.ebit), finance_cost: r0(R.fin), profit_before_tax: r0(R.pbt), tax: r0(R.tax), profit_after_tax: r0(R.pat), net_margin_pct: p1(R.patp) });
  if (Math.abs(R.unm) >= 1) o.unmapped_ledgers_amount = r0(R.unm);
  return o;
};
const plRaw = (a, b) => E.pl(A.M, a, b);
const bsFacts = b => {
  const B = E.bs(A.M, b); const ca = CA.reduce((s, h) => s + (B[h] || 0), 0), cl = CL.reduce((s, h) => s + (B[h] || 0), 0); const eq = (B.cap || 0) + (B.res || 0);
  const o = { as_at: A.M.months[b].to, assets: {}, liabilities_and_equity: {} };
  E.ASSETS.forEach(h => o.assets[HL(h)] = r0(B[h])); E.LIABS.forEach(h => o.liabilities_and_equity[HL(h)] = r0(B[h]));
  Object.assign(o, { total_assets: r0(B.assets), total_liabilities_and_equity: r0(B.liabs), difference: r0(B.diff), current_assets: r0(ca), current_liabilities: r0(cl), working_capital: r0(ca - cl), current_ratio: cl ? p1(ca / cl * 10) / 10 : null, net_worth: r0(eq), debt_to_equity: eq ? Math.round((B.borr || 0) / eq * 100) / 100 : null, cash_and_bank: r0(B.cash), inventory: r0(B.stock), receivables: r0(B.recv), payables: r0(B.pay), borrowings: r0(B.borr) });
  return o;
};
const dataStatus = () => {
  const M = A.M; const c = A.checks(); const sku = window.SK ? SK.lines(M).all.length : 0;
  return { closing_stock: M.stockKnown ? 'from Tally or entered in Stock updates' : 'not available (COGS = purchases + direct expenses)', receivables_ageing: E.ageSrc(M, 'ar'), payables_ageing: E.ageSrc(M, 'ap'), sku_item_lines: sku, budget: 'not available (no budget is loaded in this application)', units_and_orders: window.UE ? 'only where entered under Unit Economics › Volumes or from SKU item lines' : 'not available',
    reconciliation_checks: c.filter(x => !x.ok).map(x => ({ check: x.l, kind: x.warn ? 'note' : 'problem' })) };
};

/* ---------- the tools Claude may call ---------- */
const P_RANGE = { from: { type: 'string', description: 'First month, YYYY-MM. Default: the period selected in the top bar.' }, to: { type: 'string', description: 'Last month, YYYY-MM. Default: the period selected in the top bar.' } };
const obj = (props, req) => ({ type: 'object', properties: props || {}, required: req || [] });
const TOOLS = [
  { name: 'get_context', label: 'Company and period', description: 'Company name, months loaded, the period selected in the top bar, the previous comparable period, channels, and which data is or is not available (stock, ageing, SKU lines, budget). Call this first.', inputSchema: obj(),
    run: () => { const M = A.M, a = st.a, b = st.b, pr = prevOf(a, b); return { company: M.company, currency: 'INR (₹). Present large amounts in lakh (L) and crore (Cr).', months_loaded: { first: ym(0), last: ym(M.NM - 1), count: M.NM }, selected_period: { from: ym(a), to: ym(b), label: lab(a, b), months: b - a + 1 }, previous_comparable_period: pr ? { from: ym(pr[0]), to: ym(pr[1]), label: lab(pr[0], pr[1]) } : 'none loaded', same_period_last_year: a - 12 >= 0 ? { from: ym(a - 12), to: ym(b - 12) } : 'not loaded', financial_year_starts: ym(A.fyStart(b)), channels: window.UE ? UE.channels(M, 0, M.NM - 1) : Object.keys(E.byChannel(M, 0, M.NM - 1)), data: dataStatus() }; } },
  { name: 'profit_and_loss', label: 'Profit & loss', description: 'Profit and loss for a period: revenue build-up, COGS, gross profit and margin, each operating expense head, EBITDA, depreciation, finance cost, PBT, tax, PAT and margins. Set monthly=true for one row of key lines per month.', inputSchema: obj(Object.assign({ monthly: { type: 'boolean' } }, P_RANGE)),
    run: i => { const [a, b] = rng(i); if (!i.monthly) return plFacts(a, b); const rows = []; for (let k = a; k <= b; k++) { const R = plRaw(k, k); rows.push({ month: ym(k), net_revenue: r0(R.rev), cogs: r0(R.cogs), gross_profit: r0(R.gp), gross_margin_pct: p1(R.gpp), operating_expenses: r0(R.opex), marketing: r0(R.mkt), logistics: r0(R.log), employee: r0(R.emp), ebitda: r0(R.ebitda), ebitda_margin_pct: p1(R.ebitdap), profit_after_tax: r0(R.pat) }); } return { period: lab(a, b), months: rows }; } },
  { name: 'compare_periods', label: 'Period comparison', description: 'Compare two periods line by line (P&L), with the change in amount and %, and the lines that moved most. Use for "why did X change", month-on-month and year-on-year questions. Defaults: the selected period vs the previous comparable one.', inputSchema: obj({ from: { type: 'string' }, to: { type: 'string' }, compare_from: { type: 'string' }, compare_to: { type: 'string' } }),
    run: i => { const [a, b] = rng(i); let c = i.compare_from || i.compare_to ? rng({ from: i.compare_from, to: i.compare_to }) : prevOf(a, b); if (!c) return { error: 'No earlier comparable period is loaded.' };
      const X = plRaw(a, b), Y = plRaw(c[0], c[1]); const keys = [['rev', 'Net revenue'], ['gross', 'Gross sales'], ['cn', 'Credit notes'], ['cogs', 'COGS'], ['purch', 'Purchases'], ['dexp', 'Direct expenses'], ['dstock', 'Stock change (opening − closing)'], ['gp', 'Gross profit'], ...E.OPEX.map(h => [h, HL(h)]), ['opex', 'Total operating expenses'], ['ebitda', 'EBITDA'], ['oinc', 'Other income'], ['dep', 'Depreciation'], ['fin', 'Finance cost'], ['pbt', 'Profit before tax'], ['tax', 'Tax'], ['pat', 'Profit after tax']];
      const lines = keys.map(([k, l]) => ({ line: l, current: r0(X[k]), comparison: r0(Y[k]), change: r0(X[k] - Y[k]), change_pct: Y[k] ? p1((X[k] - Y[k]) / Math.abs(Y[k]) * 100) : null }));
      const mv = lines.filter(x => !/Total|Gross profit|EBITDA|Profit|Net revenue/.test(x.line)).sort((x, y) => Math.abs(y.change) - Math.abs(x.change)).slice(0, 6).map(x => x.line);
      return { current: lab(a, b), comparison: lab(c[0], c[1]), lines, margins: { gross_margin_pct: [p1(X.gpp), p1(Y.gpp)], ebitda_margin_pct: [p1(X.ebitdap), p1(Y.ebitdap)], net_margin_pct: [p1(X.patp), p1(Y.patp)] }, largest_movers: mv, note: 'Same number of months in both periods unless chosen otherwise.' }; } },
  { name: 'expense_ledgers', label: 'Expense ledgers', description: 'Ledger-level expenses for a period, optionally for one head (purch, dexp, emp, mkt, log, rent, prof, soft, admin, oexp, dep, fin, tax), with the change against a comparison period. Use to find the reasons behind an expense increase, unusual increases, and costs that could be reduced. Or pass search (at least 2 letters) to find ANY ledger whose name contains that text (costs, income, parties, accounts), with its head, movement in the period and closing balance.', inputSchema: obj(Object.assign({ search: { type: 'string' }, head: { type: 'string' }, compare_from: { type: 'string' }, compare_to: { type: 'string' }, top: { type: 'number' } }, P_RANGE)),
    run: i => { if (i.search != null && String(i.search).trim()) return AIX.findLedgers({ query: i.search, from: i.from, to: i.to }); const M = A.M; const [a, b] = rng(i); const c = i.compare_from || i.compare_to ? rng({ from: i.compare_from, to: i.compare_to }) : prevOf(a, b); const heads = i.head ? [i.head] : ['purch', 'dexp', ...E.OPEX, 'dep', 'fin'];
      if (i.head && !E.HEADS[i.head]) return { error: `Unknown head ${i.head}. Use one of: ${['purch', 'dexp', ...E.OPEX, 'dep', 'fin', 'tax'].join(', ')}` };
      const rev = plRaw(a, b).rev; const rows = []; heads.forEach(h => E.ledgersOf(M, h).forEach(l => { const v = E.sumL(M, l.i, a, b), p = c ? E.sumL(M, l.i, c[0], c[1]) : null; if (Math.abs(v) < 1 && Math.abs(p || 0) < 1) return; rows.push({ ledger: l.n, head: HL(h), amount: r0(v), pct_of_revenue: rev ? p1(v / rev * 100) : null, comparison: c ? r0(p) : undefined, change: c ? r0(v - p) : undefined, change_pct: c && p ? p1((v - p) / Math.abs(p) * 100) : undefined }); }));
      const n = Math.min(40, i.top || 15);
      return { period: lab(a, b), comparison: c ? lab(c[0], c[1]) : 'none', net_revenue: r0(rev), largest: rows.slice().sort((x, y) => y.amount - x.amount).slice(0, n), largest_increases: c ? rows.filter(x => x.change > 0).sort((x, y) => y.change - x.change).slice(0, n) : [], largest_decreases: c ? rows.filter(x => x.change < 0).sort((x, y) => x.change - y.change).slice(0, 8) : [], ledgers_counted: rows.length }; } },
  { name: 'balance_sheet', label: 'Balance sheet', description: 'Balance sheet at a month end (default: end of the selected period): each asset and liability head, totals, working capital, current ratio, net worth, debt to equity, cash, inventory, receivables, payables, borrowings.', inputSchema: obj({ as_at: { type: 'string', description: 'Month, YYYY-MM' } }),
    run: i => bsFacts(i.as_at ? mIdx(i.as_at) : st.b) },
  { name: 'cash_flow', label: 'Cash flow', description: 'Cash flow statement for a period (indirect method): operating, investing, financing, net cash flow, opening and closing cash, working-capital movements; monthly=true adds month-end cash balances.', inputSchema: obj(Object.assign({ monthly: { type: 'boolean' } }, P_RANGE)),
    run: i => { const M = A.M; const [a, b] = rng(i); const C = E.cfs(M, a, b); const wc = {}; Object.entries(C.wc).forEach(([h, v]) => wc[HL(h)] = r0(v)); const o = { period: lab(a, b), profit_before_tax: r0(C.pbt), operating_before_working_capital: r0(C.opBefore), working_capital_changes: wc, operating_cash_flow: r0(C.cfo), capex: r0(C.capex), investing_cash_flow: r0(C.cfi), borrowings_change: r0(C.borr), financing_cash_flow: r0(C.cff), net_cash_flow: r0(C.net), opening_cash: r0(C.open), closing_cash: r0(C.close) };
      if (i.monthly) { o.month_end_cash = []; for (let k = a; k <= b; k++) o.month_end_cash.push({ month: ym(k), cash_and_bank: r0(E.bs(M, k).cash) }); } return o; } },
  { name: 'channels', label: 'Channel profitability', description: 'Sales channels for a period: net sales, channel costs (commission, fulfilment, ads etc. booked against the channel), contribution before COGS and its % of net sales, share of sales, and change vs the previous period. COGS is not recorded by channel in Tally.', inputSchema: obj(P_RANGE),
    run: i => { const M = A.M; const [a, b] = rng(i); const T = tpl(); if (!T) return { error: 'No Company MIS template is set up, so channel costs are not mapped.' }; const x = BM.channels(A.misM(), T, a, b), pr = prevOf(a, b), y = pr ? BM.channels(A.misM(), T, pr[0], pr[1]) : {}; const tot = Object.values(x).reduce((s, r) => s + r.net, 0);
      const rows = Object.values(x).map(r => { const ct = r.net - r.tot; const py = y[r.c]; return { channel: r.c, net_sales: r0(r.net), share_pct: tot ? p1(r.net / tot * 100) : null, channel_costs: r0(r.tot), cost_lines: Object.fromEntries(Object.entries(r.cost).map(([k, v]) => [((T.lines.find(l => l.k === k) || {}).l) || (k === '_unm' ? 'Not in the MIS template' : k), r0(v)])), contribution_before_cogs: r0(ct), contribution_pct: r.net ? p1(ct / r.net * 100) : null, previous_net_sales: py ? r0(py.net) : null, net_sales_growth_pct: py && py.net ? p1((r.net - py.net) / Math.abs(py.net) * 100) : null }; }).sort((p, q) => q.net_sales - p.net_sales);
      return { period: lab(a, b), previous_period: pr ? lab(pr[0], pr[1]) : 'none', total_net_sales: r0(tot), channels: rows, note: 'Contribution here is before COGS, which Tally does not record by channel.' }; } },
  { name: 'customers', label: 'Customer sales', description: 'Net sales by customer for a period (grouped customers count once), the largest customers, share and change vs the previous period.', inputSchema: obj(Object.assign({ top: { type: 'number' } }, P_RANGE)),
    run: i => { const M = A.M; const [a, b] = rng(i); const cur = sumBy(E.byCustomer(M, a, b), 'ar'); const pr = prevOf(a, b); const prv = pr ? sumBy(E.byCustomer(M, pr[0], pr[1]), 'ar') : null; const tot = Object.values(cur).reduce((s, v) => s + v, 0); const n = Math.min(40, i.top || 10);
      return { period: lab(a, b), customers_with_sales: Object.keys(cur).length, total_net_sales: r0(tot), top: Object.entries(cur).sort((x, y) => y[1] - x[1]).slice(0, n).map(([c, v]) => ({ customer: c, net_sales: r0(v), share_pct: tot ? p1(v / tot * 100) : null, previous_period: prv ? r0(prv[c] || 0) : null })) }; } },
  { name: 'receivables_payables', label: 'Receivables / payables', description: 'Receivables (kind=ar) or payables (kind=ap) at a month end: total, overdue and ageing buckets where bill-wise data or the due-date estimate allows, and the parties with the largest balances.', inputSchema: obj({ kind: { type: 'string', enum: ['ar', 'ap'] }, as_at: { type: 'string' }, top: { type: 'number' } }, ['kind']),
    run: i => { const M = A.M; const b = i.as_at ? mIdx(i.as_at) : st.b; const kind = i.kind === 'ap' ? 'ap' : 'ar'; const g = E.ageing(M, kind, b); const n = Math.min(40, i.top || 10);
      const rows = (g.rows || []).filter(r => r.bal > 0.5).sort((x, y) => y.bal - x.bal);
      return { kind: kind === 'ar' ? 'receivables (customers)' : 'payables (vendors)', as_at: M.months[b].to, total: r0(g.total), parties_with_balance: rows.length, ageing_basis: g.src === 'bills' ? 'Tally bill-wise outstandings' : g.src === 'est' ? 'estimate from credit days' : 'not available: bill-wise data is not in the export', overdue: g.src === 'none' ? null : r0(g.overdue), buckets: g.src === 'none' ? null : Object.fromEntries(E.BUCKETS.map((l, k) => [l, r0(g.buckets[k])])), unadjusted_advances: r0(g.adv || 0),
        largest: rows.slice(0, n).map(r => ({ party: r.name, balance: r0(r.bal), overdue: g.src === 'none' ? null : r0(r.overdue), over_90_days: g.src === 'none' ? null : r0(r.over90) })) }; } },
  { name: 'unit_economics', label: 'Unit economics', description: 'Unit economics for a period, optionally one channel: net sales, COGS, CM1, CM2, CM3 and their %, marketplace and channel costs, marketing, and per-unit / per-order values where units or orders are available.', inputSchema: obj(Object.assign({ channel: { type: 'string' } }, P_RANGE)),
    run: i => { if (!window.UE) return { error: 'Unit economics is not available.' }; const M = A.M; const [a, b] = rng(i); const R = UE.calc(A.misM(), a, b, i.channel ? { ch: i.channel } : {}); const o = { period: lab(a, b), channel: i.channel || 'all', metrics: {} };
      UE.MET.forEach(m => { const v = UE.val(m[0], R); o.metrics[m[2]] = v && v.na ? 'not available: ' + v.na : v ? (m[3] === 'pct' ? p1(v.v) : r0(v.v)) : null; }); return o; } },
  { name: 'sku_profitability', label: 'SKU profitability', description: 'SKU-wise and category-wise quantity, MRP sales (memo, not revenue), item sales value, SKU COGS (quantity × cost) and gross profit for a period, with loss-making SKUs. Needs item-wise sales and the SKU master.', inputSchema: obj(Object.assign({ top: { type: 'number' } }, P_RANGE)),
    run: i => { if (!window.SK) return { error: 'SKU module not loaded.' }; const M = A.M; const [a, b] = rng(i); const R = SK.calc(M, a, b); if (!R.n) return { period: lab(a, b), available: false, reason: 'No item-wise sales in this period: SKU-wise MRP sales, COGS and profitability are not available. Upload item-wise sales or sync Tally invoices with item lines.' };
      const S = (A.cfg().sku || { m: {} }).m; const row = g => ({ sku: g.k, name: (S[g.k] || {}).n || '', units: r0(g.q), mrp_sales: r0(g.mrp), sales_value: r0(g.amt), sku_cogs: r0(g.cogs), gross_profit: r0(g.amt - g.cogs), gross_margin_pct: g.amt ? p1((g.amt - g.cogs) / g.amt * 100) : null });
      const all = Object.values(R.sku).map(row); const n = Math.min(40, i.top || 10);
      return { period: lab(a, b), units: r0(R.qty), units_matched_pct: p1(R.pct), mrp_sales: r0(R.mrp), sales_value_matched: r0(R.amtM), sku_cogs: r0(R.cogs), gross_profit: r0(R.gp), gross_margin_pct: p1(R.gpp), top_by_gross_profit: all.slice().sort((x, y) => y.gross_profit - x.gross_profit).slice(0, n), loss_making: all.filter(x => x.gross_profit < 0).sort((x, y) => x.gross_profit - y.gross_profit).slice(0, n), by_category: Object.values(R.cat).map(row).map(x => Object.assign(x, { category: x.sku, sku: undefined })), unmatched_items: R.exc.slice(0, 10).map(e => ({ item: e.it, units: r0(e.q), reason: e.why === 'nosku' ? 'no SKU mapped' : 'no price on that date' })) }; } },
  { name: 'kpis', label: 'KPI library', description: 'Values of KPIs from the KPI library for a period. Call with no ids to list the available KPI ids. Includes receivable, payable, inventory and cash days, working capital, cash burn and runway, GST, marketing %, growth and more.', inputSchema: obj(Object.assign({ ids: { type: 'array', items: { type: 'string' } } }, P_RANGE)),
    run: i => { if (!window.LB) return { error: 'KPI library not loaded.' }; if (!i.ids || !i.ids.length) return { kpis: LB.metrics.filter(m => !m.par).map(m => `${m.id}: ${m.l}`) }; const [a, b] = rng(i);
      return withPeriod(a, b, () => ({ period: lab(a, b), values: i.ids.slice(0, 20).map(id => { const m = LB.metrics.find(x => x.id === id); if (!m) return { id, error: 'unknown KPI id' }; if (m.par) return { id, error: 'needs a parameter; not available here' }; const v = LB.value(id, 'sel'); return { id, kpi: m.l, unit: m.u, value: v.na ? null : (m.u === 'pct' ? p1(v.v) : m.u === 'x' ? Math.round(v.v * 100) / 100 : r0(v.v)), not_available: v.na || undefined, note: v.s ? String(v.s).replace(/<[^>]*>/g, '') : undefined }; }) })); } },
  { name: 'scenario', label: 'Scenario', description: 'What-if on the P&L of a period, calculated from the books with stated assumptions. changes: list of {item, change_pct | change_amount | per_unit, channel}. item: revenue, channel_revenue (needs channel), cogs, price (revenue up, costs unchanged), or an expense head (mkt, log, emp, rent, prof, soft, admin, oexp, purch, dexp, fin). scale_with_revenue: expense heads assumed to move with revenue (default ["log"]); COGS always moves with volume.', inputSchema: obj(Object.assign({ changes: { type: 'array', items: { type: 'object', properties: { item: { type: 'string' }, change_pct: { type: 'number' }, change_amount: { type: 'number' }, per_unit: { type: 'number' }, channel: { type: 'string' } }, required: ['item'] } }, scale_with_revenue: { type: 'array', items: { type: 'string' } } }, P_RANGE), ['changes']),
    run: i => AIX.scenario(i) },
  { name: 'planning', label: 'Break-even / working capital', description: 'kind=break_even: revenue needed to break even at EBITDA, or to reach target_ebitda_margin_pct, for a period, from its own cost structure (COGS and variable_heads move with revenue; other expenses fixed), plus the extra revenue needed per month. kind=working_capital: operating working capital at a month end as_at (inventory + receivables − payables), the days for each, and the extra working capital a sales_growth_pct would need if those days stay the same.', inputSchema: obj(Object.assign({ kind: { type: 'string', enum: ['break_even', 'working_capital'] }, target_ebitda_margin_pct: { type: 'number' }, variable_heads: { type: 'array', items: { type: 'string' } }, as_at: { type: 'string' }, sales_growth_pct: { type: 'number' } }, P_RANGE), ['kind']),
    run: i => i.kind === 'working_capital' ? AIX.wc(i) : i.kind === 'break_even' ? AIX.breakEven(i) : { error: 'kind must be break_even or working_capital.' } },
  { name: 'recommendations', label: 'Findings', description: 'Findings computed from the books for the selected period: high or rising expenses, weak channels, rising receivables, marketing intensity, margin and COGS swings, cash position, and data gaps. Use for "what should we improve" questions.', inputSchema: obj(),
    run: () => ({ period: A.periodLabel(), findings: AIX.findings().map(f => ({ severity: f.sev, finding: f.t, detail: f.d.replace(/<[^>]*>/g, '') })) }) },
  { name: 'show_chart', label: 'Chart', description: 'Draw a chart from the books inside your answer. kind: pl_trend (revenue, gross profit, EBITDA by month), margins (GM, EBITDA, net margin % by month), expenses (operating expense heads by month), channels (net sales and contribution by channel), customers (top customers), cash (month-end cash). Returns an id: put [[chart:ID]] on its own line where the chart should appear.', inputSchema: obj(Object.assign({ kind: { type: 'string', enum: ['pl_trend', 'margins', 'expenses', 'channels', 'customers', 'cash'] } }, P_RANGE), ['kind']),
    run: (i, ctx) => { const c = AIX.chart(i); if (c.error) return c; const id = 'c' + (Object.keys(ctx.charts).length + 1); ctx.charts[id] = c; return { id, title: c.title, note: `Write [[chart:${id}]] on its own line to show it.` }; } }
];

/* the claude.ai runtime refuses every question when more than 16 tools are sent */
if (TOOLS.length > 16) throw new Error(`AI Assistant has ${TOOLS.length} tools; the limit is 16. Merge tools before adding one.`);

/* ---------- deterministic analysis ---------- */
AIX.findLedgers = i => { const M = A.M; const [a, b] = rng(i); const q = String(i.query || '').toLowerCase().trim(); if (q.length < 2) return { error: 'Give at least 2 letters.' }; const rows = M.L.filter(l => l.n.toLowerCase().includes(q)).slice(0, 25).map(l => ({ ledger: l.n, head: HL(l.head), group: l.parent || '', movement_in_period: r0(E.sumL(M, l.i, a, b)), closing_balance_dr_positive: r0(E.bal(M, l.i, b)) })); return { period: lab(a, b), matches: rows, note: 'Expenses and assets are positive (debit); income and liabilities negative (credit).' }; };
AIX.scenario = i => {
  const M = A.M; const [a, b] = rng(i); const R = plRaw(a, b); const rev = R.rev; if (!rev) return { error: 'No revenue in this period to base a scenario on.' };
  const heads = ['purch', 'dexp', ...E.OPEX, 'fin']; const varH = (i.scale_with_revenue && i.scale_with_revenue.length ? i.scale_with_revenue : ['log']).filter(h => E.OPEX.includes(h));
  const S = { rev: R.rev, cogs: R.cogs }; heads.forEach(h => S[h] = R[h]); const as = [], na = [];
  const units = (() => { try { return window.UE ? UE.calc(A.misM(), a, b).vol : null; } catch (e) { return null; } })();
  const uCount = (() => { if (window.SK) { const s = SK.calc(M, a, b); if (s.n && s.pct >= 99) return s.qty; } const v = units && units.u; return v && v > 0 ? v : null; })();
  const volume = d => { /* revenue change d by volume: COGS and variable heads move in proportion */ const f = d / rev; S.cogs += R.cogs * f; varH.forEach(h => S[h] += R[h] * f); };
  (i.changes || []).forEach(c => {
    const it = String(c.item || '').toLowerCase(); const pc = c.change_pct != null ? +c.change_pct / 100 : null;
    if (it === 'revenue' || it === 'sales' || it === 'volume') { const d = pc != null ? rev * pc : +c.change_amount || 0; S.rev += d; volume(d); as.push(`Revenue ${d >= 0 ? 'up' : 'down'} ${U.cmp(Math.abs(d))} by volume: COGS${varH.length ? ' and ' + varH.map(HL).join(', ') : ''} move in proportion; other expenses unchanged.`); return; }
    if (it === 'price') { const d = pc != null ? rev * pc : +c.change_amount || 0; S.rev += d; as.push(`Prices ${d >= 0 ? 'up' : 'down'} ${pc != null ? Math.abs(pc * 100) + '%' : U.cmp(Math.abs(d))} with the same volume: costs unchanged; no effect on demand assumed.`); return; }
    if (it === 'channel_revenue' || it === 'channel') { const T = tpl(); const ch = c.channel; const x = T ? BM.channels(A.misM(), T, a, b) : {}; const key = Object.keys(x).find(k => k.toLowerCase() === String(ch || '').toLowerCase()); if (!key) { na.push(`Channel "${ch}" has no sales in this period (channels: ${Object.keys(x).join(', ') || 'none'}).`); return; }
      const r = x[key]; const d = pc != null ? r.net * pc : +c.change_amount || 0; S.rev += d; S.cogs += R.cogs / rev * d; const cc = r.net ? r.tot * d / r.net : 0; S.chcost = (S.chcost || 0) + cc;
      as.push(`${key} net sales ${d >= 0 ? 'up' : 'down'} ${U.cmp(Math.abs(d))} (${pc != null ? (pc * 100) + '%' : 'amount'} of ${U.cmp(r.net)}): COGS at the company's COGS ratio (${(R.cogs / rev * 100).toFixed(1)}% of revenue); ${key}'s own channel costs (${(r.net ? r.tot / r.net * 100 : 0).toFixed(1)}% of its sales) move in proportion; fixed costs unchanged.`); return; }
    if (it === 'cogs' || it === 'product_cost') { const d = pc != null ? S.cogs * pc : +c.change_amount || 0; S.cogs += d; as.push(`COGS ${d >= 0 ? 'up' : 'down'} ${pc != null ? Math.abs(pc * 100) + '%' : U.cmp(Math.abs(d))} with the same sales and prices.`); return; }
    const hmap = { marketing: 'mkt', logistics: 'log', employee: 'emp', salaries: 'emp', rent: 'rent', professional: 'prof', software: 'soft', admin: 'admin', other: 'oexp', finance: 'fin', purchases: 'purch', direct: 'dexp' };
    const h = heads.includes(it) ? it : hmap[it]; if (!h) { na.push(`Unknown item "${c.item}".`); return; }
    if (c.per_unit != null) { if (!uCount) { na.push(`A per-unit change to ${HL(h)} needs units sold, which are not available for ${lab(a, b)} (no complete item-wise sales or entered volumes).`); return; } const d = +c.per_unit * uCount; if (h === 'purch' || h === 'dexp') S.cogs += d; else S[h] += d; as.push(`${HL(h)} ${d >= 0 ? 'up' : 'down'} ₹${Math.abs(c.per_unit)} per unit × ${Math.round(uCount).toLocaleString('en-IN')} units = ${U.cmp(Math.abs(d))}.`); return; }
    const base = (h === 'purch' || h === 'dexp') ? R[h] : S[h]; const d = pc != null ? base * pc : +c.change_amount || 0; if (h === 'purch' || h === 'dexp') S.cogs += d; else S[h] += d;
    as.push(`${HL(h)} ${d >= 0 ? 'up' : 'down'} ${pc != null ? Math.abs(pc * 100) + '%' : ''} (${U.cmp(Math.abs(d))})${h === 'mkt' && d < 0 ? '; revenue assumed unchanged, although lower marketing may reduce sales' : ''}.`);
  });
  const out = (x, isBase) => { const opex = E.OPEX.reduce((s, h) => s + x[h], 0) + (isBase ? 0 : (S.chcost || 0)); const gp = x.rev - x.cogs; const ebitda = gp - opex; const pbt = ebitda + R.oinc - R.dep - x.fin; const pat = pbt - R.tax; return { net_revenue: r0(x.rev), cogs: r0(x.cogs), gross_profit: r0(gp), gross_margin_pct: x.rev ? p1(gp / x.rev * 100) : null, operating_expenses: r0(opex), marketing: r0(x.mkt), logistics: r0(x.log), ebitda: r0(ebitda), ebitda_margin_pct: x.rev ? p1(ebitda / x.rev * 100) : null, profit_before_tax: r0(pbt), profit_after_tax_tax_unchanged: r0(pat) }; };
  const base = out(Object.assign({}, R, { rev: R.rev, cogs: R.cogs }), true), sc = out(Object.assign({}, R, S), false);
  const delta = {}; Object.keys(base).forEach(k => delta[k] = base[k] == null || sc[k] == null ? null : (/pct/.test(k) ? p1(sc[k] - base[k]) : r0(sc[k] - base[k])));
  return { kind: 'ESTIMATE, not an actual result', period: lab(a, b), base_from_books: base, scenario: sc, change: delta, assumptions: as.concat(['Tax, depreciation and other income are unchanged.', 'Based on one period of the books; real outcomes depend on demand, pricing and timing.']), not_applied: na };
};
AIX.breakEven = i => {
  const [a, b] = rng(i); const R = plRaw(a, b); if (!R.rev) return { error: 'No revenue in this period.' }; const n = b - a + 1;
  const vh = (i.variable_heads && i.variable_heads.length ? i.variable_heads : ['log']).filter(h => E.OPEX.includes(h));
  const varC = R.cogs + vh.reduce((s, h) => s + R[h], 0); const fixed = R.opex - vh.reduce((s, h) => s + R[h], 0); const cmr = (R.rev - varC) / R.rev;
  const o = { kind: 'ESTIMATE from the cost structure of the period', period: lab(a, b), months: n, net_revenue: r0(R.rev), ebitda: r0(R.ebitda), ebitda_margin_pct: p1(R.ebitdap), variable_costs: r0(varC), variable_cost_ratio_pct: p1(varC / R.rev * 100), contribution_margin_pct: p1(cmr * 100), fixed_costs: r0(fixed), assumptions: [`Variable with revenue: COGS${vh.length ? ', ' + vh.map(HL).join(', ') : ''} (same % of revenue as in ${lab(a, b)}).`, 'All other operating expenses fixed at their level in the period.', 'Same channel and product mix and prices.'] };
  if (cmr <= 0) return Object.assign(o, { result: 'Each extra rupee of revenue does not cover its variable costs at this cost structure, so no revenue level breaks even without changing prices or costs.' });
  const be = fixed / cmr; o.break_even_revenue = r0(be); o.break_even_revenue_per_month = r0(be / n); o.extra_revenue_to_break_even = r0(be - R.rev); o.extra_per_month = r0((be - R.rev) / n);
  if (i.target_ebitda_margin_pct != null) { const m = i.target_ebitda_margin_pct / 100; if (cmr - m <= 0) o.target = `A ${i.target_ebitda_margin_pct}% EBITDA margin is not reachable through revenue alone: the contribution margin is only ${p1(cmr * 100)}%.`; else { const t = fixed / (cmr - m); o.target = { target_ebitda_margin_pct: i.target_ebitda_margin_pct, revenue_needed: r0(t), revenue_needed_per_month: r0(t / n), extra_revenue_needed: r0(t - R.rev), extra_per_month: r0((t - R.rev) / n), growth_needed_pct: p1((t - R.rev) / R.rev * 100) }; } }
  return o;
};
AIX.wc = i => {
  const M = A.M; const b = i.as_at ? mIdx(i.as_at) : st.b; const B = E.bs(M, b); const a = Math.max(0, b - 11); const n = b - a + 1; const R = plRaw(a, b); const days = n * 30.4;
  const inv = B.stock || 0, rec = B.recv || 0, pay = B.pay || 0; const owc = inv + rec - pay;
  const o = { kind: 'Figures from the books; the growth effect is an ESTIMATE', as_at: M.months[b].to, basis_period: lab(a, b), inventory: r0(inv), receivables: r0(rec), payables: r0(pay), operating_working_capital: r0(owc), inventory_days: R.cogs > 0 ? Math.round(inv / R.cogs * days) : null, receivable_days: R.gross > 0 ? Math.round(rec / R.gross * days) : null, payable_days: (R.purch + R.dexp) > 0 ? Math.round(pay / (R.purch + R.dexp) * days) : null, notes: ['Receivable and payable days use sales and purchases excluding GST, while party balances include GST, so days read high.', M.stockKnown ? '' : 'Closing stock is not in the Tally export: inventory and inventory days are not reliable.'].filter(Boolean) };
  if (i.sales_growth_pct != null) { const g = i.sales_growth_pct / 100; o.sales_growth_pct = i.sales_growth_pct; o.extra_working_capital_needed = r0(owc * g); o.assumption = 'Inventory, receivables and payables grow in proportion to sales (same days).'; }
  return o;
};

/* ---------- charts drawn from the books ---------- */
AIX.chart = i => {
  const M = A.M; const [a0, b] = rng(i); const a = a0 === b ? Math.max(0, b - 11) : a0; const ks = []; for (let k = a; k <= b; k++) ks.push(k); const cats = ks.map(k => M.months[k].label); const R = ks.map(k => plRaw(k, k));
  switch (i.kind) {
    case 'pl_trend': return { title: `Revenue, gross profit and EBITDA · ${lab(a, b)}`, cats, series: [{ name: 'Net revenue', type: 'bar', values: R.map(r => r.rev), color: 'var(--c1)' }, { name: 'Gross profit', type: 'bar', values: R.map(r => r.gp), color: 'var(--c2)' }, { name: 'EBITDA', type: 'line', values: R.map(r => r.ebitda), color: 'var(--c3)' }] };
    case 'margins': return { title: `Margins · ${lab(a, b)}`, cats, pct: true, series: [{ name: 'Gross margin %', type: 'line', values: R.map(r => r.gpp), color: 'var(--c1)' }, { name: 'EBITDA margin %', type: 'line', values: R.map(r => r.ebitdap), color: 'var(--c3)' }, { name: 'Net margin %', type: 'line', values: R.map(r => r.patp), color: 'var(--c4)' }] };
    case 'expenses': { const hs = E.OPEX.filter(h => R.some(r => Math.abs(r[h]) >= 1)); return { title: `Operating expenses by head · ${lab(a, b)}`, cats, stacked: true, series: hs.map((h, j) => ({ name: HL(h), type: 'bar', values: R.map(r => r[h]), color: U.C[j] || U.C[10] })) }; }
    case 'channels': { const T = tpl(); if (!T) return { error: 'No Company MIS template, so channels are not mapped.' }; const x = BM.channels(A.misM(), T, a0, b); const cs = Object.values(x).filter(r => Math.abs(r.net) >= 1).sort((p, q) => q.net - p.net); return { title: `Net sales and contribution by channel · ${lab(a0, b)}`, cats: cs.map(r => r.c.length > 14 ? r.c.slice(0, 13) + '…' : r.c), series: [{ name: 'Net sales', type: 'bar', values: cs.map(r => r.net), color: 'var(--c1)' }, { name: 'Contribution before COGS', type: 'bar', values: cs.map(r => r.net - r.tot), color: 'var(--c3)' }] }; }
    case 'customers': { const cur = Object.entries(sumBy(E.byCustomer(M, a0, b), 'ar')).sort((x, y) => y[1] - x[1]).slice(0, 10); return { title: `Top customers · ${lab(a0, b)}`, cats: cur.map(([c]) => c.length > 14 ? c.slice(0, 13) + '…' : c), series: [{ name: 'Net sales', type: 'bar', values: cur.map(x => x[1]), color: 'var(--c1)' }] }; }
    case 'cash': return { title: `Month-end cash and bank · ${lab(a, b)}`, cats, series: [{ name: 'Cash and bank', type: 'bar', values: ks.map(k => E.bs(M, k).cash), color: 'var(--c1)' }] };
  }
  return { error: 'Unknown chart kind.' };
};

/* ---------- findings: computed from the books, no AI ---------- */
AIX.findings = () => {
  const M = A.M; const a = st.a, b = st.b; const R = plRaw(a, b); const pr = prevOf(a, b); const P0 = pr ? plRaw(pr[0], pr[1]) : null; const out = []; const per = lab(a, b), pl = pr ? lab(pr[0], pr[1]) : '';
  const pc = (v, t) => t ? v / t * 100 : null;
  if (R.rev > 0) {
    /* expense heads whose share of revenue rose */
    if (P0 && P0.rev > 0) E.OPEX.forEach(h => { const s1 = pc(R[h], R.rev), s0 = pc(P0[h], P0.rev); if (R[h] > 0.01 * R.rev && s1 - s0 >= 2) out.push({ sev: s1 - s0 >= 5 ? 'high' : 'med', t: `${HL(h)} rose to ${s1.toFixed(1)}% of revenue`, d: `${U.cmp(R[h])} in ${per}, against ${U.cmp(P0[h])} (${s0.toFixed(1)}%) in ${pl}.`, q: `Why did ${HL(h).toLowerCase()} rise in ${per} and which ledgers drove it? What can we cut?`, go: '#/pl' }); });
    const mk = pc(R.mkt, R.rev); if (mk != null && mk >= 20) out.push({ sev: mk >= 35 ? 'high' : 'med', t: `Marketing is ${mk.toFixed(1)}% of revenue`, d: `${U.cmp(R.mkt)} of marketing expenses against net revenue of ${U.cmp(R.rev)} in ${per}.`, q: `Is our marketing spend of ${mk.toFixed(0)}% of revenue too high? What happens to EBITDA if we cut it by 10%?`, go: '#/pl' });
    if (R.ebitda < 0) out.push({ sev: 'high', t: `EBITDA is negative: ${U.cmp(R.ebitda)} (${R.ebitdap.toFixed(1)}%)`, d: `Gross margin ${R.gpp == null ? '–' : R.gpp.toFixed(1) + '%'}; operating expenses ${U.cmp(R.opex)} (${pc(R.opex, R.rev).toFixed(1)}% of revenue) in ${per}.`, q: `How much additional revenue do we need to break even at EBITDA, and which costs should we reduce first?`, go: '#/mis' });
    /* month-on-month gross margin swing */
    if (b > 0) { const x = plRaw(b, b), y = plRaw(b - 1, b - 1); if (x.gpp != null && y.gpp != null && Math.abs(x.gpp - y.gpp) >= 8) out.push({ sev: 'med', t: `Gross margin moved ${x.gpp > y.gpp ? 'up' : 'down'} ${Math.abs(x.gpp - y.gpp).toFixed(1)} points in ${M.months[b].label}`, d: `${y.gpp.toFixed(1)}% in ${M.months[b - 1].label} to ${x.gpp.toFixed(1)}% in ${M.months[b].label}.${M.stockKnown ? '' : ' Closing stock is not in Tally, so COGS follows purchases and margins swing with buying.'}`, q: `Why did gross margin change so much in ${M.months[b].label}? Is it real or a stock timing effect?`, go: '#/pl' }); }
  }
  /* channels */
  const T = tpl(); if (T) { const x = BM.channels(A.misM(), T, a, b); const cs = Object.values(x).filter(r => r.net > 0.01 * Math.max(1, R.rev)); cs.forEach(r => { const ct = r.net - r.tot; if (ct < 0) out.push({ sev: 'high', t: `${r.c} loses money before COGS`, d: `Net sales ${U.cmp(r.net)}, channel costs ${U.cmp(r.tot)}: contribution ${U.cmp(ct)} in ${per}.`, q: `Why is ${r.c} unprofitable and what should we do about it?`, go: '#/bmis/channels' }); else if (r.net && r.tot / r.net >= 0.35) out.push({ sev: 'med', t: `${r.c}: channel costs are ${(r.tot / r.net * 100).toFixed(0)}% of its sales`, d: `${U.cmp(r.tot)} of channel costs on ${U.cmp(r.net)} net sales in ${per}; contribution before COGS ${(ct / r.net * 100).toFixed(1)}%.`, q: `How can we improve ${r.c}'s contribution?`, go: '#/bmis/channels' }); }); }
  /* receivables growing faster than sales */
  if (b > 0) { const B1 = E.bs(M, b), B0 = E.bs(M, Math.max(-1, a - 1)); const sx = R.gross, sy = P0 ? P0.gross : null; if (B0.recv > 0 && B1.recv > B0.recv * 1.15 && (sy == null || (B1.recv / B0.recv - 1) > (sx / Math.max(1, sy) - 1) + 0.1)) out.push({ sev: 'med', t: `Receivables up ${((B1.recv / B0.recv - 1) * 100).toFixed(0)}% to ${U.cmp(B1.recv)}`, d: `From ${U.cmp(B0.recv)} at the start of ${per}${sy ? `, while gross sales changed ${((sx / sy - 1) * 100).toFixed(0)}% vs ${pl}` : ''}.`, q: 'Which customers have the largest and oldest receivables, and how do we improve collections?', go: '#/ar' });
    /* cash */
    if (R.ebitda < 0 && B1.cash > 0) { const burn = -R.ebitda / (b - a + 1); out.push({ sev: B1.cash / burn < 6 ? 'high' : 'info', t: `Cash covers about ${(B1.cash / burn).toFixed(1)} months of EBITDA losses`, d: `Cash and bank ${U.cmp(B1.cash)} at ${U.date(M.months[b].to)}; average EBITDA loss ${U.cmp(burn)} a month in ${per}. Before capex, loans and working capital.`, q: 'What is our cash runway and how can we extend it?', go: '#/cfs' }); } }
  /* SKUs */
  if (window.SK) { const s = SK.calc(M, a, b); if (s.n) { const loss = Object.values(s.sku).filter(g => g.amt - g.cogs < 0); if (loss.length) out.push({ sev: 'high', t: `${loss.length} SKU${loss.length > 1 ? 's' : ''} sold below cost`, d: `Gross loss ${U.cmp(loss.reduce((t, g) => t + g.amt - g.cogs, 0))} on SKU cost in ${per}.`, q: 'Which products are operating at a loss and what should we do?', go: '#/sku/sales' }); } }
  /* data gaps */
  if (!M.stockKnown) out.push({ sev: 'info', t: 'Closing stock is not in the books', d: 'COGS equals purchases plus direct expenses, so monthly margins move with buying. Enter monthly closing stock under Adjustments › Stock updates for true margins.', go: '#/adjust/stock' });
  const bad = A.checks().filter(c => !c.ok && !c.warn); if (bad.length) out.push({ sev: 'high', t: `${bad.length} reconciliation check${bad.length > 1 ? 's' : ''} failing`, d: bad.map(c => c.l).join('; '), go: '#/settings/data' });
  const ord = { high: 0, med: 1, info: 2 }; return out.sort((x, y) => ord[x.sev] - ord[y.sev]).slice(0, 10);
};

/* ---------- suggested questions, from the data ---------- */
const suggest = () => {
  const M = A.M, b = st.b; const q = []; const ml = k => M.months[k].label;
  if (b > 0) { const x = plRaw(b, b), y = plRaw(b - 1, b - 1); q.push(x.ebitda < y.ebitda ? `Why has EBITDA decreased in ${ml(b)} compared with ${ml(b - 1)}?` : `What drove the change in EBITDA in ${ml(b)}?`); q.push(`Compare ${ml(b)} with ${ml(b - 1)}.`); q.push(`What are the major reasons for the increase in expenses in ${ml(b)}?`); }
  const T = tpl(); if (T && Object.keys(BM.channels(A.misM(), T, st.a, st.b)).length > 1) q.push('Which sales channel is generating the highest contribution?');
  q.push('How much additional revenue is required to achieve a 10% EBITDA margin?');
  q.push('What happens to EBITDA if marketing expenditure is reduced by 10%?');
  q.push('What is the impact of a 10% increase in COGS on profitability?');
  q.push('Which customers have the highest receivables?');
  if (window.SK && SK.calc(M, st.a, st.b).n) q.push('Which products are operating at a loss?');
  q.push('Identify unusual increases in expenses.');
  q.push('How much working capital will be required if sales increase by 30%?');
  q.push('Which expenses can potentially be reduced?');
  return q.slice(0, 10);
};

/* ---------- safe rendering of answers (escaped first; only our own tags) ---------- */
const ROUTES = ['#/', '#/pl', '#/pl/vendors', '#/pl/channels', '#/bs', '#/cfs', '#/mis', '#/bmis', '#/bmis/channels', '#/ue', '#/ue/channels', '#/sales', '#/ar', '#/ar/ageing', '#/ap', '#/ap/ageing', '#/sku', '#/sku/sales', '#/sku/recon', '#/adjust/stock', '#/settings/data'];
const inl = s => s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:]|$)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\((#\/[a-z/]*)\)/g, (m, t, h) => ROUTES.includes(h) ? `<a class="lnk" href="${h}">${t}</a>` : t).replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1');
const md = (text, charts) => {
  const L = esc(text || '').split('\n'); let h = '', i = 0;
  while (i < L.length) {
    const l = L[i];
    const cm = l.trim().match(/^\[\[chart:(c\d+)\]\]$/); if (cm) { h += charts && charts[cm[1]] ? `<div class="aich" data-c="${cm[1]}"></div>` : ''; i++; continue; }
    if (/^\s*\|/.test(l)) { const rows = []; while (i < L.length && /^\s*\|/.test(L[i])) rows.push(L[i++]); const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()); const body = rows.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)); if (!body.length) continue; const hd = cells(body[0]);
      h += `<div class="tscroll aitbl"><table class="dt flat"><thead><tr>${hd.map((c, j) => `<th class="${j ? '' : 'l'}">${inl(c)}</th>`).join('')}</tr></thead><tbody>${body.slice(1).map(r => `<tr>${cells(r).map((c, j) => `<td class="${j ? '' : 'l'}">${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; continue; }
    let m;
    if ((m = l.match(/^\s*#{1,4}\s+(.*)$/))) { h += `<h4>${inl(m[1])}</h4>`; i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) { const ol = /^\s*\d/.test(l); const it = []; while (i < L.length && /^\s*([-*•]|\d+[.)])\s+/.test(L[i])) it.push(L[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, '')); h += `<${ol ? 'ol' : 'ul'}>${it.map(x => `<li>${inl(x)}</li>`).join('')}</${ol ? 'ol' : 'ul'}>`; continue; }
    if (!l.trim()) { i++; continue; }
    const p = []; while (i < L.length && L[i].trim() && !/^\s*(\||#{1,4}\s|[-*•]\s|\d+[.)]\s|\[\[chart:)/.test(L[i])) p.push(L[i++]); h += `<p>${inl(p.join(' '))}</p>`;
  }
  return h;
};
const drawCharts = (node, charts) => node.querySelectorAll('.aich').forEach(d => { const c = charts[d.dataset.c]; if (!c || d.dataset.done) return; d.dataset.done = 1; d.innerHTML = `<div class="cap">${esc(c.title)}</div><div class="aicg"></div>${c.series.length > 1 ? U.legend(c.series.map(s => [s.name, s.color, s.type === 'line' ? 1 : 0])) : ''}`; try { U.chart(d.querySelector('.aicg'), { cats: c.cats, series: c.series, h: 220, stacked: c.stacked, pct: c.pct, fmt: c.pct ? v => v.toFixed(0) + '%' : undefined, tfmt: c.pct ? v => U.pct(v) : undefined }); } catch (e) { d.textContent = 'Chart could not be drawn.'; } });

/* ---------- conversations: per company (in its record) and per person ---------- */
const convs = () => { const c = A.cfg(); c.ai = c.ai || {}; const u = A.user().id; c.ai[u] = c.ai[u] || []; return c.ai[u]; };
const saveConv = async () => { const L = convs(); while (L.length > 30) L.shift(); L.forEach(cv => { if (cv.m.length > 60) cv.m = cv.m.slice(-60); }); try { await A.saveCfg(); } catch (e) { } };

/* ---------- system prompt ---------- */
const SYS = () => `You are the financial and business analyst inside an MIS and accounting app that reads the company's Tally books. You are talking with the company's finance team about ${A.M.company}. Today the top bar selects ${A.periodLabel()}; use that period unless the user asks for another.

How you work:
- Get every figure from the tools. Call get_context first in a conversation, then the tools you need. Never invent, estimate or remember a number that no tool returned. If the data is not available (budget, units, ageing, SKU lines, a month not loaded), say so plainly and say what would make it available.
- You may do arithmetic on tool figures; show the basis briefly (e.g. "₹12.4 L ÷ ₹1.16 Cr = 10.7%").
- For what-ifs, break-even, target margins and working capital needs, use the scenario and planning tools (planning kind=break_even or kind=working_capital): they calculate from the books with stated assumptions. Report their assumptions.
- Amounts are Indian rupees. Write them as ₹ with lakh (L) and crore (Cr), e.g. ₹4.91 Cr, ₹43.1 L, ₹8,450. Percentages to one decimal.
- You are read-only. You cannot post entries or change data; suggest where in the app to look (links like [Profit & Loss](#/pl), [Balance Sheet](#/bs), [Cash Flow](#/cfs), [MIS](#/mis), [Channel P&L](#/bmis/channels), [Unit Economics](#/ue), [Customer-wise Sales](#/sales), [Receivables](#/ar), [AR Ageing](#/ar/ageing), [Payables](#/ap), [SKU Sales & COGS](#/sku/sales), [Stock updates](#/adjust/stock)).

How you answer:
- Short factual questions: a direct answer with the figures, then one or two lines of context.
- Analysis questions (why, what should we do, how to improve, what if): use these headings, each brief:
  **Current position** (actual figures from the books) · **Reason / root cause** (from the data; say when a cause is a likely explanation rather than shown by the data) · **Impact** · **Possible solutions** · **Expected outcome** (mark every number here "Estimate", never as guaranteed) · **Risks and consequences**.
- Label clearly what is from the books, what is your analysis, what is an estimate and what is an assumption. End analysis answers with a one-line "Basis:" naming the period and the data used.
- Use a small markdown table when comparing several figures. Use show_chart when a trend or comparison is clearer as a chart (at most two per answer).
- Be concise and practical; no filler, no repeated disclaimers.`;

/* ---------- the AI Assistant page ---------- */
let sampleP = null;
const getSample = () => { if (!window.claude || !window.claude.use) return Promise.resolve(null); return sampleP || (sampleP = Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 12000))]).catch(() => null)); };
const busy = { on: false, ctl: null };
P.ai = (el, id) => {
  const M = A.M; const L = convs(); let cv = L.find(c => c.id === (P._aiConv || id)) || null;
  const sev = { high: 'p-bad', med: 'p-warn', info: '' };
  const F = AIX.findings();
  el.innerHTML = `<div class="view aiv"><div class="phx"><div class="ph"><h1>AI Assistant</h1><p>${esc(M.company)} · ${esc(A.periodLabel())}</p></div><div class="ctrls"><button class="btn sm" id="ainew">${I.plus || '+'} New conversation</button></div></div>
  <div class="aiw"><aside class="aih" id="aih" aria-label="Conversations"></aside>
  <section class="aim"><div class="aimsg" id="aimsg" aria-live="polite">${cv && cv.m.length ? '' : `<div class="aihome"><h2>Ask anything about ${esc(M.company)}</h2><p class="mut">Answers use the books loaded here for the selected period; every figure is traced to the report it comes from.</p>
    <div class="aisq">${suggest().map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    ${F.length ? `<div class="aifind"><div class="cap">What the books show · ${esc(A.periodLabel())}</div>${F.map((f, k) => `<div class="aif"><span class="pill ${sev[f.sev]}">${f.sev === 'high' ? 'Act' : f.sev === 'med' ? 'Review' : 'Note'}</span><div><b>${esc(f.t)}</b><p>${esc(f.d)}</p><div class="aifa">${f.q ? `<button class="lnk" data-q="${esc(f.q)}">Ask the AI Assistant</button>` : ''}${f.go ? `<a class="lnk" href="${f.go}">Open report</a>` : ''}</div></div></div>`).join('')}<p class="hint">Computed from the books, not by AI.</p></div>` : ''}</div>`}</div>
  <form class="aiin" id="aiform"><textarea id="aiq" rows="1" placeholder="Ask anything about your business..." aria-label="Ask the AI Assistant"></textarea><button class="btn pri" id="aisend" type="submit">Ask</button></form>
  <p class="aidis">The AI Assistant reads this company's books through the app; it cannot change them. Analysis and estimates are AI-generated: check important figures in the reports linked.</p></section></div></div>`;
  const box = $('#aimsg'), q = $('#aiq'), form = $('#aiform');
  const hist = () => { const h = $('#aih'); if (!h) return; h.innerHTML = '<div class="cap">Conversations</div>' + (L.length ? L.slice().reverse().map(c => `<div class="aihi${cv && c.id === cv.id ? ' on' : ''}"><button class="aiho" data-id="${esc(c.id)}" title="${esc(c.t)}"><span>${esc(c.t)}</span><small>${esc(new Date(c.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</small></button><button class="aihx" data-del="${esc(c.id)}" aria-label="Delete conversation ${esc(c.t)}" title="Delete">×</button></div>`).join('') : '<p class="hint">Your questions and answers are kept here, for this company and this person.</p>');
    h.querySelectorAll('.aiho').forEach(b => b.onclick = () => { if (busy.on) return; P._aiConv = b.dataset.id; A.route(); });
    h.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const c = L.find(x => x.id === b.dataset.del); const ok = await U.modal({ title: 'Delete this conversation?', ok: 'Delete', danger: true, body: `<p class="mlead">“${esc(c.t)}” will be removed for you on this company. Nothing in the books changes.</p>` }); if (!ok) return; L.splice(L.indexOf(c), 1); if (P._aiConv === c.id) P._aiConv = null; await saveConv(); A.route(); }); };
  hist();
  const show = (msg, i) => {
    const d = document.createElement('div'); d.className = 'aimx ' + (msg.r === 'u' ? 'u' : 'a');
    if (msg.r === 'u') d.innerHTML = `<div class="aib">${esc(msg.text)}</div>`;
    else { d.innerHTML = `<div class="aib">${msg.err ? `<div class="notice bad">${esc(msg.text)}</div>` : md(msg.text, msg.charts)}</div>${msg.trace && msg.trace.length ? `<details class="aitr"><summary>Data used · ${msg.trace.length} ${msg.trace.length > 1 ? 'reads' : 'read'} from the books</summary><ul>${msg.trace.map(t => `<li><b>${esc(t.l)}</b>${t.p ? ` · ${esc(t.p)}` : ''}${t.e ? ` <span class="bad">${esc(t.e)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}${msg.err ? '' : `<div class="aiact"><span class="pill">AI analysis</span><button class="lnk" data-copy>Copy</button></div>`}`;
      drawCharts(d, msg.charts || {}); const cp = d.querySelector('[data-copy]'); if (cp) cp.onclick = () => copy(msg.text, cp); }
    box.appendChild(d); return d;
  };
  if (cv && cv.m.length) cv.m.forEach(show);
  const toEnd = () => { box.scrollTop = box.scrollHeight; };
  if (cv && cv.m.length) setTimeout(toEnd, 0);
  const grow = () => { q.style.height = 'auto'; q.style.height = Math.min(180, q.scrollHeight) + 'px'; };
  q.oninput = grow; q.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  const ask = async text => {
    text = String(text || '').trim(); if (!text || busy.on) return;
    if (!cv) { cv = { id: 'c' + Date.now().toString(36), t: text.length > 60 ? text.slice(0, 57) + '…' : text, at: new Date().toISOString(), m: [] }; L.push(cv); P._aiConv = cv.id; const home = box.querySelector('.aihome'); if (home) home.remove(); hist(); }
    const um = { r: 'u', text, at: new Date().toISOString() }; cv.m.push(um); show(um); q.value = ''; grow();
    const pend = document.createElement('div'); pend.className = 'aimx a'; pend.innerHTML = '<div class="aib"><p class="aiwait"><span class="dots"><i></i><i></i><i></i></span> <span class="aist">Reading your books…</span></p></div>'; box.appendChild(pend); toEnd();
    busy.on = true; $('#aisend').disabled = true; $('#aisend').textContent = 'Stop'; $('#aisend').disabled = false;
    const ctx = { charts: {}, trace: [] }; const ctl = new AbortController(); busy.ctl = ctl;
    const sample = await getSample();
    const fail = async msg => { pend.remove(); const am = { r: 'a', err: true, text: msg, at: new Date().toISOString() }; cv.m.push(am); show(am); toEnd(); await saveConv(); };
    try {
      if (!sample) { await fail('The AI Assistant needs Claude to answer questions, and Claude is not available in this view. The findings on the home screen are computed from the books and still work. Open the app on claude.ai or in the Claude desktop app to ask questions.'); return; }
      const hist = cv.m.filter(m => !m.err).slice(-12).map(m => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.text }));
      const msgs = [{ role: 'user', content: SYS() + '\n\nFirst question follows.' }, { role: 'assistant', content: 'Understood. I will use only figures returned by the tools.' }].concat(hist);
      const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: async input => {
        input = input || {}; const tr = { l: t.label, p: input.from || input.to || input.as_at ? [input.from, input.to || input.as_at].filter(Boolean).join(' to ') : (input.kind || input.search || input.query || input.head || '') }; ctx.trace.push(tr);
        const s = pend.querySelector('.aist'); if (s) s.textContent = `Reading ${t.label.toLowerCase()}…`;
        try { const r = t.run(input, ctx); return r; } catch (e) { tr.e = e.message; return { error: e.message }; } } }));
      let lastText = '';
      const res = await sample(msgs, { tools, modelTier: 'default', cache: false, signal: ctl.signal, onText: ({ text }) => { lastText = text; const b = pend.querySelector('.aib'); if (b && text && text !== 'Thinking...') { b.innerHTML = md(text, ctx.charts); drawCharts(b, ctx.charts); toEnd(); } } });
      const out = (res && res.text) || lastText; pend.remove();
      const am = { r: 'a', text: out + (res && res.truncated ? '\n\n_The answer was cut short. Ask a narrower question for the rest._' : ''), trace: ctx.trace, charts: ctx.charts, at: new Date().toISOString() };
      cv.m.push(am); cv.at = am.at; show(am); toEnd(); await saveConv();
    } catch (e) {
      const c = e && e.code; const msg = c === 'not_granted' ? 'AI Assistant needs your permission to ask Claude. Ask again and allow it when prompted.' : c === 'rate_limited' ? 'Claude is busy right now (rate limit). Wait a minute and ask again.' : (e && e.name === 'AbortError') || c === 'aborted' ? 'Stopped.' : `AI Assistant could not answer: ${(e && e.message) || 'unknown error'}.`;
      if (e && e.text) { pend.remove(); const am = { r: 'a', text: e.text + '\n\n_' + msg + '_', trace: ctx.trace, charts: ctx.charts, at: new Date().toISOString() }; cv.m.push(am); show(am); await saveConv(); }
      else await fail(msg);
    } finally { busy.on = false; busy.ctl = null; const b = $('#aisend'); if (b) { b.textContent = 'Ask'; b.disabled = false; } }
  };
  form.onsubmit = e => { e.preventDefault(); if (busy.on && busy.ctl) { busy.ctl.abort(); return; } ask(q.value); };
  el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => ask(b.dataset.q));
  $('#ainew').onclick = () => { P._aiConv = null; A.route(); };
  let pre = null; try { pre = sessionStorage.getItem(A.prefKey('cb-ai-q')); sessionStorage.removeItem(A.prefKey('cb-ai-q')); } catch (e) { }
  if (pre) { P._aiConv = null; cv = null; ask(pre); } else setTimeout(() => q.focus(), 0);
};
const copy = async (text, btn) => { let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e2) { } t.remove(); } if (btn) { btn.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { btn.textContent = 'Copy'; }, 1500); } };
AIX.TOOLS = TOOLS; AIX.md = md; AIX.suggest = suggest;
})();
