/* Company MIS (layer 2): per-company report templates computed from the same ledgers as the
   statutory statements. A template only regroups and relabels; it never changes a ledger
   amount, and its profit line is reconciled to the statutory profit for every column. */
(function (root) {
'use strict';
const E = root.E || (typeof require !== 'undefined' ? require('./engine.js') : null);
const BM = {};

/* ---------- formulas: + - * / ( ) numbers, line keys, and `months` ---------- */
const tok = s => { const t = []; const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(.))/g; let m; while ((m = re.exec(s)) && m[0]) { if (m[1]) t.push({ n: +m[1] }); else if (m[2]) t.push({ id: m[2] }); else if (m[3].trim()) t.push({ op: m[3] }); } return t; };
BM.parse = s => {
  const t = tok(String(s || '')); let i = 0;
  const peek = () => t[i], take = () => t[i++];
  const fac = () => { const x = take(); if (!x) throw new Error('Formula ends too early'); if (x.n != null) return x; if (x.id) return x; if (x.op === '(') { const e = expr(); if (!take() || t[i - 1].op !== ')') throw new Error('Missing )'); return e; } if (x.op === '-') return { neg: fac() }; throw new Error(`Unexpected “${x.op}”`); };
  const term = () => { let a = fac(); while (peek() && (peek().op === '*' || peek().op === '/')) { const o = take().op; a = { o, a, b: fac() }; } return a; };
  const expr = () => { let a = term(); while (peek() && (peek().op === '+' || peek().op === '-')) { const o = take().op; a = { o, a, b: term() }; } return a; };
  const e = expr(); if (i < t.length) throw new Error(`Unexpected “${t[i].op || t[i].id || t[i].n}”`); return e;
};
BM.refs = s => { try { return [...new Set(tok(s).filter(x => x.id).map(x => x.id))]; } catch (e) { return []; } };
/* top-level additive terms, for drilling into a total */
BM.terms = s => { const out = []; const walk = (n, sg) => { if (n.o === '+' || n.o === '-') { walk(n.a, sg); walk(n.b, n.o === '-' ? -sg : sg); } else if (n.neg) walk(n.neg, -sg); else if (n.id) out.push([n.id, sg]); else out.push([null, sg, n]); }; try { walk(BM.parse(s), 1); } catch (e) { } return out; };
const ev = (n, get) => { if (n.n != null) return n.n; if (n.id) return get(n.id); if (n.neg) { const v = ev(n.neg, get); return v == null ? null : -v; }
  const a = ev(n.a, get), b = ev(n.b, get); if (a == null || b == null) return null;
  switch (n.o) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return Math.abs(b) < 1e-9 ? null : a / b; } return null; };

/* ---------- built-in templates: by kind of business, never by company. A company's own format comes from its
   reference MIS (mref.js) and is stored with that company ---------- */
/* line types: sec (heading), map (ledgers by rules), calc (formula), gst (GST charged on sales),
   stock (open/close from Tally), bal (balance-sheet heads: close, open or burn), manual (typed in, not in Tally) */
const R = (o) => o; /* rule: { g: group, re: ledger-name pattern, h: statutory head, ch: channel } */
BM.LINE_TYPES = { sec: 'Heading', map: 'Ledgers (by mapping)', calc: 'Formula', gst: 'GST on sales', stock: 'Stock from Tally', bal: 'Balance-sheet head', ext: 'External file (data folder)', manual: 'Entered (not in Tally)' };
BM.FMTS = { '': 'Normal', b: 'Bold', tot: 'Subtotal', strong: 'Key total', pct: 'Percentage', x: 'Number (months)', n: 'Plain number', ind: 'Indented', hide: 'Hidden (used in formulas)' };
BM.BIZ = { trading: 'Trading / retail', manufacturing: 'Manufacturing', services: 'Services', consumer: 'Consumer brand (D2C, marketplaces, quick commerce)', other: 'Other / general' };
BM.defaults = () => [general('general', 'Company MIS', 'Revenue to profit after tax for any company, with cash and runway.', {}),
  general('manufacturing', 'Manufacturing MIS', 'Materials, factory cost, overheads and profit.', { pur: 'Raw materials purchased', dex: 'Factory and production costs', cogs: 'Cost of production sold' }),
  general('services', 'Services MIS', 'Fees, cost of delivery, overheads and profit.', { rev: 'Fees and service revenue', pur: 'Bought-in services and materials', dex: 'Direct delivery costs', cogs: 'Cost of delivery', gp: 'Gross contribution' }), consumer(), channelMis(), schedule3()];
