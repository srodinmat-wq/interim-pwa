import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deployedUrl } from '../scripts/deployed-url.mjs';

const ndjson = [
  JSON.stringify({ type: 'wrangler-session', version: 1 }),
  JSON.stringify({
    type: 'deploy', version: 1, worker_name: 'interim-relay',
    targets: ['https://interim-relay.mon-compte.workers.dev'],
  }),
].join('\n');

test('lit l’adresse dans la sortie ND-JSON de wrangler', () => {
  assert.equal(deployedUrl(ndjson, ''), 'https://interim-relay.mon-compte.workers.dev');
});

test('se replie sur le journal texte', () => {
  const log = [
    'env.ALLOWED_ORIGINS ("https://srodinmat-wq.github.io")   Environment Variable',
    'Uploaded interim-relay (1.20 sec)',
    'Deployed interim-relay triggers (0.40 sec)',
    '  https://interim-relay.abc-123.workers.dev',
  ].join('\n');
  assert.equal(deployedUrl('', log), 'https://interim-relay.abc-123.workers.dev');
});

test('ignore les autres adresses et les entrées invalides', () => {
  const out = [
    'pas du json',
    JSON.stringify({ type: 'deploy', targets: ['https://autre.mon-compte.workers.dev', 'interim-relay.example.com'] }),
  ].join('\n');
  assert.equal(deployedUrl(out, 'voir https://srodinmat-wq.github.io'), null);
  assert.equal(deployedUrl(), null);
});
