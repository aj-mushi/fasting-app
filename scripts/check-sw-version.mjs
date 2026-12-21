// CI check: if anything the app serves (public/) changed, public/sw.js must have a new VERSION,
// or phones keep the old cached files. Usage: node scripts/check-sw-version.mjs <base-ref>
import { execFileSync } from 'node:child_process';

const base = process.argv[2] || 'origin/main';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter((f) => f.startsWith('public/'));
if (!changed.length) { console.log('No app files changed.'); process.exit(0); }
const version = (src) => /const VERSION = '([^']+)'/.exec(src)?.[1];
let before = null;
try { before = version(git('show', `${base}:public/sw.js`)); } catch { /* new file */ }
const after = version(git('show', 'HEAD:public/sw.js'));
if (before && before === after) {
  console.error(`App files changed (${changed.length}) but public/sw.js VERSION is still '${after}'. Bump it so phones load the update.`);
  process.exit(1);
}
console.log(`sw.js VERSION ${before ?? '(none)'} -> ${after}. ${changed.length} app file(s) changed.`);
