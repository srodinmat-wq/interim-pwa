// Test de bout en bout (Chromium headless, Playwright) — outil de développement.
// Prérequis : app servie sur http://127.0.0.1:8080 (npm run serve) et Playwright installé.
// Usage : node e2e/smoke.mjs [dossier-captures] [--slow]  (--slow : teste aussi le verrouillage après 1 min)
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8080/';
const shots = process.argv.find((a, i) => i > 1 && !a.startsWith('--'));
const slow = process.argv.includes('--slow');
const PASSWORD = 'phrase de passe de test';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date();
const plus = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris', acceptDownloads: true,
});
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' || /Content.Security.Policy|Refused/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) problems.push(`requête externe : ${r.url()}`); });

const step = (name) => console.log(`• ${name}`);
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false }); };
const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(150); };
const confirm = async () => { await page.locator('dialog .btn-primary, dialog .btn-danger').last().click(); await page.waitForTimeout(150); };
const submit = async () => { await page.locator('form .form-actions button[type=submit]').click(); };
const bodyText = () => page.locator('body').innerText();

if (shots) await mkdir(shots, { recursive: true });

step('premier lancement : création du mot de passe');
await page.goto(BASE);
await page.getByText('Bienvenue').waitFor();
await shot('01-creation');
await page.getByLabel('Nouveau mot de passe').first().fill(PASSWORD);
await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD);
await page.getByRole('button', { name: 'Créer mon espace chiffré' }).click();
await page.locator('.tabbar').waitFor();

step('agence, lieu');
await go('#/missions/new');
await page.getByRole('link', { name: 'Créer une agence' }).click();
await page.getByLabel('Nom de l’agence').fill('Adecco Lyon');
await page.getByLabel('Téléphone').fill('04 72 00 00 00');
await submit();
await page.getByRole('link', { name: 'Créer un lieu' }).waitFor();
await page.getByRole('link', { name: 'Créer un lieu' }).click();
await page.getByLabel('Nom du lieu').fill('Entrepôt Nord');
await page.getByLabel('Consignes (accès, EPI, badge…)').fill('Chaussures de sécurité');
await submit();

step('mission avec pointage des jours passés');
await page.getByLabel('Poste').waitFor();
await page.getByLabel('Poste').fill('Cariste');
await page.getByLabel('Début').fill(plus(-10));
await page.getByLabel('Fin').fill(plus(14));
await shot('02-formulaire-mission');
await submit();
await page.getByRole('heading', { name: 'Cariste' }).waitFor();
// Pointage automatique : les journées passées sont comptées dès l'enregistrement de la mission.
await page.getByText(/journée\(s\) pointée\(s\) automatiquement/).waitFor();
assert.equal(await page.getByRole('button', { name: /selon le planning/ }).count(), 0, 'plus rien à pointer à la main');
assert.ok(await page.locator('.chip-xs', { hasText: 'auto' }).count() > 0, 'badge « auto » sur les pointages automatiques');
await shot('03-fiche-mission');

step('mission qui chevauche → alerte');
await go('#/missions/new');
await page.getByLabel('Agence').selectOption({ label: 'Adecco Lyon' });
await page.getByLabel('Lieu de travail').selectOption({ label: 'Entrepôt Nord' });
await page.getByLabel('Poste').fill('Préparateur');
await page.getByLabel('Début').fill(plus(5));
await page.getByLabel('Fin').fill(plus(20));
await submit();
await page.getByText(/Cette mission chevauche/).waitFor();
await confirm();
await page.getByRole('heading', { name: 'Préparateur' }).waitFor();

step('pointage de nuit');
await go(`#/entries/new?mission=${await page.evaluate(() => location.hash.split('/')[2])}&date=${plus(5)}`);
await page.getByLabel('Arrivée', { exact: true }).fill('22:00');
await page.getByLabel('Départ', { exact: true }).fill('06:00');
await page.getByLabel('Pause (minutes)').fill('0');
await page.getByText('se termine le lendemain').waitFor();
await shot('04-pointage-nuit');
await page.getByRole('button', { name: 'Enregistrer le pointage' }).click();
await page.waitForTimeout(300);
const dlg = page.locator('dialog');
if (await dlg.count()) await confirm(); // chevauchement avec le pointage de jour (attendu si même date)

step('accueil (tableau de bord) et bouton +');
await go('#/accueil');
await page.getByText('Ce mois-ci').waitFor();
await page.getByText('Ma semaine').waitFor();
await shot('05a-accueil');
await page.getByRole('button', { name: 'Ajouter' }).click();
await page.locator('dialog.sheet').getByText('Nouvelle mission').waitFor();
await page.locator('dialog.sheet').getByRole('button', { name: 'Annuler' }).click();

