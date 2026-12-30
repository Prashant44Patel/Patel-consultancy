/* Supabase Auth for the hosted dashboard. The office server uses team.js. */
(() => {
'use strict';
const nav = document.querySelector('.dashboardLinks');
if (!nav || A.team) return;
const button = nav.querySelector('button');
const root = new URL('./', location.href).href;
const api = 'https://jcbiuplxzgawoclndxnv.supabase.co/auth/v1';
const apikey = 'sb_publishable_8aMREiR3f87Yfqw27JrD3Q_r7iuSQDF';
const app = document.querySelector('.app');
const qs = new URLSearchParams(location.search);
const code = qs.get('code');
const callbackError = qs.get('error') || new URLSearchParams(location.hash.slice(1)).get('error');
let client, overlay, leaving = false;

function go(url) {
  if (leaving) return;
  leaving = true;
  app.inert = true;
  app.style.visibility = 'hidden';
  location.replace(url);
}

function close() {
  overlay?.remove();
  overlay = null;
  app.inert = false;
  button.focus();
}

function box(html) {
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'team';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Patel Consultancy account');
    document.body.append(overlay);
    app.inert = true;
  }
  overlay.innerHTML = `<div class="tbox">${html}</div>`;
  overlay.scrollTop = 0;
  return overlay;
}

async function checked(request) {
  const {data, error} = await request;
  if (error) throw error;
  return data;
}

async function googleOption(control) {
  control.disabled = true;
  control.lastChild.textContent = 'Google sign-in unavailable';
  try {
    const response = await fetch(api + '/settings', {headers:{apikey}, signal: AbortSignal.timeout(6000)});
    if (response.ok && (await response.json()).external?.google) {
      control.disabled = false;
      control.lastChild.textContent = 'Continue with Google';
      control.onclick = async () => {
        try {
          await checked(client.signInWithOAuth({provider:'google', options:{redirectTo:root}}));
        } catch (error) { U.toast(error.message); }
      };
    }
  } catch { /* Email login remains usable if the settings check fails. */ }
}

function show(mode = 'login', email = '', note = '') {
  const register = mode === 'register';
  const forgot = mode === 'forgot';
  const reset = mode === 'reset';
  const card = U.accessCard(box, register || reset, true, true);
  const find = selector => card.querySelector(selector);
  const form = find('form');
  const submit = find('.pri');
  const status = find('.err');
  const back = find('#explore');
  const login = find('#signin');
  const toggle = find('#switchMode');
  find('#tl').value = email;
  back.onclick = close;
  card.onkeydown = e => { if (e.key === 'Escape' && !reset && !submit.disabled) close(); };
  login.onclick = () => show('login', find('#tl').value);
  toggle.onclick = () => show(register ? 'login' : 'register', find('#tl').value);
  if (!register && !reset) find('#forgot').onclick = () => show('forgot', find('#tl').value);
  if (register || reset) {
    find('#tp').minLength = 12;
    find('#tp2').minLength = 12;
  }
  if (reset || forgot) {
    find('.divide').remove();
    find('#google').remove();
    find('footer').remove();
    if (forgot) {
      find('h1').textContent = 'Forgot password?';
      find('.accessBody > p').textContent = 'Enter your email to get a reset link.';
      find('#tp').closest('label').remove();
      find('#forgot').remove();
      submit.textContent = 'Send reset link';
    } else {
      find('h1').textContent = 'Reset password';
      find('.accessBody > p').textContent = 'Choose a new password for your account.';
      find('#tn').closest('label').remove();
      find('#tl').closest('label').remove();
      submit.textContent = 'Save new password';
      login.remove();
      back.textContent = 'Sign out';
      back.onclick = () => signOut(back);
    }
  } else googleOption(find('#google'));

  const inform = message => {
    status.classList.add('accountNotice');
    status.textContent = message;
  };
  if (note) inform(note);
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    status.textContent = '';
    status.classList.remove('accountNotice');
    const controls = [submit, toggle, login, back, find('#forgot')].filter(Boolean);
    controls.forEach(el => el.disabled = true);
    try {
      const address = find('#tl')?.value.trim();
      if (forgot) {
        await checked(client.resetPasswordForEmail(address, {redirectTo: root}));
        return show('login', address, 'If that account exists, open the reset link in this browser.');
      }
      const password = find('#tp').value;
      if ((register || reset) && password !== find('#tp2').value) throw new Error('The passwords do not match.');
      if (reset) {
        await checked(client.updateUser({password}));
      } else if (register) {
        const name = find('#tn').value.trim();
        if (!name) throw new Error('Enter your full name.');
        const result = await checked(client.signUp({
          email: address, password, options: {data:{full_name:name}, emailRedirectTo:root}
        }));
        if (!result.session) return show('login', address, 'Check your email and open the confirmation link in this browser before signing in.');
      } else {
        await checked(client.signInWithPassword({email:address, password}));
      }
      go(root);
    } catch (error) {
      status.textContent = error.message || 'Unable to connect. Please try again.';
    } finally {
      controls.forEach(el => el.disabled = false);
    }
  };
  (find('#tn') || find('#tl') || find('#tp')).focus();
}

