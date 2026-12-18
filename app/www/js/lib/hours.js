// Calcul des heures travaillées, des heures prévues et des heures supplémentaires.

import { workedMinutes, parseTime } from './time.js';
import {
  isoWeekday, isoWeekKey, weekStart, eachDay, monthKey, monthStart, monthEnd, rangesOverlap, todayLocal,
  addMonths, maxDate, minDate,
} from './dates.js';

// --------------------------------------------------------------------------
// Statut d'une mission
// --------------------------------------------------------------------------

/** Statut déduit des dates : à venir, en cours ou terminée. */
export function computedStatus(mission, today = todayLocal()) {
  if (today < mission.startDate) return 'a_venir';
  if (today > mission.endDate) return 'terminee';
  return 'en_cours';
}

/** Statut affiché : celui choisi à la main, sinon celui déduit des dates. */
export function effectiveStatus(mission, today = todayLocal()) {
  return mission.status && mission.status !== 'auto' ? mission.status : computedStatus(mission, today);
}

// --------------------------------------------------------------------------
// Heures prévues (planning de la mission)
// --------------------------------------------------------------------------

/** Le jour `date` est-il un jour travaillé prévu pour la mission ? */
export function isPlannedDay(mission, date) {
  return date >= mission.startDate && date <= mission.endDate && mission.workDays.includes(isoWeekday(date));
}

/** Jours travaillés prévus de la mission. */
export function plannedDays(mission) {
  return eachDay(mission.startDate, mission.endDate).filter((d) => mission.workDays.includes(isoWeekday(d)));
}

/** Premier jour travaillé prévu (null si aucun). */
export function firstPlannedDay(mission) {
  return eachDay(mission.startDate, mission.endDate).find((d) => mission.workDays.includes(isoWeekday(d))) ?? null;
}

/** Durée journalière prévue (null si la mission n'a pas d'horaires). */
export function dailyPlannedMinutes(mission) {
  if (!mission.plannedStart || !mission.plannedEnd) return null;
  return workedMinutes(mission.plannedStart, mission.plannedEnd, mission.plannedBreak);
}

/** Minutes prévues un jour donné (0 hors planning, null sans horaires). */
export function plannedMinutesOn(mission, date) {
  if (!isPlannedDay(mission, date)) return 0;
  return dailyPlannedMinutes(mission);
}

// --------------------------------------------------------------------------
// Heures réelles (pointages)
// --------------------------------------------------------------------------

/** Minutes travaillées d'un pointage : durée saisie, ou départ − arrivée − pause. */
export function entryMinutes(entry) {
  if (Number.isInteger(entry.durationMinutes)) return entry.durationMinutes;
  return workedMinutes(entry.start, entry.end, entry.breakMinutes) ?? 0;
}

