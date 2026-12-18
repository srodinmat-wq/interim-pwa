// Tests du relais contre une instance locale (npm run dev → http://127.0.0.1:8787).
// Ignorés si le relais local n'est pas lancé. RELAY_TEST_URL vise un autre relais (déployé) :
// les espaces créés par les tests sont effacés à la fin.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const BASE = process.env.RELAY_TEST_URL ?? 'http://127.0.0.1:8787';
const up = await fetch(`${BASE}/v1/health`).then((r) => r.ok, () => false);
const skip = !up && 'relais local non lancé (npm run dev)';

const hex = (n) => randomBytes(n).toString('hex');
const created = [];
const space = () => { const s = { id: hex(16), token: hex(32) }; created.push(s); return s; };
const url = (s) => `${BASE}/v1/spaces/${s.id}/state`;
const auth = (s, extra = {}) => ({ Authorization: `Bearer ${s.token}`, ...extra });

after(async () => {
  if (skip) return;
  await Promise.all(created.map((s) => fetch(url(s), { method: 'DELETE', headers: auth(s) }).catch(() => {})));
});

const blob = (n = 100, fill = 7) => new Uint8Array(n).fill(fill);

test('espace libre : 404, puis le premier envoi le réserve', { skip }, async () => {
  const s = space();
  assert.equal((await fetch(url(s), { headers: auth(s) })).status, 404);
  const put = await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob() });
  assert.equal(put.status, 200);
  assert.equal(put.headers.get('X-Version'), '1');
  assert.ok(Math.abs(Number(put.headers.get('X-Server-Time')) - Date.now()) < 60_000);
  const get = await fetch(url(s), { headers: auth(s) });
  assert.equal(get.status, 200);
  assert.deepEqual(new Uint8Array(await get.arrayBuffer()), blob());
  assert.equal((await fetch(url(s), { headers: auth(s, { 'If-None-Match': '1' }) })).status, 304);
});

test('jeton : un autre jeton ne lit ni n\u2019écrit l\u2019espace', { skip }, async () => {
  const s = space();
  await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob() });
  const intrus = { id: s.id, token: hex(32) };
  assert.equal((await fetch(url(intrus), { headers: auth(intrus) })).status, 404);
  assert.equal((await fetch(url(intrus), { method: 'PUT', headers: auth(intrus, { 'If-Match': '1' }), body: blob() })).status, 403);
  assert.equal((await fetch(url(s), { headers: { Authorization: 'Bearer pas-un-jeton' } })).status, 404);
  assert.equal((await fetch(url(s))).status, 404);
});

test('écriture optimiste : une version périmée est refusée (409)', { skip }, async () => {
  const s = space();
  await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob(100, 1) });
  const stale = await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob(100, 2) });
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get('X-Version'), '1');
  const ok = await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '1' }), body: blob(100, 3) });
  assert.equal(ok.headers.get('X-Version'), '2');
});

test('tailles : trop petit (400), gros fichier découpé puis recomposé', { skip }, async () => {
  const s = space();
  assert.equal((await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob(10) })).status, 400);
  const big = new Uint8Array(2_500_000).map((_, i) => i % 251);
  assert.equal((await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: big })).status, 200);
  assert.deepEqual(new Uint8Array(await (await fetch(url(s), { headers: auth(s) })).arrayBuffer()), big);
});

test('identifiant invalide, origine non autorisée, suppression', { skip }, async () => {
  assert.equal((await fetch(`${BASE}/v1/spaces/xyz/state`)).status, 404);
  const s = space();
  assert.equal((await fetch(url(s), { headers: auth(s, { Origin: 'https://evil.example' }) })).status, 403);
  await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob() });
  assert.equal((await fetch(url(s), { method: 'DELETE', headers: auth(s) })).status, 204);
  assert.equal((await fetch(url(s), { headers: auth(s) })).status, 404);
});

test('WebSocket : version à la connexion puis à chaque envoi ; mauvais jeton refusé', { skip }, async () => {
  const s = space();
  const wsUrl = `${BASE.replace(/^http/, 'ws')}/v1/spaces/${s.id}/ws`;
  await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '0' }), body: blob() });
  const ws = new WebSocket(wsUrl, ['interim-v1', s.token]);
  const messages = [];
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (e) => messages.push(JSON.parse(e.data));
  await new Promise((r) => setTimeout(r, 200));
  await fetch(url(s), { method: 'PUT', headers: auth(s, { 'If-Match': '1' }), body: blob() });
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(messages.map((m) => m.version), [1, 2]);
  ws.close();
  const bad = new WebSocket(wsUrl, ['interim-v1', hex(32)]);
  const refused = await new Promise((resolve) => { bad.onopen = () => resolve(false); bad.onerror = () => resolve(true); });
  assert.ok(refused);
});