step('import depuis le Calendrier iOS (texte du raccourci)');
await go('#/import');
await page.getByText('Coller ou saisir manuellement').click();
const lines = [8, 9, 10].map((n) => `Magasinier @ Dépôt Ouest (Synergie) | ${plus(n)}T07:00 | ${plus(n)}T15:00 | 5 av. Ouest, Lyon`);
await page.getByLabel('Texte à importer').fill(lines.join('\n'));
await page.getByRole('button', { name: 'Analyser' }).click();
await page.locator('.draft').first().waitFor();
await shot('05b-import');
await page.getByRole('button', { name: 'Ajouter au planning' }).click();
await page.getByText(/mission\(s\) ajoutée\(s\) au planning/).waitFor();
assert.ok((await bodyText()).includes('Magasinier'));

step('profil');
await go('#/profil/modifier');
await page.getByLabel('Prénom').fill('Alex');
await page.getByRole('button', { name: 'Enregistrer' }).click();
await page.getByText('Bonjour Alex').or(page.getByText('Bonsoir Alex')).or(page.getByText('Profil enregistré.')).first().waitFor();

step('liste, recherche, filtres');
await go('#/missions');
await page.getByText(/chevauchement\(s\) de missions/).waitFor();
await page.getByRole('searchbox').fill('cariste');
await page.waitForTimeout(100);
assert.equal(await page.locator('.list a.row').count(), 1);
await shot('05-liste');
await page.getByRole('searchbox').fill('');

step('planning : remplissage du mois (base 151 h)');
await go('#/calendar');
await page.getByText(/Remplissage · /).waitFor();
assert.match(await page.locator('.fill-pct').innerText(), /^\d+ %$/);
assert.ok((await page.locator('.fill-legend').innerText()).includes('Base 151 h'));

for (const [hash, name] of [['#/calendar', '06-calendrier-mois'], ['#/calendar?vue=semaine', '07-calendrier-semaine'], ['#/stats', '08-stats']]) {
  step(name);
  await go(hash);
  await page.waitForTimeout(200);
  await shot(name);
}

step('réglages : nom du coffre (enregistrement automatique)');
await go('#/settings');
await page.getByLabel('Nom du coffre').fill('Mon Coffre');
await page.getByLabel('Nom du coffre').evaluate((el) => el.blur());
await page.getByText('Enregistré', { exact: true }).waitFor();

step('export Obsidian');
await go('#/export');
const link = page.getByRole('link', { name: 'Envoyer vers Obsidian' });
const href = await link.getAttribute('href');
assert.ok(href.startsWith('obsidian://new?vault=Mon%20Coffre&file=Missions%2F'), href);
const md = decodeURIComponent(href.split('&content=')[1]);
assert.ok(md.startsWith('---\nmois: "'));
for (const secret of ['04 72', 'Chaussures', 'Cariste', 'Préparateur']) assert.ok(!md.includes(secret), `fuite dans la note : ${secret}`);
await shot('09-export');

step('export CSV et calendrier .ics');
{
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^CSV de (?!l)/ }).click()]);
  const csv = await readFile(await csvDl.path(), 'utf8');
  assert.ok(csv.startsWith('\uFEFFDate;Agence;Lieu;Poste;Statut;Arrivée;Départ;Pause (min);Heures;Heures sup\r\n'), csv.slice(0, 80));
  const [icsDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter les missions à venir' }).click()]);
  const ics = await readFile(await icsDl.path(), 'utf8');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('BEGIN:VALARM') && ics.includes('TRIGGER:-PT1H'));
}

step('Advanced URI et fiches mission');
await go('#/settings');
await page.getByLabel('Une fiche par mission').check();
await page.getByText('Avancé', { exact: true }).click();
await page.getByLabel(/Plugin Advanced URI/).check();
await page.waitForTimeout(300);
await go('#/export');
{
  const adv = await page.getByRole('link', { name: 'Envoyer vers Obsidian' }).getAttribute('href');
  assert.ok(adv.startsWith('obsidian://adv-uri?vault=Mon%20Coffre&filepath=Missions%2F') && adv.endsWith('&mode=overwrite'), adv);
  const detailLinks = await page.locator('.export-item a.btn').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  assert.ok(detailLinks.length >= 1 && detailLinks.every((h) => h.includes('filepath=Missions%2FDetail%2F')), detailLinks.join('\n'));
  const detailMd = decodeURIComponent(detailLinks[0].split('&data=')[1].split('&mode=')[0]);
  assert.ok(detailMd.includes('#interim #agence/Adecco-Lyon'), detailMd);
  await shot('09b-export-detail');
}

