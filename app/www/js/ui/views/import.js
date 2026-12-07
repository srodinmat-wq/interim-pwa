// Import de missions depuis le Calendrier iOS (via le raccourci « Envoyer à Intérim »
// et le presse-papiers, ou un fichier .ics). Voir lib/calendar-import.js.
import { h } from '../dom.js';
import {
  page, card, button, notice, toast, textarea,
} from '../components.js';
import { icon } from '../icons.js';
import { parseCalendarText, buildDrafts, materializeDrafts } from '../../lib/calendar-import.js';
import { formatDateFr, WEEKDAYS_SHORT } from '../../lib/dates.js';

// Brouillons en mémoire uniquement (effacés au verrouillage).
let drafts = null;
let rejected = [];
let eventCount = 0;
export function resetImport() { drafts = null; rejected = []; eventCount = 0; }

const MAX_TEXT = 500_000;

function analyse(ctx, text) {
  if (!text || !text.trim()) { toast('Rien à importer : le presse-papiers est vide.', 'error'); return; }
  if (text.length > MAX_TEXT) { toast('Texte trop long.', 'error'); return; }
  const parsed = parseCalendarText(text);
  eventCount = parsed.events.length;
  rejected = parsed.rejected;
  drafts = buildDrafts(parsed.events, ctx.state).map((d) => ({ ...d, selected: !d.exists }));
  if (!drafts.length) {
    toast(rejected.length ? 'Format non reconnu : vérifiez le raccourci (voir le guide ci-dessous).' : 'Aucun événement trouvé.', 'error');
    drafts = null;
  }
  ctx.navigate('#/import', { replace: true });
}

const shortcutSteps = () => h('details', { class: 'card disclosure' },
  h('summary', {}, icon('info'), ' Créer le raccourci iOS (une seule fois)'),
  h('ol', { class: 'steps' },
    h('li', {}, 'Dans Calendrier, créez un calendrier « Intérim » et ajoutez-y vos missions. Titre conseillé : « Poste @ Lieu (Agence) », par exemple « Cariste @ Entrepôt Nord (Adecco) ».'),
    h('li', {}, 'Ouvrez l’app Raccourcis → + → ajoutez « Rechercher des événements de calendrier » : Calendrier est Intérim, Date de début est dans les 60 prochains jours.'),
    h('li', {}, 'Ajoutez « Répéter avec chaque élément », puis dedans « Texte » : Titre | Date de début | Date de fin | Lieu (insérez les variables de l’élément ; pour les dates, choisissez le format ISO 8601 avec l’heure).'),
    h('li', {}, 'Après la répétition : « Combiner le texte » (avec Nouvelles lignes), puis « Copier dans le presse-papiers ». Nommez le raccourci « Envoyer à Intérim ».'),
    h('li', {}, 'Facultatif : Automatisation → Heure de la journée (ex. 7 h) → Exécuter immédiatement → « Envoyer à Intérim ». Vos événements sont alors prêts chaque matin.'),
    h('li', {}, 'Ensuite, ouvrez Intérim → bouton + → Importer depuis Calendrier → Coller.')),
  h('p', { class: 'hint' }, 'Guide détaillé : docs/RACCOURCI-CALENDRIER.md. Une PWA ne peut pas lire le Calendrier d’iOS directement : ce raccourci reste 100 % local.'));

function intro(ctx) {
  const fileInput = h('input', { type: 'file', accept: '.ics,text/calendar', hidden: true });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    if (!f) return;
    if (f.size > MAX_TEXT) { toast('Fichier trop volumineux.', 'error'); return; }
    analyse(ctx, await f.text());
  });
  const manual = textarea('manual', '', { rows: 5, placeholder: 'Cariste @ Entrepôt Nord (Adecco) | 2026-12-08T08:00 | 2026-12-08T16:00 | ZI Nord, Lyon', 'aria-label': 'Texte à importer' });
  return [
    card(
      h('div', { class: 'feature' },
        h('span', { class: 'feature-icon', 'aria-hidden': 'true' }, icon('calendar')),
        h('h2', {}, 'Tes missions du Calendrier, en un geste'),
        h('p', { class: 'muted' }, 'Lance ton raccourci « Envoyer à Intérim » (ou laisse l’automatisation le faire), puis colle ici. Les agences et lieux inconnus seront créés.')),
      h('div', { class: 'stack' },
        button([icon('import'), ' Coller depuis le presse-papiers'], {
          kind: 'primary', className: 'btn-block',
          onClick: async () => {
            try { analyse(ctx, await navigator.clipboard.readText()); } catch { toast('Accès au presse-papiers refusé. Utilisez la saisie manuelle.', 'error'); }
          },
        }),
        button('Choisir un fichier .ics', { kind: 'secondary', className: 'btn-block', onClick: () => fileInput.click() }),
        fileInput)),
    h('details', { class: 'card disclosure' },
      h('summary', {}, icon('pencil'), ' Coller ou saisir manuellement'),
      manual,
      button('Analyser', { kind: 'secondary', className: 'btn-block', onClick: () => analyse(ctx, manual.value) })),
    shortcutSteps(),
  ];
}

