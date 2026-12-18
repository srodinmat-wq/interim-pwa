// Test de bout en bout du temps réel : deux iPhone (navigateurs isolés) synchronisés
// en direct par le relais chiffré, sans aucune action manuelle.
// Prérequis : relais local (cd relay && npm run dev → :8787, origine autorisée :8081)
// et app construite avec ce relais servie sur :8081 :
//   ./build.sh avec RELAY_URL=http://127.0.0.1:8787, puis node app/scripts/serve.mjs ../dist (PORT=8081)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8081/';
const RELAY = process.env.RELAY_URL ?? 'http://127.0.0.1:8787';
// Mot de passe unique à chaque passage : le relais local garde ses espaces d'un test à l'autre.
const SHARE = `phrase de partage solide ${Date.now().toString(36)}`;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

const browser = await chromium.launch();
const problems = [];
const requests = [];
async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${name} : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_CONNECTION|404|409|net::/.test(m.text())) problems.push(`${name} : ${m.text()}`); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith('blob:')) requests.push(u); });
  return page;
}
const step = (t) => console.log(`• ${t}`);
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(200); };
const body = (p) => p.locator('body').innerText();
const confirm = (p) => p.locator('dialog .btn-primary, dialog .btn-danger').last().click();
const eventually = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) { if (await fn()) return; if (Date.now() > end) throw new Error('délai dépassé'); await new Promise((r) => setTimeout(r, 250)); }
};

async function importText(p, text) {
  await go(p, '#/import');
  await p.getByText('Coller ou saisir manuellement').click();
  await p.getByLabel('Texte à importer').fill(text);
  await p.getByRole('button', { name: 'Analyser' }).click();
  await p.getByRole('button', { name: 'Ajouter au planning' }).click();
  await p.getByText(/ajoutée\(s\) au planning/).waitFor();
}

const A = await phone('iPhone A');
const B = await phone('iPhone B');

step('A : espace, mission, mot de passe de partage, temps réel activé');
await A.goto(BASE);
await A.getByLabel('Nouveau mot de passe').first().fill('mot de passe de A 2026');
await A.getByLabel('Confirmer le mot de passe').fill('mot de passe de A 2026');
await A.getByRole('button', { name: 'Créer mon espace chiffré' }).click();
await A.locator('.tabbar').waitFor();
await importText(A, `Cariste @ Entrepôt Nord (Adecco) | ${plus(1)}T08:00 | ${plus(1)}T16:00 | ZI Nord`);
await go(A, '#/partage');
await A.getByLabel('Mot de passe de partage', { exact: true }).fill(SHARE);
await A.getByLabel('Confirmer').fill(SHARE);
await A.getByRole('button', { name: 'Définir le mot de passe' }).click();
await A.getByText('Synchronisation en temps réel').click();
await A.getByText('Temps réel activé.').waitFor({ timeout: 15000 });
assert.match(await A.locator('.relay-status').innerText(), /À jour/);

step('A invite B ; B rejoint : temps réel actif d’office, mission présente');
await A.getByRole('button', { name: /Créer l’invitation/ }).click();
const [dl] = await Promise.all([A.waitForEvent('download'), confirm(A)]);
const invite = await dl.path();
await B.goto(BASE);
await B.getByText('Restaurer une sauvegarde ou rejoindre un espace partagé').click();
await B.locator('input[type=file]').setInputFiles(invite);
await B.getByLabel('Mot de passe de la sauvegarde').fill(SHARE);
await B.getByRole('button', { name: 'Restaurer' }).click();
await B.getByText(/Espace partagé : /).waitFor();
await confirm(B);
await B.locator('.tabbar').waitFor();
await go(B, '#/partage');
await eventually(async () => /À jour/.test(await B.locator('.relay-status').innerText()));

step('A ajoute une mission → B la voit en direct, sans rien toucher');
await go(B, '#/missions');
await importText(A, `Préparateur @ Dépôt Ouest (Adecco) | ${plus(3)}T13:00 | ${plus(3)}T21:00 | Dépôt Ouest`);
const t0 = Date.now();
await eventually(async () => (await body(B)).includes('Préparateur'));
console.log(`  reçu par B en ${Date.now() - t0} ms`);

step('B supprime une mission → A la voit disparaître en direct');
await go(A, '#/missions');
await B.locator('.list a.row', { hasText: 'Cariste' }).click();
await B.getByRole('button', { name: 'Supprimer la mission' }).click();
await confirm(B);
await B.getByText('Mission supprimée.').waitFor();
await eventually(async () => !(await body(A)).includes('Cariste'));

step('Modifications simultanées des deux côtés → aucune perte');
await Promise.all([
  importText(A, `Magasinier @ Quai 3 (Synergie) | ${plus(5)}T07:00 | ${plus(5)}T15:00 | Quai 3`),
  importText(B, `Opérateur @ Usine Sud (Manpower) | ${plus(6)}T06:00 | ${plus(6)}T13:00 | Usine Sud`),
]);
for (const p of [A, B]) {
  await go(p, '#/missions');
  await eventually(async () => { const t = await body(p); return t.includes('Magasinier') && t.includes('Opérateur') && t.includes('Préparateur'); }, 15000);
}

step('Le relais ne détient que des données chiffrées');
const wasm = fileURLToPath(new URL('../www/wasm/crypto_core_bg.wasm', import.meta.url));
const { default: init, relay_keys: relayKeys } = await import(new URL('../www/wasm/crypto_core.js', import.meta.url).href);
await init({ module_or_path: readFileSync(wasm) });
const raw = relayKeys(new TextEncoder().encode(SHARE));
const hex = (b) => Buffer.from(b).toString('hex');
const stored = Buffer.from(await (await fetch(`${RELAY}/v1/spaces/${hex(raw.subarray(0, 16))}/state`, { headers: { Authorization: `Bearer ${hex(raw.subarray(16, 48))}` } })).arrayBuffer());
assert.ok(stored.length > 100);
for (const clear of ['Magasinier', 'Opérateur', 'Préparateur', 'Adecco', 'missions', '{"']) assert.ok(!stored.toString('latin1').includes(clear), `en clair sur le relais : ${clear}`);
assert.ok(requests.every((u) => u.startsWith(RELAY) || u.startsWith(RELAY.replace('http', 'ws'))), `requêtes hors relais : ${requests.filter((u) => !u.startsWith(RELAY)).join(', ')}`);

await browser.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('OK : temps réel entre deux iPhone vérifié.');
