// Test de bout en bout du partage entre deux iPhone (deux navigateurs isolés).
// Prérequis : app servie sur http://127.0.0.1:8080 (npm run serve).
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8080/';
const SHARE = 'secret de partage commun';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

const browser = await chromium.launch();
const problems = [];
async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${name} : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${name} : ${m.text()}`); });
  return page;
}
const step = (t) => console.log(`• ${t}`);
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(200); };
const body = (p) => p.locator('body').innerText();
const confirm = (p) => p.locator('dialog .btn-primary, dialog .btn-danger').last().click();

async function create(p, pw) {
  await p.goto(BASE);
  await p.getByLabel('Nouveau mot de passe').first().fill(pw);
  await p.getByLabel('Confirmer le mot de passe').fill(pw);
  await p.getByRole('button', { name: 'Créer mon espace chiffré' }).click();
  await p.locator('.tabbar').waitFor();
}
async function importText(p, text) {
  await go(p, '#/import');
  await p.getByText('Coller ou saisir manuellement').click();
  await p.getByLabel('Texte à importer').fill(text);
  await p.getByRole('button', { name: 'Analyser' }).click();
  await p.getByRole('button', { name: 'Ajouter au planning' }).click();
  await p.getByText(/ajoutée\(s\) au planning/).waitFor();
}
async function send(p) {
  await go(p, '#/partage');
  await p.getByRole('button', { name: /Envoyer mes modifications/ }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), confirm(p)]);
  return dl.path();
}
async function receive(p, file) {
  await go(p, '#/partage');
  await p.locator('input[type=file]').setInputFiles(file);
  await p.getByText(/Les fusionner avec votre espace/).waitFor();
  const summary = await p.locator('dialog p').first().innerText();
  await confirm(p);
  await p.getByText('Espace synchronisé.').waitFor();
  return summary;
}

const A = await phone('iPhone A');
const B = await phone('iPhone B');

step('A : espace, une mission, mot de passe de partage');
await create(A, 'mot de passe de A 2026');
await importText(A, [1, 2].map((n) => `Cariste @ Entrepôt Nord (Adecco) | ${plus(n)}T08:00 | ${plus(n)}T16:00 | ZI Nord`).join('\n'));
await go(A, '#/partage');
await A.getByLabel('Mot de passe de partage', { exact: true }).fill(SHARE);
await A.getByLabel('Confirmer').fill(SHARE);
await A.getByRole('button', { name: 'Définir le mot de passe' }).click();
await A.getByText('Mot de passe de partage enregistré.').waitFor();

step('A : invitation');
await A.getByRole('button', { name: /Créer l’invitation/ }).click();
const [inviteDl] = await Promise.all([A.waitForEvent('download'), confirm(A)]);
const invite = await inviteDl.path();

step('B : rejoint l’espace avec le fichier et le mot de passe de partage');
await B.goto(BASE);
await B.getByText('Restaurer une sauvegarde ou rejoindre un espace partagé').click();
await B.locator('input[type=file]').setInputFiles(invite);
await B.getByLabel('Mot de passe de la sauvegarde').fill(SHARE);
await B.getByRole('button', { name: 'Restaurer' }).click();
await B.getByText(/Espace partagé : /).waitFor();
await confirm(B);
await B.locator('.tabbar').waitFor();
await go(B, '#/missions');
assert.ok((await body(B)).includes('Cariste'), 'B voit la mission de A');
await go(B, '#/profil');
assert.ok((await body(B)).includes('Activé'), 'mot de passe de partage mémorisé chez B');

step('B ajoute une mission, A en ajoute une autre');
await importText(B, `Opérateur @ Usine Sud (Manpower) | ${plus(5)}T06:00 | ${plus(5)}T13:00 | Usine Sud`);
await importText(A, `Préparateur @ Dépôt Ouest (Adecco) | ${plus(7)}T13:00 | ${plus(7)}T21:00 | Dépôt Ouest`);

step('B → A : synchronisation');
const fromB = await send(B);
const s1 = await receive(A, fromB);
console.log(`  A reçoit : ${s1}`);
await go(A, '#/missions');
const a1 = await body(A);
assert.ok(a1.includes('Opérateur') && a1.includes('Préparateur') && a1.includes('Cariste'), 'A a les 3 missions');

step('A supprime la mission de B, puis A → B');
await A.locator('.list a.row', { hasText: 'Opérateur' }).click();
await A.getByRole('button', { name: 'Supprimer la mission' }).click();
await confirm(A);
await A.getByText('Mission supprimée.').waitFor();
const fromA = await send(A);
const s2 = await receive(B, fromA);
console.log(`  B reçoit : ${s2}`);
await go(B, '#/missions');
const b2 = await body(B);
assert.ok(!b2.includes('Opérateur'), 'suppression propagée à B');
assert.ok(b2.includes('Préparateur') && b2.includes('Cariste'), 'B a reçu la mission de A');
assert.equal(await B.locator('.count').innerText(), '2 mission(s)');

step('mauvais mot de passe de partage : fichier refusé, rien n’est modifié');
await go(B, '#/partage');
await B.getByText('Changer', { exact: false }).first().waitFor();
await B.getByLabel('Nouveau mot de passe de partage').fill('un autre secret tres long');
await B.getByLabel('Confirmer').fill('un autre secret tres long');
await B.getByRole('button', { name: 'Changer', exact: true }).click();
await B.locator('input[type=file]').setInputFiles(fromA);
await B.getByText(/mot de passe de partage différent/).waitFor();

await browser.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('OK : partage entre deux iPhone vérifié.');
