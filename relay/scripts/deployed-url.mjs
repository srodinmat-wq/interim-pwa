// Extrait l'adresse publique (workers.dev) du relais après `wrangler deploy`.
// Source principale : le fichier de sortie ND-JSON de wrangler (WRANGLER_OUTPUT_FILE_PATH),
// entrée { type: "deploy", targets: [...] }. Repli : le journal texte de la commande.
// Usage : node scripts/deployed-url.mjs <sortie.ndjson> [journal.txt]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WORKER = 'interim-relay';
const pattern = (name) => new RegExp(`^https://${name}\\.[a-z0-9-]+\\.workers\\.dev$`);

export function deployedUrl(outputText = '', logText = '', name = WORKER) {
  const ok = pattern(name);
  for (const line of String(outputText).split('\n')) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.type !== 'deploy' || !Array.isArray(entry.targets)) continue;
    const hit = entry.targets.find((t) => typeof t === 'string' && ok.test(t));
    if (hit) return hit;
  }
  const loose = new RegExp(`https://${name}\\.[a-z0-9-]+\\.workers\\.dev`, 'g');
  const hit = (String(logText).match(loose) || []).find((t) => ok.test(t));
  return hit || null;
}

function readOr(path) {
  try { return path ? readFileSync(path, 'utf8') : ''; } catch { return ''; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = deployedUrl(readOr(process.argv[2]), readOr(process.argv[3]));
  if (!url) {
    console.error('Adresse workers.dev du relais introuvable dans la sortie de wrangler.');
    process.exit(1);
  }
  console.log(url);
}
