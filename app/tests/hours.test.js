import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  entryMinutes, computeOvertime, computedStatus, effectiveStatus, plannedDays, dailyPlannedMinutes,
  plannedMinutesOn, minutesByMonth, groupEntries, sumEntries, missionsInMonth,
} from '../www/js/lib/hours.js';
import { mission, entry } from './fixtures.js';

const H = 60;
const day = (date, start, end, breakMinutes = 0, over = {}) => entry({ date, start, end, breakMinutes, ...over });
const missions = (...ms) => new Map(ms.map((m) => [m.id, m]));

test('pointage : horaires ou durée directe', () => {
  assert.equal(entryMinutes(day('2026-11-02', '08:00', '16:00', 30)), 450);
  assert.equal(entryMinutes(entry({ start: null, end: null, durationMinutes: 405 })), 405);
  assert.equal(entryMinutes(day('2026-11-02', '22:00', '06:00', 30)), 450);
});

test('planning : jours et durée prévus', () => {
  const m = mission();
  assert.equal(plannedDays(m).length, 20); // 4 semaines × 5 jours
  assert.equal(dailyPlannedMinutes(m), 450);
  assert.equal(plannedMinutesOn(m, '2026-11-07'), 0); // samedi
  assert.equal(dailyPlannedMinutes(mission({ plannedStart: null, plannedEnd: null })), null);
});

test('statut : automatique selon les dates, ou forcé', () => {
  const m = mission();
  assert.equal(computedStatus(m, '2026-11-01'), 'a_venir');
  assert.equal(computedStatus(m, '2026-11-02'), 'en_cours');
  assert.equal(computedStatus(m, '2026-11-27'), 'en_cours');
  assert.equal(computedStatus(m, '2026-11-28'), 'terminee');
  assert.equal(effectiveStatus({ ...m, status: 'terminee' }, '2026-11-10'), 'terminee');
});

test('heures sup : semaine de 35 h exactement → aucune', () => {
  const entries = ['02', '03', '04', '05', '06'].map((d) => day(`2026-11-${d}`, '08:00', '15:30', 30)); // 5 × 7 h
  const { byEntry, weeks } = computeOvertime(entries, missions(mission()));
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].total, 35 * H);
  assert.equal(weeks[0].ot1 + weeks[0].ot2, 0);
  assert.ok([...byEntry.values()].every((x) => x.overtime === 0));
});

test('heures sup : attribuées au jour qui franchit 35 h, puis 43 h', () => {
  // 5 jours de 9 h = 45 h : 35 h normales, 8 h en 1re tranche, 2 h en 2e tranche.
  const entries = ['02', '03', '04', '05', '06'].map((d) => day(`2026-11-${d}`, '07:00', '16:00'));
  const { byEntry, weeks } = computeOvertime(entries, missions(mission()));
  assert.equal(weeks[0].total, 45 * H);
  assert.equal(weeks[0].ot1, 8 * H);
  assert.equal(weeks[0].ot2, 2 * H);
  const ot = entries.map((e) => byEntry.get(e.id));
  assert.deepEqual(ot.map((x) => x.overtime), [0, 0, 0, 1 * H, 9 * H]);
  // 4e jour : cumul 27 → 36 h : 1 h de 1re tranche.
  assert.deepEqual([ot[3].ot1, ot[3].ot2], [1 * H, 0]);
  // 5e jour : cumul 36 → 45 h : 7 h de 1re tranche (jusqu'à 43 h) puis 2 h de 2e tranche.
  assert.deepEqual([ot[4].ot1, ot[4].ot2], [7 * H, 2 * H]);
});

test('heures sup : seuils paramétrables', () => {
  const entries = ['02', '03', '04', '05'].map((d) => day(`2026-11-${d}`, '08:00', '18:00')); // 40 h
  const { weeks } = computeOvertime(entries, missions(mission()), { threshold1: 39, threshold2: 39.5 });
  assert.equal(weeks[0].ot1, 30);
  assert.equal(weeks[0].ot2, 30);
});

