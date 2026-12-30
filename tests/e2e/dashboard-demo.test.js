import { expect, it } from 'vitest';
import { start } from './harness.js';

it('shows a sample dashboard and read-only account preview without switching saved companies', async () => {
  const h = await start();
  try {
    const page = await h.open(null);
    await page.evaluate(() => localStorage.setItem('cb-last', 'saved-company'));
    const writes = [];
    page.on('request', r => { if (r.method() === 'POST') writes.push(r.url()); });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.click('.dashboardLinks a');
    await page.waitForSelector('#dgrid .dhero');
    expect(await page.innerText('#view')).toContain('Sample dashboard');
    expect(await page.evaluate(() => localStorage.getItem('cb-last'))).toBe('saved-company');
    expect(await page.evaluate(async () => (await A.idb()).name)).toBe('patel-dashboard-demo');
    await page.click('.dashboardLinks button');
    expect(await page.isEditable('#tl')).toBe(false);
    expect(await page.isEditable('#tp')).toBe(false);
    expect(await page.isDisabled('#google')).toBe(true);
    await page.click('#switchMode');
    expect(await page.isEditable('#tp2')).toBe(false);
    await page.click('#team .pri');
    expect(await page.isVisible('#team')).toBe(false);
    expect(writes).toEqual([]);
    expect(await page.errors()).toEqual([]);
  } finally { await h.close(); }
});
