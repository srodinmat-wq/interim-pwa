// Pointage automatique et import depuis le Calendrier iOS.
process.env.TZ = 'Europe/Paris';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoFillPlan, shiftEnd } from '../www/js/lib/autofill.js';
import {
  parseDateTime, parseShortcutText, parseIcs, buildDrafts, materializeDrafts, interpretEvent, parseCalendarText,
} from '../www/js/lib/calendar-import.js';
import { state, mission, entry } from './fixtures.js';

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);

// ---------------------------------------------------------------------------
// Pointage automatique
// ---------------------------------------------------------------------------

test('auto : seules les journées terminées sont pointées', () => {
  const s = state(); // mission lun–ven 08:00–16:00 du 02/11 au 27/11
  const r = autoFillPlan(s, at(2026, 11, 4, 12));
  assert.deepEqual(r.entries.map((e) => e.date), ['2026-11-02', '2026-11-03']);
  assert.equal(r.marks.get('m1'), '2026-11-03');
  assert.ok(r.entries.every((e) => e.auto && e.start === '08:00' && e.end === '16:00' && e.breakMinutes === 30));
  // À 16:00 pile, la journée du 04 est terminée.
  assert.equal(autoFillPlan(s, at(2026, 11, 4, 16)).entries.length, 3);
});

test('auto : un pointage supprimé ne revient pas, un pointage existant n’est pas doublé', () => {
  const s = state();
  s.missions[0].autoUntil = '2026-11-03';
  assert.deepEqual(autoFillPlan(s, at(2026, 11, 4, 17)).entries.map((e) => e.date), ['2026-11-04']);
  const s2 = state({ entries: [entry({ date: '2026-11-03' })] });
  const r = autoFillPlan(s2, at(2026, 11, 4, 12));
  assert.deepEqual(r.entries.map((e) => e.date), ['2026-11-02']);
  assert.equal(r.marks.get('m1'), '2026-11-03');
});

test('auto : week-end traversé, arrêt sur la journée en cours', () => {
  const r = autoFillPlan(state(), at(2026, 11, 9, 7)); // lundi 07:00
  assert.equal(r.entries.length, 5);
  assert.equal(r.marks.get('m1'), '2026-11-08');
});

test('auto : poste de nuit compté le lendemain matin à la fin du poste', () => {
  const s = state();
  s.missions = [mission({ startDate: '2026-11-02', endDate: '2026-11-02', workDays: [1], plannedStart: '22:00', plannedEnd: '06:00', plannedBreak: 0 })];
  assert.equal(shiftEnd('2026-11-02', '22:00', '06:00').getTime(), at(2026, 11, 3, 6).getTime());
  assert.equal(autoFillPlan(s, at(2026, 11, 3, 5, 59)).entries.length, 0);
  assert.deepEqual(autoFillPlan(s, at(2026, 11, 3, 6)).entries.map((e) => e.date), ['2026-11-02']);
});

test('auto : désactivé, mission sans horaires ou forcée « Terminée » → rien', () => {
  const off = state();
  off.settings.autoFill = false;
  assert.equal(autoFillPlan(off, at(2026, 11, 20)).entries.length, 0);
  assert.equal(autoFillPlan(state({ missions: [mission({ plannedStart: null, plannedEnd: null })] }), at(2026, 11, 20)).entries.length, 0);
  assert.equal(autoFillPlan(state({ missions: [mission({ status: 'terminee' })] }), at(2026, 11, 20)).entries.length, 0);
});

// ---------------------------------------------------------------------------
// Dates du calendrier
// ---------------------------------------------------------------------------

