/* Backup and restore of everything this app keeps in the browser, so a lost computer does not mean lost work.
   File: gzip of one JSON object per line: a header, one line per stored record, and a closing line with the count.
   The closing line proves that the file is complete; a cut or damaged file is refused before anything is written.
   Folder connections are not included: a browser only allows them on the computer where they were made. */
(() => {
'use strict';
const $ = U.$, esc = U.esc, I = U.ICON; const BK = window.BK = {};
const STORES = ['co', 'cmp', 'docm', 'docb', 'files'], APP = 'mis-app-backup', KEEP = 30, HOUR = 36e5;
const NAME = /^MIS backup \d{4}-\d{2}-\d{2}\.misbackup$/;
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const meta = () => { try { return JSON.parse(localStorage.getItem(A.prefKey('cb-backup'))) || {}; } catch (e) { return {}; } };
const setMeta = o => { try { localStorage.setItem(A.prefKey('cb-backup'), JSON.stringify(Object.assign(meta(), o))); } catch (e) { } BK.badge(); };
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/* ---------- write and read a backup ---------- */
BK.make = async () => {
  const db = await A.idb(); const t = db.transaction(STORES); const all = await Promise.all(STORES.map(s => req(t.objectStore(s).getAll()))); /* one transaction: every store at the same moment */
  const parts = [JSON.stringify({ app: APP, v: 1, at: new Date().toISOString() }) + '\n']; let n = 0;
  for (let i = 0; i < STORES.length; i++) for (const r of all[i]) { const o = r.blob instanceof Blob ? { ...r, blob: { b64: await b64(r.blob), type: r.blob.type } } : r; parts.push(new Blob([JSON.stringify({ s: STORES[i], r: o }) + '\n'])); n++; }
  parts.push(JSON.stringify({ end: true, n }) + '\n');
  return { n, cos: all[0].length, blob: await new Response(new Blob(parts).stream().pipeThrough(new CompressionStream('gzip'))).blob() };
};
BK.read = async file => {
  const bad = () => new Error('This backup file is damaged or incomplete. Nothing was changed. Try an older backup.'); const recs = Object.fromEntries(STORES.map(s => [s, []])); let head = null, end = null, n = 0, buf = '';
  const line = l => { if (!l) return; const o = JSON.parse(l); if (!head) { if (o.app !== APP) throw Object.assign(new Error('This is not a backup of this app.'), { mine: 1 }); if (o.v !== 1) throw Object.assign(new Error('This backup comes from a newer version of the app. Update the app first.'), { mine: 1 }); head = o; } else if (o.end) end = o; else { if (end || !recs[o.s] || !o.r || !o.r.id) throw bad(); if (o.r.blob) o.r.blob = new Blob([unb64(o.r.blob.b64)], { type: o.r.blob.type }); recs[o.s].push(o.r); n++; } };
  const m = new Uint8Array(await file.slice(0, 2).arrayBuffer()); if (m[0] !== 0x1f || m[1] !== 0x8b) throw new Error('This is not a backup of this app.');
  try { const rd = file.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; const ls = (buf + value).split('\n'); buf = ls.pop(); ls.forEach(line); } line(buf); } catch (e) { throw e.mine ? e : bad(); }
  if (!head || !end || end.n !== n) throw bad(); return { at: head.at, n, recs };
};
/* put a backup into this browser in one step: all of it, or nothing. Companies in `keep` stay as they are here */
BK.apply = async (B, keep = []) => {
  const K = new Set(keep), db = await A.idb(); const t = db.transaction(STORES, 'readwrite'); const st = s => t.objectStore(s); const fin = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('The browser could not save the backup')); });
  const cos = B.recs.co.filter(c => !K.has(c.id)), ids = new Set(cos.map(c => c.id)); const g = await req(st('cmp').get('__global')); const mine = await req(st('files').getAll());
  mine.forEach(f => { if (ids.has(f.co)) st('files').delete(f.id); }); cos.forEach(c => st('co').put(c)); B.recs.files.forEach(f => { if (!K.has(f.co)) st('files').put(f); });
  B.recs.cmp.forEach(r => { if (r.id !== '__global') { if (!K.has(r.id)) st('cmp').put(r); return; } if (!g) { st('cmp').put(r); return; } const have = new Set((g.types || []).map(x => x.c)), key = h => h.at + h.kind + h.target, seen = new Set((g.hist || []).map(key)); st('cmp').put({ ...r, ...g, types: [...(g.types || []), ...(r.types || []).filter(x => !have.has(x.c))], ext: { ...r.ext, ...g.ext }, hist: [...(g.hist || []), ...(r.hist || []).filter(h => !seen.has(key(h)))].sort((a, b) => a.at < b.at ? -1 : 1) }); });
  const skip = new Set(B.recs.docm.filter(d => d.link && K.has(d.link.cid)).map(d => d.id)); B.recs.docm.forEach(d => { if (!skip.has(d.id)) st('docm').put(d); }); B.recs.docb.forEach(d => { if (!skip.has(d.id)) st('docb').put(d); }); await fin; return cos.length;
};

