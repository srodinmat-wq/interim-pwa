// Missions : liste (recherche, filtres, alerte de chevauchement), fiche, formulaire.
import { h } from '../dom.js';
import {
  page, section, row, button, linkButton, empty, notice, field, input, select, textarea, readForm, showErrors,
  confirmDialog, toast, badge,
} from '../components.js';
import { icon } from '../icons.js';
import { validateMission } from '../../lib/validate.js';
import { STATUS_LABELS, newId } from '../../lib/model.js';
import { filterMissions } from '../../lib/filters.js';
import { findMissionOverlaps, overlapsFor } from '../../lib/overlap.js';
import {
  isPlannedDay, plannedMinutesOn, entryMinutes, effectiveStatus, sumEntries, plannedDays, compareEntries,
} from '../../lib/hours.js';
import { eachDay, formatDateFr, isoWeekKey, weekStart, WEEKDAYS_LETTER, minDate } from '../../lib/dates.js';
import { formatDuration, formatHours } from '../../lib/time.js';
import { scheduleLabel } from '../../lib/markdown.js';
import {
  agencyName, siteName, statusBadge, plannedText, workDaysText, periodText, missionLabel,
} from '../format.js';

// Filtres conservés en mémoire uniquement (jamais dans l'URL ni le stockage),
// remis à zéro au verrouillage.
const EMPTY_FILTERS = { q: '', agencyId: '', siteId: '', status: '', from: '', to: '' };
let filters = { ...EMPTY_FILTERS };
export function resetFilters() { filters = { ...EMPTY_FILTERS }; }

// ---------------------------------------------------------------------------
// Liste
// ---------------------------------------------------------------------------

function todayCard(ctx) {
  const { state, today } = ctx;
  const planned = state.missions.filter((m) => isPlannedDay(m, today) && effectiveStatus(m, today) !== 'terminee');
  if (!planned.length) return null;
  return section(`Aujourd'hui — ${formatDateFr(today, { year: false, long: true })}`,
    h('ul', { class: 'list' }, planned.map((m) => {
      const entries = state.entries.filter((e) => e.missionId === m.id && e.date === today);
      const done = entries.reduce((s, e) => s + entryMinutes(e), 0);
      return h('li', {}, h('div', { class: 'row' },
        h('span', { class: 'row-main' },
          h('a', { class: 'row-title', href: `#/missions/${m.id}` }, siteName(state, m.siteId)),
          h('span', { class: 'row-sub' }, `${agencyName(state, m.agencyId)} · ${m.plannedStart ? `${m.plannedStart}–${m.plannedEnd}` : 'horaires libres'}`)),
        entries.length
          ? h('a', { class: 'badge badge-ok', href: `#/entries/${entries[0].id}` }, icon('check'), ` ${formatDuration(done)}`)
          : linkButton('Pointer', `#/entries/new?mission=${m.id}&date=${today}`, { kind: 'primary', className: 'btn-small' })));
    })));
}

function overlapBanner(state) {
  const pairs = findMissionOverlaps(state.missions);
  if (!pairs.length) return null;
  return notice(`${pairs.length} chevauchement(s) de missions détecté(s).`, 'warn',
    h('details', {}, h('summary', {}, 'Voir le détail'),
      h('ul', {}, pairs.map((p) => h('li', {},
        h('a', { href: `#/missions/${p.a.id}` }, missionLabel(state, p.a)), ' et ',
        h('a', { href: `#/missions/${p.b.id}` }, missionLabel(state, p.b)),
        ` (à partir du ${formatDateFr(p.date)})`)))));
}

function resultsList(ctx, container) {
  const { state, today } = ctx;
  const found = filterMissions(state, filters, today);
  const active = Object.values(filters).some(Boolean);
  container.replaceChildren(
    found.length
      ? h('ul', { class: 'list' }, found.map((m) => h('li', {}, row({
        href: `#/missions/${m.id}`,
        title: m.position,
        subtitle: `${siteName(state, m.siteId)} · ${agencyName(state, m.agencyId)} · ${periodText(m)}`,
        badge: statusBadge(m, today),
      }))))
      : empty(active ? 'Aucune mission ne correspond aux filtres.' : 'Aucune mission pour le moment.'),
    h('p', { class: 'count', 'aria-live': 'polite' }, `${found.length} mission(s)`));
}