/* the templates a new company starts with; the others can be added in Configure MIS */
BM.startSet = biz => { const ids = { manufacturing: ['manufacturing'], services: ['services'], consumer: ['consumer', 'channel'] }[biz] || ['general']; return { list: BM.defaults().filter(T => ids.includes(T.id) || T.id === 'schedule3'), active: { pl: ids[0], bs: 'schedule3' } }; };
const general = (id, name, desc, L) => ({ id, name, brand: '', desc, recon: 'pat', rev: 1, kpis: ['rev', 'gp', 'gpp', 'ebitda', 'pat', 'cash'],
  lines: [
    { k: 'rev', l: L.rev || 'Net revenue', t: 'map', sign: -1, fmt: 'strong', rules: [R({ h: 'sales' }), R({ h: 'disc' }), R({ h: 'ret' })] },
    { k: 's_cost', l: L.cogs || 'Cost of sales', t: 'sec' },
    { k: 'os', l: 'Opening stock', t: 'stock', which: 'open', fmt: 'ind' }, { k: 'pur', l: L.pur || 'Purchases', t: 'map', fmt: 'ind', rules: [R({ h: 'purch' })] }, { k: 'dex', l: L.dex || 'Direct expenses', t: 'map', fmt: 'ind', rules: [R({ h: 'dexp' })] }, { k: 'cs', l: 'Less: closing stock', t: 'stock', which: 'close', fmt: 'ind' },
    { k: 'cogs', l: 'Total ' + (L.cogs || 'Cost of sales').toLowerCase(), t: 'calc', f: 'os + pur + dex - cs', fmt: 'tot' },
    { k: 'gp', l: L.gp || 'Gross profit', t: 'calc', f: 'rev - cogs', fmt: 'strong' }, { k: 'gpp', l: (L.gp || 'Gross profit') + ' %', t: 'calc', f: 'gp / rev', fmt: 'pct' },
    { k: 's_oh', l: 'Operating expenses', t: 'sec' }, ...E.OPEX.map(h => ({ k: h, l: E.HEADS[h].l, t: 'map', fmt: 'ind', rules: [R({ h })] })), { k: 'opex', l: 'Total operating expenses', t: 'calc', f: E.OPEX.join(' + '), fmt: 'tot' },
    { k: 'ebitda', l: 'EBITDA', t: 'calc', f: 'gp - opex', fmt: 'strong' }, { k: 'ebp', l: 'EBITDA %', t: 'calc', f: 'ebitda / rev', fmt: 'pct' },
    { k: 'oinc', l: 'Other income', t: 'map', sign: -1, rules: [R({ h: 'oinc' })] }, { k: 'dep', l: 'Depreciation', t: 'map', rules: [R({ h: 'dep' })] }, { k: 'fin', l: 'Finance cost', t: 'map', rules: [R({ h: 'fin' })] },
    { k: 'pbt', l: 'Profit before tax', t: 'calc', f: 'ebitda + oinc - dep - fin', fmt: 'strong' }, { k: 'tax', l: 'Tax', t: 'map', rules: [R({ h: 'tax' })] }, { k: 'pat', l: 'Profit after tax', t: 'calc', f: 'pbt - tax', fmt: 'tot' }, { k: 'patp', l: 'Profit after tax %', t: 'calc', f: 'pat / rev', fmt: 'pct' },
    { k: 's_cash', l: 'Cash', t: 'sec' }, { k: 'cash', l: 'Cash and bank (closing)', t: 'bal', heads: ['cash'], mode: 'close' }, { k: 'burn', l: 'Cash used in the period', t: 'bal', heads: ['cash'], mode: 'burn' }, { k: 'run', l: 'Runway (months)', t: 'calc', f: 'cash / (burn / months)', fmt: 'x' }
  ] });
