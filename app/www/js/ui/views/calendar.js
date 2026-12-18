// Calendrier : vues mois et semaine.
// Affiche les missions (couleur par agence), les jours pointés et les périodes
// sans mission ; la vue semaine détaille les heures et les heures sup.
import { h } from '../dom.js';
import { page, section, linkButton, empty } from '../components.js';
import {
  isValidDate, monthKey, monthStart, monthEnd, weekStart, addDays, addMonths, eachDay, isoWeekday, monthLabel,
  formatDateFr, WEEKDAYS_SHORT, WEEKDAYS_LONG, MONTHS,
} from '../../lib/dates.js';
import { isPlannedDay, entryMinutes, compareEntries } from '../../lib/hours.js';
import { formatDuration, formatHours } from '../../lib/time.js';
import { scheduleLabel } from '../../lib/markdown.js';
import { OVERTIME_SCOPES } from '../../lib/model.js';
import { agencyColor, agencyName, siteName, planningTabs } from '../format.js';
import { fillCard } from '../fill.js';

let selectedDay = null;
export function resetCalendar() { selectedDay = null; }

function indexEntries(state) {
  const map = new Map();
  for (const e of [...state.entries].sort(compareEntries)) {
    if (!map.has(e.date)) map.set(e.date, []);
    map.get(e.date).push(e);
  }
  return map;
}

function dayInfo(state, byDate, d) {
  const covering = state.missions.filter((m) => d >= m.startDate && d <= m.endDate);
  const planned = covering.filter((m) => isPlannedDay(m, d));
  const entries = byDate.get(d) ?? [];
  const minutes = entries.reduce((s, e) => s + entryMinutes(e), 0);
  return { covering, planned, entries, minutes, free: covering.length === 0 && entries.length === 0 };
}

function dayPanel(ctx, byDate, d) {
  const { state, today } = ctx;
  const info = dayInfo(state, byDate, d);
  const items = [];
  for (const m of info.covering) {
    const mine = info.entries.filter((e) => e.missionId === m.id);
    items.push(h('li', { class: 'cal-item' },
      h('span', { class: ['dot', agencyColor(state, m.agencyId)], 'aria-hidden': 'true' }),
      h('span', { class: 'row-main' },
        h('a', { class: 'row-title', href: `#/missions/${m.id}` }, `${siteName(state, m.siteId)} — ${m.position}`),
        h('span', { class: 'row-sub' }, `${agencyName(state, m.agencyId)} · ${isPlannedDay(m, d) ? (m.plannedStart ? `prévu ${m.plannedStart}–${m.plannedEnd}` : 'jour prévu') : 'jour de repos'}`),
        mine.map((e) => h('a', { class: 'day-entry', href: `#/entries/${e.id}` }, `Pointé : ${scheduleLabel(e)} · ${formatDuration(entryMinutes(e))}`))),
      d <= today && !mine.length && isPlannedDay(m, d)
        ? linkButton('Pointer', `#/entries/new?mission=${m.id}&date=${d}`, { kind: 'primary', className: 'btn-small' }) : null));
  }
  // Pointages rattachés à une mission dont la période ne couvre pas ce jour.
  for (const e of info.entries.filter((x) => !info.covering.some((m) => m.id === x.missionId))) {
    const m = state.missions.find((x) => x.id === e.missionId);
    items.push(h('li', { class: 'cal-item' }, h('a', { class: 'day-entry', href: `#/entries/${e.id}` },
      `${m ? siteName(state, m.siteId) : 'Mission'} : ${scheduleLabel(e)} · ${formatDuration(entryMinutes(e))}`)));
  }
  return section(formatDateFr(d, { long: true }),
    items.length ? h('ul', { class: 'list' }, items) : h('p', { class: 'muted pad' }, 'Aucune mission ce jour-là.'));
}

