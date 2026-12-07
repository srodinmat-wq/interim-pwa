// Statistiques, pensées pour se lire en quelques secondes :
//  1. récapitulatif du mois choisi : heures prévues, effectuées, reste (ou écart) ;
//  2. courbe des heures effectuées sur les 12 derniers mois ;
//  3. répartition du mois par agence et par lieu.
// Une seule série par graphique → une seule teinte, pas de légende ; valeurs
// écrites en clair, point touché = valeur affichée, tableau en repli.
import { h, svg } from '../dom.js';
import { page, section, empty, linkButton, ring } from '../components.js';
import {
  monthPlan, monthlySeries, entriesInMonth, groupEntries, sumEntries,
} from '../../lib/hours.js';
import { isValidMonthKey, monthKey, addMonths, monthLabel, MONTHS } from '../../lib/dates.js';
import { formatHours } from '../../lib/time.js';
import { agencyName, siteName } from '../format.js';

const SHORT_MONTHS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const hoursText = (min) => `${formatHours(min)} h`;
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Totaux longs arrondis à l'heure : plus lisible qu'une fausse précision au centième.
const roundHours = (min) => `${Math.round(min / 60).toLocaleString('fr-FR')} h`;

// ---------------------------------------------------------------------------
// 1. Récapitulatif du mois
// ---------------------------------------------------------------------------

function legendRow(cls, label, value) {
  return h('li', {}, h('span', { class: ['legend-dot', cls], 'aria-hidden': 'true' }), h('span', { class: 'legend-label' }, label), h('strong', {}, value));
}

/** Donut « effectué / prévu » du mois, légende chiffrée (image d'inspiration n° 3). */
function recapCard(state, plan, overtime, when) {
  const pct = plan.planned ? Math.round((plan.done / plan.planned) * 100) : null;
  const gap = plan.done - plan.planned;
  const sign = gap > 0 ? '+' : gap < 0 ? '\u2212' : '';
  return h('section', { class: 'card stats-card', 'aria-label': `Récapitulatif de ${monthLabel(plan.month)}` },
    h('div', { class: 'stats-top' },
      h('p', { class: 'eyebrow' }, when === 'current' ? 'Mois en cours' : when === 'past' ? 'Bilan du mois' : 'Mois à venir'),
      when === 'current' ? h('span', { class: 'chip chip-ongoing' }, 'En cours') : when === 'past' ? h('span', { class: 'chip chip-done' }, 'Terminé') : h('span', { class: 'chip chip-upcoming' }, 'À venir')),
    h('div', { class: 'donut-row' },
      ring([{ value: plan.done, className: 'part-done' }], Math.max(plan.planned, plan.done), {
        size: 140, stroke: 16,
        label: pct === null ? 'Aucune heure prévue' : `${pct} % des heures prévues effectuées`,
        center: [h('strong', {}, pct === null ? '—' : `${pct} %`), h('span', {}, 'du prévu')],
      }),
      h('ul', { class: 'legend-list' },
        legendRow('dot-done', 'Effectuées', hoursText(plan.done)),
        when === 'past'
          ? legendRow('dot-track', 'Écart', `${sign}${formatHours(Math.abs(gap))} h`)
          : legendRow('dot-track', 'Reste prévu', hoursText(plan.remaining)),
        legendRow('dot-outline', 'Prévues', hoursText(plan.planned)),
        legendRow('dot-extra', 'Heures sup', hoursText(overtime)))),
    h('p', { class: 'stats-foot muted' }, `${plan.workedDays} jour(s) travaillé(s) sur ${plan.plannedDays} prévu(s)`),
    plan.withoutSchedule.length
      ? h('p', { class: 'hint' }, `${plan.withoutSchedule.length} mission(s) sans horaires ne sont pas comptées dans le prévu : `,
        plan.withoutSchedule.map((m, i) => [i ? ', ' : '', h('a', { href: `#/missions/${m.id}` }, `${m.position} — ${siteName(state, m.siteId)}`)]))
      : null);
}

