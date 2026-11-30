import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidDate, addDays, isoWeekday, weekStart, isoWeekKey, monthEnd, addMonths, eachDay, formatDateFr, isValidMonthKey,
} from '../www/js/lib/dates.js';
import {
  parseTime, spanMinutes, workedMinutes, formatDuration, formatHours, parseDurationInput, crossesMidnight, formatTime,
} from '../www/js/lib/time.js';

test('dates : validation stricte', () => {
  assert.ok(isValidDate('2028-02-29'));
  assert.ok(!isValidDate('2026-02-29'));
  assert.ok(!isValidDate('2026-13-01'));
  assert.ok(!isValidDate('2026-1-1'));
  assert.ok(!isValidDate(null));
  assert.ok(isValidMonthKey('2026-11'));
  assert.ok(!isValidMonthKey('2026-00'));
});

test('dates : arithmétique insensible au changement d’heure', () => {
  // Passage à l'heure d'hiver le 25/10/2026 : aucune incidence.
  assert.equal(addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(eachDay('2026-10-24', '2026-10-27').length, 4);
});

test('dates : semaines ISO et changement d’année', () => {
  assert.equal(isoWeekday('2026-11-30'), 1); // lundi
  assert.equal(isoWeekday('2026-11-29'), 7); // dimanche
  assert.equal(weekStart('2026-11-29'), '2026-11-23');
  assert.equal(isoWeekKey('2026-12-31'), '2026-W53');
  assert.equal(isoWeekKey('2027-01-03'), '2026-W53'); // dimanche : encore 2026-W53
  assert.equal(isoWeekKey('2027-01-04'), '2027-W01');
  assert.equal(isoWeekKey('2024-12-30'), '2025-W01'); // lundi rattaché à 2025
});

test('dates : mois', () => {
  assert.equal(monthEnd('2026-02'), '2026-02-28');
  assert.equal(monthEnd('2028-02'), '2028-02-29');
  assert.equal(addMonths('2026-11', 2), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(formatDateFr('2026-11-01'), 'dim. 1er nov. 2026');
});

test('heures : parsing et formatage', () => {
  assert.equal(parseTime('08:30'), 510);
  assert.equal(parseTime('24:00'), null);
  assert.equal(parseTime('8:30'), null);
  assert.equal(formatTime(1500), '01:00');
  assert.equal(formatDuration(450), '7 h 30');
  assert.equal(formatDuration(420), '7 h');
  assert.equal(formatDuration(-15), '−0 h 15');
  assert.equal(formatHours(450), '7,5');
  assert.equal(formatHours(20), '0,33');
});

test('heures : journée classique', () => {
  assert.equal(spanMinutes('08:00', '16:00'), 480);
  assert.equal(workedMinutes('08:00', '16:00', 30), 450);
  assert.equal(crossesMidnight('08:00', '16:00'), false);
});

test('heures : poste de nuit (départ le lendemain)', () => {
  assert.equal(spanMinutes('22:00', '06:00'), 480);
  assert.equal(workedMinutes('22:00', '06:00', 30), 450);
  assert.equal(spanMinutes('23:30', '00:15'), 45);
  assert.equal(crossesMidnight('22:00', '06:00'), true);
});

test('heures : saisies incohérentes', () => {
  assert.equal(spanMinutes('08:00', '08:00'), null); // 0 h ou 24 h : ambigu
  assert.equal(workedMinutes('08:00', '09:00', 60), null); // pause = amplitude
  assert.equal(workedMinutes('08:00', '09:00', -5), null);
  assert.equal(workedMinutes('08:00', '09:00', 1.5), null);
});

test('heures : saisie directe d’une durée', () => {
  assert.equal(parseDurationInput('7:30'), 450);
  assert.equal(parseDurationInput('7h30'), 450);
  assert.equal(parseDurationInput('7 h 30'), 450);
  assert.equal(parseDurationInput('7h'), 420);
  assert.equal(parseDurationInput('7,5'), 450);
  assert.equal(parseDurationInput('7.25'), 435);
  assert.equal(parseDurationInput('24'), 1440);
  assert.equal(parseDurationInput('25'), null);
  assert.equal(parseDurationInput('0'), null);
  assert.equal(parseDurationInput('7:75'), null);
  assert.equal(parseDurationInput('=1+1'), null);
});
