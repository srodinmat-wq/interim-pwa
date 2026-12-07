// Accueil (tableau de bord) : l'essentiel en un coup d'œil.
//  - le mois en cours : heures effectuées / prévues (anneau) ;
//  - la semaine : frise des jours, avec un point les jours de mission ;
//  - la journée choisie : chronologie des postes, état (à venir, en cours, pointé).
import { h } from '../dom.js';
import { page, ring, linkButton, notice } from '../components.js';
import { icon } from '../icons.js';
import { monthPlan, isPlannedDay, entryMinutes, effectiveStatus, firstPlannedDay } from '../../lib/hours.js';
import { shiftStart, shiftEnd } from '../../lib/autofill.js';
import { findMissionOverlaps } from '../../lib/overlap.js';
import {
  isValidDate, monthKey, weekStart, addDays, eachDay, formatDateFr, WEEKDAYS_SHORT,
} from '../../lib/dates.js';
import { formatHours, formatDuration } from '../../lib/time.js';
import { agencyName, siteName, agencyColor } from '../format.js';

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function initials(profile) {
  const s = `${profile.firstName?.[0] ?? ''}${profile.lastName?.[0] ?? ''}`.toUpperCase();
  return s || '·';
}

export function avatar(profile, size = 'sm') {
  return h('span', { class: ['avatar', `avatar-${size}`], 'aria-hidden': 'true' }, initials(profile));
}

function monthCard(ctx) {
  const plan = monthPlan(ctx.state, monthKey(ctx.today), ctx.today);
  const pct = plan.planned ? Math.round((plan.done / plan.planned) * 100) : null;
  return h('section', { class: 'card hero', 'aria-label': 'Ce mois-ci' },
    h('div', { class: 'hero-text' },
      h('p', { class: 'eyebrow' }, 'Ce mois-ci'),
      h('p', { class: 'hero-value' }, h('strong', {}, `${formatHours(plan.done)} h`), h('span', {}, ` / ${formatHours(plan.planned)} h`)),
      h('p', { class: 'hero-sub' }, icon('check'), ` ${plan.workedDays} jour(s) travaillé(s)`),
      h('p', { class: 'hero-sub muted' }, `Reste prévu : ${formatHours(plan.remaining)} h`)),
    ring([{ value: plan.done, className: 'part-done' }], Math.max(plan.planned, plan.done),
      { size: 112, stroke: 11, label: pct === null ? 'Aucune heure prévue' : `${pct} % du prévu effectué`, center: h('strong', {}, pct === null ? '—' : `${pct} %`) }),
    linkButton('Voir les statistiques', '#/stats', { kind: 'primary', className: 'btn-block hero-btn' }));
}

function weekStrip(ctx, selected) {
  const { state, today } = ctx;
  const ws = weekStart(selected);
  const days = eachDay(ws, addDays(ws, 6));
  const link = (d) => `#/accueil?jour=${d}`;
  return h('section', { class: 'week-section', 'aria-label': 'Ma semaine' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'Ma semaine'),
      h('div', { class: 'mini-nav' },
        h('a', { href: link(addDays(ws, -7)), class: 'icon-btn', 'aria-label': 'Semaine précédente' }, icon('back')),
        selected !== today ? h('a', { href: link(today), class: 'text-btn' }, 'Aujourd’hui') : null,
        h('a', { href: link(addDays(ws, 7)), class: 'icon-btn', 'aria-label': 'Semaine suivante' }, icon('chevron')))),
    h('div', { class: 'day-strip' }, days.map((d, i) => {
      const has = state.missions.some((m) => isPlannedDay(m, d)) || state.entries.some((e) => e.date === d);
      return h('a', {
        href: link(d),
        class: ['day-pill', d === selected && 'selected', d === today && 'today'],
        'aria-label': `${formatDateFr(d, { long: true })}${has ? ', mission prévue' : ''}`,
        'aria-current': d === selected ? 'date' : null,
      },
      h('span', { class: 'day-name' }, WEEKDAYS_SHORT[i].replace('.', '')),
      h('span', { class: 'day-num' }, String(Number(d.slice(8)))),
      h('span', { class: ['day-dot', has && 'on'] }));
    })));
}

/** État d'un poste à l'instant présent. */
function shiftState(date, m, entries, now) {
  if (entries.length) return { kind: 'done', label: entries.some((e) => e.auto) ? 'Pointé auto' : 'Pointé' };
  if (!m.plannedStart) return { kind: 'upcoming', label: 'Prévu' };
  const start = shiftStart(date, m.plannedStart);
  const end = shiftEnd(date, m.plannedStart, m.plannedEnd);
  if (now < start) return { kind: 'upcoming', label: 'À venir' };
  if (now < end) {
    const pct = Math.round(((now - start) / (end - start)) * 100);
    return { kind: 'ongoing', label: 'En cours', pct };
  }
  return { kind: 'todo', label: 'À pointer' };
}