function filterPanel(ctx, refresh) {
  const { state } = ctx;
  const opt = (list) => [{ value: '', label: 'Tous' }, ...list.map((x) => ({ value: x.id, label: x.name }))];
  const form = h('form', { class: 'filters', novalidate: true },
    field('Agence', select('agencyId', opt(state.agencies), filters.agencyId)),
    field('Lieu', select('siteId', opt(state.sites), filters.siteId)),
    field('Statut', select('status', [{ value: '', label: 'Tous' }, ...['en_cours', 'a_venir', 'terminee'].map((s) => ({ value: s, label: STATUS_LABELS[s] }))], filters.status)),
    h('div', { class: 'field-row' },
      field('Du', input('from', filters.from, { type: 'date' })),
      field('Au', input('to', filters.to, { type: 'date' }))),
    button('Réinitialiser les filtres', { kind: 'secondary', type: 'reset' }));
  const apply = () => {
    const v = readForm(form);
    filters = { ...filters, agencyId: v.agencyId, siteId: v.siteId, status: v.status, from: v.from, to: v.to };
    refresh();
  };
  form.addEventListener('change', apply);
  form.addEventListener('reset', () => setTimeout(apply));
  form.addEventListener('submit', (e) => e.preventDefault());
  const activeCount = ['agencyId', 'siteId', 'status', 'from', 'to'].filter((k) => filters[k]).length;
  return h('details', { class: 'filter-panel', open: activeCount > 0 },
    h('summary', {}, activeCount ? `Filtres (${activeCount})` : 'Filtres'), form);
}

export function listView(ctx) {
  const results = h('div', {});
  const refresh = () => resultsList(ctx, results);
  const search = input('q', filters.q, { type: 'search', placeholder: 'Rechercher (poste, lieu, agence, contrat…)', 'aria-label': 'Rechercher une mission', enterkeyhint: 'search' });
  search.addEventListener('input', () => { filters.q = search.value; refresh(); });
  refresh();
  return [
    ...page({ title: 'Missions' },
      todayCard(ctx),
      overlapBanner(ctx.state),
      h('div', { class: 'search' }, search),
      filterPanel(ctx, refresh),
      results),
    h('a', { class: 'fab', href: '#/missions/new', 'aria-label': 'Nouvelle mission' }, icon('plus')),
  ];
}

// ---------------------------------------------------------------------------
// Fiche mission
// ---------------------------------------------------------------------------

function dayRow(ctx, m, date, entries) {
  const planned = plannedMinutesOn(m, date);
  const worked = entries.reduce((s, e) => s + entryMinutes(e), 0);
  const isPlanned = isPlannedDay(m, date);
  const gap = entries.length && planned ? worked - planned : 0;
  // Pas de pointage dans le futur. « Pointer » pour un jour prévu non pointé,
  // « + » pour ajouter un pointage (jour de repos travaillé, second poste…).
  let action = null;
  if (date <= ctx.today) {
    const href = `#/entries/new?mission=${m.id}&date=${date}`;
    action = !entries.length && isPlanned
      ? linkButton('Pointer', href, { kind: 'primary', className: 'btn-small' })
      : linkButton('+', href, { kind: 'secondary', className: 'btn-small', 'aria-label': `Ajouter un pointage le ${formatDateFr(date)}` });
  }
  return h('li', { class: ['day-row', !isPlanned && 'day-off', date === ctx.today && 'is-today'] },
    h('span', { class: 'day-date' }, formatDateFr(date, { year: false })),
    h('span', { class: 'day-info' },
      entries.length
        ? entries.map((e) => h('a', { href: `#/entries/${e.id}`, class: 'day-entry' }, `${scheduleLabel(e)} · ${formatDuration(entryMinutes(e))}`))
        : h('span', { class: 'muted' }, isPlanned ? (m.plannedStart ? `prévu ${m.plannedStart}–${m.plannedEnd}` : 'prévu') : 'repos'),
      gap ? badge(`${gap > 0 ? '+' : ''}${formatDuration(gap)}`, gap > 0 ? 'info' : 'warn') : null),
    action);
}

