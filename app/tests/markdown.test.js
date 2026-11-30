import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeMd, yamlString, tagSlug, safeFileName, buildMonthNote, buildMissionNote, monthNotePath, missionNotePath, scheduleLabel,
} from '../www/js/lib/markdown.js';
import { overtimeForState } from '../www/js/lib/hours.js';
import { state, mission, entry } from './fixtures.js';

test('échappement Markdown : syntaxe Obsidian neutralisée', () => {
  assert.equal(escapeMd('A | B'), 'A \\| B');
  assert.equal(escapeMd('[[Note secrète]]'), '\\[\\[Note secrète\\]\\]');
  assert.equal(escapeMd('#tag'), '\\#tag');
  assert.equal(escapeMd('**gras** _it_'), '\\*\\*gras\\*\\* \\_it\\_');
  assert.equal(escapeMd('==surligné== %%commentaire%% $x$ ^bloc ~~barré~~'),
    '\\=\\=surligné\\=\\= \\%\\%commentaire\\%\\% \\$x\\$ \\^bloc \\~\\~barré\\~\\~');
  assert.equal(escapeMd('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(escapeMd('Dupont & Fils'), 'Dupont &amp; Fils');
  assert.equal(escapeMd('a\\b'), 'a\\\\b');
  assert.equal(escapeMd('`code`'), '\\`code\\`');
  assert.equal(escapeMd('ligne 1\nligne 2'), 'ligne 1 ligne 2');
  assert.equal(escapeMd('a\u202Eb\u200Bc'), 'abc'); // contrôle bidi et espace invisible supprimés
});

test('YAML : chaînes toujours entre guillemets et échappées', () => {
  assert.equal(yamlString('2026-11'), '"2026-11"');
  assert.equal(yamlString('Il a dit "oui": ok'), '"Il a dit \\"oui\\": ok"');
  assert.equal(yamlString('a\nb'), '"a b"');
  assert.equal(yamlString('---'), '"---"');
});

test('tags et noms de fichiers', () => {
  assert.equal(tagSlug('Adecco Lyon / Part-Dieu'), 'Adecco-Lyon-Part-Dieu');
  assert.equal(tagSlug('Intérim Plus'), 'Intérim-Plus');
  assert.equal(tagSlug('#!?'), 'sans-nom');
  assert.equal(safeFileName('A/B: "C" | D#[1]'), 'A B C D 1');
  assert.equal(safeFileName('..cachée.'), 'cachée');
  assert.equal(monthNotePath('2026-11'), 'Missions/2026-11.md');
  assert.equal(missionNotePath(mission({ id: 'abcdef123' }), { name: 'Adecco' }, { name: 'Site/1' }),
    'Missions/Detail/2026-11-02 Adecco - Site 1 (abcdef).md');
});

test('libellé des horaires : jour, nuit, durée', () => {
  assert.equal(scheduleLabel(entry()), '08:00–16:00 (pause 30 min)');
  assert.equal(scheduleLabel(entry({ start: '22:00', end: '06:00', breakMinutes: 0 })), '22:00–06:00 (+1 j)');
  assert.equal(scheduleLabel(entry({ start: null, end: null, durationMinutes: 300 })), 'durée saisie');
});

function sampleState() {
  const s = state();
  s.missions.push(mission({ id: 'm2', agencyId: 'a2', siteId: 's2', startDate: '2026-10-20', endDate: '2026-11-05', status: 'terminee' }));
  s.entries = [
    entry({ date: '2026-11-02' }),
    entry({ date: '2026-11-03', start: '22:00', end: '06:00', breakMinutes: 0 }),
    entry({ date: '2026-11-04', start: null, end: null, durationMinutes: 600, missionId: 'm2' }),
    entry({ date: '2026-10-30' }), // autre mois : exclu
  ];
  return s;
}

test('note mensuelle : frontmatter, tableau, total, missions du mois', () => {
  const s = sampleState();
  const md = buildMonthNote(s, '2026-11', overtimeForState(s), '2026-11-20');
  const lines = md.split('\n');
  assert.deepEqual(lines.slice(0, 5), ['---', 'mois: "2026-11"', 'heures_totales: 25.5', 'nb_missions: 2', '---']);
  assert.ok(md.includes('# Missions — novembre 2026'));
  assert.ok(md.includes('| Date | Agence | Lieu | Horaires | Heures | Heures sup |'));
  assert.ok(md.includes('| 2026-11-02 | Adecco Lyon | Entrepôt Nord | 08:00–16:00 (pause 30 min) | 7,5 | 0 |'));
  assert.ok(md.includes('| 2026-11-03 | Adecco Lyon | Entrepôt Nord | 22:00–06:00 (+1 j) | 8 | 0 |'));
  assert.ok(md.includes('| 2026-11-04 | Manpower | Usine Sud | durée saisie | 10 | 0 |'));
  assert.ok(md.includes('| **Total** | | | | **25,5** | **0** |'));
  assert.ok(!md.includes('2026-10-30'));
  assert.ok(md.includes('- Manpower — Usine Sud : du 2026-10-20 au 2026-11-05 — Terminée'));
  assert.ok(md.includes('- Adecco Lyon — Entrepôt Nord : du 2026-11-02 au 2026-11-27 — En cours'));
  assert.ok(md.endsWith('\n'));
});

test('note mensuelle : aucune donnée personnelle (contact, adresse, poste, notes)', () => {
  const s = sampleState();
  s.missions[0].contractNumber = 'CT-123';
  s.missions[0].notes = 'Note privée';
  s.entries[0].note = 'retard bus';
  const md = buildMonthNote(s, '2026-11', overtimeForState(s), '2026-11-20')
    + buildMissionNote(s, s.missions[0], overtimeForState(s), '2026-11-20');
  for (const secret of ['Mme Martin', '04 00 00 00 00', 'agence@example.org', '1 rue X', 'ZI Nord', 'M. Chef',
    'Badge accueil', 'Cariste', 'CT-123', 'Note privée', 'retard bus', '45.7']) {
    assert.ok(!md.includes(secret), `ne doit pas contenir « ${secret} »`);
  }
});

test('note mensuelle : noms malveillants échappés', () => {
  const s = state();
  s.agencies[0].name = 'Evil | [[x]] #tag <img src=x>';
  s.entries = [entry()];
  const md = buildMonthNote(s, '2026-11', overtimeForState(s), '2026-11-20');
  const row = md.split('\n').find((l) => l.startsWith('| 2026-11-02'));
  // 6 colonnes exactement : le « | » du nom est échappé.
  assert.equal(row.split(/(?<!\\)\|/).length - 2, 6);
  assert.ok(row.includes('Evil \\| \\[\\[x\\]\\] \\#tag &lt;img src\\=x&gt;'));
});

test('note mensuelle : heures sup d’une semaine à cheval sur le mois précédent', () => {
  const s = state();
  s.missions = [mission({ startDate: '2026-10-26', endDate: '2026-11-06' })];
  // Lundi 26/10 → vendredi 30/10 : 5 × 7 h = 35 h ; samedi 31/10 : 7 h ; dimanche 01/11 : 7 h.
  s.entries = ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']
    .map((d) => entry({ date: d, start: '08:00', end: '15:00', breakMinutes: 0 }));
  const md = buildMonthNote(s, '2026-11', overtimeForState(s), '2026-11-20');
  assert.ok(md.includes('| 2026-11-01 | Adecco Lyon | Entrepôt Nord | 08:00–15:00 | 7 | 7 |'));
  assert.ok(md.includes('heures_totales: 7\n'));
});

test('note de mission : tags #interim et #agence/NOM, frontmatter', () => {
  const s = sampleState();
  const md = buildMissionNote(s, s.missions[0], overtimeForState(s), '2026-11-20');
  assert.ok(md.startsWith('---\nagence: "Adecco Lyon"\nlieu: "Entrepôt Nord"\ndebut: 2026-11-02\nfin: 2026-11-27\nstatut: "En cours"\n'));
  assert.ok(md.includes('tags:\n  - interim\n  - "agence/Adecco-Lyon"\n---'));
  assert.ok(md.includes('#interim #agence/Adecco-Lyon'));
  assert.ok(md.includes('| 2026-11-02 | 08:00–16:00 (pause 30 min) | 7,5 | 0 |'));
  assert.ok(md.includes('- Jours travaillés : lun. mar. mer. jeu. ven.'));
});
