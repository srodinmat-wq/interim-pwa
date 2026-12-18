// Serveur statique local, sans dépendance, avec les mêmes en-têtes de sécurité
// qu'en production. Usage : node scripts/serve.mjs [dossier] (défaut : www)
// PORT=8080 HOST=127.0.0.1 par défaut. Le service worker exige HTTPS, sauf
// sur localhost : pour tester sur l'iPhone, déployez (voir README).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, resolve, extname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const here = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(here, process.argv[2] ?? 'www');
const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/** La CSP envoyée en en-tête est celle de la balise <meta> du dossier servi, plus frame-ancestors. */
export function cspFor(dir) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  if (!meta) throw new Error('CSP absente de index.html');
  return `${meta[1]}; frame-ancestors 'none'`;
}

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-cache',
};

function startServer() {
SECURITY_HEADERS['Content-Security-Policy'] = cspFor(root);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let path = normalize(decodeURIComponent(url.pathname));
    if (path.endsWith('/')) path += 'index.html';
    const file = join(root, path);
    if (file !== root && !file.startsWith(root + sep)) throw Object.assign(new Error('interdit'), { code: 'EACCES' });
    if (!(await stat(file)).isFile()) throw Object.assign(new Error('absent'), { code: 'ENOENT' });
    const body = await readFile(file);
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    res.writeHead(e.code === 'EACCES' ? 403 : 404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(e.code === 'EACCES' ? 'Interdit' : 'Introuvable');
  }
});

server.listen(port, host, () => {
  console.log(`Intérim servi depuis ${root}`);
  console.log(`→ http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`);
});
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) startServer();