step('visite de toutes les pages');
{
  const ids = await page.evaluate(() => new Promise((resolve) => {
    // Les identifiants se lisent dans les liens affichés (aucun accès aux données).
    location.hash = '#/missions';
    setTimeout(() => resolve([...document.querySelectorAll('a[href^="#/missions/"]')].map((a) => a.getAttribute('href'))), 200);
  }));
  const pages = ['#/accueil', '#/profil', '#/import', '#/agencies', '#/sites', '#/about', '#/backup', '#/settings', '#/more', '#/stats?mois=2026-11', '#/calendar?vue=mois', '#/calendar?vue=semaine', ...ids.slice(0, 2)];
  for (const p of pages) {
    await go(p);
    assert.ok(!(await bodyText()).includes('Erreur d’affichage'), `erreur d'affichage sur ${p}`);
  }
  await go('#/agencies');
  await page.locator('.list a.row').first().click();
  await page.getByRole('button', { name: 'Supprimer l’agence' }).click();
  await page.getByText('Suppression impossible').waitFor();
  await page.locator('dialog button').first().click();
  await go('#/sites');
  await page.locator('.list a.row').first().click();
  assert.equal(await page.getByRole('button', { name: 'Utiliser ma position actuelle' }).count(), 0, 'localisation désactivée par défaut');
  await go('#/calendar');
  await page.locator('.cal-day').nth(10).click();
  await go('#/missions');
  await page.getByText('Filtres', { exact: true }).click();
  await page.getByLabel('Statut').selectOption('a_venir');
  await page.waitForTimeout(100);
  assert.match(await page.locator('.count').innerText(), /^2 mission/);
  await page.getByRole('button', { name: 'Réinitialiser les filtres' }).click();
  await page.waitForTimeout(100);
  assert.match(await page.locator('.count').innerText(), /^3 mission/);
  await page.locator('.list a.row').first().click();
  await page.locator('details[open] a.day-entry').first().click();
  await page.getByRole('heading', { name: 'Modifier le pointage' }).waitFor();
}

step('IndexedDB : uniquement des octets chiffrés');
await page.waitForTimeout(800);
const stored = await page.evaluate(() => new Promise((resolve, reject) => {
  const req = indexedDB.open('interim-pwa');
  req.onsuccess = () => {
    const tx = req.result.transaction('vault', 'readonly');
    const get = tx.objectStore('vault').get('main');
    get.onsuccess = () => resolve({ keys: Object.keys(get.result), bytes: Array.from(get.result.bytes) });
  };
  req.onerror = () => reject(req.error);
}));
assert.deepEqual(stored.keys.sort(), ['bytes', 'format']);
const raw = Buffer.from(stored.bytes).toString('latin1');
for (const secret of ['Cariste', 'Adecco', 'Entrep', 'missions', '{"']) assert.ok(!raw.includes(secret), `IndexedDB contient « ${secret} » en clair`);
assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);

step('sauvegarde chiffrée (téléchargement)');
await go('#/backup');
await page.getByLabel('Mot de passe de la sauvegarde').first().fill(PASSWORD);
await page.getByLabel('Confirmer').fill(PASSWORD);
await page.getByRole('button', { name: 'Créer la sauvegarde chiffrée' }).click();
const [download] = await Promise.all([page.waitForEvent('download'), confirm()]);
const backupPath = await download.path();
const backup = await readFile(backupPath);
assert.ok(backup.length > 28 + 16 && !backup.toString('latin1').includes('Cariste'));

step('verrouillage manuel');
await go('#/more');
await page.getByRole('button', { name: /Verrouiller maintenant/ }).click();
await page.getByText('Application verrouillée').waitFor();
assert.ok(!(await bodyText()).includes('Cariste'));
await shot('10-verrouille');

step('mauvais mot de passe puis bon');
await page.getByLabel('Mot de passe').fill('pas le bon mot de passe');
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.getByText('Mot de passe incorrect ou données illisibles.').waitFor();
assert.equal(await page.getByLabel('Mot de passe').inputValue(), '', 'le champ doit être vidé');
await page.getByLabel('Mot de passe').fill(PASSWORD);
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.locator('.tabbar').waitFor();
assert.ok((await bodyText()).includes('Verrouiller maintenant'), 'la page affichée avant le verrouillage est restaurée');
await go('#/missions');
assert.ok((await bodyText()).includes('Cariste'));

