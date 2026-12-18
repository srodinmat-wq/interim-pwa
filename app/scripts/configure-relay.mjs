// Inscrit l'adresse du relais dans une copie construite de l'app (dist/) :
//  - js/config.js : RELAY_URL ;
//  - index.html et _headers : la CSP autorise cette seule origine (https + wss).
// Usage : node app/scripts/configure-relay.mjs <dossier> <https://relais.exemple>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Adresse acceptée : https://hôte (sans chemin), ou http://127.0.0.1|localhost:port pour les tests locaux. */
export function parseRelayUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`Adresse de relais invalide : ${raw}`); }
  const local = u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname);
  if (!(u.protocol === 'https:' || local)) throw new Error('Le relais doit être en https');
  if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== '/')) throw new Error('Adresse de relais : origine seule attendue');
  if (!/^[a-z0-9.-]+$/i.test(u.hostname)) throw new Error('Nom d\u2019hôte de relais invalide');
  return { origin: u.origin, ws: u.origin.replace(/^http/, 'ws') };
}

export function configureRelay(dir, raw) {
  const { origin, ws } = parseRelayUrl(raw);
  const patch = (file, from, to) => {
    const path = join(dir, file);
    const text = readFileSync(path, 'utf8');
    if (!text.includes(from)) throw new Error(`${file} : motif introuvable (${from})`);
    writeFileSync(path, text.replace(from, to));
  };
  patch('js/config.js', "export const RELAY_URL = '';", `export const RELAY_URL = ${JSON.stringify(origin)};`);
  for (const f of ['index.html', '_headers']) patch(f, "connect-src 'self';", `connect-src 'self' ${origin} ${ws};`);
  return origin;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, url] = process.argv.slice(2);
  if (!dir || !url) { console.error('Usage : configure-relay.mjs <dossier> <url>'); process.exit(2); }
  console.log(`Relais configuré : ${configureRelay(dir, url)}`);
}
