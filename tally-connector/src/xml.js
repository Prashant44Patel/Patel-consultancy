/* Small tolerant XML reader for Tally responses: no dependencies.
   Tally output is mostly well formed, but it can carry control characters (&#4; etc.)
   that strict parsers reject, and it may answer in UTF-16. */
'use strict';

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unesc = s => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); return (n < 32 && n !== 9 && n !== 10 && n !== 13) ? '' : String.fromCodePoint(n); }
  return ENT[e.toLowerCase()] ?? m;
});

/* bytes -> string, honouring a UTF-16 BOM or a UTF-16 pattern without one */
const decode = (buf) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b.length > 3 && b[1] === 0 && b[3] === 0 && b[0] !== 0) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder('utf-8').decode(b);
};

/* parse -> { tag, a: attrs, k: children[], t: text } */
const parse = (s) => {
  const root = { tag: '#root', a: {}, k: [], t: '' }; const st = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w.:\-]*)((?:\s+[^\s=>\/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    const top = st[st.length - 1];
    if (m.index > last) top.t += s.slice(last, m.index);
    last = re.lastIndex;
    if (m[1] !== undefined) { top.t += m[1]; continue; }
    if (!m[3]) continue; // comment / pi / doctype
    if (m[2] === '/') {
      // close: pop to the matching tag (tolerates stray closers)
      for (let i = st.length - 1; i > 0; i--) if (st[i].tag === m[3]) { st.length = i; break; }
      continue;
    }
    const a = {}; if (m[4]) { const ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let x; while ((x = ar.exec(m[4]))) a[x[1].toUpperCase()] = unesc(x[2] ?? x[3]); }
    const n = { tag: m[3].toUpperCase(), a, k: [], t: '' };
    top.k.push(n);
    if (!m[5]) st.push(n);
  }
  const fix = n => { n.t = unesc(n.t).trim(); n.k.forEach(fix); };
  fix(root);
  return root;
};

/* helpers */
const kids = (n, tag) => n ? n.k.filter(c => c.tag === tag) : [];
const kid = (n, tag) => n ? n.k.find(c => c.tag === tag) || null : null;
const txt = (n, tag) => { const c = kid(n, tag); return c ? c.t : ''; };
/* every descendant with this tag (depth first), not descending into matches */
const all = (n, tag, out = []) => { if (!n) return out; for (const c of n.k) { if (c.tag === tag) out.push(c); else all(c, tag, out); } return out; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

module.exports = { parse, decode, kids, kid, txt, all, esc, unesc };