const consumer = () => ({ id: 'consumer', name: 'Consumer brand MIS', brand: '', desc: 'MRP to net sales, COGS, gross margin, net margin, contribution margin, EBITDA, PBT and cash runway.', recon: 'pat', rev: 1,
  kpis: ['net', 'gmp', 'cmp', 'ebitda', 'pbt', 'run'],
  lines: [
    { k: 's_rev', l: 'Sales', t: 'sec' },
    { k: 'mrp', l: 'MRP SALES', t: 'manual', fmt: 'b', note: 'MRP value of goods sold is not recorded in Tally. Enter it per month in Configure › Entered values.' },
    { k: 'chm', l: '(-) Channel Margin / Discounts', t: 'calc', f: 'mrp - gross', fmt: 'ind' },
    { k: 'gross', l: 'GROSS SALES', t: 'calc', f: 'sal + gst', fmt: 'tot' },
    { k: 'gst', l: '(-) GST', t: 'gst', fmt: 'ind' },
    { k: 'sal', l: 'Sales invoiced (excl. GST)', t: 'map', sign: -1, cnTo: 'ret', fmt: 'hide', rules: [R({ h: 'sales' })] },
    { k: 'ret', l: '(-) Sales Returns', t: 'map', fmt: 'ind', rules: [R({ h: 'ret' })], note: 'Credit notes against sales ledgers, plus any sales-return ledgers.' },
    { k: 'disc', l: '(-) Discounts', t: 'map', fmt: 'ind', rules: [R({ h: 'disc' })] },
    { k: 'ship', l: '(+) Other Income (Shipping income)', t: 'map', sign: -1, fmt: 'ind', rules: [R({ g: 'Shipping Sales' }), R({ re: 'shipping (income|sales|charges recovered)', h: 'sales' })] },
    { k: 'net', l: 'NET SALES', t: 'calc', f: 'gross - gst - ret - disc + ship', fmt: 'strong' },
    { k: 's_cogs', l: 'Cost of goods sold', t: 'sec' },
    { k: 'os', l: 'Opening Stock', t: 'stock', which: 'open', fmt: 'ind' },
    { k: 'pur', l: 'Add: Purchase', t: 'map', fmt: 'ind', rules: [R({ h: 'purch' })] },
    { k: 'dex', l: 'Add: Direct Expense (Including Factory Cost)', t: 'map', fmt: 'ind', rules: [R({ h: 'dexp' })] },
    { k: 'cs', l: 'Less: Closing Stock', t: 'stock', which: 'close', fmt: 'ind' },
    { k: 'cogs', l: 'COGS', t: 'calc', f: 'os + pur + dex - cs', fmt: 'tot' },
    { k: 'inlog', l: 'Inward Logistics', t: 'map', rules: [R({ g: 'Inward Logistics' }), R({ re: 'inward' })] },
    { k: 'gm', l: 'Gross Margin', t: 'calc', f: 'net - cogs - inlog', fmt: 'strong' },
    { k: 'gmp', l: 'GM %', t: 'calc', f: 'gm / net', fmt: 'pct' },
    { k: 'outlog', l: 'Outward Logistics', t: 'map', rules: [R({ g: 'Outward Logistics Expense' }), R({ g: 'Transportation & Logistics' }), R({ h: 'log' })] },
    { k: 'dpc', l: 'Distribution Partner Cost', t: 'map', rules: [R({ re: 'distribut(or|ion) (partner|margin|commission)' })] },
    { k: 'nm', l: 'Net Margin (NM) / CM1', t: 'calc', f: 'gm - outlog - dpc', fmt: 'tot' },
    { k: 'nmp', l: 'NM %', t: 'calc', f: 'nm / net', fmt: 'pct' },
    { k: 'pm', l: 'Performance Marketing (Own Website)', t: 'map', rules: [R({ re: 'performance|social media|meta ads|facebook|google ads|instagram' })] },
    { k: 'bb', l: 'Brand Building Costs', t: 'map', rules: [R({ re: 'brand building|influencer|sampling|\\bpr\\b|celebrity|shoot' })] },
    { k: 'mk', l: 'Marketing Expense', t: 'map', rules: [R({ g: 'Marketing Expenses' }), R({ h: 'mkt' })] },
    { k: 'chs', l: 'Channel Spends', t: 'calc', f: 'oim + nme + ado', fmt: 'b' },
    { k: 'oim', l: 'Off-invoice Margin', t: 'map', fmt: 'ind', rules: [R({ g: 'Off Invoice Margins' }), R({ re: 'brand funded|off.?invoice' })] },
    { k: 'nme', l: 'Non-margin exp.', t: 'map', fmt: 'ind', rules: [R({ g: 'Non-margin exp.' })] },
    { k: 'ado', l: 'Channel advertising and fees', t: 'map', fmt: 'ind', rules: [R({ g: 'Channel Spends' })] },
    { k: 'cm', l: 'Contribution Margin (CM) / CM2', t: 'calc', f: 'nm - pm - bb - mk - chs', fmt: 'strong' },
    { k: 'cmp', l: 'CM %', t: 'calc', f: 'cm / net', fmt: 'pct' },
    { k: 's_oh', l: 'Overheads', t: 'sec' },
    { k: 'rent', l: 'Rent and Utilities', t: 'map', rules: [R({ g: 'Rent and Utilities' }), R({ h: 'rent' })] },
    { k: 'salc', l: 'Salary Cost', t: 'map', rules: [R({ g: 'Employees Expense' }), R({ h: 'emp' })] },
    { k: 'corp', l: 'Corporate Overheads', t: 'map', rules: [R({ g: 'Corporate Overheads' }), R({ g: 'Finance Charges' }), R({ h: 'admin' }), R({ h: 'soft' }), R({ h: 'oexp' })] },
    { k: 'legal', l: 'Legal and Professional Fee Expense', t: 'map', rules: [R({ g: 'Legal and Professional Fees Expense' }), R({ h: 'prof' })] },
    { k: 'fx', l: 'Foreign Exchange', t: 'map', rules: [R({ re: 'foreign exchange|forex|exchange (gain|loss|difference)' })] },
    { k: 'dmg', l: 'Damaged Goods Written Off', t: 'map', rules: [R({ re: 'damage|expired|stock written off|goods written off' })] },
    { k: 'bad', l: 'Bad debts written off', t: 'map', rules: [R({ re: 'bad debt' })] },
    { k: 'ebitda', l: 'EBITDA', t: 'calc', f: 'cm - rent - salc - corp - legal - fx - dmg - bad', fmt: 'strong' },
    { k: 'ebp', l: 'EBITDA %', t: 'calc', f: 'ebitda / net', fmt: 'pct' },
    { k: 'dep', l: 'Depreciation + Amortisation', t: 'map', rules: [R({ h: 'dep' })] },
    { k: 'ote', l: 'One Time Expenses', t: 'calc', f: 'frf + rnd', fmt: 'b' },
    { k: 'frf', l: 'Fund Raise Fees', t: 'map', fmt: 'ind', rules: [R({ re: 'fund ?rais' })] },
    { k: 'rnd', l: 'R&D', t: 'map', fmt: 'ind', rules: [R({ re: 'research|r ?& ?d\\b|r and d' })] },
    { k: 'ii', l: 'Interest & Other Income', t: 'map', sign: -1, rules: [R({ h: 'oinc' })] },
    { k: 'ie', l: 'Interest Expenses', t: 'map', rules: [R({ g: 'Interest Expense (G)' }), R({ h: 'fin' })] },
    { k: 'pbt', l: 'PBT', t: 'calc', f: 'ebitda - dep - ote + ii - ie', fmt: 'strong' },
    { k: 'pbtp', l: 'PBT %', t: 'calc', f: 'pbt / net', fmt: 'pct' },
    { k: 'tax', l: 'Tax', t: 'map', rules: [R({ h: 'tax' })] },
    { k: 'pat', l: 'PAT', t: 'calc', f: 'pbt - tax', fmt: 'tot' },
    { k: 's_cash', l: 'Cash', t: 'sec' },
    { k: 'burn', l: 'Net Burn (cash used)', t: 'bal', heads: ['cash'], mode: 'burn', note: 'Fall in cash and bank balances over the period (negative = cash generated).' },
    { k: 'cash', l: 'Cash & Bank Balance', t: 'bal', heads: ['cash'], mode: 'close' },
    { k: 'run', l: 'Runway (months)', t: 'calc', f: 'cash / (burn / months)', fmt: 'x', note: 'Closing cash divided by average monthly burn; blank when the period generated cash.' }
  ] });