function monthView(ctx, anchor, byDate) {
  const { state, today } = ctx;
  const month = monthKey(anchor);
  const first = monthStart(month);
  const last = monthEnd(month);
  const days = eachDay(weekStart(first), addDays(weekStart(last), 6));
  if (!selectedDay || monthKey(selectedDay) !== month) selectedDay = monthKey(today) === month ? today : first;

  const panel = h('div', {});
  const cells = [];
  const renderPanel = () => panel.replaceChildren(dayPanel(ctx, byDate, selectedDay));

  for (const d of days) {
    const info = dayInfo(state, byDate, d);
    const inMonth = d >= first && d <= last;
    const label = `${formatDateFr(d, { long: true })} : ${info.planned.length ? `${info.planned.length} mission(s) prévue(s)` : info.free ? 'sans mission' : 'repos'}${info.minutes ? `, ${formatDuration(info.minutes)} pointées` : ''}`;
    const cell = h('button', {
      type: 'button',
      class: ['cal-day', !inMonth && 'out', d === today && 'today', info.free && 'free', info.entries.length && 'worked', d === selectedDay && 'selected'],
      'aria-label': label,
      'aria-pressed': d === selectedDay ? 'true' : 'false',
      onClick: () => {
        selectedDay = d;
        for (const c of cells) { c.classList.remove('selected'); c.setAttribute('aria-pressed', 'false'); }
        cell.classList.add('selected');
        cell.setAttribute('aria-pressed', 'true');
        renderPanel();
      },
    },
    h('span', { class: 'cal-num' }, String(Number(d.slice(8)))),
    h('span', { class: 'cal-bars' }, info.planned.slice(0, 3).map((m) => h('span', { class: ['cal-bar', agencyColor(state, m.agencyId)] }))),
    info.minutes ? h('span', { class: 'cal-hours' }, formatHours(info.minutes)) : null);
    cells.push(cell);
  }
  renderPanel();

  // Synthèse du mois.
  const monthDays = eachDay(first, last);
  let minutes = 0;
  let worked = 0;
  let freeWeekdays = 0;
  for (const d of monthDays) {
    const info = dayInfo(state, byDate, d);
    minutes += info.minutes;
    if (info.entries.length) worked++;
    if (info.free && isoWeekday(d) <= 5) freeWeekdays++;
  }
  const legendAgencies = state.agencies.filter((a) => state.missions.some((m) => m.agencyId === a.id && m.startDate <= last && m.endDate >= first));

  return [
    h('div', { class: 'cal', role: 'group', 'aria-label': monthLabel(month) },
      h('div', { class: 'cal-head', 'aria-hidden': 'true' }, WEEKDAYS_SHORT.map((w) => h('span', {}, w.replace('.', '')))),
      h('div', { class: 'cal-grid' }, cells)),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('strong', {}, formatHours(minutes)), h('span', {}, 'heures pointées')),
      h('div', { class: 'kpi' }, h('strong', {}, String(worked)), h('span', {}, 'jours travaillés')),
      h('div', { class: 'kpi' }, h('strong', {}, String(freeWeekdays)), h('span', {}, 'jours ouvrés sans mission'))),
    h('ul', { class: 'legend' },
      legendAgencies.map((a) => h('li', {}, h('span', { class: ['dot', agencyColor(state, a.id)] }), a.name)),
      h('li', {}, h('span', { class: 'swatch free' }), 'sans mission'),
      h('li', {}, h('span', { class: 'swatch worked' }), 'jour pointé')),
    panel,
  ];
}

function weekView(ctx, anchor, byDate) {
  const { state, today } = ctx;
  const ws = weekStart(anchor);
  const days = eachDay(ws, addDays(ws, 6));
  let total = 0;
  const rows = days.map((d, i) => {
    const info = dayInfo(state, byDate, d);
    total += info.minutes;
    return h('li', { class: ['week-day', d === today && 'is-today', info.free && 'free'] },
      h('div', { class: 'week-day-head' },
        h('strong', {}, `${WEEKDAYS_LONG[i]} ${Number(d.slice(8))}`),
        info.minutes ? h('span', { class: 'badge badge-ok' }, formatDuration(info.minutes)) : null),
      info.covering.length || info.entries.length
        ? dayPanelItems(ctx, info, d)
        : h('p', { class: 'muted' }, 'Sans mission'));
  });

  const weekOt = ctx.ot.weeks.filter((w) => w.weekStart === ws);
  const scope = state.settings.overtime.scope;
  const groupLabel = (g) => (scope === 'global' ? 'Toutes missions' : scope === 'mission'
    ? (() => { const m = state.missions.find((x) => x.id === g); return m ? `${m.position} — ${siteName(state, m.siteId)}` : 'Mission'; })()
    : agencyName(state, g));

  return [
    h('ul', { class: 'week-list' }, rows),
    section('Bilan de la semaine',
      h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('strong', {}, formatHours(total)), h('span', {}, 'heures pointées')),
        h('div', { class: 'kpi' }, h('strong', {}, formatHours(weekOt.reduce((s, w) => s + w.ot1 + w.ot2, 0))), h('span', {}, 'heures sup'))),
      weekOt.length ? h('ul', { class: 'list' }, weekOt.map((w) => h('li', {}, h('div', { class: 'row' },
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title' }, groupLabel(w.group)),
          h('span', { class: 'row-sub' }, `${formatDuration(w.total)} · au-delà de ${state.settings.overtime.threshold1} h : ${formatDuration(w.ot1)}${w.ot2 ? ` · au-delà de ${state.settings.overtime.threshold2} h : ${formatDuration(w.ot2)}` : ''}`)))))) : null,
      h('p', { class: 'hint pad' }, `Base de calcul : ${OVERTIME_SCOPES[scope].toLowerCase()} (modifiable dans Réglages).`)),
  ];
}

