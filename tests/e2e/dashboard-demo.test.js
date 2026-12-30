import { expect, it } from 'vitest';
import { start } from './harness.js';

const endpoint = 'https://jcbiuplxzgawoclndxnv.supabase.co/auth/v1/';
const email = 'alex@example.test', password = 'meadow prism April 54';
const submit = p => p.click('#team .pri');
const signOut = async p => {
  await p.click('.dashboardLinks button[aria-label^="Sign out"]');
  await p.waitForSelector('#dgrid .dhero');
};
const signIn = async (p, address) => {
  await p.click('.dashboardLinks button[aria-label="Sign in"]');
  await p.fill('#tl', address);
  await p.fill('#tp', password);
  await submit(p);
  await p.waitForSelector('.dashboardLinks button[aria-label^="Sign out"]');
};

// Exercise the bundled Auth SDK, intercepting only the Supabase network boundary.
// No real email is sent and the tests never create a Supabase user.
async function fixture(run) {
  const h = await start();
  try {
    const page = await h.open(null);
    page.setDefaultTimeout(6000);
    const calls = [];
    let user = {id:'user-1', email};
    await page.route(endpoint + '**', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const action = url.pathname.split('/').pop();
      const body = request.postDataJSON();
      calls.push({action, body, params:url.searchParams, method:request.method(), key:request.headers().apikey});
      const respond = (json, status=200) => route.fulfill({status, json});
      if (action === 'settings') return respond({external:{email:true, google:false}});
      if (action === 'signup' || action === 'user') return respond(user);
      if (action === 'logout' || action === 'recover') return respond({});
      if (action === 'token') {
        if (body.password === 'wrong') return respond({message:'Invalid login credentials'}, 400);
        if (body.email) user = {id:body.email === email ? 'user-1' : 'user-2', email:body.email};
        user = {...user, app_metadata:{provider:'email'}, email_confirmed_at:'2026-01-01T00:00:00Z'};
        return respond({user, token_type:'bearer', access_token:'test-token', refresh_token:'test-refresh', expires_in:3600});
      }
      return respond({message:'Unexpected call'}, 400);
    });
    await run(page, calls, h.url);
    expect(calls.every(c => c.key?.startsWith('sb_publishable_'))).toBe(true);
    expect(await page.errors()).toEqual([]);
  } finally { await h.close(); }
}

it('opens an editable sign-in from the mobile demo and confirms registration via PKCE', () => fixture(async (page, calls, root) => {
  await page.evaluate(() => localStorage.setItem('cb-last', 'saved-company'));
  await page.setViewportSize({width:375,height:812});
  await page.click('.dashboardLinks a');
  await page.waitForSelector('#dgrid .dhero');
  expect(await page.innerText('#view')).toContain('Sample dashboard');
  expect(await page.evaluate(() => localStorage.getItem('cb-last'))).toBe('saved-company');
  expect(await page.evaluate(async () => (await A.idb()).name)).toBe('patel-dashboard-demo');
  await page.click('.dashboardLinks button');
  expect(await page.isEditable('#tl')).toBe(true);
  expect(await page.isEditable('#tp')).toBe(true);
  expect(await page.innerText('#team .pri')).toBe('Sign in');
  expect(await page.isDisabled('#google')).toBe(true);
  await page.click('#switchMode');
  await page.fill('#tn','Alex Green');
  await page.fill('#tl',email);
  await page.fill('#tp',password);
  await page.fill('#tp2',password+'0');
  await submit(page);
  expect(await page.innerText('#team .err')).toContain('do not match');
  expect(calls.some(c => c.method === 'POST')).toBe(false);
  await page.fill('#tp2',password);
  await submit(page);
  await page.waitForSelector('.accountNotice');
  const signup = calls.find(c => c.action === 'signup');
  expect(signup.params.get('redirect_to')).toBe(root);
  expect(signup.body).toMatchObject({email,data:{full_name:'Alex Green'},code_challenge_method:'s256'});
  await page.goto(root + '?code=example');
  await page.waitForSelector('#team h1');
  expect(await page.innerText('#team h1')).toBe('Email confirmed');
  expect(page.url()).toBe(root);
  expect(calls.some(c => c.body?.auth_code === 'example' && c.body.code_verifier)).toBe(true);
  await page.click('button:has-text("Continue to dashboard")');
  expect(await page.locator('#team').count()).toBe(0);
  await page.waitForSelector('.dashboardLinks button[aria-label^="Sign out"]');
  await page.reload();
  await page.waitForSelector('.dashboardLinks button[aria-label^="Sign out"]');
  expect(await page.locator('#team').count()).toBe(0);
}));

it('offers sign-in without showing success for an expired confirmation link', () => fixture(async (page, calls, root) => {
  await page.goto(root + '?error=access_denied&error_code=otp_expired');
  await page.waitForSelector('.accountNotice');
  expect(page.url()).toBe(root);
  expect(await page.innerText('#team h1')).toBe('Welcome back');
  expect(await page.innerText('.accountNotice')).toContain('try signing in');
  expect(calls.some(c => c.action === 'token')).toBe(false);
}));

it('rejects incorrect credentials, restores a session, and keeps two company stores separate', () => fixture(async (p) => {
  await p.click('.dashboardLinks button');
  await p.fill('#tl',email);
  await p.fill('#tp','wrong');
  await submit(p);
  await p.waitForSelector('.err:not(:empty)');
  expect(await p.innerText('#team .err')).toContain('Invalid login credentials');
  await p.fill('#tp',password);
  await submit(p);
  await p.waitForSelector('.dashboardLinks button[aria-label^="Sign out"]');
  await p.evaluate(() => A.newCompany('Alex Books'));
  await p.reload();
  await p.waitForSelector('#view h1');
  /* a company without books is listed, but not chosen by itself */
  expect(await p.evaluate(() => [A.co, A.cos.map(c => c.name)])).toEqual([null, ['Alex Books']]);
  await signOut(p);
  await signIn(p,'other@example.test');
  await p.waitForSelector('#view h1');
  expect(await p.evaluate(() => A.cos)).toEqual([]);
  await p.evaluate(() => A.newCompany('Other Books'));
  await signOut(p);
  await signIn(p,email);
  await p.waitForSelector('#view h1');
  expect(await p.evaluate(() => A.cos.map(c => c.name))).toEqual(['Alex Books']);
}));

it('sends a recovery link and accepts a replacement password after the callback', () => fixture(async (p,calls,root) => {
  await p.click('.dashboardLinks button');
  await p.fill('#tl',email);
  await p.click('#forgot');
  await submit(p);
  await p.waitForSelector('.accountNotice');
  expect(calls.find(c => c.action === 'recover').params.get('redirect_to')).toBe(root);
  await p.goto(root+'?code=reset');
  await p.waitForSelector('#tp2');
  expect(await p.innerText('#team h1')).toBe('Reset password');
  await p.fill('#tp',password);
  await p.fill('#tp2',password);
  await submit(p);
  await p.waitForSelector('.dashboardLinks button[aria-label^="Sign out"]');
  expect(calls.find(c => c.method === 'PUT').body.password).toBe(password);
}));
