const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const api = require('./api/handler');
const files = new Map([
  ['/', ['index.html','text/html']], ['/index.html',['index.html','text/html']],
  ['/audit.js',['audit.js','text/javascript']], ['/gsap.min.js',['gsap.min.js','text/javascript']],
  ['/ScrollTrigger.min.js',['ScrollTrigger.min.js','text/javascript']], ['/animations.js',['animations.js','text/javascript']],
  ['/enhance.js',['enhance.js','text/javascript']], ['/utilities.css',['utilities.css','text/css']]
]);
// Compressed copies are cached per file and rebuilt automatically when the file changes on disk.
const cache = new Map();
function load(name) {
  const full = path.join(__dirname, 'public', name);
  const stat = fs.statSync(full);
  const hit = cache.get(name);
  if (hit && hit.mtimeMs === stat.mtimeMs) return hit;
  const raw = fs.readFileSync(full);
  const entry = { mtimeMs: stat.mtimeMs, raw, gzip: zlib.gzipSync(raw, { level: 9 }), etag: 'W/"' + stat.size + '-' + Math.round(stat.mtimeMs) + '"' };
  cache.set(name, entry);
  return entry;
}
http.createServer((req, res) => {
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { res.writeHead(400).end(); return; }
  if (pathname.startsWith('/api/')) return api(req, res);
  const entry = files.get(pathname);
  if (!entry || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(entry ? 405 : 404).end(); return; }
  let file;
  try { file = load(entry[0]); } catch { res.writeHead(404).end(); return; }
  // Libraries are version-pinned, so they can be cached hard. Everything else revalidates with an ETag.
  const pinned = pathname === '/gsap.min.js' || pathname === '/ScrollTrigger.min.js';
  const headers = {
    'Content-Type': entry[1] + '; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': pinned ? 'public, max-age=604800' : 'no-cache', 'ETag': file.etag, 'Vary': 'Accept-Encoding'
  };
  if (req.headers['if-none-match'] === file.etag) { res.writeHead(304, headers).end(); return; }
  const useGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = useGzip ? file.gzip : file.raw;
  if (useGzip) headers['Content-Encoding'] = 'gzip';
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(Number(process.env.PORT || 3000), () => console.log('BriefReady server ready'));