/** Ordre chronologique : date, puis heure d'arrivée (les durées directes en fin de journée), puis id. */
export function compareEntries(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const sa = parseTime(a.start) ?? 9999;
  const sb = parseTime(b.start) ?? 9999;
  if (sa !== sb) return sa - sb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// --------------------------------------------------------------------------
// Heures supplémentaires
// --------------------------------------------------------------------------

/** Clé de regroupement selon la base de calcul choisie. */
export function overtimeGroup(entry, mission, scope) {
  if (scope === 'global') return '*';
  if (scope === 'mission') return entry.missionId;
  return mission ? mission.agencyId : entry.missionId; // 'agency' (par défaut)
}

/**
 * Heures supplémentaires.
 *
 * Règles :
 *  - décompte par semaine civile ISO (lundi → dimanche) ;
 *  - un pointage est rattaché à la semaine de son jour d'arrivée : un poste de
 *    nuit commencé le dimanche à 22 h compte entièrement dans cette semaine ;
 *  - les heures sont cumulées dans l'ordre chronologique ; les minutes qui
 *    dépassent le seuil 1 (35 h) sont des heures sup de 1re tranche jusqu'au
 *    seuil 2 (43 h), puis de 2e tranche au-delà ;
 *  - regroupement selon `scope` : par agence (défaut), par mission, ou global.
 *
 * Le calcul porte sur tous les pointages : une semaine à cheval sur deux mois
 * est donc comptée en entier, et les heures sup tombent sur le jour qui
 * franchit le seuil, même s'il est dans le mois suivant.
 *
 * @returns {{ byEntry: Map<string, {worked, normal, ot1, ot2, overtime, week, group}>,
 *             weeks: Array<{group, week, weekStart, total, ot1, ot2}> }}
 */
export function computeOvertime(entries, missionsById, { threshold1 = 35, threshold2 = 43, scope = 'agency' } = {}) {
  const t1 = Math.round(threshold1 * 60);
  const t2 = Math.max(t1, Math.round(threshold2 * 60));
  const groups = new Map();
  for (const e of entries) {
    const group = overtimeGroup(e, missionsById.get(e.missionId), scope);
    const week = isoWeekKey(e.date);
    const key = `${group}|${week}`;
    if (!groups.has(key)) groups.set(key, { group, week, weekStart: weekStart(e.date), list: [] });
    groups.get(key).list.push(e);
  }

  const byEntry = new Map();
  const weeks = [];
  for (const { group, week, weekStart: ws, list } of groups.values()) {
    list.sort(compareEntries);
    let cumul = 0;
    let ot1 = 0;
    let ot2 = 0;
    for (const e of list) {
      const worked = entryMinutes(e);
      const before = cumul;
      const after = cumul + worked;
      const normal = Math.max(0, Math.min(after, t1) - before);
      const o1 = Math.max(0, Math.min(after, t2) - Math.max(before, t1));
      const o2 = Math.max(0, after - Math.max(before, t2));
      byEntry.set(e.id, { worked, normal, ot1: o1, ot2: o2, overtime: o1 + o2, week, group });
      cumul = after;
      ot1 += o1;
      ot2 += o2;
    }
    weeks.push({ group, week, weekStart: ws, total: cumul, ot1, ot2 });
  }
  weeks.sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : String(a.group).localeCompare(String(b.group))));
  return { byEntry, weeks };
}

/** Raccourci : heures sup avec les réglages de l'état. */
export function overtimeForState(state) {
  return computeOvertime(state.entries, new Map(state.missions.map((m) => [m.id, m])), state.settings.overtime);
}

// --------------------------------------------------------------------------
// Agrégats
// --------------------------------------------------------------------------

/** Pointages d'un mois, triés chronologiquement. */
export function entriesInMonth(entries, month) {
  return entries.filter((e) => monthKey(e.date) === month).sort(compareEntries);
}

/** Missions dont la période recoupe le mois. */
export function missionsInMonth(missions, month) {
  return missions
    .filter((m) => rangesOverlap(m.startDate, m.endDate, monthStart(month), monthEnd(month)))
    .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));
}

/** Total des minutes et des heures sup d'une liste de pointages. */
export function sumEntries(entries, ot) {
  let minutes = 0;
  let overtime = 0;
  const days = new Set();
  for (const e of entries) {
    minutes += entryMinutes(e);
    overtime += ot?.byEntry.get(e.id)?.overtime ?? 0;
    days.add(e.date);
  }
  return { minutes, overtime, days: days.size };
}

/** Minutes par mois d'une année : tableau de 12 valeurs. */
export function minutesByMonth(entries, year) {
  const out = new Array(12).fill(0);
  for (const e of entries) {
    if (e.date.startsWith(`${year}-`)) out[Number(e.date.slice(5, 7)) - 1] += entryMinutes(e);
  }
  return out;
}

/**
 * Regroupe les pointages par clé (agence, lieu…).
 * @returns Array<{ key, minutes, overtime, days }> trié par minutes décroissantes.
 */
