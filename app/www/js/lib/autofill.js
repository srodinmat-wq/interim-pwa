// Pointage automatique.
//
// Règle : une journée prévue au planning d'une mission est comptée
// automatiquement (pointage « auto » aux horaires prévus) dès que son horaire
// de fin est passé — un poste de nuit 22:00 → 06:00 est donc compté le
// lendemain à 06:00.
//
// Chaque mission mémorise le dernier jour traité (`autoUntil`). Un jour déjà
// traité n'est jamais recréé : si vous supprimez un pointage automatique
// (absence, jour non travaillé), il ne revient pas.
//
// Ne sont pas concernées : les missions sans horaires (durée inconnue) et les
// missions dont le statut a été forcé à « Terminée ». L'option se désactive
// dans les Réglages.

import { addDays, maxDate, minDate, eachDay, isoWeekday, todayLocal } from './dates.js';
import { parseTime, spanMinutes } from './time.js';
import { autoEntryId } from './sync.js';

/** Fin (Date locale) du poste commencé le jour `date`, ou null si horaires invalides. */
export function shiftEnd(date, start, end) {
  const s = parseTime(start);
  const span = spanMinutes(start, end);
  if (s === null || span === null) return null;
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, s + span); // les minutes en trop passent au lendemain
}

/** Début (Date locale) du poste commencé le jour `date`. */
export function shiftStart(date, start) {
  const s = parseTime(start);
  if (s === null) return null;
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, s);
}

/**
 * Calcule les pointages à créer.
 * @returns {{ entries: object[], marks: Map<string, string> }}
 *   entries : pointages à ajouter (id déterministe, ou null s'il serait trop long) ;
 *   marks : nouveau `autoUntil` par mission.
 */
export function autoFillPlan(state, now = new Date()) {
  const entries = [];
  const marks = new Map();
  if (!state.settings.autoFill) return { entries, marks };
  const today = todayLocal(now);
  const pointed = new Set(state.entries.map((e) => `${e.missionId}|${e.date}`));

  for (const m of state.missions) {
    if (!m.plannedStart || !m.plannedEnd || m.status === 'terminee') continue;
    const from = m.autoUntil ? maxDate(m.startDate, addDays(m.autoUntil, 1)) : m.startDate;
    const to = minDate(m.endDate, today);
    if (from > to) continue;

    let last = null;
    for (const d of eachDay(from, to)) {
      if (m.workDays.includes(isoWeekday(d))) {
        const end = shiftEnd(d, m.plannedStart, m.plannedEnd);
        if (!end || end > now) break; // journée pas encore terminée : on s'arrête là
        // Identifiant déterministe : deux iPhone partagés produisent le même pointage.
        const id = autoEntryId(m.id, d);
        if (!pointed.has(`${m.id}|${d}`) && !(id && state.deleted?.[id] !== undefined)) {
          entries.push({
            id, missionId: m.id, date: d, start: m.plannedStart, end: m.plannedEnd,
            breakMinutes: m.plannedBreak, durationMinutes: null, note: '', auto: true,
          });
        }
      }
      last = d;
    }
    if (last && last !== m.autoUntil) marks.set(m.id, last);
  }
  return { entries, marks };
}