const channelMis = () => ({ id: 'channel', name: 'Channel MIS', brand: '', desc: 'Revenue by channel group, cost of goods by nature, channel costs, contribution after marketing, overheads, EBITDA and cash.', recon: 'pat', rev: 1,
  kpis: ['rev', 'gmp', 'ccp', 'cm2p', 'ebitda', 'cash'],
  lines: [
    { k: 's_rev', l: 'Revenue by channel', t: 'sec' },
    { k: 'qc', l: 'Quick commerce', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'sales', ch: 'Zepto' }), R({ h: 'sales', ch: 'Blinkit' }), R({ h: 'sales', ch: 'Swiggy Instamart' }), R({ h: 'sales', ch: 'BigBasket' })] },
    { k: 'mp', l: 'Marketplaces', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'sales', ch: 'Amazon' }), R({ h: 'sales', ch: 'Flipkart' })] },
    { k: 'd2c', l: 'Own website', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'sales', ch: 'Own Website / Shopify' })] },
    { k: 'b2b', l: 'B2B, offline & other', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'sales' }), R({ h: 'disc' }), R({ h: 'ret' })] },
    { k: 'exp', l: 'Exports', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'sales', ch: 'Exports' })] },
    { k: 'ship', l: 'Shipping income', t: 'map', sign: -1, fmt: 'ind', rules: [R({ g: 'Shipping Sales' })] },
    { k: 'rev', l: 'Net revenue', t: 'calc', f: 'qc + mp + d2c + b2b + exp + ship', fmt: 'strong' },
    { k: 's_cogs', l: 'Cost of goods', t: 'sec' },
    { k: 'mat', l: 'Raw materials purchased', t: 'map', fmt: 'ind', rules: [R({ h: 'purch' })] },
    { k: 'pack', l: 'Packaging', t: 'map', fmt: 'ind', rules: [R({ h: 'dexp', re: 'packag' })] },
    { k: 'fac', l: 'Factory wages & overheads', t: 'map', fmt: 'ind', rules: [R({ h: 'dexp' })] },
    { k: 'os', l: 'Opening stock', t: 'stock', which: 'open', fmt: 'hide' },
    { k: 'cs', l: 'Closing stock', t: 'stock', which: 'close', fmt: 'hide' },
    { k: 'dstk', l: 'Change in inventory', t: 'calc', f: 'os - cs', fmt: 'ind' },
    { k: 'cogs', l: 'Cost of goods sold', t: 'calc', f: 'mat + pack + fac + dstk', fmt: 'tot' },
    { k: 'gm', l: 'Gross margin', t: 'calc', f: 'rev - cogs', fmt: 'strong' },
    { k: 'gmp', l: 'Gross margin %', t: 'calc', f: 'gm / rev', fmt: 'pct' },
    { k: 's_ch', l: 'Channel costs (margins, platform fees, ads)', t: 'sec' },
    { k: 'chc', l: 'Total channel costs', t: 'map', fmt: 'tot', rules: [R({ g: 'Channel Spends' })] },
    { k: 'lgi', l: 'Inward logistics', t: 'map', rules: [R({ g: 'Inward Logistics' })] },
    { k: 'lgo', l: 'Outward logistics & freight', t: 'map', rules: [R({ g: 'Transportation & Logistics' }), R({ h: 'log' })] },
    { k: 'cc', l: 'Channel contribution', t: 'calc', f: 'gm - chc - lgi - lgo', fmt: 'strong' },
    { k: 'ccp', l: 'Channel contribution %', t: 'calc', f: 'cc / rev', fmt: 'pct' },
    { k: 'mkt', l: 'Brand marketing', t: 'map', rules: [R({ g: 'Marketing Expenses' }), R({ h: 'mkt' })] },
    { k: 'cm2', l: 'Contribution after marketing', t: 'calc', f: 'cc - mkt', fmt: 'strong' },
    { k: 'cm2p', l: 'Contribution after marketing %', t: 'calc', f: 'cm2 / rev', fmt: 'pct' },
    { k: 's_oh', l: 'Overheads', t: 'sec' },
    { k: 'ppl', l: 'People', t: 'map', fmt: 'ind', rules: [R({ h: 'emp' })] },
    { k: 'ofc', l: 'Rent, utilities & office', t: 'map', fmt: 'ind', rules: [R({ h: 'rent' }), R({ h: 'admin' }), R({ h: 'soft' }), R({ h: 'oexp' })] },
    { k: 'prof', l: 'Professional & legal', t: 'map', fmt: 'ind', rules: [R({ h: 'prof' })] },
    { k: 'oh', l: 'Total overheads', t: 'calc', f: 'ppl + ofc + prof', fmt: 'tot' },
    { k: 'ebitda', l: 'EBITDA', t: 'calc', f: 'cm2 - oh', fmt: 'strong' },
    { k: 'ebp', l: 'EBITDA %', t: 'calc', f: 'ebitda / rev', fmt: 'pct' },
    { k: 'oinc', l: 'Other income', t: 'map', sign: -1, rules: [R({ h: 'oinc' })] },
    { k: 'dep', l: 'Depreciation', t: 'map', rules: [R({ h: 'dep' })] },
    { k: 'fin', l: 'Finance cost', t: 'map', rules: [R({ h: 'fin' })] },
    { k: 'pbt', l: 'Profit before tax', t: 'calc', f: 'ebitda + oinc - dep - fin', fmt: 'strong' },
    { k: 'tax', l: 'Tax', t: 'map', rules: [R({ h: 'tax' })] },
    { k: 'pat', l: 'Profit after tax', t: 'calc', f: 'pbt - tax', fmt: 'tot' },
    { k: 's_cash', l: 'Cash', t: 'sec' },
    { k: 'cash', l: 'Cash & bank (closing)', t: 'bal', heads: ['cash'], mode: 'close' },
    { k: 'burn', l: 'Cash used in the period', t: 'bal', heads: ['cash'], mode: 'burn' },
    { k: 'run', l: 'Runway (months)', t: 'calc', f: 'cash / (burn / months)', fmt: 'x' }
  ] });
