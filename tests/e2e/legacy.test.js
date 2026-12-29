/* The handover's own suites, unchanged, on the synthetic company. The count guards against a suite that stops early. */
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { start, legacy } from './harness.js';
let h; beforeAll(async () => { h = await start(); }, 60000); afterAll(() => h && h.close());
const SUITES = [['ait', 76], ['rvt', 51], ['sweep3', 38], ['alg', 20], ['skt', 26], ['skt2', 15], ['uet', 21]];
describe('ported suites', () => {
  it.concurrent.each(SUITES)('%s', async (name, checks) => {
    const page = await h.open('fx1'); if (name === 'skt2') await page.evaluate(() => { A.st.a = 0; }); /* written for books of one year, where the default period covers every upload */
    const out = await legacy(page, name); const errs = await page.errors(); await page.context().close();
    expect(out.filter(l => /^(FAIL|WARN)/.test(l))).toEqual([]); expect(errs).toEqual([]); expect(out.filter(l => /^PASS/.test(l)).length).toBeGreaterThanOrEqual(checks);
  }, 120000);
});
