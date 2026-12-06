#!/usr/bin/env node
// Local static preview that behaves like GitHub Pages: /dir → /dir/ redirect, /dir/ → index.html,
// unknown paths → 404.html with status 404. No dependencies.
//   node tools/serve.mjs [dir=dist/pages] [port=8080]
// With ASSISTANT_URL set (e.g. http://localhost:8787), /api/assistant/* is passed through to the
// assistant service, as the production proxy does; without it, /api/ is a 404 like on GitHub Pages.

import { createServer, request } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = normalize(process.argv[2] ?? 'dist/pages');
const port = Number(process.argv[3] ?? process.env.PORT ?? 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webp': 'image/webp',
};

export function startServer(dir = root, p = port) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (process.env.ASSISTANT_URL && url.pathname.startsWith('/api/assistant/')) {
      const target = new URL(url.pathname + url.search, process.env.ASSISTANT_URL);
      const up = request(target, { method: req.method, headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress } }, (r) => {
        res.writeHead(r.statusCode, r.headers); r.pipe(res);
      });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => up.destroy());
      req.pipe(up);
      return;
    }
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
    const file = normalize(join(dir, path));
    if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
    const send = (f, status = 200) => {
      res.writeHead(status, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' });
      createReadStream(f).pipe(res);
    };
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(301, { location: path + '/' + url.search }).end(); return; }
      if (existsSync(join(file, 'index.html'))) return send(join(file, 'index.html'));
    } else if (existsSync(file)) return send(file);
    const nf = join(dir, '404.html');
    if (existsSync(nf)) return send(nf, 404);
    res.writeHead(404).end('not found');
  });
  return new Promise((resolve) => server.listen(p, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer().then(() => console.log(`serving ${root} on http://localhost:${port}/`));
}
