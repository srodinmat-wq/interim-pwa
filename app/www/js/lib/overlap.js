// Détection des chevauchements entre missions et entre pointages.
//
// Chaque journée travaillée est convertie en intervalle absolu [début, fin[
// exprimé en minutes depuis le 1970-01-01. Un poste de nuit (22:00 → 06:00)
// déborde donc naturellement sur le jour suivant, ce qui permet de détecter
// qu'il chevauche un poste du lendemain matin (05:00 → 13:00).

import { parseTime, spanMinutes } from './time.js';
import { toDayNumber, fromDayNumber, addDays, eachDay, maxDate, minDate, rangesOverlap } from './dates.js';
import { isPlannedDay } from './hours.js';

/** Intervalle absolu d'un poste commencé le jour `date`, ou null. */
export function absoluteInterval(date, start, end) {
  const s = parseTime(start);
  const span = spanMinutes(start, end);
  if (s === null || span === null) return null;
  const base = toDayNumber(date) * 1440 + s;
  return [base, base + span];
}

const hasTimes = (m) => Boolean(m.plannedStart && m.plannedEnd);

/** Intervalles prévus de la mission entre `from` et `to` (inclus), triés. */
export function missionIntervals(mission, from, to) {
  const out = [];
  const a = maxDate(mission.startDate, from);
  const b = minDate(mission.endDate, to);
  if (a > b) return out;
  for (const d of eachDay(a, b)) {
    if (!isPlannedDay(mission, d)) continue;
    const iv = absoluteInterval(d, mission.plannedStart, mission.plannedEnd);
    if (iv) out.push(iv);
  }
  return out;
}

/** Jour (AAAA-MM-JJ) contenant la minute absolue `abs`. */
const dayOf = (abs) => fromDayNumber(Math.floor(abs / 1440));

/**
 * Deux missions se chevauchent-elles ?
 *  - si l'une n'a pas d'horaires : chevauchement dès qu'un jour travaillé est commun ;
 *  - sinon : comparaison des intervalles horaires, y compris les postes de nuit.
 * @returns {{ date: string } | null} premier jour de chevauchement.
 */
export function missionsOverlap(a, b) {
  if (a.id === b.id) return null;
  // Marge d'un jour : un poste de nuit du dernier jour déborde sur le lendemain.
  if (!rangesOverlap(a.startDate, addDays(a.endDate, 1), b.startDate, addDays(b.endDate, 1))) return null;

  if (!hasTimes(a) || !hasTimes(b)) {
    const from = maxDate(a.startDate, b.startDate);
    const to = minDate(a.endDate, b.endDate);
    if (from > to) return null;
    const day = eachDay(from, to).find((d) => isPlannedDay(a, d) && isPlannedDay(b, d));
    return day ? { date: day } : null;
  }

  const from = addDays(maxDate(a.startDate, b.startDate), -1);
  const to = addDays(minDate(a.endDate, b.endDate), 1);
  const ia = missionIntervals(a, from, to);
  const ib = missionIntervals(b, from, to);
  // Parcours simultané des deux listes triées.
  let i = 0;
  let j = 0;
  while (i < ia.length && j < ib.length) {
    const [s1, e1] = ia[i];
    const [s2, e2] = ib[j];
    if (s1 < e2 && s2 < e1) return { date: dayOf(Math.max(s1, s2)) };
    if (e1 <= e2) i++;
    else j++;
  }
  return null;
}

/** Toutes les paires de missions qui se chevauchent. */
export function findMissionOverlaps(missions) {
  const out = [];
  for (let i = 0; i < missions.length; i++) {
    for (let j = i + 1; j < missions.length; j++) {
      const o = missionsOverlap(missions[i], missions[j]);
      if (o) out.push({ a: missions[i], b: missions[j], date: o.date });
    }
  }
  return out;
}

/** Chevauchements d'une mission avec les autres. */
export function overlapsFor(mission, missions) {
  return missions
    .filter((m) => m.id !== mission.id)
    .map((m) => ({ other: m, overlap: missionsOverlap(mission, m) }))
    .filter((x) => x.overlap)
    .map((x) => ({ other: x.other, date: x.overlap.date }));
}

/**
 * Pointages (saisis en horaires) dont les plages se recouvrent.
 * @returns Array<{ a, b }>
 */
export function findEntryOverlaps(entries) {
  const items = entries
    .map((e) => ({ e, iv: absoluteInterval(e.date, e.start, e.end) }))
    .filter((x) => x.iv)
    .sort((x, y) => x.iv[0] - y.iv[0]);
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length && items[j].iv[0] < items[i].iv[1]; j++) {
      out.push({ a: items[i].e, b: items[j].e });
    }
  }
  return out;
}
