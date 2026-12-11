// Local dev server: serves the static site and runs the API with a disk store.
// Usage: node tools/dev-server.mjs   (PORT, ADMIN_EMAIL, ADMIN_PASSWORD optional)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.LOCAL_STORE_DIR ||= path.join(root, '.local-store');
process.env.SESSION_SECRET ||= 'local-dev-secret-change-me-0123456789';
process.env.ADMIN_EMAIL ||= 'admin@istc.local';
process.env.ADMIN_PASSWORD ||= 'istc-admin-123';
const { default: api } = await import('../netlify/functions/api.mjs');

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const PORT = Number(process.env.PORT || 8888);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
    });
    const r = await api(request);
    const headers = Object.fromEntries(r.headers);
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/admin') p = '/admin.html';
  if (p === '/register') p = '/register.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || p.includes('/.') || p.startsWith('/netlify') || p.startsWith('/node_modules')) { res.writeHead(403); return res.end(); }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(PORT, () => console.log(`ISTC dev server: http://localhost:${PORT}  (admin: ${process.env.ADMIN_EMAIL} / ${process.env.ADMIN_PASSWORD})`));
