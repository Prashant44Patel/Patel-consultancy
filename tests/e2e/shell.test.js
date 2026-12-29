/* The Project 3 admin shell runs the same app files (TC-02-04). */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { start, legacy } from './harness.js';
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
describe('Project 3 shell', () => {
  it.concurrent.each([['sweep3', 38], ['uet', 21]])('%s', async (name, checks) => {
    const page = await h.open('fx1', { shell: true }); expect(await page.locator('.p3n').count()).toBe(1); const out = await legacy(page, name); const errs = await page.errors(); await page.context().close();
    expect(out.filter(l => /^(FAIL|WARN)/.test(l))).toEqual([]); expect(errs).toEqual([]); expect(out.filter(l => /^PASS/.test(l)).length).toBeGreaterThanOrEqual(checks);
  }, 120000);
});
