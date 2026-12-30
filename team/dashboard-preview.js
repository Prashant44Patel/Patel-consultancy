/* Render the public-facing sample from the app shell, without loading the
   authenticated team client or copying fixture files into GitHub Pages. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const header = `<nav class="preview-links" aria-label="Dashboard access">
    <a href="#/companies">Explore</a>
    <a href="/" aria-label="Sign in">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 5 0 0 1 16 0v3"/>
      </svg><span>Sign in</span>
    </a>
  </nav>`;

const style = `<style>
.preview-links,.preview-links a{display:flex;align-items:center;gap:9px;white-space:nowrap;font-weight:650;color:#154d41}
.preview-links a:last-child{background:#164d3f;color:white;border-radius:22px;padding:8px 14px}
.top #who,.top #sync{display:none}
@media(max-width:1050px){.top #per,.top .xwrap,.top .wsl{display:none!important}.preview-links{margin-left:auto}}
@media(max-width:560px){.preview-links span{display:none}.preview-links a:last-child{padding:9px}}
</style>`;

exports.page = html => html
  .replace('</head>', style + '\n</head>')
  .replace('</header>', header + '\n  </header>')
  .replace('<script src="app.js">', '<script src="demo-data.js"></script>\n<script src="app.js">');

exports.data = () => 'window.__BOOT_DS=' + fs.readFileSync(path.join(__dirname, '../fixtures/out/fx1.ds.json'), 'utf8');