function dayPanelItems(ctx, info, d) {
  const { state, today } = ctx;
  return h('ul', { class: 'compact' },
    info.covering.map((m) => {
      const mine = info.entries.filter((e) => e.missionId === m.id);
      return h('li', {},
        h('span', { class: ['dot', agencyColor(state, m.agencyId)], 'aria-hidden': 'true' }),
        h('a', { href: `#/missions/${m.id}` }, siteName(state, m.siteId)),
        mine.length
          ? mine.map((e) => h('a', { class: 'day-entry', href: `#/entries/${e.id}` }, ` ${scheduleLabel(e)}`))
          : h('span', { class: 'muted' }, isPlannedDay(m, d) ? ` prévu ${m.plannedStart ? `${m.plannedStart}–${m.plannedEnd}` : ''}` : ' repos'),
        d <= today && !mine.length && isPlannedDay(m, d)
          ? linkButton('Pointer', `#/entries/new?mission=${m.id}&date=${d}`, { kind: 'primary', className: 'btn-small' }) : null);
    }));
}

export function calendarView(ctx) {
  const { today, params, state } = ctx;
  const mode = params.get('vue') === 'semaine' ? 'semaine' : 'mois';
  const anchor = isValidDate(params.get('d') ?? '') ? params.get('d') : today;
  const byDate = indexEntries(state);
  const link = (vue, d) => `#/calendar?vue=${vue}&d=${d}`;
  const prev = mode === 'mois' ? `${addMonths(monthKey(anchor), -1)}-01` : addDays(weekStart(anchor), -7);
  const next = mode === 'mois' ? `${addMonths(monthKey(anchor), 1)}-01` : addDays(weekStart(anchor), 7);
  const ws = weekStart(anchor);
  const we = addDays(ws, 6);
  const title = mode === 'mois'
    ? monthLabel(monthKey(anchor))
    : `${Number(ws.slice(8))} ${ws.slice(5, 7) === we.slice(5, 7) ? '' : MONTHS[Number(ws.slice(5, 7)) - 1]} – ${Number(we.slice(8))} ${MONTHS[Number(we.slice(5, 7)) - 1]}`.replace(/\s+/g, ' ');

  return page({ title: 'Planning', large: true },
    planningTabs('calendar'),
    state.missions.length ? fillCard(state, monthKey(anchor), today) : null,
    h('div', { class: 'segmented segmented-sm', role: 'tablist', 'aria-label': 'Affichage' },
      h('a', { href: link('mois', anchor), role: 'tab', 'aria-selected': mode === 'mois' ? 'true' : 'false', class: mode === 'mois' ? 'on' : '' }, 'Mois'),
      h('a', { href: link('semaine', anchor), role: 'tab', 'aria-selected': mode === 'semaine' ? 'true' : 'false', class: mode === 'semaine' ? 'on' : '' }, 'Semaine')),
    h('div', { class: 'cal-nav' },
      h('a', { class: 'btn btn-secondary btn-small', href: link(mode, prev), 'aria-label': mode === 'mois' ? 'Mois précédent' : 'Semaine précédente' }, '‹'),
      h('h2', { class: 'cal-title', 'aria-live': 'polite' }, title),
      h('a', { class: 'btn btn-secondary btn-small', href: link(mode, next), 'aria-label': mode === 'mois' ? 'Mois suivant' : 'Semaine suivante' }, '›')),
    h('p', { class: 'center' }, h('a', { href: link(mode, today) }, 'Aujourd’hui')),
    state.missions.length || state.entries.length
      ? (mode === 'mois' ? monthView(ctx, anchor, byDate) : weekView(ctx, anchor, byDate))
      : empty('Aucune mission enregistrée.', linkButton('Nouvelle mission', '#/missions/new', { kind: 'primary' })));
}
