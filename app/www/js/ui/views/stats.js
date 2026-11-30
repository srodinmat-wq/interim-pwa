// Statistiques : heures par mois (histogramme), par agence et par lieu.
// Une seule série par graphique → une seule teinte, pas de légende ; chaque
// barre est un bouton (valeur affichée au toucher) et un tableau est fourni.
import { h } from '../dom.js';
import { page, section, empty, linkButton } from '../components.js';
import { minutesByMonth, groupEntries, sumEntries } from '../../lib/hours.js';
import { MONTHS } from '../../lib/dates.js';
import { formatHours, formatDuration } from '../../lib/time.js';
import { agencyName, siteName } from '../format.js';

function monthChart(byMonth, year) {
  const max = Math.max(...byMonth, 1);
  const caption = h('p', { class: 'chart-caption', 'aria-live': 'polite' }, 'Touchez une barre pour voir sa valeur.');
  const bars = byMonth.map((min, i) => {
    const bar = h('span', { class: 'col-bar' });
    // Hauteur via le CSSOM (autorisé par la CSP, contrairement à l'attribut style).
    bar.style.height = `${(min / max) * 100}%`;
    const label = `${MONTHS[i]} ${year} : ${formatHours(min)} h`;
    return h('button', {
      type: 'button', class: 'col', 'aria-label': label,
      onClick: (e) => {
        caption.textContent = label;
        for (const b of e.currentTarget.parentElement.children) b.classList.remove('active');
        e.currentTarget.classList.add('active');
      },
    }, h('span', { class: 'col-track' }, bar), h('span', { class: 'col-label', 'aria-hidden': 'true' }, MONTHS[i].slice(0, 1).toUpperCase()));
  });
  return [
    h('div', { class: 'col-chart', role: 'group', 'aria-label': `Heures pointées par mois en ${year}` }, bars),
    caption,
    h('details', { class: 'table-view' }, h('summary', {}, 'Voir le tableau'),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mois'), h('th', { scope: 'col', class: 'num' }, 'Heures'))),
        h('tbody', {}, byMonth.map((min, i) => h('tr', {}, h('th', { scope: 'row' }, MONTHS[i]), h('td', { class: 'num' }, formatHours(min))))))),
  ];
}

function rankedBars(groups, labelOf) {
  if (!groups.length) return h('p', { class: 'muted pad' }, 'Aucune heure sur la période.');
  const max = Math.max(...groups.map((g) => g.minutes), 1);
  return h('ul', { class: 'ranked' }, groups.map((g) => {
    const fill = h('span', { class: 'ranked-fill' });
    fill.style.width = `${(g.minutes / max) * 100}%`;
    return h('li', {},
      h('div', { class: 'ranked-head' },
        h('span', { class: 'ranked-name' }, labelOf(g.key)),
        h('span', { class: 'ranked-value' }, `${formatHours(g.minutes)} h · ${g.days} j${g.overtime ? ` · ${formatHours(g.overtime)} h sup` : ''}`)),
      h('span', { class: 'ranked-track', 'aria-hidden': 'true' }, fill));
  }));
}

export function statsView(ctx) {
  const { state, today, params } = ctx;
  if (!state.entries.length) {
    return page({ title: 'Statistiques' }, empty('Aucune heure pointée pour le moment.', linkButton('Voir les missions', '#/missions', { kind: 'primary' })));
  }
  const years = [...new Set([...state.entries.map((e) => Number(e.date.slice(0, 4))), Number(today.slice(0, 4))])].sort((a, b) => b - a);
  const asked = Number(params.get('annee'));
  const year = years.includes(asked) ? asked : Number(today.slice(0, 4));
  const entries = state.entries.filter((e) => e.date.startsWith(`${year}-`));
  const missions = new Map(state.missions.map((m) => [m.id, m]));
  const totals = sumEntries(entries, ctx.ot);

  return page({ title: 'Statistiques' },
    h('nav', { class: 'segmented nav-seg', 'aria-label': 'Année' },
      years.slice(0, 5).map((y) => h('a', { href: `#/stats?annee=${y}`, class: y === year ? 'on' : '', 'aria-current': y === year ? 'page' : null }, String(y)))),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('strong', {}, formatHours(totals.minutes)), h('span', {}, `heures en ${year}`)),
      h('div', { class: 'kpi' }, h('strong', {}, String(totals.days)), h('span', {}, 'jours travaillés')),
      h('div', { class: 'kpi' }, h('strong', {}, formatHours(totals.overtime)), h('span', {}, 'heures sup'))),
    section('Heures par mois', monthChart(minutesByMonth(state.entries, year), year)),
    section('Par agence', rankedBars(groupEntries(entries, (e) => missions.get(e.missionId)?.agencyId, ctx.ot), (k) => agencyName(state, k))),
    section('Par lieu', rankedBars(groupEntries(entries, (e) => missions.get(e.missionId)?.siteId, ctx.ot), (k) => siteName(state, k))),
    totals.days ? h('p', { class: 'hint pad' }, `Moyenne : ${formatDuration(Math.round(totals.minutes / totals.days))} par jour travaillé.`) : null);
}