const schedule3 = () => ({ id: 'schedule3', kind: 'bs', name: 'Balance Sheet (Schedule III)', brand: '', desc: 'Balance sheet in the Schedule III format, month-end by month-end.', recon: 'diff', rev: 1,
  kpis: ['shf', 'tp', 'tr', 'cce', 'ta'],
  lines: [
    { k: 's_el', l: 'I. EQUITY AND LIABILITIES', t: 'sec' },
    { k: 's_sf', l: "(A) Shareholders' Funds", t: 'sec' },
    { k: 'cap', l: '(1) Share Capital', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'cap' })] },
    { k: 'resl', l: 'Reserves (ledgers)', t: 'map', sign: -1, fmt: 'hide', rules: [R({ h: 'res' })] },
    { k: 'plres', l: 'Profit & Loss balance', t: 'bal', heads: ['plres'], mode: 'close', fmt: 'hide' },
    { k: 'res', l: '(2) Reserves and Surplus', t: 'calc', f: 'resl + plres', fmt: 'ind' },
    { k: 'warr', l: '(3) Money received against share warrants', t: 'map', sign: -1, fmt: 'ind', rules: [R({ re: 'warrant' })] },
    { k: 'shf', l: "Total Shareholders' Funds", t: 'calc', f: 'cap + res + warr', fmt: 'tot' },
    { k: 's_ncl', l: '(B) Non-Current Liabilities', t: 'sec' },
    { k: 'ltb', l: '(1) Long-term Borrowings', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'borr' })] },
    { k: 'ncl', l: 'Total Non-Current Liabilities', t: 'calc', f: 'ltb', fmt: 'tot' },
    { k: 's_cl', l: '(C) Current Liabilities', t: 'sec' },
    { k: 'stb', l: '(1) Short-term Borrowings', t: 'map', sign: -1, fmt: 'ind', rules: [R({ re: 'short.?term (loan|borrow)' })] },
    { k: 'tp', l: '(2) Trade Payables', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'pay' })] },
    { k: 'stp', l: '(3) Short term Provisions', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'prov' })] },
    { k: 'ocl', l: '(4) Other Current Liabilities', t: 'map', sign: -1, fmt: 'ind', rules: [R({ h: 'ocl' }), R({ h: 'stat' }), R({ h: 'dt' })] },
    { k: 'cl', l: 'Total Current Liabilities', t: 'calc', f: 'stb + tp + stp + ocl', fmt: 'tot' },
    { k: 'tel', l: 'TOTAL', t: 'calc', f: 'shf + ncl + cl', fmt: 'strong' },
    { k: 's_as', l: 'II. ASSETS', t: 'sec' },
    { k: 's_nca', l: '(A) Non-Current Assets', t: 'sec' },
    { k: 'ppe', l: '(1) Property, Plant & Equipment (Net Block)', t: 'map', fmt: 'ind', rules: [R({ h: 'fa' })] },
    { k: 'nci', l: '(2) Non-Current Investments', t: 'map', fmt: 'ind', rules: [R({ h: 'inv' })] },
    { k: 'dta', l: '(3) Deferred Tax Assets (Net)', t: 'map', fmt: 'ind', rules: [R({ re: 'deferred tax asset' })] },
    { k: 'ltla', l: '(4) Long-term Loans & Advances', t: 'map', fmt: 'ind', rules: [R({ re: 'long.?term (loan|advance)' })] },
    { k: 'onca', l: '(5) Other Non-Current Assets', t: 'map', fmt: 'ind', rules: [R({ re: 'security deposit|non.?current' })] },
    { k: 'nca', l: 'Total Non-Current Assets', t: 'calc', f: 'ppe + nci + dta + ltla + onca', fmt: 'tot' },
    { k: 's_ca', l: '(B) Current Assets', t: 'sec' },
    { k: 'stkl', l: 'Stock ledgers', t: 'map', fmt: 'hide', rules: [R({ h: 'stock' })] },
    { k: 'cstk', l: 'Closing stock', t: 'bal', heads: ['closingStock'], mode: 'close', fmt: 'hide' },
    { k: 'invs', l: '(1) Inventories', t: 'calc', f: 'stkl + cstk', fmt: 'ind' },
    { k: 'tr', l: '(2) Trade Receivables', t: 'map', fmt: 'ind', rules: [R({ h: 'recv' })] },
    { k: 'cce', l: '(3) Cash and Cash Equivalents', t: 'map', fmt: 'ind', rules: [R({ h: 'cash' })] },
    { k: 'stla', l: '(4) Short-term Loans & Advances', t: 'map', fmt: 'ind', rules: [R({ h: 'loans' })] },
    { k: 'oca', l: '(5) Other Current Assets', t: 'map', fmt: 'ind', rules: [R({ h: 'oca' }), R({ h: 'gst' })] },
    { k: 'ca', l: 'Total Current Assets', t: 'calc', f: 'invs + tr + cce + stla + oca', fmt: 'tot' },
    { k: 'ta', l: 'TOTAL ASSETS', t: 'calc', f: 'nca + ca', fmt: 'strong' },
    { k: 'diff', l: 'Difference (assets − equity and liabilities)', t: 'calc', f: 'ta - tel', fmt: 'ind' }
  ] });
BM.blank = (name) => ({ id: 'tpl' + Date.now().toString(36), name: name || 'New MIS template', brand: '', desc: '', recon: 'pat', rev: 1, kpis: [],
  lines: [{ k: 'rev', l: 'Net revenue', t: 'map', sign: -1, rules: [R({ h: 'sales' }), R({ h: 'disc' }), R({ h: 'ret' }), R({ h: 'oinc' })] }, { k: 'cost', l: 'All costs', t: 'map', rules: [R({ h: 'purch' }), R({ h: 'dexp' }), ...E.OPEX.map(h => R({ h })), R({ h: 'dep' }), R({ h: 'fin' })] }, { k: 'os', l: 'Opening stock', t: 'stock', which: 'open', fmt: 'hide' }, { k: 'cs', l: 'Closing stock', t: 'stock', which: 'close', fmt: 'hide' }, { k: 'pbt', l: 'Profit before tax', t: 'calc', f: 'rev - cost - os + cs', fmt: 'strong' }, { k: 'tax', l: 'Tax', t: 'map', rules: [R({ h: 'tax' })] }, { k: 'pat', l: 'Profit after tax', t: 'calc', f: 'pbt - tax', fmt: 'tot' }] });