export function detailView(ctx) {
  const { state, today } = ctx;
  const m = state.missions.find((x) => x.id === ctx.id);
  if (!m) return page({ title: 'Mission', back: '#/missions' }, empty('Mission introuvable.'));

  const entries = state.entries.filter((e) => e.missionId === m.id).sort(compareEntries);
  const byDate = new Map();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const totals = sumEntries(entries, ctx.ot);
  const plannedCount = plannedDays(m).length;
  const overlaps = overlapsFor(m, state.missions);

  // Jours affichés : toute la période, plus les jours pointés hors période.
  const days = [...new Set([...eachDay(m.startDate, m.endDate), ...byDate.keys()])].sort();
  const weeks = new Map();
  for (const d of days) {
    const k = isoWeekKey(d);
    if (!weeks.has(k)) weeks.set(k, []);
    weeks.get(k).push(d);
  }
  const currentWeek = isoWeekKey(today);

  const missing = m.plannedStart
    ? plannedDays(m).filter((d) => d <= minDate(today, m.endDate) && !byDate.has(d))
    : [];

  const fillPast = async () => {
    if (!await confirmDialog(`Créer ${missing.length} pointage(s) selon le planning (${m.plannedStart}–${m.plannedEnd}, pause ${m.plannedBreak} min) pour les jours passés non pointés ?`, { ok: 'Créer' })) return;
    ctx.mutate((s) => {
      for (const date of missing) {
        s.entries.push({ id: newId(), missionId: m.id, date, start: m.plannedStart, end: m.plannedEnd, breakMinutes: m.plannedBreak, durationMinutes: null, note: '' });
      }
    });
    toast(`${missing.length} pointage(s) créé(s).`);
  };

  const remove = async () => {
    const n = entries.length;
    if (!await confirmDialog(`Supprimer cette mission${n ? ` et ses ${n} pointage(s)` : ''} ?`, { ok: 'Supprimer', danger: true })) return;
    ctx.mutate((s) => {
      s.missions = s.missions.filter((x) => x.id !== m.id);
      s.entries = s.entries.filter((e) => e.missionId !== m.id);
    });
    toast('Mission supprimée.');
    ctx.navigate('#/missions');
  };

  return page({ title: m.position, back: '#/missions', action: h('a', { class: 'bar-action', href: `#/missions/${m.id}/edit` }, 'Modifier') },
    overlaps.length ? notice('Cette mission en chevauche d’autres :', 'warn',
      h('ul', {}, overlaps.map((o) => h('li', {}, h('a', { href: `#/missions/${o.other.id}` }, missionLabel(state, o.other)), ` (dès le ${formatDateFr(o.date)})`)))) : null,
    section(null,
      h('dl', { class: 'facts' },
        h('dt', {}, 'Statut'), h('dd', {}, statusBadge(m, today)),
        h('dt', {}, 'Agence'), h('dd', {}, h('a', { href: `#/agencies/${m.agencyId}` }, agencyName(state, m.agencyId))),
        h('dt', {}, 'Lieu'), h('dd', {}, h('a', { href: `#/sites/${m.siteId}` }, siteName(state, m.siteId))),
        h('dt', {}, 'Période'), h('dd', {}, periodText(m)),
        h('dt', {}, 'Horaires'), h('dd', {}, plannedText(m)),
        h('dt', {}, 'Jours'), h('dd', {}, workDaysText(m)),
        m.contractNumber ? [h('dt', {}, 'Contrat'), h('dd', {}, m.contractNumber)] : null,
        m.notes ? [h('dt', {}, 'Notes'), h('dd', { class: 'pre' }, m.notes)] : null)),
    section('Heures',
      h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('strong', {}, formatHours(totals.minutes)), h('span', {}, 'heures pointées')),
        h('div', { class: 'kpi' }, h('strong', {}, `${totals.days}/${plannedCount}`), h('span', {}, 'jours pointés/prévus')),
        h('div', { class: 'kpi' }, h('strong', {}, formatHours(totals.overtime)), h('span', {}, 'heures sup'))),
      h('div', { class: 'actions' },
        isPlannedDay(m, today) || (today >= m.startDate && today <= m.endDate)
          ? linkButton('Pointer aujourd’hui', `#/entries/new?mission=${m.id}&date=${today}`, { kind: 'primary' }) : null,
        missing.length ? button(`Pointer ${missing.length} jour(s) passé(s) selon le planning`, { kind: 'secondary', onClick: fillPast }) : null)),
    section('Jours',
      [...weeks.entries()].map(([week, list]) => {
        const weekMinutes = list.flatMap((d) => byDate.get(d) ?? []).reduce((s, e) => s + entryMinutes(e), 0);
        return h('details', { class: 'week', open: week === currentWeek || weeks.size <= 2 },
          h('summary', {}, `Semaine du ${formatDateFr(weekStart(list[0]), { year: false })}`, h('span', { class: 'muted' }, ` · ${formatDuration(weekMinutes)}`)),
          h('ul', { class: 'days' }, list.map((d) => dayRow(ctx, m, d, byDate.get(d) ?? []))));
      })),
    h('div', { class: 'danger-zone' }, button('Supprimer la mission', { kind: 'danger', onClick: remove })));
}

// ---------------------------------------------------------------------------
// Formulaire
// ---------------------------------------------------------------------------

