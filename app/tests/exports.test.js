import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neutralizeCell, csvCell, toCsv, buildEntriesCsv } from '../www/js/lib/csv.js';
import { icsEscape, foldLine, buildIcs, localDateTime } from '../www/js/lib/ics.js';
import { overtimeForState } from '../www/js/lib/hours.js';
import { state, entry, mission } from './fixtures.js';

test('CSV : neutralisation des formules = + - @', () => {
  assert.equal(neutralizeCell('=1+1'), "'=1+1");
  assert.equal(neutralizeCell('+33 6 00'), "'+33 6 00");
  assert.equal(neutralizeCell('-2'), "'-2");
  assert.equal(neutralizeCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(neutralizeCell('  =HYPERLINK("x")'), "'  =HYPERLINK(\"x\")");
  assert.equal(neutralizeCell('\t=1'), "'\t=1");
  assert.equal(neutralizeCell('Entrepôt = Nord'), 'Entrepôt = Nord');
  assert.equal(neutralizeCell('7,5'), '7,5');
});

test('CSV : guillemets, séparateur et retours à la ligne', () => {
  assert.equal(csvCell('a;b'), '"a;b"');
  assert.equal(csvCell('il dit "oui"'), '"il dit ""oui"""');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvCell('=cmd|"/c calc"!A1'), '"\'=cmd|""/c calc""!A1"');
  const csv = toCsv([['A', 'B'], ['1', '2']]);
  assert.ok(csv.startsWith('\uFEFFA;B\r\n1;2\r\n'));
});

test('CSV : export des pointages avec cellules malveillantes', () => {
  const s = state();
  s.agencies[0].name = '=HYPERLINK("http://x","clic")';
  s.sites[0].name = '@malin';
  s.entries = [entry(), entry({ date: '2026-11-03', start: null, end: null, durationMinutes: 420 })];
  const csv = buildEntriesCsv(s, { from: '2026-11-01', to: '2026-11-30' }, overtimeForState(s), '2026-11-30');
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'Date;Agence;Lieu;Poste;Statut;Arrivée;Départ;Pause (min);Heures;Heures sup');
  assert.equal(lines[1], '2026-11-02;"\'=HYPERLINK(""http://x"",""clic"")";\'@malin;Cariste;Terminée;08:00;16:00;30;7,5;0');
  assert.equal(lines[2], '2026-11-03;"\'=HYPERLINK(""http://x"",""clic"")";\'@malin;Cariste;Terminée;;;;7;0');
});

test('ICS : échappement et pliage des lignes', () => {
  assert.equal(icsEscape('a;b,c\\d\ne'), 'a\\;b\\,c\\\\d\\ne');
  const long = `SUMMARY:${'é'.repeat(60)}`;
  const folded = foldLine(long);
  for (const l of folded.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75);
  assert.equal(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join(''), long);
  assert.equal(localDateTime('2026-11-02', 22 * 60 + 480), '20261103T060000');
});

test('ICS : événements, alarmes la veille et une heure avant', () => {
  const s = state();
  s.missions = [mission({ startDate: '2026-12-01', endDate: '2026-12-03', plannedStart: '22:00', plannedEnd: '06:00', plannedBreak: 0 })];
  s.settings.reminders = { enabled: true, dayBefore: true, dayBeforeTime: '18:00', hourBefore: true, everyDay: false };
  const ics = buildIcs(s, { from: '2026-11-30', now: new Date(Date.UTC(2026, 10, 30, 12)) });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.ok(ics.includes('DTSTART:20261201T220000\r\nDTEND:20261202T060000'));
  assert.equal((ics.match(/TRIGGER:-P1D/g) || []).length, 1);
  assert.equal((ics.match(/TRIGGER:-PT1H/g) || []).length, 1);
  assert.ok(ics.includes('SUMMARY:Mission – Entrepôt Nord (Adecco Lyon)'));
  assert.ok(ics.includes('LOCATION:Entrepôt Nord\\, ZI Nord\\, Lyon'));
  s.settings.reminders.everyDay = true;
  assert.equal((buildIcs(s, { from: '2026-11-30' }).match(/TRIGGER:-PT1H/g) || []).length, 3);
});