test('dates : formats ISO, français et iCalendar', () => {
  const D = (date, time) => ({ date, time });
  assert.deepEqual(parseDateTime('2026-12-08T08:00:00+01:00'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('2026-12-08T07:00:00Z'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('2026-07-08T08:00:00+0200'), D('2026-07-08', '08:00'));
  assert.deepEqual(parseDateTime('2026-12-08 08:00'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('08/12/2026 08:00'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('8 déc. 2026 à 08:00'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('lundi 8 décembre 2026 08h30'), D('2026-12-08', '08:30'));
  assert.deepEqual(parseDateTime('1er janvier 2027'), D('2027-01-01', null));
  assert.deepEqual(parseDateTime('20261208T080000'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('20261208T070000Z'), D('2026-12-08', '08:00'));
  assert.deepEqual(parseDateTime('20261208'), D('2026-12-08', null));
  for (const bad of ['', 'demain', '2026-02-30', '31/02/2026', '8 brumaire 2026', '2026-12-08T25:00']) assert.equal(parseDateTime(bad), null, bad);
});

// ---------------------------------------------------------------------------
// Texte du raccourci et fichiers .ics
// ---------------------------------------------------------------------------

const line = (title, d, start, end, location = 'ZI Nord, Lyon', notes = '') => `${title} | ${d}T${start}:00+01:00 | ${d}T${end}:00+01:00 | ${location} | ${notes}`;
const weekdays = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];

test('raccourci : deux semaines lun–ven → une seule mission, noms connus reconnus', () => {
  const text = weekdays.map((d) => line('Cariste @ Entrepôt Nord (Adecco Lyon)', d, '08:00', '16:00')).join('\n');
  const { events, rejected } = parseShortcutText(`En-tête ignoré\n${text}\nligne | invalide | x`);
  assert.equal(events.length, 10);
  assert.equal(rejected.length, 1);
  const drafts = buildDrafts(events, state({ missions: [] }));
  assert.equal(drafts.length, 1);
  const d = drafts[0];
  assert.deepEqual([d.position, d.agencyId, d.siteId, d.startDate, d.endDate, d.plannedStart, d.plannedEnd, d.plannedBreak],
    ['Cariste', 'a1', 's1', '2026-12-07', '2026-12-18', '08:00', '16:00', 30]);
  assert.deepEqual(d.workDays, [1, 2, 3, 4, 5]);
  assert.equal(d.exists, false);
});

test('raccourci : jours irréguliers → missions découpées pour coller au calendrier', () => {
  const days = ['2026-12-07', '2026-12-09', '2026-12-15']; // lun, mer, puis mar suivant
  const events = parseShortcutText(days.map((d) => line('Préparateur - Usine Sud - Manpower', d, '06:00', '13:00')).join('\n')).events;
  const drafts = buildDrafts(events, state({ missions: [] }));
  // Une mission lun+mer ne doit pas « inventer » le lundi 14 : la série est coupée.
  assert.ok(drafts.length >= 2);
  for (const d of drafts) {
    const planned = [];
    for (let x = d.startDate; x <= d.endDate; x = new Date(Date.UTC(...x.split('-').map((n, i) => (i === 1 ? n - 1 : Number(n)))) + 86_400_000).toISOString().slice(0, 10)) {
      if (d.workDays.includes(((new Date(`${x}T12:00:00Z`).getUTCDay() + 6) % 7) + 1)) planned.push(x);
    }
    assert.deepEqual(planned, d.dates);
  }
  assert.deepEqual(drafts.flatMap((d) => d.dates), days);
  assert.equal(drafts[0].agencyId, 'a2');
  assert.equal(drafts[0].siteId, 's2');
});

test('raccourci : poste de nuit et événement unique sur plusieurs jours', () => {
  const nuit = parseShortcutText('Agent de quai @ Entrepôt Nord (Adecco Lyon) | 2026-12-07T22:00:00+01:00 | 2026-12-08T06:00:00+01:00 | |').events;
  assert.deepEqual(nuit.map((e) => [e.date, e.start, e.end]), [['2026-12-07', '22:00', '06:00']]);
  const long = parseShortcutText('Cariste @ Entrepôt Nord | 2026-12-11T08:00:00+01:00 | 2026-12-17T16:00:00+01:00 | |').events;
  // Du vendredi au jeudi suivant, week-end exclu.
  assert.deepEqual(long.map((e) => e.date), ['2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
});

test('ics : lignes repliées, fuseau, échappements, journée entière', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1',
    'SUMMARY:Cariste @ Plateforme Est (Randstad Vill', ' eurbanne)',
    'DTSTART;TZID=Europe/Paris:20261208T080000', 'DTEND;TZID=Europe/Paris:20261208T163000',
    'LOCATION:12 rue du Port\\, Villeurbanne', 'DESCRIPTION:Badge à l\'accueil\\nEPI obligatoires', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Inventaire', 'DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20261221', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const evs = parseIcs(ics);
  assert.equal(evs.length, 3);
  assert.deepEqual([evs[0].title, evs[0].date, evs[0].start, evs[0].end, evs[0].location],
    ['Cariste @ Plateforme Est (Randstad Villeurbanne)', '2026-12-08', '08:00', '16:30', '12 rue du Port, Villeurbanne']);
  assert.equal(evs[0].notes, 'Badge à l’accueil\nEPI obligatoires'.replace('’', '\''));
  assert.deepEqual(evs.slice(1).map((e) => [e.date, e.start]), [['2026-12-19', null], ['2026-12-20', null]]);
  assert.equal(parseCalendarText(ics).events.length, 3);
});

test('interprétation : convention « Poste @ Lieu (Agence) » et variantes', () => {
  const s = state();
  const ev = (title, location = '', notes = '') => ({ title, location, notes });
  assert.deepEqual(Object.values(interpretEvent(ev('Intérim : Magasinier @ Dépôt Ouest (Synergie)'), s)).slice(0, 5),
    ['Magasinier', null, 'Synergie', null, 'Dépôt Ouest']);
  const known = interpretEvent(ev('Cariste', 'Entrepôt Nord, ZI Nord', 'Agence : Manpower'), s);
  assert.deepEqual([known.position, known.agencyId, known.siteId], ['Cariste', 'a2', 's1']);
  const mentioned = interpretEvent(ev('Renfort Adecco Lyon à Usine Sud'), s);
  assert.deepEqual([mentioned.agencyId, mentioned.siteId], ['a1', 's2']);
});

test('doublons : jours déjà couverts par une mission du même lieu aux mêmes horaires', () => {
  const s = state(); // m1 : Entrepôt Nord, 02→27/11, 08:00
  const events = parseShortcutText(['2026-11-09', '2026-11-10'].map((d) => line('Cariste @ Entrepôt Nord (Adecco Lyon)', d, '08:00', '16:00')).join('\n')).events;
  assert.equal(buildDrafts(events, s)[0].exists, true);
  const other = parseShortcutText(line('Cariste @ Entrepôt Nord (Adecco Lyon)', '2026-11-09', '14:00', '21:00')).events;
  assert.equal(buildDrafts(other, s)[0].exists, false);
});

test('création : nouvelles agences et lieux, missions valides, erreurs signalées', () => {
  const s = state({ missions: [] });
  const events = parseShortcutText([
    ...['2026-12-07', '2026-12-08'].map((d) => line('Magasinier @ Dépôt Ouest (Synergie)', d, '07:00', '15:00', '5 av. Ouest, Lyon')),
    line('Cariste @ Entrepôt Nord (Adecco Lyon)', '2026-12-09', '08:00', '16:00'),
    line('Sans agence @ Quelque part', '2026-12-10', '08:00', '12:00'),
  ].join('\n')).events;
  const drafts = buildDrafts(events, s);
  const r = materializeDrafts(s, drafts);
  assert.deepEqual(r.agencies.map((a) => a.name), ['Synergie']);
  assert.deepEqual(r.sites.map((x) => [x.name, x.address]), [['Dépôt Ouest', '5 av. Ouest, Lyon'], ['Quelque part', 'ZI Nord, Lyon']]);
  assert.equal(r.missions.length, 2);
  assert.deepEqual(r.errors, ['Sans agence : agence manquante']);
  const magasinier = r.missions.find((m) => m.position === 'Magasinier');
  assert.deepEqual([magasinier.startDate, magasinier.endDate, magasinier.plannedStart, magasinier.plannedEnd, magasinier.plannedBreak], ['2026-12-07', '2026-12-08', '07:00', '15:00', 30]);
  assert.equal(magasinier.agencyId, r.agencies[0].id);
});
