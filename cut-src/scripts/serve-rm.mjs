// Local static server for the RM repo root that applies vercel.json's static
// rewrites (e.g. /cut/:path* -> /cut/index.html). Local testing only.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PORT || 4180);
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

const rules = vercel.rewrites
  .filter((r) => !r.destination.includes('?'))
  .map((r) => ({ re: new RegExp('^' + r.source.replace(/:[a-z]+\*/g, '.*').replace(/:[a-z]+/g, '[^/]+') + '$'), dest: r.destination }));

function fileFor(p) {
  const f = path.join(ROOT, decodeURIComponent(p));
  if (!f.startsWith(ROOT)) return null;
  try { const st = fs.statSync(f); if (st.isFile()) return f; if (st.isDirectory() && fs.existsSync(path.join(f, 'index.html'))) return path.join(f, 'index.html'); } catch { /* none */ }
  return null;
}

// *.vercel.app is HSTS-preloaded, so Chrome only loads it over https.
// Set TLS_KEY and TLS_CERT to a throwaway self-signed pair for local runs.
const tls = process.env.TLS_KEY && process.env.TLS_CERT ? { key: fs.readFileSync(process.env.TLS_KEY), cert: fs.readFileSync(process.env.TLS_CERT) } : null;
const handler = (req, res) => {
  const url = new URL(req.url, 'http://local');
  let file = fileFor(url.pathname);
  if (!file) { const rule = rules.find((r) => r.re.test(url.pathname)); if (rule) file = fileFor(rule.dest); }
  if (!file) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
};
(tls ? https.createServer(tls, handler) : http.createServer(handler)).listen(PORT, () => console.log('serving ' + ROOT + ' on ' + PORT + (tls ? ' (https)' : '')));