export function formView(ctx) {
  const { state, today } = ctx;
  const existing = ctx.id ? state.missions.find((x) => x.id === ctx.id) : null;
  if (ctx.id && !existing) return page({ title: 'Mission', back: '#/missions' }, empty('Mission introuvable.'));
  const back = existing ? `#/missions/${existing.id}` : '#/missions';

  if (!state.agencies.length || !state.sites.length) {
    return page({ title: 'Nouvelle mission', back },
      empty('Créez d’abord au moins une agence et un lieu de travail.',
        !state.agencies.length ? linkButton('Créer une agence', '#/agencies/new?retour=mission', { kind: 'primary' }) : null,
        !state.sites.length ? linkButton('Créer un lieu', '#/sites/new?retour=mission', { kind: 'primary' }) : null));
  }

  const d = state.settings.defaults;
  const m = existing ?? {
    agencyId: state.agencies.length === 1 ? state.agencies[0].id : '',
    siteId: state.sites.length === 1 ? state.sites[0].id : '',
    position: '', startDate: today, endDate: today,
    plannedStart: d.plannedStart, plannedEnd: d.plannedEnd, plannedBreak: d.plannedBreak, workDays: d.workDays,
    status: 'auto', contractNumber: '', notes: '',
  };
  const choose = (list) => [{ value: '', label: 'Choisir…' }, ...list.map((x) => ({ value: x.id, label: x.name }))];

  const form = h('form', { class: 'form', novalidate: true },
    section('Mission',
      field('Agence', select('agencyId', choose(state.agencies), m.agencyId, { required: true })),
      field('Lieu de travail', select('siteId', choose(state.sites), m.siteId, { required: true })),
      field('Poste', input('position', m.position, { required: true, maxlength: 100, autocapitalize: 'sentences' })),
      h('div', { class: 'field-row' },
        field('Début', input('startDate', m.startDate, { type: 'date', required: true })),
        field('Fin', input('endDate', m.endDate, { type: 'date', required: true })))),
    section('Planning',
      h('div', { class: 'field-row' },
        field('Arrivée', input('plannedStart', m.plannedStart ?? '', { type: 'time' })),
        field('Départ', input('plannedEnd', m.plannedEnd ?? '', { type: 'time' }))),
      field('Pause (minutes)', input('plannedBreak', String(m.plannedBreak ?? 0), { type: 'number', inputmode: 'numeric', min: 0, max: 720, step: 5 }),
        { hint: 'Laissez les horaires vides s’ils varient. Départ avant l’arrivée = poste de nuit.' }),
      h('fieldset', { class: 'field', dataset: { field: 'workDays' } },
        h('legend', {}, 'Jours travaillés'),
        h('div', { class: 'chips' }, WEEKDAYS_LETTER.map((letter, i) => h('label', { class: 'chip' },
          h('input', { type: 'checkbox', name: 'workDays[]', value: String(i + 1), checked: m.workDays.includes(i + 1) }),
          h('span', { 'aria-label': ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'][i] }, letter)))),
        h('small', { class: 'error' }))),
    section('Suivi',
      field('Statut', select('status', ['auto', 'a_venir', 'en_cours', 'terminee'].map((s) => ({ value: s, label: STATUS_LABELS[s] })), m.status)),
      field('N° de contrat (facultatif)', input('contractNumber', m.contractNumber, { maxlength: 40, autocapitalize: 'characters' })),
      field('Notes (privées, jamais exportées vers Obsidian)', textarea('notes', m.notes, { maxlength: 2000 }))),
    h('div', { class: 'form-actions' }, button(existing ? 'Enregistrer' : 'Créer la mission', { type: 'submit', className: 'btn-block' })));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = readForm(form);
    const r = validateMission({ ...raw, id: existing?.id }, state);
    if (showErrors(form, r.errors)) return;
    const overlaps = overlapsFor(r.value, state.missions);
    if (overlaps.length) {
      const o = overlaps[0];
      const ok = await confirmDialog(`Cette mission chevauche « ${missionLabel(state, o.other)} » à partir du ${formatDateFr(o.date)}${overlaps.length > 1 ? ` (et ${overlaps.length - 1} autre(s))` : ''}. Enregistrer quand même ?`,
        { title: 'Chevauchement', ok: 'Enregistrer' });
      if (!ok) return;
    }
    ctx.mutate((s) => {
      if (existing) s.missions = s.missions.map((x) => (x.id === existing.id ? r.value : x));
      else s.missions.push(r.value);
    });
    toast(existing ? 'Mission enregistrée.' : 'Mission créée.');
    ctx.navigate(`#/missions/${r.value.id}`, { replace: true });
  });

  return page({ title: existing ? 'Modifier la mission' : 'Nouvelle mission', back }, form);
}
