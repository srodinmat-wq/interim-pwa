// Inscription de l'adresse du relais dans l'app construite (CSP comprise).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRelayUrl, configureRelay } from '../scripts/configure-relay.mjs';

const WWW = fileURLToPath(new URL('../www/', import.meta.url));

test('adresse du relais : https ou local uniquement, origine seule', () => {
  assert.deepEqual(parseRelayUrl('https://interim-relay.exemple.workers.dev'), { origin: 'https://interim-relay.exemple.workers.dev', ws: 'wss://interim-relay.exemple.workers.dev' });
  assert.equal(parseRelayUrl('http://127.0.0.1:8787').ws, 'ws://127.0.0.1:8787');
  for (const bad of ['http://exemple.com', 'https://a.b/chemin', 'https://a.b/?x=1', 'javascript:alert(1)', 'https://user:pw@a.b', 'ftp://a.b', 'pas une url']) {
    assert.throws(() => parseRelayUrl(bad), Error, bad);
  }
});

test('construction : config.js, CSP de index.html et _headers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'interim-relay-'));
  cpSync(WWW, dir, { recursive: true });
  configureRelay(dir, 'https://interim-relay.exemple.workers.dev');
  assert.match(readFileSync(join(dir, 'js', 'config.js'), 'utf8'), /RELAY_URL = "https:\/\/interim-relay\.exemple\.workers\.dev";/);
  for (const f of ['index.html', '_headers']) {
    assert.ok(readFileSync(join(dir, f), 'utf8').includes("connect-src 'self' https://interim-relay.exemple.workers.dev wss://interim-relay.exemple.workers.dev;"), f);
  }
  // Une seconde configuration échoue : rien n'est inscrit deux fois.
  assert.throws(() => configureRelay(dir, 'https://autre.exemple'));
});
