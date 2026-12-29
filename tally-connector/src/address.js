/* The tool's own web address on this computer. It counts only while this computer's hosts file points it to this computer:
   on the internet the name may belong to someone else, so without that line it is neither opened nor trusted.
   The line, in C:/Windows/System32/drivers/etc/hosts (needs an administrator): 127.0.0.1 patelconsultancydashboard.com
   Delete it before a real website goes live under this name, or this computer keeps opening its own copy. */
'use strict';
const fs = require('fs'), path = require('path');
const NAME = 'patelconsultancydashboard.com';
const FILE = process.env.MIS_HOSTS || path.join(process.env.windir || 'C:/Windows', 'System32/drivers/etc/hosts');
/* the first line that holds the name decides */
const points = text => { for (const l of text.split(/\r?\n/)) { const [ip, ...names] = l.replace(/#.*/, '').trim().split(/\s+/); if (names.some(n => n.toLowerCase() === NAME)) return ip === '127.0.0.1'; } return false; };
const name = () => { try { return points(fs.readFileSync(FILE, 'utf8')) ? NAME : ''; } catch (e) { return ''; } };
module.exports = { NAME, points, name };
