/* The look: own typeface without internet, the dashboard's opening field, names never cut off in the menu, readable text sizes. */
import { afterAll, beforeAll, it, expect } from 'vitest';
import { start } from './harness.js';
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(async () => { await h.close(); });

it('opens the dashboard with the first figures and the revenue trend together, and keeps every widget', async () => {
  const p = await h.open('fx1'); await p.setViewportSize({ width: 1100, height: 600 }); await p.go('');
  const ids = () => p.evaluate(() => [...document.querySelectorAll('#dgrid .dw')].map(x => x.dataset.id).sort());
  const hero = await p.evaluate(() => ({ first: document.querySelector('#dgrid').firstElementChild.className, ids: [...document.querySelectorAll('.dhero .dw')].map(x => x.dataset.id), bottom: document.querySelector('.dhero').getBoundingClientRect().bottom }));
  expect(hero.first).toBe('dhero'); expect(hero.ids).toEqual(['rev', 'gp', 'gm', 'ebitda', 'c-rev']); expect(hero.bottom).toBeLessThan(600);
  const all = await ids(); await p.click('#dcust'); expect(await p.locator('.dhero').count()).toBe(0); expect(await ids()).toEqual(all); await p.click('#dcancel'); expect(await p.locator('.dhero').count()).toBe(1);
  expect(await p.errors()).toEqual([]);
});

it('uses its own typeface, shows menu names in full and has no tiny text', async () => {
  const p = await h.open('fx1'); await p.setViewportSize({ width: 1100, height: 600 });
  expect(await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.family.includes('Figtree') && f.status === 'loaded').length; })).toBeGreaterThan(0);
  expect(await p.evaluate(() => [...document.querySelectorAll('link[href*="googleapis"]')].length)).toBe(0);
  for (const r of ['', 'pl', 'bmis', 'sales', 'ar', 'companies', 'settings/users']) {
    await p.go(r); const bad = await p.evaluate(() => { const out = []; document.querySelectorAll('.ni span').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) out.push('cut: ' + e.textContent); });
      const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT); let n; while (n = w.nextNode()) { const e = n.parentElement; if (!n.data.trim() || !e.getClientRects().length || e.closest('svg,option')) continue; if (parseFloat(getComputedStyle(e).fontSize) < 12) out.push('small: ' + e.className + ' ' + e.tagName); }
      const m = document.querySelector('#main'); if (m.scrollWidth > m.clientWidth + 1) out.push('page wider than screen'); return [...new Set(out)]; });
    expect(bad, r || 'dashboard').toEqual([]);
  }
});
