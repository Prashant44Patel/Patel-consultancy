/* Synthetic fixture definition (08-Testing-and-QA.md, Part B §3). Every name and amount here is fictitious.
   This file defines the books; oracle.js derives the expected answers from it; generate.js writes Tally-format files.
   Nothing here may import code from books-app: the expected values must stay independent of the code under test.

   Sign convention for voucher lines and balances: debit positive, credit negative (whole rupees). */
'use strict';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = n => String(n).padStart(2, '0');
const GST = 0.18;

/* ledger: [name, group path (immediate group first), statement head it must land on, channel] */
const CHART = [
  ['Sales – Amazon', ['Sales Accounts'], 'sales', 'Amazon'],
  ['Sales – Flipkart', ['Sales Accounts'], 'sales', 'Flipkart'],
  ['Sales – Blinkit', ['Sales Accounts'], 'sales', 'Blinkit'],
  ['Sales – Zepto', ['Sales Accounts'], 'sales', 'Zepto'],
  ['Sales – Swiggy Instamart', ['Sales Accounts'], 'sales', 'Swiggy Instamart'],
  ['Sales – Shopify D2C', ['Sales Accounts'], 'sales', 'Own Website / Shopify'],
  ['Trade Discount – Shopify', ['Sales Accounts'], 'disc', 'Own Website / Shopify'],
  ['Sales Returns – Flipkart', ['Sales Accounts'], 'ret', 'Flipkart'],
  ['Purchase – Raw Material', ['Purchase Accounts'], 'purch'],
  ['Freight Inward', ['Direct Expenses'], 'dexp'],
  ['Salaries', ['Employee Costs', 'Indirect Expenses'], 'emp'],
  ['Staff Welfare', ['Employee Costs', 'Indirect Expenses'], 'emp'],
  ['Instamart Visibility Fee', ['Marketing Expenses', 'Indirect Expenses'], 'mkt', 'Swiggy Instamart'],
  ['Amazon Ads', ['Marketing Expenses', 'Indirect Expenses'], 'mkt', 'Amazon'],
  ['Blinkit Ads', ['Marketing Expenses', 'Indirect Expenses'], 'mkt', 'Blinkit'],
  ['Amazon Fulfilment Fees', ['Logistics Expenses', 'Indirect Expenses'], 'log', 'Amazon'],
  ['Courier – D2C', ['Logistics Expenses', 'Indirect Expenses'], 'log', 'Own Website / Shopify'],
  ['Office Rent', ['Indirect Expenses'], 'rent'],
  ['Audit Fees', ['Indirect Expenses'], 'prof'],
  ['Legal Fees', ['Indirect Expenses'], 'prof'],
  ['SaaS Subscriptions', ['Indirect Expenses'], 'soft'],
  ['Printing & Stationery', ['Indirect Expenses'], 'admin'],
  ['Miscellaneous Expenses', ['Indirect Expenses'], 'oexp'],
  ['Interest Received', ['Indirect Incomes'], 'oinc'],
  ['Depreciation', ['Indirect Expenses'], 'dep'],
  ['Interest on OD', ['Indirect Expenses'], 'fin'],
  ['Amazon Seller Services – KA', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Amazon Seller Services – MH', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Blinkit – HR', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Blinkit – DL', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Zepto', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Flipkart', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Instamart', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['D2C Gateway Receivable', ['Sundry Debtors', 'Current Assets'], 'recv'],
  ['Vendor A (Packaging)', ['Sundry Creditors', 'Current Liabilities'], 'pay'],
  ['Vendor B (Raw Material)', ['Sundry Creditors', 'Current Liabilities'], 'pay'],
  ['Vendor C (Logistics)', ['Sundry Creditors', 'Current Liabilities'], 'pay'],
  ['Bank 1', ['Bank Accounts', 'Current Assets'], 'cash'],
  ['Bank 2', ['Bank Accounts', 'Current Assets'], 'cash'],
  ['Cash', ['Cash-in-Hand', 'Current Assets'], 'cash'],
  ['OD Account', ['Bank OD A/c', 'Loans (Liability)'], 'borr'],
  ['Term Loan', ['Secured Loans', 'Loans (Liability)'], 'borr'],
  ['Share Capital', ['Capital Account'], 'cap'],
  ['Opening Reserve', ['Reserves & Surplus', 'Capital Account'], 'res'],
  ['Plant & Machinery', ['Fixed Assets'], 'fa'],
  ['Input CGST', ['Duties & Taxes', 'Current Liabilities'], 'dt'],
  ['Input SGST', ['Duties & Taxes', 'Current Liabilities'], 'dt'],
  ['Output IGST', ['Duties & Taxes', 'Current Liabilities'], 'dt'],
  ['TDS Payable', ['Duties & Taxes', 'Current Liabilities'], 'dt'],
  ['Security Deposit', ['Loans & Advances (Asset)', 'Current Assets'], 'loans'],
  ['Provision for Expenses', ['Provisions', 'Current Liabilities'], 'prov']
];
/* ledgers whose name leads the automatic rules to another head: mapped by the accountant (L2) */
const HEAD_CFG = { 'Amazon Fulfilment Fees': 'log', 'Miscellaneous Expenses': 'oexp' };

/* customer invoices per month: [party, sales ledger, amount excl. GST, credit days] */
const SALES = [
  ['Amazon Seller Services – KA', 'Sales – Amazon', 250000, 60],
  ['Amazon Seller Services – MH', 'Sales – Amazon', 150000, 60],
  ['Flipkart', 'Sales – Flipkart', 200000, 30],
  ['Blinkit – HR', 'Sales – Blinkit', 180000, 30],
  ['Blinkit – DL', 'Sales – Blinkit', 120000, 30],
  ['Zepto', 'Sales – Zepto', 150000, 30],
  ['Instamart', 'Sales – Swiggy Instamart', 100000, 30],
  /* two invoices: the ported SKU suite marks every fifth voucher of the first channel and needs one in the third month */
  ['D2C Gateway Receivable', 'Sales – Shopify D2C', 25000, 30],
  ['D2C Gateway Receivable', 'Sales – Shopify D2C', 25000, 30]
];
/* expenses paid from the bank in the month they arise */
const OPEX = [
  ['Salaries', 140000], ['Staff Welfare', 10000], ['Instamart Visibility Fee', 120000], ['Amazon Ads', 50000], ['Blinkit Ads', 30000],
  ['Amazon Fulfilment Fees', 50000], ['Courier – D2C', 30000], ['Office Rent', 40000], ['SaaS Subscriptions', 15000], ['Miscellaneous Expenses', 5000]
];
const OPENING = { 'Share Capital': -5000000, 'Term Loan': -1000000, 'Plant & Machinery': 1200000, 'Bank 1': 3000000, 'Security Deposit': 200000, 'Opening Reserve': 1100000 };
const OPEN_STOCK = 500000; /* debit; with OPENING it sums to zero */
const UNKNOWN = 'Unlisted Suspense Ledger'; /* FX2: used in a voucher, absent from the Trial Balance */

const build = (o) => {
  const months = Array.from({ length: o.months }, (_, k) => {
    const y = 2025 + Math.floor((3 + k) / 12), m = (3 + k) % 12; const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return { k, y, m, key: `${y}-${pad(m + 1)}`, from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(last)}`, last, label: `${MON[m]} ${String(y).slice(2)}` };
  });
  const V = [], bills = []; const seq = {};
  const post = (k, day, type, lines, prefix) => {
    const sum = lines.reduce((s, l) => s + l[1], 0); if (Math.abs(sum) > 0.001) throw new Error(`Unbalanced fixture voucher ${type} ${k}: ${sum}`);
    const n = prefix ? `${prefix}/${pad(seq[prefix] = (seq[prefix] || 0) + 1)}` : '';
    const v = { k, d: `${months[k].key}-${pad(day)}`, t: type, n, l: lines.filter(l => l[1]) }; V.push(v); return v;
  };
  const vend = { 'Vendor A (Packaging)': 0, 'Vendor B (Raw Material)': 0, 'Vendor C (Logistics)': 0 }; let gstDue = null, tdsDue = 0;
  for (let k = 0; k < o.months; k++) {
    /* --- settlements of earlier months --- */
    if (!(o.pauseCollections === k)) {
      const byParty = {}; /* customers pay in the second month after the invoice month; a paused month is caught up later */
      bills.filter(b => b.kind === 'ar' && b.k <= k - 2 && b.out && !b.never).forEach(b => { byParty[b.party] = (byParty[b.party] || 0) + b.out; b.out = 0; });
      Object.entries(byParty).forEach(([p, a]) => post(k, 5, 'Receipt', [['Bank 1', a], [p, -a]], 'RCT'));
    }
    Object.keys(vend).forEach(p => {
      const due = Math.max(0, vend[p]); const extra = o.advance === k && p === 'Vendor C (Logistics)' ? 60000 : 0; const pay = due + extra;
      if (pay) { post(k, 6, 'Payment', [[p, pay], ['Bank 1', -pay]], 'PMT'); vend[p] -= pay; }
      let pool = pay; bills.filter(b => b.kind === 'ap' && b.party === p && b.out).forEach(b => { const s = Math.min(pool, b.out); b.out -= s; pool -= s; });
    });
    if (gstDue) { const net = gstDue.out - gstDue.inp * 2; post(k, 20, 'Payment', [['Output IGST', gstDue.out], ['Input CGST', -gstDue.inp], ['Input SGST', -gstDue.inp], ['Bank 1', -net]], 'PMT'); }
    if (tdsDue) post(k, 7, 'Payment', [['TDS Payable', tdsDue], ['Bank 1', -tdsDue]], 'PMT');
    /* --- sales, credit notes --- */
    let out = 0;
    SALES.forEach(([p, led, amt, days], i) => {
      const disc = led === 'Sales – Shopify D2C' ? 5000 : 0; const tax = (amt - disc) * GST; out += tax; const tot = amt - disc + tax;
      const v = post(k, 10 + i, 'Sales', [[p, tot], [led, -amt], ['Trade Discount – Shopify', disc], ['Output IGST', -tax]], 'INV');
      bills.push({ kind: 'ar', party: p, k, d: v.d, ref: v.n, days, amt: tot, out: tot, never: p === 'Zepto' && o.neverPaid === k });
    });
    const credit = (p, led, amt) => { const tax = amt * GST; out -= tax; post(k, 25, 'Credit Note', [[led, amt], ['Output IGST', tax], [p, -(amt + tax)]], 'CN'); bills.find(b => b.kind === 'ar' && b.party === p && b.k === k).out -= amt + tax; };
    credit('Amazon Seller Services – KA', 'Sales – Amazon', 20000);
    if (o.returns === k) credit('Flipkart', 'Sales Returns – Flipkart', 15000);
    /* --- purchases and freight --- */
    let inp = 0; const pur = o.bigPurchase === k ? 900000 : 600000;
    [['Vendor B (Raw Material)', 'Purchase – Raw Material', pur - 100000], ['Vendor A (Packaging)', 'Purchase – Raw Material', 100000], ['Vendor C (Logistics)', 'Freight Inward', 30000]].forEach(([p, led, amt], i) => {
      const half = amt * GST / 2; inp += half; const tot = amt + half * 2; const v = post(k, 12 + i, 'Purchase', [[led, amt], ['Input CGST', half], ['Input SGST', half], [p, -tot]], 'PUR');
      const adv = Math.max(0, -vend[p]); vend[p] += tot; bills.push({ kind: 'ap', party: p, k, d: v.d, ref: v.n, days: 30, amt: tot, out: tot - Math.min(adv, tot) });
    });
    /* --- expenses, income, journals --- */
    OPEX.forEach(([led, amt]) => { const a = amt + (led === 'Amazon Ads' && o.adBurst === k ? 200000 : 0); post(k, 28, 'Payment', [[led, a], ['Bank 1', -a]], 'PMT'); });
    post(k, 28, 'Journal', [['Audit Fees', 15000], ['Legal Fees', 10000], ['TDS Payable', -2500], ['Bank 1', -22500]], 'JV');
    post(k, 3, 'Contra', [['Cash', 12000], ['Bank 1', -12000]], 'CTR');
    post(k, 22, 'Payment', [['Printing & Stationery', 10000], ['Cash', -10000]], 'PMT');
    post(k, 27, 'Receipt', [['Bank 1', 5000], ['Interest Received', -5000]], 'RCT');
    post(k, months[k].last, 'Journal', [['Depreciation', 20000], ['Plant & Machinery', -20000]], 'JV');
    post(k, months[k].last, 'Payment', [['Interest on OD', 8000], ['OD Account', -8000]], 'PMT');
    post(k, 4, 'Contra', [['Bank 2', 50000], ['Bank 1', -50000]], 'CTR');
    post(k, 4, 'Contra', [['Bank 1', 20000], ['OD Account', -20000]], 'CTR');
    if (o.provision === k) post(k, months[k].last, 'Journal', [['Audit Fees', 50000], ['Provision for Expenses', -50000]], 'JV');
    if (o.unknown === k) post(k, 15, 'Journal', [[UNKNOWN, 7000], ['Bank 1', -7000]], 'JV');
    gstDue = { out, inp }; tdsDue = 2500;
  }
  V.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const closeStock = months.map(m => o.noStockMonth === m.k ? null : OPEN_STOCK + 10000 * (m.k + 1));
  return { ...o, monthsList: months, vouchers: V, bills, closeStock, opening: OPENING, openStock: OPEN_STOCK, chart: CHART };
};

const FX1 = build({ id: 'fx1', company: 'Fixture Foods Pvt Ltd (SYNTHETIC)', months: 15, returns: 5, adBurst: 6, neverPaid: 6, advance: 7, noStockMonth: 9, provision: 11, bigPurchase: 12, pauseCollections: 14 });
const FX2 = build({ id: 'fx2', company: 'Fixture Two Pvt Ltd (SYNTHETIC)', months: 6, unknown: 2, noStock: true });

const CFG = {
  head: HEAD_CFG,
  credit: { 'Amazon Seller Services – KA': 60, 'Amazon Seller Services – MH': 60 },
  users: [{ id: 'u1', name: 'SA User', role: 'Super Admin' }, { id: 'u2', name: 'FM User', role: 'Finance Manager' }, { id: 'u3', name: 'ACC User', role: 'Accountant' }, { id: 'u4', name: 'MV User', role: 'Management Viewer' }]
};
module.exports = { FX1, FX2, CFG, CHART, UNKNOWN, MON };
