// Rappels affichés par l'application quand elle est ouverte et déverrouillée.
//
// Limite iOS : une PWA ne s'exécute pas en arrière-plan. Sans serveur de
// Web Push (exclu par le cahier des charges), elle ne peut afficher une
// notification que pendant qu'elle est ouverte. Les rappels fiables passent
// donc par l'export .ics (alarmes du Calendrier). Ce module couvre le
// « rattrapage » : à chaque déverrouillage, puis chaque minute, on affiche
// les rappels dus et pas encore montrés.

import { addDays, todayLocal, isValidDate, diffDays } from './dates.js';
import { parseTime } from './time.js';
import { isPlannedDay, firstPlannedDay, effectiveStatus } from './hours.js';
import { byId } from './model.js';

/**
 * @returns Array<{ key, title, body }> rappels à afficher maintenant.
 *  - veille : la mission commence demain et il est au moins `dayBeforeTime` ;
 *  - 1 h avant : un jour prévu commence dans 60 minutes ou moins.
 */
export function dueReminders(state, now = new Date()) {
  const r = state.settings.reminders;
  if (!r.enabled) return [];
  const today = todayLocal(now);
  const tomorrow = addDays(today, 1);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const sites = byId(state.sites);
  const out = [];

  for (const m of state.missions) {
    if (effectiveStatus(m, today) === 'terminee') continue;
    const site = sites.get(m.siteId)?.name ?? 'Mission';
    const first = firstPlannedDay(m);

    if (r.dayBefore && first === tomorrow && nowMin >= parseTime(r.dayBeforeTime)) {
      const key = `${m.id}:veille`;
      if (!state.notified[key]) {
        out.push({ key, title: 'Mission demain', body: `${site}${m.plannedStart ? ` — début ${m.plannedStart}` : ''}` });
      }
    }

    const start = parseTime(m.plannedStart);
    if (r.hourBefore && start !== null) {
      for (const d of [today, tomorrow]) {
        if (!isPlannedDay(m, d) || !(r.everyDay || d === first)) continue;
        const delta = diffDays(today, d) * 1440 + start - nowMin;
        const key = `${m.id}:${d}:1h`;
        if (delta > 0 && delta <= 60 && !state.notified[key]) {
          out.push({ key, title: `Mission dans ${delta} min`, body: `${site} — début ${m.plannedStart}` });
        }
      }
    }
  }
  return out;
}

/** Oublie les rappels montrés il y a plus de 60 jours. */
export function pruneNotified(notified, today) {
  const out = {};
  for (const [k, v] of Object.entries(notified)) {
    if (isValidDate(v) && diffDays(v, today) <= 60) out[k] = v;
  }
  return out;
}
