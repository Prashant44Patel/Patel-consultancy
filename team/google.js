'use strict';
const { token } = require('./auth');

// Google OpenID Connect authorization code flow. Tokens stay on the server.
module.exports = function google({ send, begin, locked, D }, env = process.env, request = fetch) {
  const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret, GOOGLE_REDIRECT_URI: redirect_uri } = env;
  const enabled = Boolean(client_id && client_secret && redirect_uri);
  const cookie = (state, age) => 'mis_state=' + state + '; HttpOnly; SameSite=Lax; Path=/api/google/callback; Max-Age=' + age +
    (redirect_uri?.startsWith('https:') ? '; Secure' : '');
  const redirect = (q,r,location,cookies) => send(q,r,303,'','text/plain',{ location, 'set-cookie': cookies });
  const validHost = q => enabled && new URL(redirect_uri).host === q.headers.host;
  async function read(url, options) {
    const result = await request(url, { ...options, signal: AbortSignal.timeout(10000) });
    if (!result.ok) throw new Error('Google sign-in failed');
    return result.json();
  }
  return {
    'GET google': (q,r) => {
      if (!validHost(q)) return send(q,r,200,{error:'Google sign-in is not configured for this address.'});
      const state = token();
      const params = new URLSearchParams({ client_id, redirect_uri, state, response_type:'code', scope:'openid email', prompt:'select_account' });
      send(q,r,200,{url:'https://accounts.google.com/o/oauth2/v2/auth?' + params}, undefined, {'set-cookie':cookie(state,300)});
    },
    'GET google/callback': async (q,r,s,params) => {
      const cookies = [cookie('',0)];
      const refuse = () => redirect(q,r,'/?google=failed',cookies);
      const state = /(?:^|; *)mis_state=([\w-]{43})(?:;|$)/.exec(q.headers.cookie || '')?.[1];
      const code = params.get('code');
      if (!validHost(q) || !state || state !== params.get('state') || !code) return refuse();
      try {
        const { access_token } = await read('https://oauth2.googleapis.com/token', {
          method:'POST', body:new URLSearchParams({ client_id, client_secret, redirect_uri, code, grant_type:'authorization_code' })
        });
        if (!access_token) return refuse();
        const profile = await read('https://openidconnect.googleapis.com/v1/userinfo', {
          headers:{ Authorization:'Bearer ' + access_token }
        });
        const email = String(profile.email || '').toLowerCase();
        if (profile.email_verified !== true || !(email.endsWith('@gmail.com') || profile.hd)) return refuse();
        const user = D.get('SELECT * FROM users WHERE login=? AND off=0', email);
        // Require activation by invitation first. Always continue to the existing TOTP check.
        if (!user || user.must || !user.totpon) return refuse();
        locked(user);
        cookies.push(begin(q,user,0)['set-cookie']);
      } catch { return refuse(); }
      redirect(q,r,'/',cookies);
    }
  };
};