async function signOut(control) {
  control.disabled = true;
  try {
    await checked(client.signOut({scope:'local'}));
    go(root + '?demo#/');
  } catch (error) {
    control.disabled = false;
    U.toast(error.message);
  }
}

async function start() {
  if (!window.isSecureContext) {
    button.disabled = false;
    button.onclick = () => U.toast('Open the HTTPS dashboard to sign in.');
    return;
  }
  client = new SupabaseAuthClient({
    url: api, headers: {apikey}, storageKey: 'patel-jcbiuplxzgawoclndxnv-auth',
    flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true
  });
  let recovery = false;
  let emailCallbackId;
  let notice = '';
  if (code || callbackError) {
    history.replaceState(null, '', root);
    try {
      if (!code || callbackError) throw new Error();
      const result = await checked(client.exchangeCodeForSession(code));
      recovery = result.redirectType === 'recovery';
      if (!recovery && result.user?.app_metadata?.provider === 'email') emailCallbackId = result.user.id;
    } catch {
      notice = 'This link may have expired or opened in another browser. If you just confirmed your email, try signing in. For a password reset, request a new link.';
    }
  }
  const {session} = await checked(client.getSession());
  // Only use an identity confirmed by Supabase, never a URL or a stored user ID.
  const user = session ? (await checked(client.getUser())).user : null;
  const id = user?.id || null;
  if (!A.dashboardDemo && id) A.accountId = id;
  button.disabled = false;
  if (user) {
    button.title = 'Sign out · ' + user.email;
    button.setAttribute('aria-label', button.title);
    button.querySelector('span').textContent = 'Sign out';
    button.querySelector('svg').innerHTML = '<path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/>';
    button.onclick = () => signOut(button);
    if (A.dashboardDemo) {
      nav.querySelector('a').href = root;
      nav.querySelector('a').textContent = 'My dashboard';
    }
  } else {
    button.onclick = () => show();
    if (notice || qs.has('signin')) show('login', '', notice);
  }
  client.onAuthStateChange((event, current) => {
    // Drop the in-memory dashboard when another tab signs in or out.
    if ((current?.user?.id || null) !== id) go(current ? root : root + '?demo#/');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  if (recovery && user) {
    show('reset');
    return new Promise(() => {}); // Do not open local records during password recovery.
  }
  if (emailCallbackId && emailCallbackId === id && user.email_confirmed_at) {
    const card = U.confirmedCard(box);
    card.setAttribute('aria-label', 'Email confirmed');
    const next = card.querySelector('.pri');
    next.onclick = close;
    card.onkeydown = event => { if (event.key === 'Escape') close(); };
    next.focus();
  }
}

A.authReady = start().catch(() => {
  const card = box('<h1>Could not verify your session</h1><p>Check your connection, then try again.</p><button class="btn pri">Retry</button> <button class="btn" id="exitAuth">Sign out</button>');
  card.querySelector('.pri').onclick = () => location.reload();
  const exit = card.querySelector('#exitAuth');
  exit.hidden = !client;
  exit.onclick = () => signOut(exit);
  return new Promise(() => {}); // Never fall back to another workspace on verification failure.
});
})();
