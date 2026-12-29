/* Passwords (scrypt), second step codes (TOTP, RFC 6238) and random tokens. Only Node's own crypto is used. */
'use strict';
const C = require('crypto');
const N = 32768, R = 8, P1 = 3, B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const derive = (pw, salt, n, r, p) => new Promise((ok, no) => C.scrypt(String(pw).normalize('NFKC'), salt, 32, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => e ? no(e) : ok(k)));
/* passwords are checked one at a time, so a flood of sign-ins cannot use up the computer's memory */
let chain = Promise.resolve(); const oneByOne = f => { const p = chain.then(f); chain = p.catch(() => { }); return p; };
const hashPw = pw => oneByOne(async () => { const s = C.randomBytes(16); return ['scrypt', N, R, P1, s.toString('base64'), (await derive(pw, s, N, R, P1)).toString('base64')].join('$'); });
const checkPw = (pw, h) => oneByOne(async () => { const [, n, r, p, s, k] = h.split('$'); const want = Buffer.from(k, 'base64'); return C.timingSafeEqual(want, await derive(pw, Buffer.from(s, 'base64'), +n, +r, +p)); });
const sha = s => C.createHash('sha256').update(s).digest('hex');
const token = () => C.randomBytes(32).toString('base64url');
/* easy to read out: no 0/O, 1/l/I */
const word = (n, abc = 'abcdefghjkmnpqrstuvwxyz23456789') => Array.from({ length: n }, () => abc[C.randomInt(abc.length)]).join('');
const tempPw = () => [word(4), word(4), word(4), word(4)].join('-');
const newSecret = () => [...C.randomBytes(32)].map(b => B32[b & 31]).join('');
const unb32 = s => { let bits = '', out = []; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const code = (secret, step) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = C.createHmac('sha1', unb32(secret)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
/* the time step a code belongs to, or 0. A code is good once: steps up to `last` are refused */
const checkCode = (secret, c, last, now) => { const s = Math.floor(now / 30000); for (const d of [0, -1, 1]) if (s + d > last && C.timingSafeEqual(Buffer.from(code(secret, s + d)), Buffer.from(String(c).padStart(6, ' ').slice(0, 6).replace(/[^\d ]/g, 'x')))) return s + d; return 0; };
const badPw = (pw, u) => { pw = String(pw || ''); if (pw.length < 12) return 'Use at least 12 characters. Three or four unrelated words work well.'; if (pw.length > 200) return 'This password is too long.'; const l = pw.toLowerCase(); if (new Set(l).size < 5 || /^(password|qwerty|admin|welcome|12345)/.test(l)) return 'This password is too easy to guess.'; if (u && [u.login, u.login.split('@')[0], u.name].some(x => x && x.length > 3 && l.includes(x.toLowerCase()))) return 'Do not use your name or sign-in name in the password.'; return ''; };
module.exports = { hashPw, checkPw, sha, token, word, tempPw, newSecret, code, checkCode, badPw };
