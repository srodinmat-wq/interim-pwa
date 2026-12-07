// Libellés partagés par les écrans.
import { STATUS_LABELS } from '../lib/model.js';
import { effectiveStatus, dailyPlannedMinutes } from '../lib/hours.js';
import { WEEKDAYS_SHORT, formatDateFr } from '../lib/dates.js';
import { formatDuration } from '../lib/time.js';
import { badge, STATUS_BADGE } from './components.js';
import { h } from './dom.js';

export const agencyName = (state, id) => state.agencies.find((a) => a.id === id)?.name ?? 'Agence inconnue';
export const siteName = (state, id) => state.sites.find((s) => s.id === id)?.name ?? 'Lieu inconnu';

export function statusBadge(mission, today) {
  const st = effectiveStatus(mission, today);
  const label = STATUS_LABELS[st];
  return badge(label, STATUS_BADGE[st]);
}

export function plannedText(m) {
  if (!m.plannedStart) return 'Horaires non précisés';
  const daily = dailyPlannedMinutes(m);
  return `${m.plannedStart}–${m.plannedEnd}${m.plannedBreak ? ` · pause ${m.plannedBreak} min` : ''}${daily ? ` · ${formatDuration(daily)}/j` : ''}`;
}

export const workDaysText = (m) => (m.workDays.length === 7 ? 'tous les jours' : m.workDays.map((d) => WEEKDAYS_SHORT[d - 1]).join(' '));

export function periodText(m) {
  return m.startDate === m.endDate
    ? formatDateFr(m.startDate)
    : `du ${formatDateFr(m.startDate, { year: m.startDate.slice(0, 4) !== m.endDate.slice(0, 4) })} au ${formatDateFr(m.endDate)}`;
}

/** Index de couleur stable d'une agence (classe CSS c0…c7). */
export function agencyColor(state, agencyId) {
  const i = state.agencies.findIndex((a) => a.id === agencyId);
  return `c${(i < 0 ? 0 : i) % 8}`;
}

export const missionLabel = (state, m) => `${m.position} — ${siteName(state, m.siteId)} (${agencyName(state, m.agencyId)})`;

/** Bascule de l'onglet Planning : Calendrier | Missions. */
export function planningTabs(active) {
  const tab = (id, label, href) => h('a', { href, role: 'tab', class: active === id ? 'on' : '', 'aria-selected': active === id ? 'true' : 'false' }, label);
  return h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Planning' },
    tab('calendar', 'Calendrier', '#/calendar'), tab('missions', 'Missions', '#/missions'));
}
