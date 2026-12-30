/* The sample view never opens an account database or the office API. */
(() => {
'use strict';
if (A.team || window.__BOOT_DS || document.querySelector('.preview-links')) return;

function example() {
  const groups = {
    'Bank Accounts': { parent: 'Current Assets' },
    'Sundry Debtors': { parent: 'Current Assets' },
    'Sundry Creditors': { parent: 'Current Liabilities' }
  };
  const ledgers = {}, months = [], vouchers = [];
  const ledger = (name, parent) => {
    ledgers[name] = { parent, src: 'master' };
    return name;
  };
  const bank = ledger('Business account', 'Bank Accounts');
  const sales = ledger('Sales', 'Sales Accounts');
  const purchases = ledger('Purchases', 'Purchase Accounts');
  const wages = ledger('Salaries', 'Indirect Expenses');
  const rent = ledger('Rent', 'Indirect Expenses');
  const customer = ledger('Sample customer', 'Sundry Debtors');
  const supplier = ledger('Sample supplier', 'Sundry Creditors');
  const revenue = [740, 815, 792, 945, 982, 1030, 1120, 1070, 1240, 1190, 1320, 1460];
  revenue.forEach((amount, i) => {
    const date = day => new Date(Date.UTC(2025, 3 + i, day)).toISOString().slice(0, 10);
    const key = date(1).slice(0, 7);
    months.push({ key, from: date(1), to: new Date(Date.UTC(2025, 4 + i, 0)).toISOString().slice(0, 10) });
    const entry = (day, t, dr, cr, value) => {
      const n = vouchers.length + 1;
      vouchers.push({ d: date(day), t, n: String(n), r: n, f: 0, l: [[dr, value], [cr, -value]] });
    };
    const cost = amount * (520 + 15 * (i % 4));
    entry(1, 'Purchase', purchases, supplier, cost);
    entry(5, 'Sales', customer, sales, amount * 1000);
    entry(9, 'Receipt', bank, customer, amount * 950);
    entry(12, 'Payment', supplier, bank, cost - 12000);
    entry(15, 'Payment', rent, bank, 55000);
    entry(25, 'Payment', wages, bank, 125000 + i * 4000);
  });
  return { v: 1, company: 'Sample Trading Co. (Demo)', source: 'Sample data',
    importedAt: '2026-03-31T12:00:00Z', files: [{ name: 'Illustration' }],
    groups, ledgers, months, vouchers, open: {}, special: { closeStock: months.map(() => 0) },
    coverage: {}, collapsed: [], tbClose: {}, tbGroups: {} };
}

const demo = new URLSearchParams(location.search).has('demo');
if (demo) {
  A.dashboardDemo = true;
  A.noDB = true;
  window.__BOOT_DS = example();
  document.body.classList.add('dashboardDemo');
}

const links = document.createElement('nav');
links.className = 'dashboardLinks';
links.setAttribute('aria-label', 'Dashboard access');
links.innerHTML = `<a href="${demo ? '#/companies' : '?demo#/'}">Explore</a>
  <button type="button" aria-label="Sign in" title="Sign in" disabled>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 5 0 0 1 16 0v3"/>
    </svg><span>Sign in</span>
  </button>`;
document.querySelector('header.top').append(links);
})();