/* ---------- automatic daily backup into a folder ---------- */
const F = { h: null, perm: '', busy: null, msg: '' }; let dirty = false;
[[A, 'dbPut'], [A, 'dbDel'], [A.store, 'put'], [A.store, 'del'], [CM, 'put'], [CM, 'del']].forEach(([o, k]) => { const f = o[k]; o[k] = function (...a) { if (a[0] !== 'dirs') dirty = true; return f.apply(this, a); }; });
const dirRec = async (mode, fn) => { const db = await A.idb(); return req(fn(db.transaction('dirs', mode).objectStore('dirs'))); };
/* write, read back and compare, then remove this app's own backups beyond the last 30 days kept */
const toFolder = async () => {
  const b = await BK.make(); if (!b.cos) return null; const name = `MIS backup ${today()}.misbackup`; dirty = false;
  try { const fh = await F.h.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(b.blob); await w.close(); const back = await BK.read(await fh.getFile()); if (back.n !== b.n) throw new Error('the file read back is not complete'); } catch (e) { dirty = true; throw e; }
  const old = []; for await (const [n, h] of F.h.entries()) if (h.kind === 'file' && NAME.test(n)) old.push(n); for (const n of old.sort().slice(0, -KEEP)) await F.h.removeEntry(n);
  setMeta({ at: new Date().toISOString(), how: 'folder', n: b.n }); return name;
};
BK.auto = (force) => { if (F.busy) return F.busy; const m = meta(), age = m.at ? Date.now() - Date.parse(m.at) : Infinity; if (!F.h || F.perm !== 'granted' || A.noDB || (A.co && A.co.test) || (!force && !(m.at && m.at.slice(0, 10) !== new Date().toISOString().slice(0, 10)) && !(dirty && age > HOUR) && m.at)) return Promise.resolve(null);
  return F.busy = (async () => { F.msg = ''; try { return await toFolder(); } catch (e) { if (e.name === 'NotAllowedError') F.perm = 'prompt'; F.msg = e.name === 'NotFoundError' ? 'The backup folder was moved, renamed or its drive is not connected.' : e.name === 'NotAllowedError' ? 'The browser needs your permission to use the backup folder again.' : 'The last backup did not work: ' + e.message; return null; } finally { F.busy = null; BK.badge(); if (/^#\/backup/.test(location.hash) && !force) A.route(); } })(); };
const loadDir = async () => { try { const r = await dirRec('readonly', s => s.get('__backup')); if (!r) return; F.h = r.h; F.perm = await r.h.queryPermission({ mode: 'readwrite' }); } catch (e) { } };
BK.ready = null; window.addEventListener('DOMContentLoaded', () => { BK.ready = loadDir().then(() => { BK.badge(); setTimeout(() => BK.auto(), 5000); }); setInterval(() => BK.auto(), 6e5); });

/* ---------- always visible: how old the last backup is ---------- */
BK.badge = () => { const s = document.querySelector('.sfoot'); if (!s) return; const m = meta(), d = m.at ? Math.floor((Date.now() - Date.parse(m.at)) / 864e5) : null; const late = A.cos.length && (d == null || d >= 7 || F.msg || (F.h && F.perm !== 'granted')); s.innerHTML = `<a class="lnk bkl${late ? ' late' : ''}" href="#/backup">${d == null ? 'No backup yet' : d < 1 ? 'Backed up today' : `Last backup ${d} day${d > 1 ? 's' : ''} ago`}</a>`; };

/* ---------- screen ---------- */
P.backup = el => {
  const m = meta(), can = 'showDirectoryPicker' in window, on = !!F.h, ok = on && F.perm === 'granted'; const may = () => { if (!A.co || A.can('adjust')) return true; U.toast('Your role cannot back up or restore'); return false; };
  el.innerHTML = `<div class="view"><div class="phx"><div class="ph"><h1>Backup and restore</h1><p>${m.at ? 'Last backup ' + esc(new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : 'No backup yet'}</p></div></div>
   <div class="help">Your companies are stored only in this browser. If this computer is damaged, lost or its browser data is cleared, a backup kept somewhere else brings them back.</div>
   ${F.msg ? `<div class="notice bad">${esc(F.msg)}</div>` : ''}
   <div class="panel"><div class="hd"><h2>Automatic backup</h2>${on ? `<span class="pill ${ok ? 'p-good' : 'p-bad'}">${ok ? 'On' : 'Needs permission'}</span>` : '<span class="pill p-mute">Off</span>'}</div><div class="bd">
    <p style="margin:0 0 12px;max-width:80ch">${on ? `Saved in the folder <b>${esc(F.h.name)}</b>: one file a day, updated about every hour while you make changes. The last ${KEEP} files are kept.` : 'Choose a folder that is copied off this computer, such as a Google Drive or OneDrive folder synced here. A folder that exists only on this computer does not protect you if the computer is damaged.'}</p>
    <div class="ctrls">${on && !ok ? '<button class="btn pri" id="bkal">Allow the folder again</button>' : ''}${ok ? '<button class="btn pri" id="bknow">Back up now</button>' : ''}${can ? `<button class="btn${on ? '' : ' pri'}" id="bkdir">${on ? 'Change folder' : 'Choose backup folder'}</button>` : '<span class="hint">This browser cannot back up by itself. Use Chrome or Edge, or download a file below.</span>'}${on ? '<button class="btn" id="bkoff">Turn off</button>' : ''}</div></div></div>
   <div class="panel"><div class="hd"><h2>Download a backup file</h2></div><div class="bd"><p style="margin:0 0 12px;max-width:80ch">Keep it on a pen drive or in online storage. The file is not password-protected and holds your companies' accounts, so store it where only you can open it.</p><button class="btn" id="bkdl"${A.cos.length ? '' : ' disabled'}>${I.dl}Download backup</button></div></div>
   <div class="panel"><div class="hd"><h2>Restore on this computer</h2></div><div class="bd"><p style="margin:0 0 12px;max-width:80ch">Choose a backup file. You see what is in it before anything changes.</p><label class="btn">${I.up}Choose backup file<input type="file" id="bkin" accept=".misbackup" hidden></label><div id="bkres"></div></div></div>
   <div class="panel"><div class="hd"><h2>What a backup contains</h2></div><div class="bd"><p style="margin:0;max-width:80ch"><b>Included:</b> every company with its imported Tally books, MIS formats, number sources, notes, adjustments, people, compliance records and uploaded documents, and the figures last read from its data folder.<br><b>Not included:</b> the files in your data folders and Tally itself (back those up separately), and the folder connections, which you make again on the new computer.</p></div></div></div>`;
  const dl = async () => { try { const b = await BK.make(); if (await X.save(b.blob, `MIS backup ${today()}.misbackup`)) { setMeta({ at: new Date().toISOString(), how: 'file', n: b.n }); return true; } } catch (e) { U.toast('The backup could not be made: ' + e.message); } return false; };
  $('#bkdl').onclick = async () => { if (may() && await dl()) P.backup(el); };
  const now = async () => { const n = await BK.auto(true); P.backup(el); U.toast(n ? `Saved and checked: ${n}` : F.msg || 'There is nothing to back up yet'); };
  const b1 = $('#bknow'); if (b1) b1.onclick = () => { if (may()) now(); }; const b2 = $('#bkal'); if (b2) b2.onclick = async () => { F.perm = await F.h.requestPermission({ mode: 'readwrite' }); if (F.perm === 'granted') now(); else U.toast('Permission was not given'); };
  const b3 = $('#bkdir'); if (b3) b3.onclick = async () => { if (!may()) return; let h; try { h = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { if (e.name !== 'AbortError') U.toast('The folder could not be opened: ' + e.message); return; } F.h = h; F.perm = 'granted'; try { await dirRec('readwrite', s => s.put({ id: '__backup', h })); } catch (e) { U.toast('The folder is used only until this page closes'); } now(); };
  const b4 = $('#bkoff'); if (b4) b4.onclick = async () => { if (!may()) return; await dirRec('readwrite', s => s.delete('__backup')); F.h = null; F.perm = ''; F.msg = ''; BK.badge(); P.backup(el); };
  $('#bkin').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !may()) return; const out = $('#bkres'); out.innerHTML = '<div class="notice">Reading the backup…</div>'; let B; try { B = await BK.read(f); } catch (x) { out.innerHTML = `<div class="notice bad">${esc(x.message)}</div>`; return; } out.innerHTML = '';
    if (A.noDB) { out.innerHTML = '<div class="notice bad">This browser blocks storage, so a backup cannot be restored here.</div>'; return; }
    const here = new Map(A.cos.map(c => [c.id, c])); const cl = B.recs.co.filter(c => here.has(c.id));
    const pick = await U.modal({ title: 'Restore this backup?', ok: 'Restore', body: `<p class="mlead">Made on ${esc(new Date(B.at).toLocaleString('en-IN'))}, with ${B.recs.co.length} compan${B.recs.co.length === 1 ? 'y' : 'ies'} and ${B.recs.docm.length} compliance document${B.recs.docm.length === 1 ? '' : 's'}.</p><table class="dt flat"><tbody>${B.recs.co.map(c => `<tr><td class="l"><b>${esc(c.name)}</b></td><td class="l">${here.has(c.id) ? `<select class="sm" data-c="${esc(c.id)}" aria-label="${esc(c.name)}"><option value="keep">Already here as ${esc(here.get(c.id).name)}: keep this computer's copy</option><option value="replace">Replace with the backup's copy</option></select>` : 'Will be added'}</td></tr>`).join('')}</tbody></table>${cl.length ? '<p class="hint">If you replace a company, a backup of what is here now is downloaded first.</p>' : ''}`, submit: bx => ({ keep: [...bx.querySelectorAll('select[data-c]')].filter(s => s.value === 'keep').map(s => s.dataset.c) }) });
    if (!pick) return; if (cl.length > pick.keep.length && !await dl()) { out.innerHTML = '<div class="notice bad">Nothing was restored, because the safety backup could not be saved.</div>'; return; }
    try { const n = await BK.apply(B, pick.keep); try { sessionStorage.setItem(A.prefKey('cb-restored'), String(n)); } catch (x) { } location.hash = '#/companies'; location.reload(); } catch (x) { out.innerHTML = `<div class="notice bad">Nothing was restored: ${esc(x.message)}</div>`; }
  };
};
window.addEventListener('load', () => { try { const n = sessionStorage.getItem(A.prefKey('cb-restored')); if (n != null) { sessionStorage.removeItem(A.prefKey('cb-restored')); setTimeout(() => U.toast(`Restored: ${n} compan${n === '1' ? 'y' : 'ies'}. Connect the data folders again.`), 600); } } catch (e) { } if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); /* ask the browser not to clear this data when space runs low */ });
})();
