import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillTemplate, newNoteUri, planObsidianExport, splitMarkdown } from '../www/js/lib/obsidian.js';
import { defaultSettings } from '../www/js/lib/model.js';

const settings = (over = {}) => ({ ...defaultSettings().obsidian, vault: 'Mon Coffre', ...over });

test('URI obsidian://new : paramètres encodés', () => {
  const uri = newNoteUri(settings(), 'Missions/2026-11.md', '# Titre\n| a | b |\n100 % & +');
  assert.equal(uri,
    'obsidian://new?vault=Mon%20Coffre&file=Missions%2F2026-11&content=%23%20Titre%0A%7C%20a%20%7C%20b%20%7C%0A100%20%25%20%26%20%2B');
  // Exactement trois paramètres : le contenu ne peut pas en injecter d'autres.
  assert.deepEqual(uri.split('?')[1].split('&').map((p) => p.split('=')[0]), ['vault', 'file', 'content']);
  assert.ok(!/[\s#]/.test(uri));
});

test('modèle : variables inconnues laissées telles quelles, valeurs encodées', () => {
  assert.equal(fillTemplate('obsidian://x?a={vault}&b={autre}', { vault: 'a&b=c' }), 'obsidian://x?a=a%26b%3Dc&b={autre}');
});

test('plan : coffre obligatoire', () => {
  assert.deepEqual(planObsidianExport(settings({ vault: '' }), 'Missions/2026-11.md', 'x'), { kind: 'no-vault' });
});

test('plan : lien unique si la taille le permet', () => {
  const plan = planObsidianExport(settings(), 'Missions/2026-11.md', 'court');
  assert.equal(plan.kind, 'single');
  assert.equal(plan.uris.length, 1);
});

test('plan : trop long sans Advanced URI → partage de fichier', () => {
  const big = '| ligne |\n'.repeat(2000);
  assert.deepEqual(planObsidianExport(settings({ maxUriLength: 2000 }), 'Missions/2026-11.md', big), { kind: 'too-long' });
});

function bigNote(rows) {
  const lines = ['---', 'mois: "2026-11"', 'heures_totales: 151.5', 'nb_missions: 2', '---', '', '# Missions — novembre 2026', '',
    '| Date | Agence | Lieu | Horaires | Heures | Heures sup |', '| --- | --- | --- | --- | ---: | ---: |'];
  for (let i = 0; i < rows; i++) lines.push(`| 2026-11-${String((i % 28) + 1).padStart(2, '0')} | Agence é | Lieu ${i} | 08:00–16:00 | 7,5 | 0 |`);
  lines.push('', '## Missions du mois', '', '- A — B : du 2026-11-01 au 2026-11-30 — En cours', '');
  return lines.join('\n');
}

test('découpage : chaque morceau respecte le budget et le contenu est conservé', () => {
  const md = bigNote(120);
  const budget = 1500;
  const chunks = splitMarkdown(md, budget);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(encodeURIComponent(c).length <= budget);
  // Le frontmatter est entier dans le premier morceau.
  assert.ok(chunks[0].startsWith('---\nmois: "2026-11"\nheures_totales: 151.5\nnb_missions: 2\n---\n'));
  // Les morceaux suivants commencent par une ligne vide ; au milieu d'un tableau,
  // l'en-tête est répété pour que le tableau reste valide.
  for (const c of chunks.slice(1)) {
    assert.ok(c.startsWith('\n'));
    if (c.startsWith('\n| 2026')) assert.fail('en-tête de tableau manquant');
  }
  // Toutes les lignes d'origine sont présentes, dans l'ordre, sans perte.
  const header = '| Date | Agence | Lieu | Horaires | Heures | Heures sup |\n| --- | --- | --- | --- | ---: | ---: |\n';
  const rebuilt = chunks.map((c, i) => (i === 0 ? c : c.slice(1).replace(header, ''))).join('');
  assert.equal(rebuilt, md.replace(/\n$/, '') + (md.endsWith('\n') ? '\n' : ''));
});

test('découpage : en-tête et séparateur de tableau jamais séparés', () => {
  const md = `${'x'.repeat(80)}\n| A | B |\n| --- | --- |\n| 1 | 2 |\n`;
  const budget = encodeURIComponent(`${'x'.repeat(80)}\n| A | B |\n`).length + 2;
  const chunks = splitMarkdown(md, budget);
  assert.ok(chunks);
  for (const c of chunks) {
    if (c.includes('| A | B |')) assert.ok(c.includes('| A | B |\n| --- | --- |'));
  }
});

test('découpage : ligne unique trop longue → null', () => {
  assert.equal(splitMarkdown(`court\n${'é'.repeat(500)}\n`, 300), null);
});

test('plan : découpage avec Advanced URI (écrasement puis ajouts)', () => {
  const s = settings({ advancedEnabled: true, maxUriLength: 2500 });
  const plan = planObsidianExport(s, 'Missions/2026-11.md', bigNote(120));
  assert.equal(plan.kind, 'split');
  assert.ok(plan.uris.length > 1);
  for (const u of plan.uris) assert.ok(u.length <= 2500);
  assert.ok(plan.uris[0].startsWith('obsidian://adv-uri?vault=Mon%20Coffre&filepath=Missions%2F2026-11.md&data='));
  assert.ok(plan.uris[0].endsWith('&mode=overwrite'));
  assert.ok(plan.uris.slice(1).every((u) => u.endsWith('&mode=append')));
});
