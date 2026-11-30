import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missionsOverlap, findMissionOverlaps, findEntryOverlaps, overlapsFor } from '../www/js/lib/overlap.js';
import { mission, entry } from './fixtures.js';

test('chevauchement : mêmes jours, mêmes horaires', () => {
  const a = mission({ id: 'a' });
  const b = mission({ id: 'b', startDate: '2026-11-20', endDate: '2026-12-10' });
  assert.deepEqual(missionsOverlap(a, b), { date: '2026-11-20' });
});

test('pas de chevauchement : périodes successives', () => {
  const a = mission({ id: 'a', endDate: '2026-11-13' });
  const b = mission({ id: 'b', startDate: '2026-11-14', endDate: '2026-11-30' });
  assert.equal(missionsOverlap(a, b), null);
});

test('pas de chevauchement : mêmes jours, horaires complémentaires (matin / soir)', () => {
  const a = mission({ id: 'a', plannedStart: '06:00', plannedEnd: '13:00' });
  const b = mission({ id: 'b', plannedStart: '13:00', plannedEnd: '20:00' });
  assert.equal(missionsOverlap(a, b), null);
});

test('pas de chevauchement : jours travaillés différents', () => {
  const a = mission({ id: 'a', workDays: [1, 2, 3] });
  const b = mission({ id: 'b', workDays: [4, 5] });
  assert.equal(missionsOverlap(a, b), null);
});

test('chevauchement de nuit : poste 22 h–6 h et poste du lendemain 5 h–13 h', () => {
  const nuit = mission({ id: 'n', startDate: '2026-11-02', endDate: '2026-11-02', plannedStart: '22:00', plannedEnd: '06:00', plannedBreak: 0 });
  const matin = mission({ id: 'm', startDate: '2026-11-03', endDate: '2026-11-03', plannedStart: '05:00', plannedEnd: '13:00' });
  assert.deepEqual(missionsOverlap(nuit, matin), { date: '2026-11-03' });
  const matinTard = mission({ id: 'm2', startDate: '2026-11-03', endDate: '2026-11-03', plannedStart: '06:00', plannedEnd: '13:00' });
  assert.equal(missionsOverlap(nuit, matinTard), null);
});

test('chevauchement : mission sans horaires → comparaison par jours', () => {
  const a = mission({ id: 'a', plannedStart: null, plannedEnd: null });
  const b = mission({ id: 'b', startDate: '2026-11-27', endDate: '2026-12-04', plannedStart: '18:00', plannedEnd: '22:00' });
  assert.deepEqual(missionsOverlap(a, b), { date: '2026-11-27' });
});

test('liste des chevauchements', () => {
  const a = mission({ id: 'a' });
  const b = mission({ id: 'b', startDate: '2026-11-20', endDate: '2026-12-10' });
  const c = mission({ id: 'c', startDate: '2027-01-04', endDate: '2027-01-08' });
  const all = findMissionOverlaps([a, b, c]);
  assert.equal(all.length, 1);
  assert.deepEqual([all[0].a.id, all[0].b.id], ['a', 'b']);
  assert.equal(overlapsFor(c, [a, b, c]).length, 0);
  assert.equal(overlapsFor(a, [a, b, c])[0].other.id, 'b');
});

test('pointages qui se chevauchent, y compris de nuit', () => {
  const e1 = entry({ id: '1', date: '2026-11-02', start: '22:00', end: '06:00' });
  const e2 = entry({ id: '2', date: '2026-11-03', start: '05:30', end: '12:00', missionId: 'm2' });
  const e3 = entry({ id: '3', date: '2026-11-03', start: '13:00', end: '17:00' });
  const e4 = entry({ id: '4', date: '2026-11-03', start: null, end: null, durationMinutes: 120 }); // durée seule : ignorée
  const pairs = findEntryOverlaps([e3, e2, e1, e4]);
  assert.equal(pairs.length, 1);
  assert.deepEqual([pairs[0].a.id, pairs[0].b.id], ['1', '2']);
});