test('heures sup : changement de semaine (le compteur repart le lundi)', () => {
  // Jeudi→dimanche : 4 × 10 h = 40 h ; lundi suivant : 10 h.
  const entries = [
    day('2026-11-05', '08:00', '18:00'), day('2026-11-06', '08:00', '18:00'),
    day('2026-11-07', '08:00', '18:00'), day('2026-11-08', '08:00', '18:00'),
    day('2026-11-09', '08:00', '18:00'),
  ];
  const { byEntry, weeks } = computeOvertime(entries, missions(mission()));
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].total, 40 * H);
  assert.equal(weeks[0].ot1, 5 * H);
  assert.equal(weeks[1].total, 10 * H);
  assert.equal(byEntry.get(entries[4].id).overtime, 0);
});

test('heures sup : semaine à cheval sur deux mois et deux années', () => {
  // Semaine ISO 2026-W53 : du lundi 28/12/2026 au dimanche 03/01/2027.
  const entries = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']
    .map((d) => day(d, '08:00', '17:00')); // 5 × 9 h = 45 h
  const { byEntry, weeks } = computeOvertime(entries, missions(mission({ startDate: '2026-12-28', endDate: '2027-01-08' })));
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].week, '2026-W53');
  // Les heures sup du 01/01/2027 (janvier) tiennent compte des jours de décembre.
  assert.equal(byEntry.get(entries[4].id).overtime, 9 * H);
  assert.equal(byEntry.get(entries[3].id).overtime, 1 * H);
});

test('heures sup : poste de nuit du dimanche compté dans sa semaine de début', () => {
  const entries = [
    ...['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'].map((d) => day(d, '08:00', '16:00')), // 32 h
    day('2026-11-08', '22:00', '06:00'), // dimanche 22 h → lundi 6 h : 8 h
  ];
  const { byEntry, weeks } = computeOvertime(entries, missions(mission()));
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].total, 40 * H);
  assert.equal(byEntry.get(entries[4].id).overtime, 5 * H);
});

test('heures sup : missions qui se chevauchent, base par agence / mission / globale', () => {
  const m1 = mission({ id: 'm1', agencyId: 'a1' });
  const m2 = mission({ id: 'm2', agencyId: 'a1', siteId: 's2' });
  const m3 = mission({ id: 'm3', agencyId: 'a2', siteId: 's2' });
  const entries = [
    ...['02', '03', '04'].map((d) => day(`2026-11-${d}`, '06:00', '14:00', 0, { missionId: 'm1' })), // 24 h
    ...['02', '03'].map((d) => day(`2026-11-${d}`, '15:00', '21:00', 0, { missionId: 'm2' })), // 12 h, même agence
    ...['05', '06'].map((d) => day(`2026-11-${d}`, '08:00', '16:00', 0, { missionId: 'm3' })), // 16 h, autre agence
  ];
  const ms = missions(m1, m2, m3);
  const otOf = (scope) => computeOvertime(entries, ms, { scope }).weeks.reduce((s, w) => s + w.ot1 + w.ot2, 0);
  assert.equal(otOf('agency'), 1 * H); // a1 : 36 h → 1 h ; a2 : 16 h → 0
  assert.equal(otOf('mission'), 0); // 24 h, 12 h, 16 h
  assert.equal(otOf('global'), 17 * H); // 52 h → 17 h
});

test('agrégats : par mois, par clé, sommes', () => {
  const entries = [day('2026-11-02', '08:00', '16:00'), day('2026-11-03', '08:00', '12:00'), day('2026-12-01', '08:00', '10:00')];
  const byMonth = minutesByMonth(entries, 2026);
  assert.equal(byMonth[10], 12 * H);
  assert.equal(byMonth[11], 2 * H);
  const groups = groupEntries(entries, (e) => e.date.slice(0, 7));
  assert.deepEqual(groups.map((g) => [g.key, g.minutes, g.days]), [['2026-11', 720, 2], ['2026-12', 120, 1]]);
  assert.equal(sumEntries(entries).minutes, 14 * H);
  assert.equal(missionsInMonth([mission()], '2026-12').length, 0);
  assert.equal(missionsInMonth([mission()], '2026-11').length, 1);
});

// ---------------------------------------------------------------------------
// Récapitulatif mensuel (onglet Statistiques)
// ---------------------------------------------------------------------------
import { monthPlan, monthlySeries } from '../www/js/lib/hours.js';

