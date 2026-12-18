// Carte « Remplissage du mois » de l'onglet Planning : heures prévues (et
// effectuées) par rapport à la base mensuelle (151 h par défaut, Réglages).
import { h } from './dom.js';
import { monthPlan, monthFill } from '../lib/hours.js';
import { monthLabel } from '../lib/dates.js';
import { formatHours } from '../lib/time.js';

export function fillCard(state, month, today) {
  const plan = monthPlan(state, month, today);
  const baseHours = state.settings.monthlyBase;
  const f = monthFill(plan, baseHours);
  // Largeurs via le CSSOM (autorisé par la CSP, contrairement à l'attribut style).
  const planned = h('span', { class: 'fill-planned' });
  planned.style.width = `${Math.min(100, f.plannedPct)}%`;
  const done = h('span', { class: 'fill-done' });
  done.style.width = `${Math.min(100, f.donePct)}%`;
  const status = f.over
    ? `${formatHours(f.over)} h prévues au-delà de la base`
    : f.missing ? `Il manque ${formatHours(f.missing)} h pour atteindre ${formatHours(f.base)} h` : 'Base atteinte';

  return h('section', { class: 'card fill-card', 'aria-label': `Remplissage de ${monthLabel(month)}` },
    h('div', { class: 'fill-head' },
      h('div', {},
        h('p', { class: 'eyebrow' }, `Remplissage · ${monthLabel(month)}`),
        h('p', { class: 'fill-status' }, status)),
      h('strong', { class: ['fill-pct', f.plannedPct >= 100 && 'full'] }, `${f.plannedPct} %`)),
    h('div', {
      class: 'fill-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100',
      'aria-valuenow': String(Math.min(100, f.plannedPct)),
      'aria-label': `Heures prévues : ${f.plannedPct} % de la base de ${baseHours} h`,
    }, planned, done),
    h('ul', { class: 'fill-legend' },
      h('li', {}, h('span', { class: 'legend-dot dot-planned', 'aria-hidden': 'true' }), `Prévu ${formatHours(plan.planned)} h`),
      h('li', {}, h('span', { class: 'legend-dot dot-done', 'aria-hidden': 'true' }), `Effectué ${formatHours(plan.done)} h (${f.donePct} %)`),
      h('li', {}, `Base ${formatHours(f.base)} h`)));
}