// ---------------------------------------------------------------------------
// 2. Courbe des 12 derniers mois
// ---------------------------------------------------------------------------

/** Graduation « ronde » de l'axe des heures (au plus 4 intervalles). */
function niceScale(maxHours) {
  const steps = [5, 10, 20, 25, 50, 100, 200];
  const step = steps.find((s) => maxHours / s <= 4) ?? 250;
  return { step, max: Math.max(step, Math.ceil(maxHours / step) * step) };
}

function lineChart(series, currentMonth) {
  const W = 340;
  const H = 200;
  const left = 38;
  const right = 14;
  const top = 26;
  const bottom = 34;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const hours = series.map((p) => p.minutes / 60);
  const { step, max } = niceScale(Math.max(...hours, 0));
  const x = (i) => left + (i * plotW) / (series.length - 1);
  const y = (v) => top + plotH * (1 - v / max);
  const last = series.length - 1;
  const lastIsCurrent = series[last].month === currentMonth;

  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, class: 'line-chart', role: 'img',
    'aria-label': `Heures effectuées de ${monthLabel(series[0].month)} à ${monthLabel(series[last].month)}. Dernier mois : ${hoursText(series[last].minutes)}.`,
  });

  // Grille et axe des heures (discrets).
  for (let v = 0; v <= max; v += step) {
    root.append(
      svg('line', { x1: left, x2: W - right, y1: y(v), y2: y(v), class: v === 0 ? 'lc-base' : 'lc-grid' }),
      svg('text', { x: left - 6, y: y(v) + 4, class: 'lc-axis', 'text-anchor': 'end' }, document.createTextNode(`${v} h`)),
    );
  }
  // Mois (et année sous janvier).
  series.forEach((p, i) => {
    const m = Number(p.month.slice(5, 7));
    root.append(svg('text', { x: x(i), y: H - bottom + 16, class: 'lc-axis', 'text-anchor': 'middle' }, document.createTextNode(SHORT_MONTHS[m - 1])));
    if (m === 1 || i === 0) root.append(svg('text', { x: x(i), y: H - bottom + 29, class: 'lc-axis lc-year', 'text-anchor': 'middle' }, document.createTextNode(p.month.slice(0, 4))));
  });

  // Courbe : trait plein ; dernier segment en pointillé si le mois est en cours (incomplet).
  const pts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.minutes / 60).toFixed(1)}`);
  const solidEnd = lastIsCurrent ? last - 1 : last;
  root.append(svg('polyline', { points: pts.slice(0, solidEnd + 1).join(' '), class: 'lc-line' }));
  if (lastIsCurrent) root.append(svg('polyline', { points: pts.slice(last - 1).join(' '), class: 'lc-line lc-partial' }));

  // Points (≥ 8 px) et étiquette de la dernière valeur uniquement.
  const dots = series.map((p, i) => svg('circle', {
    cx: x(i), cy: y(p.minutes / 60), r: 4.5, class: ['lc-dot', i === last && lastIsCurrent ? 'lc-dot-partial' : ''].join(' ').trim(),
  }));
  root.append(...dots);
  root.append(svg('text', {
    x: Math.min(x(last), W - right - 2), y: y(series[last].minutes / 60) - 10, class: 'lc-label', 'text-anchor': 'end',
  }, document.createTextNode(`${hoursText(series[last].minutes)}${lastIsCurrent ? ' (en cours)' : ''}`)));

  // Zones tactiles larges (une colonne par mois) : la valeur s'affiche sous le graphique.
  const caption = h('p', { class: 'chart-caption', 'aria-live': 'polite' }, 'Touchez un mois pour voir ses heures.');
  const colW = plotW / (series.length - 1);
  series.forEach((p, i) => {
    const hit = svg('rect', { x: x(i) - colW / 2, y: top - 10, width: colW, height: plotH + 20, class: 'lc-hit' });
    hit.addEventListener('click', () => {
      dots.forEach((d) => d.classList.remove('lc-active'));
      dots[i].classList.add('lc-active');
      caption.textContent = `${capitalize(monthLabel(p.month))} : ${hoursText(p.minutes)} effectuées${p.month === currentMonth ? ' (mois en cours)' : ''}`;
    });
    root.append(hit);
  });

  const withHours = series.filter((p) => p.minutes > 0);
  const total = series.reduce((s, p) => s + p.minutes, 0);
  return [
    h('div', { class: 'chart-wrap' }, root),
    caption,
    h('p', { class: 'hint pad center' },
      `Total sur 12 mois : ${roundHours(total)}${withHours.length ? ` · moyenne ${roundHours(total / withHours.length)} par mois travaillé` : ''}`),
    h('details', { class: 'table-view' }, h('summary', {}, 'Voir le tableau'),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mois'), h('th', { scope: 'col', class: 'num' }, 'Heures effectuées'))),
        h('tbody', {}, [...series].reverse().map((p) => h('tr', {},
          h('th', { scope: 'row' }, `${MONTHS[Number(p.month.slice(5, 7)) - 1]} ${p.month.slice(0, 4)}`),
          h('td', { class: 'num' }, formatHours(p.minutes))))))),
  ];
}

// ---------------------------------------------------------------------------
// 3. Répartition du mois
// ---------------------------------------------------------------------------

function rankedBars(groups, labelOf) {
  if (!groups.length) return h('p', { class: 'muted pad' }, 'Aucune heure ce mois-ci.');
  const max = Math.max(...groups.map((g) => g.minutes), 1);
  return h('ul', { class: 'ranked' }, groups.map((g) => {
    const fill = h('span', { class: 'ranked-fill' });
    fill.style.width = `${(g.minutes / max) * 100}%`;
    return h('li', {},
      h('div', { class: 'ranked-head' },
        h('span', { class: 'ranked-name' }, labelOf(g.key)),
        h('span', { class: 'ranked-value' }, `${hoursText(g.minutes)} · ${g.days} j`)),
      h('span', { class: 'ranked-track', 'aria-hidden': 'true' }, fill));
  }));
}

// ---------------------------------------------------------------------------
// Écran
// ---------------------------------------------------------------------------

export function statsView(ctx) {
  const { state, today, params } = ctx;
  if (!state.missions.length && !state.entries.length) {
    return page({ title: 'Statistiques', large: true }, empty('Aucune mission ni heure pour le moment.', linkButton('Créer une mission', '#/missions/new', { kind: 'primary' })));
  }
  const current = monthKey(today);
  const month = isValidMonthKey(params.get('mois') ?? '') ? params.get('mois') : current;
  const when = month === current ? 'current' : month < current ? 'past' : 'future';
  const plan = monthPlan(state, month, today);
  const monthEntries = entriesInMonth(state.entries, month);
  const overtime = sumEntries(monthEntries, ctx.ot).overtime;
  const missions = new Map(state.missions.map((m) => [m.id, m]));
  const nav = (m) => `#/stats?mois=${m}`;

  return page({ title: 'Statistiques', large: true },
    h('div', { class: 'cal-nav' },
      h('a', { class: 'btn btn-secondary btn-small', href: nav(addMonths(month, -1)), 'aria-label': 'Mois précédent' }, '‹'),
      h('h2', { class: 'cal-title' }, monthLabel(month)),
      h('a', { class: 'btn btn-secondary btn-small', href: nav(addMonths(month, 1)), 'aria-label': 'Mois suivant' }, '›')),
    when !== 'current' ? h('p', { class: 'center' }, h('a', { href: nav(current) }, 'Revenir au mois en cours')) : null,
    recapCard(state, plan, overtime, when),
    section('Évolution sur 12 mois', lineChart(monthlySeries(state.entries, month, 12), current)),
    section(`Par agence — ${monthLabel(month)}`, rankedBars(groupEntries(monthEntries, (e) => missions.get(e.missionId)?.agencyId), (k) => agencyName(state, k))),
    section(`Par lieu — ${monthLabel(month)}`, rankedBars(groupEntries(monthEntries, (e) => missions.get(e.missionId)?.siteId), (k) => siteName(state, k))));
}
