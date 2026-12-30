/* Shared form layout. The web account and office server handle their own requests. */
(() => {
'use strict';
const paths = {
  person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 5 0 0 1 16 0v2',
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  plant:'M12 22V9 M12 14Q1 14 2 4Q12 4 12 14 M12 11Q12 2 22 2Q22 11 12 11 M5 21Q12 17 19 21'
};
const icon = name => `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
const field = (id, label, type, autocomplete, glyph) => `<label class="entry">${icon(glyph)}
  <input required id="${id}" type="${type}" placeholder="${label}" aria-label="${label}" autocomplete="${autocomplete}">
  ${type === 'password' ? `<button type="button" aria-label="Show password" class="reveal">${icon('eye')}</button>` : ''}</label>`;

const accessHeader = (controls = '') => `<header class="accessNav"><strong>${icon('plant')} Patel Consultancy</strong>
    ${controls}</header>
    <div class="canopy">${icon('plant')}<svg class="wave" viewBox="0 0 400 70" preserveAspectRatio="none"><path fill="white" d="M0 43Q80 99 230 41T400 0V70H0Z"/></svg></div>`;

U.confirmedCard = box => box(`${accessHeader()}
    <div class="accessBody">
      <h1>Email confirmed</h1>
      <p>You’re signed in to Patel Consultancy.</p>
      <button class="btn pri">Continue to dashboard</button>
    </div>`);

U.accessCard = (box, register, setup, personal = false) => {
  const controls = `<button id="explore">Explore</button><button id="signin" aria-label="Sign in">${icon('person')} Sign in</button>`;
  const html = `${accessHeader(controls)}
    <div class="accessBody">
    <h1>${register ? 'Register' : 'Welcome back'}</h1>
    <p>${register ? (personal ? 'Create your account' : setup ? 'Create your team owner account' : 'Join your team by invitation') : 'Sign in to your account'}</p>
    <form>
    ${register ? (setup ? field('tn','Full name','text','name','person') : '<p>Ask your team owner for a temporary password, then sign in to finish registration.</p>') : ''}
    ${!register || setup ? field('tl','Email address','email','username','mail') + field('tp',register?'Password (12+ characters)':'Password','password',register?'new-password':'current-password','lock') : ''}
    ${register ? (setup ? field('tp2','Confirm password','password','new-password','lock') : '') : '<button type="button" id="forgot">Forgot password?</button>'}
    <p class="err" role="alert"></p>
    <button class="btn pri">${register && setup ? 'Sign up' : 'Sign in'}</button></form>
    <div class="divide">or</div>
    <button id="google"><svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.95a5.1 5.1 0 0 1-2.21 3.34v2.77h3.57c2.09-1.93 3.29-4.77 3.29-8.12Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77C12 20 7 18 5.73 14H2v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.73 14a7 7 0 0 1 0-4V7H2a11 11 0 0 0 0 10Z"/><path fill="#EA4335" d="M5.73 10C7 6 12 4 16.2 7.13l3.15-3.15A11 11 0 0 0 2 7Z"/></svg>Continue with Google</button>
    <footer>${register ? 'Already have an account?' : 'Don’t have an account?'} <button id="switchMode">${register ? 'Sign in' : 'Sign up'}</button></footer>
    ${setup && register && !personal ? '<label class="restore">Restore a team backup<input type="file" id="tbk" accept=".misteam" hidden></label>' : ''}
    <dialog><h1>Explore Patel Consultancy</h1><p>Connect Tally books, prepare financial statements and review management reports with your team.</p><button>Close</button></dialog></div>`;
  const t = box(html);
  t.querySelectorAll('.reveal').forEach(b => b.onclick = () => {
    const input = b.previousElementSibling;
    input.type = input.type === 'password' ? 'text' : 'password';
    b.ariaLabel = input.type === 'password' ? 'Show password' : 'Hide password';
  });
  return t;
};
})();