export function groupEntries(entries, keyOf, ot) {
  const map = new Map();
  for (const e of entries) {
    const key = keyOf(e);
    if (key === null || key === undefined) continue;
    if (!map.has(key)) map.set(key, { key, minutes: 0, overtime: 0, dates: new Set() });
    const g = map.get(key);
    g.minutes += entryMinutes(e);
    g.overtime += ot?.byEntry.get(e.id)?.overtime ?? 0;
    g.dates.add(e.date);
  }
  return [...map.values()]
    .map(({ key, minutes, overtime, dates }) => ({ key, minutes, overtime, days: dates.size }))
    .sort((a, b) => b.minutes - a.minutes);
}

// --------------------------------------------------------------------------
// Récapitulatif mensuel (onglet Statistiques)
// --------------------------------------------------------------------------

/**
 * Heures prévues, effectuées et restantes d'un mois.
 *  - prévu : pour chaque mission, jours travaillés planifiés du mois × durée
 *    journalière prévue (un poste de nuit compte au jour de son début).
 *    Les missions sans horaires ne sont pas comptées : elles sont listées dans
 *    `withoutSchedule` pour que l'écran le signale. Une mission dont le statut
 *    est forcé à « Terminée » ne compte plus d'heures prévues après aujourd'hui ;
 *  - effectué : somme des pointages datés du mois ;
 *  - reste : heures planifiées des jours à partir d'aujourd'hui qui ne sont pas
 *    encore pointés pour la mission (0 pour un mois passé).
 */
export function monthPlan(state, month, today = todayLocal()) {
  const first = monthStart(month);
  const last = monthEnd(month);
  const pointed = new Set(state.entries.map((e) => `${e.missionId}|${e.date}`));
  let planned = 0;
  let remaining = 0;
  let plannedDays = 0;
  const withoutSchedule = [];

  for (const m of state.missions) {
    if (!rangesOverlap(m.startDate, m.endDate, first, last)) continue;
    const daily = dailyPlannedMinutes(m);
    if (daily === null) {
      withoutSchedule.push(m);
      continue;
    }
    for (const d of eachDay(maxDate(first, m.startDate), minDate(last, m.endDate))) {
      if (!m.workDays.includes(isoWeekday(d))) continue;
      if (m.status === 'terminee' && d > today) continue;
      planned += daily;
      plannedDays++;
      if (d >= today && !pointed.has(`${m.id}|${d}`)) remaining += daily;
    }
  }
  const monthEntries = entriesInMonth(state.entries, month);
  const done = monthEntries.reduce((s, e) => s + entryMinutes(e), 0);
  return {
    month, planned, done, remaining, plannedDays, withoutSchedule,
    workedDays: new Set(monthEntries.map((e) => e.date)).size,
  };
}

/** Heures effectuées par mois sur `count` mois se terminant à `endMonth` (ordre chronologique). */
export function monthlySeries(entries, endMonth, count = 12) {
  const totals = new Map();
  for (const e of entries) {
    const k = monthKey(e.date);
    totals.set(k, (totals.get(k) ?? 0) + entryMinutes(e));
  }
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(endMonth, i - count + 1);
    return { month, minutes: totals.get(month) ?? 0 };
  });
}

/**
 * Taux de remplissage du mois par rapport à une base mensuelle (151 h par défaut,
 * soit environ 35 h × 52 semaines ÷ 12 mois).
 *  - plannedPct : heures prévues au planning / base ;
 *  - donePct    : heures effectuées (pointées) / base ;
 *  - missing    : heures à trouver pour atteindre la base (0 si atteinte) ;
 *  - over       : heures prévues au-delà de la base.
 */
export function monthFill(plan, baseHours) {
  const base = Math.round(baseHours * 60);
  const pct = (min) => (base ? Math.round((min / base) * 100) : 0);
  return {
    base,
    plannedPct: pct(plan.planned),
    donePct: pct(plan.done),
    missing: Math.max(0, base - plan.planned),
    over: Math.max(0, plan.planned - base),
  };
}