function timeline(ctx, selected) {
  const { state, today } = ctx;
  const now = new Date();
  const items = [];
  const planned = state.missions
    .filter((m) => (isPlannedDay(m, selected) && effectiveStatus(m, today) !== 'terminee')
      || state.entries.some((e) => e.missionId === m.id && e.date === selected))
    .sort((a, b) => (a.plannedStart ?? '99') < (b.plannedStart ?? '99') ? -1 : 1);
  for (const m of planned) {
    const entries = state.entries.filter((e) => e.missionId === m.id && e.date === selected);
    const st = shiftState(selected, m, entries, now);
    const worked = entries.reduce((s, e) => s + entryMinutes(e), 0);
    const time = entries[0]?.start ?? m.plannedStart;
    const progress = st.kind === 'ongoing' ? h('span', { class: 'mini-progress' }) : null;
    if (progress) {
      const fill = h('span', {});
      fill.style.width = `${st.pct}%`; // CSSOM, autorisé par la CSP
      progress.append(fill);
    }
    const action = st.kind === 'done'
      ? h('a', { class: 'text-btn', href: `#/entries/${entries[0].id}` }, 'Modifier')
      : selected <= today ? h('a', { class: 'btn btn-primary btn-small', href: `#/entries/new?mission=${m.id}&date=${selected}` }, 'Pointer') : null;
    items.push(h('li', { class: 'tl-item' },
      h('span', { class: 'tl-time' }, time ?? '—', m.plannedEnd || entries[0]?.end ? h('small', {}, entries[0]?.end ?? m.plannedEnd) : null),
      h('div', { class: ['tl-card', agencyColor(state, m.agencyId)] },
        h('a', { class: 'tl-main', href: `#/missions/${m.id}` },
          h('span', { class: 'tl-title' }, siteName(state, m.siteId)),
          h('span', { class: 'tl-sub' }, `${m.position} · ${agencyName(state, m.agencyId)}`)),
        h('div', { class: 'tl-foot' },
          h('span', { class: ['chip', `chip-${st.kind}`] }, st.label, st.kind === 'ongoing' ? ` ${st.pct} %` : '', worked ? ` · ${formatDuration(worked)}` : ''),
          action),
        progress)));
  }
  const heading = selected === today ? 'Aujourd’hui' : capitalize(formatDateFr(selected, { long: true, year: false }));
  let emptyNote = null;
  if (!items.length) {
    const next = state.missions
      .filter((m) => effectiveStatus(m, today) !== 'terminee' && m.endDate >= selected)
      .map((m) => ({ m, d: eachDay(m.startDate > selected ? m.startDate : addDays(selected, 1), m.endDate).find((x) => isPlannedDay(m, x)) ?? firstPlannedDay(m) }))
      .filter((x) => x.d && x.d > selected)
      .sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    emptyNote = h('div', { class: 'card empty-day' },
      h('p', {}, 'Aucune mission ce jour-là.'),
      next ? h('p', { class: 'muted' }, 'Prochaine : ', h('a', { href: `#/accueil?jour=${next.d}` }, `${formatDateFr(next.d, { year: false })} · ${siteName(state, next.m.siteId)}`)) : null);
  }
  return h('section', { 'aria-label': heading },
    h('div', { class: 'section-head' }, h('h2', {}, heading)),
    items.length ? h('ul', { class: 'timeline' }, items) : emptyNote);
}

function welcome() {
  return h('section', { class: 'card hero welcome' },
    h('div', { class: 'hero-text' },
      h('p', { class: 'eyebrow' }, 'Bienvenue'),
      h('p', { class: 'hero-title' }, 'Ajoute ta première mission'),
      h('p', { class: 'muted' }, 'Saisis-la en quelques secondes, ou importe-la depuis ton Calendrier iOS.')),
    h('div', { class: 'stack' },
      linkButton('Nouvelle mission', '#/missions/new', { kind: 'primary', className: 'btn-block' }),
      linkButton('Importer depuis Calendrier', '#/import', { kind: 'secondary', className: 'btn-block' })));
}

export function dashboardView(ctx) {
  const { state, today, params } = ctx;
  const selected = isValidDate(params.get('jour') ?? '') ? params.get('jour') : today;
  const hour = new Date().getHours();
  const hello = `${hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour'}${state.profile.firstName ? ` ${state.profile.firstName}` : ''}`;
  const overlaps = findMissionOverlaps(state.missions.filter((m) => effectiveStatus(m, today) !== 'terminee'));

  return page({
    large: true,
    eyebrow: hello,
    title: capitalize(formatDateFr(today, { long: true, year: false })),
    action: h('a', { href: '#/profil', class: 'avatar-link', 'aria-label': 'Profil' }, avatar(state.profile)),
  },
  state.missions.length ? monthCard(ctx) : welcome(),
  overlaps.length ? notice(`${overlaps.length} chevauchement(s) entre missions en cours ou à venir.`, 'warn', ' ', h('a', { href: '#/missions' }, 'Voir')) : null,
  state.missions.length ? weekStrip(ctx, selected) : null,
  state.missions.length ? timeline(ctx, selected) : null,
  state.missions.length ? h('a', { class: 'card link-card', href: '#/import' },
    h('span', { class: 'row-icon tint-accent', 'aria-hidden': 'true' }, icon('import')),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Importer depuis Calendrier'), h('span', { class: 'row-sub' }, 'Ajoute les missions de ton calendrier iOS')),
    icon('chevron')) : null);
}