function optionList(list, chosenId, newName) {
  const opts = [h('option', { value: '' }, 'Choisir…')];
  if (newName && !chosenId) opts.push(h('option', { value: `new:${newName}`, selected: true }, `Créer « ${newName} »`));
  for (const x of list) opts.push(h('option', { value: `id:${x.id}`, selected: x.id === chosenId }, x.name));
  return opts;
}

function draftCard(ctx, d) {
  const { state } = ctx;
  const days = d.workDays.map((n) => WEEKDAYS_SHORT[n - 1]).join(' ');
  const period = d.startDate === d.endDate ? formatDateFr(d.startDate) : `du ${formatDateFr(d.startDate, { year: false })} au ${formatDateFr(d.endDate)}`;
  const check = h('input', { type: 'checkbox', checked: d.selected, 'aria-label': `Importer ${d.position}` });
  check.addEventListener('change', () => { d.selected = check.checked; });
  const pos = h('input', { type: 'text', value: d.position, maxlength: 100, 'aria-label': 'Poste' });
  pos.addEventListener('change', () => { d.position = pos.value; });
  const ag = h('select', { 'aria-label': 'Agence' }, optionList(state.agencies, d.agencyId, d.agencyName));
  ag.addEventListener('change', () => {
    const [kind, ...rest] = ag.value.split(':');
    d.agencyId = kind === 'id' ? rest.join(':') : null;
    if (kind === 'new') d.agencyName = rest.join(':');
    if (!ag.value) { d.agencyId = null; d.agencyName = ''; }
  });
  const site = h('select', { 'aria-label': 'Lieu' }, optionList(state.sites, d.siteId, d.siteName));
  site.addEventListener('change', () => {
    const [kind, ...rest] = site.value.split(':');
    d.siteId = kind === 'id' ? rest.join(':') : null;
    if (kind === 'new') d.siteName = rest.join(':');
    if (!site.value) { d.siteId = null; d.siteName = ''; }
  });
  return h('li', { class: ['card', 'draft', d.exists && 'draft-exists'] },
    h('label', { class: 'draft-head' }, check, h('span', { class: 'draft-title' }, period),
      d.exists ? h('span', { class: 'chip chip-done' }, 'Déjà au planning') : h('span', { class: 'chip chip-upcoming' }, `${d.dates.length} jour(s)`)),
    h('p', { class: 'muted draft-meta' }, `${d.plannedStart ? `${d.plannedStart}–${d.plannedEnd}` : 'Journée entière'} · ${days}`),
    h('div', { class: 'draft-fields' },
      h('label', {}, h('span', {}, 'Poste'), pos),
      h('label', {}, h('span', {}, 'Agence'), ag),
      h('label', {}, h('span', {}, 'Lieu'), site)));
}

function results(ctx) {
  const errorBox = h('div', {});
  const create = () => {
    const chosen = drafts.filter((d) => d.selected);
    if (!chosen.length) { toast('Aucune mission sélectionnée.', 'error'); return; }
    const r = materializeDrafts(ctx.state, chosen);
    if (r.errors.length) {
      errorBox.replaceChildren(notice('Complétez ces missions :', 'error', h('ul', {}, r.errors.map((e) => h('li', {}, e)))));
      return;
    }
    ctx.mutate((s) => {
      s.agencies.push(...r.agencies);
      s.sites.push(...r.sites);
      s.missions.push(...r.missions);
    });
    resetImport();
    toast(`${r.missions.length} mission(s) ajoutée(s) au planning.`);
    ctx.navigate('#/missions', { replace: true });
  };
  return [
    h('p', { class: 'muted pad' }, `${eventCount} événement(s) lus → ${drafts.length} mission(s). Vérifiez l’agence et le lieu, puis ajoutez.`),
    rejected.length ? notice(`${rejected.length} ligne(s) ignorée(s) (date illisible).`, 'warn') : null,
    h('ul', { class: 'drafts' }, drafts.map((d) => draftCard(ctx, d))),
    errorBox,
    h('div', { class: 'form-actions stack' },
      button('Ajouter au planning', { kind: 'primary', className: 'btn-block', onClick: create }),
      button('Recommencer', { kind: 'secondary', className: 'btn-block', onClick: () => { resetImport(); ctx.navigate('#/import', { replace: true }); } })),
  ];
}

export function importView(ctx) {
  return page({ title: 'Importer', back: '#/accueil' }, drafts ? results(ctx) : intro(ctx));
}