const planState = (missionsList, entries = []) => ({ missions: missionsList, entries });

test('récap mensuel : prévu, effectué, reste (mois en cours)', () => {
  // Mission du 02/11 au 27/11, lun–ven, 7 h 30/j → 20 jours = 150 h prévues.
  const entries = [
    day('2026-11-02', '08:00', '16:00', 30),
    day('2026-11-03', '08:00', '16:00', 30),
    entry({ date: '2026-11-16', start: null, end: null, durationMinutes: 480 }),
  ];
  const r = monthPlan(planState([mission()], entries), '2026-11', '2026-11-16');
  assert.equal(r.planned, 150 * H);
  assert.equal(r.plannedDays, 20);
  assert.equal(r.done, 450 + 450 + 480);
  assert.equal(r.workedDays, 3);
  // Jours prévus à partir du 16/11 : 10, dont le 16 déjà pointé → 9 × 7 h 30.
  assert.equal(r.remaining, 9 * 450);
  assert.deepEqual(r.withoutSchedule, []);
});

test('récap mensuel : mois passé (reste nul) et mois futur (reste = prévu)', () => {
  const s = planState([mission()]);
  assert.equal(monthPlan(s, '2026-11', '2026-12-07').remaining, 0);
  const future = monthPlan(s, '2026-11', '2026-10-15');
  assert.equal(future.remaining, future.planned);
  assert.equal(future.done, 0);
  const empty = monthPlan(s, '2027-03', '2026-12-07');
  assert.deepEqual([empty.planned, empty.done, empty.remaining], [0, 0, 0]);
});

test('récap mensuel : mission à cheval sur deux années', () => {
  const m = mission({ startDate: '2026-12-28', endDate: '2027-01-08' });
  // Janvier 2027 : ven. 1er, puis lun. 4 → ven. 8 = 6 jours.
  assert.equal(monthPlan(planState([m]), '2027-01', '2026-12-07').plannedDays, 6);
  // Décembre 2026 : lun. 28 → jeu. 31 = 4 jours.
  assert.equal(monthPlan(planState([m]), '2026-12', '2026-12-07').plannedDays, 4);
});

test('récap mensuel : poste de nuit compté au jour de début', () => {
  const nuit = mission({ startDate: '2026-11-30', endDate: '2026-11-30', plannedStart: '22:00', plannedEnd: '06:00', plannedBreak: 0 });
  assert.equal(monthPlan(planState([nuit]), '2026-11', '2026-11-01').planned, 8 * H);
  assert.equal(monthPlan(planState([nuit]), '2026-12', '2026-11-01').planned, 0);
});

test('récap mensuel : mission sans horaires signalée, non comptée', () => {
  const r = monthPlan(planState([mission({ plannedStart: null, plannedEnd: null })]), '2026-11', '2026-11-16');
  assert.equal(r.planned, 0);
  assert.equal(r.withoutSchedule.length, 1);
});

test('récap mensuel : mission forcée « Terminée » sans heures prévues après aujourd’hui', () => {
  const r = monthPlan(planState([mission({ status: 'terminee' })]), '2026-11', '2026-11-16');
  assert.equal(r.plannedDays, 11); // 02→06, 09→13, 16
  assert.equal(r.remaining, 450); // seul le 16 (aujourd'hui) reste à pointer
});

test('courbe : 12 mois glissants, passage d’année, mois vides à 0', () => {
  const entries = [day('2025-12-15', '08:00', '12:00'), day('2026-11-02', '08:00', '16:00'), day('2026-11-03', '08:00', '10:00'), day('2025-11-30', '08:00', '18:00')];
  const s = monthlySeries(entries, '2026-11', 12);
  assert.equal(s.length, 12);
  assert.equal(s[0].month, '2025-12');
  assert.equal(s[11].month, '2026-11');
  assert.equal(s[0].minutes, 4 * H);
  assert.equal(s[11].minutes, 10 * H);
  assert.equal(s[5].minutes, 0);
  assert.ok(!s.some((x) => x.month === '2025-11'), 'hors fenêtre');
});