/* ---------- ledger → MIS line assignment ---------- */
const isPL = l => E.HEADS[l.head] && E.HEADS[l.head].st === 'pl';
const isBS = l => E.HEADS[l.head] && E.HEADS[l.head].st === 'bs';
BM.inScope = (T, l) => T.kind === 'bs' ? isBS(l) : isPL(l);
BM.isPL = isPL;
const reC = new Map(); const rx = s => { if (!reC.has(s)) { let r; try { r = new RegExp(s, 'i'); } catch (e) { r = /$^/; } reC.set(s, r); } return reC.get(s); };
/* most specific rule wins: ledger-name pattern > nearer Tally group > channel > statutory head */
BM.score = (M, l, r) => {
  let s = 0;
  if (r.g) { const k = l.path.indexOf(r.g); if (k < 0 || (r.p && k !== 0)) return -1; s += 50 + Math.max(0, 20 - k); }
  if (r.re) { if (!rx(r.re).test(l.n)) return -1; s += 100; }
  if (r.h) { if (l.head !== r.h) return -1; s += 10; }
  if (r.ch) { if (BM.chanOf(M, l) !== r.ch) return -1; s += 30; }
  return s > 0 ? s : -1;
};
BM.chanOf = (M, l) => { if (l.chan) return l.chan; const x = M.cfg.xchan && M.cfg.xchan[l.n]; if (x !== undefined) return x || null; const c = E.defaultChannel(l.n, []); return c === 'Other' ? null : c; };
BM.assign = (M, T) => {
  const key = T.id + ':' + T.rev; M._bma = M._bma || {}; if (M._bma[key]) return M._bma[key];
  const li = {}; T.lines.forEach((x, i) => li[x.k] = i);
  const line = new Int32Array(M.L.length).fill(-1), how = new Array(M.L.length).fill(null), rule = new Array(M.L.length).fill(null);
  M.L.forEach(l => {
    if (!BM.inScope(T, l)) return;
    const o = T.lmap && T.lmap[l.n]; if (o && li[o] != null && T.lines[li[o]].t === 'map') { line[l.i] = li[o]; how[l.i] = 'ledger'; return; }
    let best = -1, bi = -1, br = null;
    T.lines.forEach((x, i) => { if (x.t !== 'map' || !x.rules) return; x.rules.forEach(r => { const s = BM.score(M, l, r); if (s > best) { best = s; bi = i; br = r; } }); });
    if (bi >= 0) { line[l.i] = bi; how[l.i] = 'rule'; rule[l.i] = br; }
  });
  return (M._bma[key] = { line, how, rule, li });
};
BM.ruleText = r => !r ? '' : [r.g && `${r.p ? 'directly under' : 'group'} ${r.g}`, r.re && `name ~ ${r.re}`, r.ch && `channel ${r.ch}`, r.h && `head ${E.HEADS[r.h] ? E.HEADS[r.h].l : r.h}`].filter(Boolean).join(' & ');
BM.ledgersOf = (M, T, k) => { const A = BM.assign(M, T); const i = A.li[k]; const out = []; for (let j = 0; j < M.L.length; j++) if (A.line[j] === i) out.push(j); return out; };
/* ledgers whose credit-note postings land in line k (via another line's cnTo) */
BM.cnSources = (M, T, k) => { const A = BM.assign(M, T); const out = []; T.lines.forEach((x, i) => { if (x.cnTo === k) for (let j = 0; j < M.L.length; j++) if (A.line[j] === i) out.push(j); }); return out; };

/* ---------- per-ledger helpers cached on the model ---------- */
const cnMv = M => { if (M._cn) return M._cn; const a = M.L.map(() => null); for (let p = 0; p < M.P.n; p++) { if (M.V[M.P.v[p]].bt !== 'cn' || (M.outP && M.outP.has(p))) continue; const i = M.P.l[p]; (a[i] = a[i] || new Float64Array(M.NM))[M.P.m[p]] += M.P.a[p]; } return (M._cn = a); };
BM.isTax = l => ['dt', 'stat', 'gst'].includes(l.head) && /gst|igst|cgst|sgst|utgst|cess/i.test(l.n + ' ' + l.path.join(' '));
const gstMv = M => { if (M._gst) return M._gst; const a = new Float64Array(M.NM); const ps = []; for (let p = 0; p < M.P.n; p++) { const v = M.V[M.P.v[p]]; if ((v.bt !== 'sales' && v.bt !== 'cn') || (M.outV && M.outV.has(v.i))) continue; const l = M.L[M.P.l[p]]; if (!BM.isTax(l)) continue; a[M.P.m[p]] -= M.P.a[p]; ps.push(p); } M._gstPosts = ps; return (M._gst = a); };
BM.gstPosts = (M, a, b) => { gstMv(M); return M._gstPosts.filter(p => M.P.m[p] >= a && M.P.m[p] <= b); };
const cum = M => { if (M._cum) return M._cum; return (M._cum = M.L.map(l => { const c = new Float64Array(M.NM); let s = M.open[l.i]; for (let k = 0; k < M.NM; k++) { s += M.mv[l.i][k]; c[k] = s; } return c; })); };
BM.closeOf = (M, i, b) => b < 0 ? M.open[i] : cum(M)[i][b];
const rsum = (arr, a, b) => { let s = 0; if (arr) for (let k = a; k <= b; k++) s += arr[k]; return s; };