const hideApp = () => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
const showApp = () => page.evaluate(() => {
  delete document.visibilityState;
  document.dispatchEvent(new Event('visibilitychange'));
});

step('sortie de 2 s puis retour : saisie intacte, pas de verrouillage');
await go('#/entries/new');
await page.getByLabel('Note (privée, jamais exportée)').fill('saisie en cours');
await hideApp();
assert.ok(await page.evaluate(() => document.documentElement.classList.contains('privacy')), 'écran masqué en arrière-plan');
await showApp();
await page.waitForTimeout(200);
assert.ok(await page.locator('.tabbar').isVisible(), 'toujours déverrouillée');
assert.equal(await page.getByLabel('Note (privée, jamais exportée)').inputValue(), 'saisie en cours');
assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains('privacy'))));

step('verrouillage immédiat (réglage) : la saisie est restaurée après déverrouillage');
await go('#/settings');
await page.getByLabel('En arrière-plan').selectOption('0');
await page.getByText('Enregistré', { exact: true }).waitFor();
await go('#/entries/new');
await page.getByLabel('Note (privée, jamais exportée)').fill('brouillon conservé');
await hideApp();
await page.getByText('Application verrouillée').waitFor();
await showApp();
assert.ok(!(await bodyText()).includes('brouillon conservé'));
await page.getByLabel('Mot de passe').fill(PASSWORD);
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.getByText('Saisie en cours restaurée.').waitFor();
assert.equal(await page.getByLabel('Note (privée, jamais exportée)').inputValue(), 'brouillon conservé');
await go('#/settings');
await page.getByLabel('En arrière-plan').selectOption('30');
await page.getByText('Enregistré', { exact: true }).waitFor();

step('verrouillage au passage en arrière-plan (au-delà du délai)');
await go('#/settings');
await page.getByLabel('En arrière-plan').selectOption('0');
await page.getByText('Enregistré', { exact: true }).waitFor();
await hideApp();
await page.getByText('Application verrouillée').waitFor();
await showApp();
assert.ok(!(await bodyText()).includes('Cariste'));

step('restauration de la sauvegarde');
await page.getByLabel('Mot de passe').fill(PASSWORD);
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.locator('.tabbar').waitFor();
await go('#/backup');
await page.locator('input[type=file]').setInputFiles(backupPath);
await page.locator('form').nth(1).getByLabel('Mot de passe de la sauvegarde').fill(PASSWORD);
await page.getByRole('button', { name: 'Restaurer' }).click();
await page.getByText(/Remplacer toutes les données actuelles/).waitFor();
await confirm();
await page.waitForTimeout(500);

step('changement de mot de passe');
await go('#/settings');
await page.locator('summary', { hasText: 'Changer le mot de passe' }).click();
await page.getByLabel('Mot de passe actuel').fill(PASSWORD);
await page.getByLabel('Nouveau mot de passe').fill(`${PASSWORD} 2`);
await page.locator('form').last().getByLabel('Confirmer').fill(`${PASSWORD} 2`);
await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
await page.getByText('Mot de passe changé.').waitFor();
await go('#/more');
await page.getByRole('button', { name: /Verrouiller maintenant/ }).click();
await page.getByLabel('Mot de passe').fill(PASSWORD);
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.getByText('Mot de passe incorrect ou données illisibles.').waitFor();
await page.getByLabel('Mot de passe').fill(`${PASSWORD} 2`);
await page.getByRole('button', { name: 'Déverrouiller' }).click();
await page.locator('.tabbar').waitFor();

if (slow) {
  step('verrouillage après 1 minute d’inactivité (attente réelle)');
  await go('#/missions');
  await page.waitForTimeout(62_000);
  await page.getByText('Application verrouillée').waitFor();
}

// Mode sombre : capture de contrôle.
if (shots) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByLabel('Mot de passe').fill(`${PASSWORD} 2`).catch(() => {});
  if (await page.getByRole('button', { name: 'Déverrouiller' }).count()) {
    await page.getByRole('button', { name: 'Déverrouiller' }).click();
    await page.locator('.tabbar').waitFor();
  }
  await go('#/calendar');
  await page.waitForTimeout(200);
  await shot('11-calendrier-sombre');
  await go('#/accueil');
  await shot('12-accueil-sombre');
}

await browser.close();
if (problems.length) {
  console.error('Problèmes détectés :\n' + problems.join('\n'));
  process.exit(1);
}
console.log('OK : parcours complet sans erreur.');
