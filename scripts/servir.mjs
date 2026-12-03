// Servidor estático local para dist/ (só desenvolvimento). Uso: node scripts/servir.mjs [porta]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const porta = +(process.argv[2] ?? 8788), raiz = 'dist';
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.svg': 'image/svg+xml' };
createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(raiz, p));
  if (!f.startsWith(normalize(raiz))) { res.writeHead(403); return res.end(); }
  try { const b = await readFile(f); res.writeHead(200, { 'content-type': tipos[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); res.end(b); }
  catch { res.writeHead(404); res.end('não encontrado'); }
}).listen(porta, '127.0.0.1', () => console.log(`servindo dist/ em http://localhost:${porta}`));