/* ---------- external files (layer 3): x.ext = { id, name, agg: sum | last | avg, mult } ---------- */
const mr = () => root.MR || (typeof require !== 'undefined' ? require('./mref.js') : null);
BM.extCell = (M, x, k) => { const R = mr(); if (!R || !M.ext || !x.ext || k < 0) return null; const e = R.index(M.ext).get(x.ext.id); return e && e.m[M.months[k].key] || null; };
BM.extVal = (M, x, a, b) => { const u = x.ext && x.ext.mult || 1, agg = x.ext && x.ext.agg; if (agg === 'last') { const c = BM.extCell(M, x, b); return c ? c.v * u : null; } let s = 0, n = 0; for (let k = Math.max(0, a); k <= b; k++) { const c = BM.extCell(M, x, k); if (c) { s += c.v * u; n++; } } return !n ? null : agg === 'avg' ? s / n : s; };
/* external lines with months missing, or with files that disagree */
BM.extIssues = (M, T, a, b) => T.lines.filter(x => x.t === 'ext').map(x => { const miss = [], clash = []; for (let k = Math.max(0, a); k <= b; k++) { const c = BM.extCell(M, x, k); if (!c) miss.push(M.months[k].label); else if (c.clash) clash.push(`${M.months[k].label}: used ${c.f}; ${c.clash.join(', ')}`); } return { k: x.k, l: x.l, miss, clash }; }).filter(z => z.miss.length || z.clash.length);

/* ---------- compute a template for a list of month ranges ---------- */
BM.run = (M, T, ranges) => {
  const A = BM.assign(M, T); const CN = cnMv(M); const G = gstMv(M);
  const bsC = {}; const bs = k => bsC[k] || (bsC[k] = E.bs(M, k));
  const errs = {}; const asts = {}; T.lines.forEach(x => { if (x.t === 'calc') { try { asts[x.k] = BM.parse(x.f); } catch (e) { errs[x.k] = e.message; } } });
  const cols = ranges.map(([a, b]) => {
    const v = {}; T.lines.forEach(x => { if (x.t === 'map') v[x.k] = 0; });
    for (let j = 0; j < M.L.length; j++) {
      const i = A.line[j]; if (i < 0) continue; const x = T.lines[i]; let s = T.kind === 'bs' ? BM.closeOf(M, j, b) : E.sumL(M, j, a, b);
      if (x.cnTo && T.kind !== 'bs' && A.li[x.cnTo] != null) { const c = rsum(CN[j], a, b); s -= c; const y = T.lines[A.li[x.cnTo]]; v[y.k] = (v[y.k] || 0) + (y.sign || 1) * c; }
      v[x.k] += (x.sign || 1) * s;
    }
    const busy = new Set();
    const get = k => {
      if (k === 'months') return b - a + 1;
      if (k in v) return v[k];
      const i = A.li[k]; if (i == null) { errs[k] = errs[k] || 'Unknown line'; return null; }
      const x = T.lines[i]; let r = null;
      if (busy.has(k)) { errs[k] = 'Formula refers to itself'; return null; } busy.add(k);
      switch (x.t) {
        case 'calc': r = asts[k] ? ev(asts[k], get) : null; break;
        case 'gst': r = (x.sign || 1) * rsum(G, a, b); break;
        case 'stock': r = x.which === 'open' ? M.stockOpenAt(a) : M.stockCloseAt(b); break;
        case 'bal': { const hs = x.heads || ['cash']; const at = k2 => hs.reduce((s, h) => s + (bs(k2)[h] || 0), 0); r = x.mode === 'open' ? at(a - 1) : x.mode === 'burn' ? -(at(b) - at(a - 1)) : at(b); break; }
        case 'ext': r = BM.extVal(M, x, a, b); break;
        case 'manual': { const m = (T.manual && T.manual[k]) || {}; const isMrp = typeof SK !== 'undefined' && SK && /\bMRP\b|\bGMV\b/i.test(x.l || ''); let any = false, s = 0; for (let q = a; q <= b; q++) { const z = m[M.months[q].key]; if (z != null && z !== '') { any = true; s += +z; } else if (isMrp) { const sv = SK.vol(M, q, null); if (sv) { any = true; s += sv.g; } } } r = any ? s : null; break; } /* an entered MRP line takes SKU-master MRP sales for months with no entry */
        default: r = null;
      }
      busy.delete(k); v[k] = r; return r;
    };
    T.lines.forEach(x => { if (x.t !== 'sec') get(x.k); });
    return v;
  });
  const vals = {}; T.lines.forEach(x => vals[x.k] = cols.map(c => c[x.k] == null ? null : (x.fmt === 'pct' ? c[x.k] * 100 : c[x.k])));
  /* reconciliation with the statutory P&L */
  const rk = T.recon && A.li[T.recon] != null ? T.recon : null;
  const recon = T.kind === 'bs' ? ranges.map((r, c) => ({ stat: 0, mine: rk ? cols[c][rk] : null, diff: rk ? cols[c][rk] : null })) : ranges.map(([a, b], c) => { const R = E.pl(M, a, b); const stat = rk === 'pat' ? R.pat : R.pbt; const mine = rk ? cols[c][rk] : null; return { stat, mine, diff: mine == null ? null : mine - stat }; });
  return { vals, recon, errs, A };
};
/* P&L ledgers with entries in a..b that no line picks up */
BM.unmapped = (M, T, a, b) => { const A = BM.assign(M, T); return M.L.filter(l => BM.inScope(T, l) && A.line[l.i] < 0 && Math.abs(T.kind === 'bs' ? BM.closeOf(M, l.i, b) : E.sumL(M, l.i, a, b)) > 0.5); };
BM.amount = (M, T, i, a, b) => T.kind === 'bs' ? BM.closeOf(M, i, b) : E.sumL(M, i, a, b);
/* lines a template's profit line depends on (to flag mapped lines that never reach profit) */
BM.reach = (T, k) => { const seen = new Set(); const li = {}; T.lines.forEach(x => li[x.k] = x); const go = q => { if (seen.has(q) || !li[q]) return; seen.add(q); const x = li[q]; if (x.t === 'calc') BM.refs(x.f).forEach(go); }; go(k); T.lines.forEach(x => { if (x.cnTo && seen.has(x.k)) go(x.cnTo); }); return seen; };
BM.validate = T => {
  const out = []; const keys = new Set(); const li = {};
  T.lines.forEach(x => { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(x.k)) out.push(`“${x.l}”: key “${x.k}” must start with a letter and use letters, digits or _`); if (keys.has(x.k)) out.push(`Key “${x.k}” is used twice`); keys.add(x.k); li[x.k] = x; });
  T.lines.forEach(x => { if (x.t === 'calc') { try { BM.parse(x.f); } catch (e) { out.push(`“${x.l}”: ${e.message}`); } BM.refs(x.f).forEach(r => { if (r !== 'months' && !keys.has(r)) out.push(`“${x.l}” refers to “${r}”, which is not a line key`); }); } if (x.cnTo && !keys.has(x.cnTo)) out.push(`“${x.l}” sends credit notes to unknown line “${x.cnTo}”`); });
  if (T.recon && !keys.has(T.recon)) out.push(`Profit line “${T.recon}” is not a line key`);
  const r = T.recon ? BM.reach(T, T.recon) : new Set(); T.lines.forEach(x => { if (x.t === 'map' && T.recon && !r.has(x.k)) out.push(`“${x.l}” is mapped from ledgers but does not feed the profit line, so its ledgers would be left out of profit`); });
  return out;
};

