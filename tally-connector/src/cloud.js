/* The computer's end of a cloud Tally. Tally runs on a remote desktop server (Webtel or similar) that this computer cannot
   call, but the remote session can see this computer's drives (\\tsclient\C). So a question is put as a file in one folder,
   the helper started inside the session asks Tally there, and the answer comes back as a file. Nothing listens on the server. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto'); const { TallyError } = require('./tally');
const SRC = path.join(path.dirname(__dirname), 'cloud'), FILES = ['helper.ps1', 'Start in cloud.cmd'];
const TEXT = {
  off: 'The cloud helper is not running. Open the cloud desktop and start it there.',
  notally: 'The cloud helper is running, but Tally is not open in that cloud desktop. Open Tally and the company there.',
  noport: 'Tally is open in the cloud, but its connection is off. In that Tally press F1 (Help) › Settings › Connectivity › Client/Server configuration: acts as Both, port 9000 (or 9005 if that is taken). Then restart it.'
};
const create = ({ dir = process.env.MIS_CLOUD || path.join(os.homedir(), 'Tally-Cloud-Link'), timeoutMs = 300000, fresh = 25000 } = {}) => {
  const f = n => path.join(dir, n), gone = n => { try { fs.unlinkSync(f(n)); } catch (e) { } }; let ready = false, last = null, seen = 0;
  const install = () => {
    if (ready && fs.existsSync(f(FILES[1]))) return; fs.mkdirSync(dir, { recursive: true });
    FILES.forEach(n => { const b = fs.readFileSync(path.join(SRC, n)); if (!fs.existsSync(f(n)) || !fs.readFileSync(f(n)).equals(b)) fs.writeFileSync(f(n), b); });
    fs.readdirSync(dir).filter(n => /^[qrt]-[0-9a-f]{16}\.(xml|gz|err|tmp)$/.test(n)).forEach(gone); /* left over from a stop half way */ ready = true;
  };
  /* alive = its counter moved lately, so the clocks of the two computers are never compared */
  const look = () => {
    let a = null, at = 0; try { at = fs.statSync(f('alive.json')).mtimeMs; a = JSON.parse(fs.readFileSync(f('alive.json'), 'utf8')); } catch (e) { a = null; }
    const now = Date.now(); if (a) { const k = a.id + ':' + a.n; if (!last) seen = Math.abs(now - at) < fresh ? now : 0; else if (last.k !== k) seen = now; last = { k, a }; }
    return last && now - seen < fresh ? last.a : null;
  };
  const state = () => { install(); const a = look(); return a ? a.state : 'off'; };
  const info = () => { const s = state(), m = dir.match(/^([A-Za-z]):\\(.*)$/); return { ok: true, state: s, text: TEXT[s] || '', path: m ? `\\\\tsclient\\${m[1].toUpperCase()}\\${m[2]}` : dir }; };
  const post = async (xml, label, ms = timeoutMs) => {
    const s = state(); if (s !== 'ready') throw new TallyError(TEXT[s] || TEXT.off, s === 'off' ? 'cloud' : 'offline');
    const id = crypto.randomBytes(8).toString('hex'), end = Date.now() + Math.min(ms, timeoutMs), q = `q-${id}.xml`, t = `t-${id}.tmp`, ok = `r-${id}.gz`, no = `r-${id}.err`;
    try {
      fs.writeFileSync(f(t), xml); fs.renameSync(f(t), f(q));
      for (;;) {
        if (fs.existsSync(f(ok))) return zlib.gunzipSync(fs.readFileSync(f(ok)));
        if (fs.existsSync(f(no))) { const [k, ...x] = fs.readFileSync(f(no), 'utf8').split('|'); throw new TallyError(TEXT[k] || x.join('|') || 'The cloud helper could not read Tally.', TEXT[k] || k === 'tally' ? 'offline' : 'tally'); }
        if (!look() && !(last && last.a.busy === id)) throw new TallyError(TEXT.off, 'cloud');
        if (Date.now() > end) throw new TallyError(`Tally in the cloud took too long to answer (${label}).`, 'timeout');
        await new Promise(z => setTimeout(z, 80));
      }
    } finally { [t, q, ok, no].forEach(gone); }
  };
  return { info, state, post, dir };
};
module.exports = { create, TEXT };
