/* Local server for the app: npm start, then open http://localhost:8080/ (Project 3 shell: /p3/). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const AD = require('./tally-connector/src/address.js'), T = require('./tally-connector/src/live.js'); const tally = T.handler(T.create({ port: +process.env.TALLY_PORT || 9000 }), require('./tally-connector/src/cloud.js').create(), T.running, AD.name);
const APP = path.join(__dirname, 'books-app'), SHELL = path.join(__dirname, 'project3-shell'); const PORT = +process.env.PORT || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const within = (dir, rel) => { const f = path.join(dir, rel); return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
/* --open (start.cmd): also opens the browser */
const show = () => { const url = `http://${AD.name() || 'localhost'}:${PORT}/`; console.log(`MIS app: ${url}   Project 3 shell: ${url}p3/`); if (process.argv.includes('--open')) require('child_process').exec(`start "" ${url}`); };
http.createServer((q, r) => {
  let rel; try { rel = decodeURIComponent(q.url.split('?')[0]); } catch (e) { r.writeHead(400); r.end(); return; }
  /* the shell loads the app files from beside itself, so it always runs the current app code (KI-17) */
  const p3 = rel.startsWith('/p3/'); if (p3) rel = rel.slice(3); if (rel === '/api/tally') { tally(q, r); return; } if (rel === '/') rel = '/index.html';
  const f = p3 && rel === '/index.html' ? within(SHELL, rel) : within(APP, rel);
  if (!f) { r.writeHead(404); r.end('Not found'); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).on('error', e => { if (e.code !== 'EADDRINUSE') throw e; console.log('The app is already running in another window.'); show(); }).listen(PORT, '127.0.0.1', show);