/* ---------- apply an MIS grouping sheet (Particulars | General MIS Head | Channelwise MIS Head) ---------- */
const norm = s => String(s || '').toLowerCase().replace(/[–—]/g, '-').replace(/^\s*\(\w+\)\s*/, '').replace(/^\s*(add|less)\s*:\s*/, '').replace(/^[\s-]+/, '').replace(/[^a-z0-9%&]+/g, ' ').trim();
BM.norm = norm;
BM.applyMisMap = (M, T, rows) => {
  const out = { ledgers: 0, groups: 0, chan: 0, skipped: [], notFound: [], formula: [] };
  const byLabel = {}; T.lines.forEach(x => { byLabel[norm(x.l)] = x; });
  rows.forEach(r => {
    const p = String(r.p || '').trim(); if (!p) return;
    const isG = !!M.ds.groups[p], li = M.LI[p];
    if (r.ch && li != null && !/^net sales$/i.test(r.ch.trim())) { T.chmap = T.chmap || {}; T.chmap[p] = r.ch.trim(); out.chan++; }
    if (!r.gen) return;
    if (!isG && li == null) { out.notFound.push(p); return; }
    const scope = isG ? M.L.find(l => l.path.includes(p)) : M.L[li];
    if (!scope || !BM.inScope(T, scope)) return;
    let x = byLabel[norm(r.gen)];
    if (!x) { out.skipped.push(`${p} → ${r.gen}`); return; }
    if (x.t === 'calc') { const ms = BM.refs(x.f).map(k => T.lines.find(y => y.k === k)).filter(y => y && y.t === 'map'); if (ms.length === 1) x = ms[0]; }
    if (x.t !== 'map') { out.formula.push(`${p} → ${r.gen}`); return; }
    if (isG) { x.rules = x.rules || []; if (!x.rules.some(q => q.g === p && !q.re && !q.h)) x.rules.unshift(R({ g: p })); out.groups++; }
    else { T.lmap = T.lmap || {}; T.lmap[p] = x.k; out.ledgers++; }
  });
  T.rev = (T.rev || 1) + 1; return out;
};

/* ---------- channel P&L ---------- */
BM.NOCHAN = ['purch', 'dexp', 'emp', 'dep', 'fin', 'tax', 'oinc'];
/* revenue by sales-ledger channel; costs from expense ledgers that name the channel, grouped by the template's line */
BM.channels = (M, T, a, b) => {
  const A = BM.assign(M, T); const CN = cnMv(M); const out = {}; const C = c => out[c] || (out[c] = { c, gross: 0, cn: 0, net: 0, gst: 0, cost: {}, costL: {}, tot: 0 });
  M.L.forEach(l => {
    if (!isPL(l)) return; const s = E.sumL(M, l.i, a, b); if (Math.abs(s) < 0.005) return;
    if (['sales', 'disc', 'ret'].includes(l.head)) { const c = C(l.chan || 'Other'); const cn = rsum(CN[l.i], a, b); c.gross += -(s - cn); c.cn += cn; c.net += -s; return; }
    if (BM.NOCHAN.includes(l.head)) return; const ch = BM.chanOf(M, l); if (!ch) return; const c = C(ch); const ln = A.line[l.i] >= 0 ? T.lines[A.line[l.i]].k : '_unm';
    c.cost[ln] = (c.cost[ln] || 0) + s; (c.costL[ln] = c.costL[ln] || []).push(l.i); c.tot += s;
  });
  /* GST on sales by channel: via the sales ledger on the same voucher */
  gstMv(M); M._gstPosts.forEach(p => { const m = M.P.m[p]; if (m < a || m > b) return; const v = M.V[M.P.v[p]]; let ch = null; for (const [n] of v.l) { const l = M.L[M.LI[n]]; if (['sales', 'disc', 'ret'].includes(l.head)) { ch = l.chan || 'Other'; break; } } if (ch) C(ch).gst -= M.P.a[p]; });
  return out;
};

if (typeof module !== 'undefined' && module.exports) module.exports = BM; else root.BM = BM;
})(typeof window !== 'undefined' ? window : globalThis);
