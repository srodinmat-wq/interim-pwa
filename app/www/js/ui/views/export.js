// Exports : Obsidian (lien obsidian:// ou partage de fichier .md), CSV, calendrier .ics.
// L'application ne lit jamais le coffre Obsidian : elle ne fait qu'y envoyer des notes.
import { h } from '../dom.js';
import { page, section, button, linkButton, notice, toast } from '../components.js';
import { markdownFiles, shareFiles, makeFile, copyText } from '../share.js';
import {
  buildMonthNote, buildMissionNote, monthNotePath, missionNotePath,
} from '../../lib/markdown.js';
import { planObsidianExport } from '../../lib/obsidian.js';
import { buildEntriesCsv } from '../../lib/csv.js';
import { buildIcs } from '../../lib/ics.js';
import { entriesInMonth, missionsInMonth, sumEntries } from '../../lib/hours.js';
import {
  isValidMonthKey, monthKey, addMonths, monthLabel, monthStart, monthEnd,
} from '../../lib/dates.js';
import { formatHours } from '../../lib/time.js';
import * as session from '../../session.js';
import { agencyName, siteName } from '../format.js';

const baseName = (path) => path.split('/').pop();

/**
 * Détection d'échec d'ouverture : si la page est toujours visible 2,5 s après
 * le toucher, Obsidian ne s'est pas ouvert (lien non pris en charge, app absente…).
 * Si Obsidian s'ouvre, l'app passe en arrière-plan et se verrouille.
 */
function watchOpening(onFail) {
  let left = false;
  const onHide = () => { if (document.visibilityState === 'hidden') left = true; };
  document.addEventListener('visibilitychange', onHide);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onHide);
    if (!left && !session.isLocked()) onFail();
  }, 2500);
}

/** Boutons d'envoi d'une note : lien(s) obsidian://, partage du fichier, copie. */
function sendBlock(ob, path, content, { compact = false } = {}) {
  const plan = planObsidianExport(ob, path, content);
  const fallback = h('div', { hidden: true },
    notice('Obsidian ne s’est pas ouvert ? Partagez le fichier puis choisissez « Enregistrer dans Fichiers » → iCloud Drive → Obsidian → votre coffre → dossier Missions.', 'info'));
  const share = async () => {
    const res = await shareFiles(markdownFiles([{ name: baseName(path), content }]), baseName(path));
    if (res === 'downloaded') toast('Fichier téléchargé.');
  };
  const link = (label, uri, kind = 'primary') => h('a', {
    class: ['btn', `btn-${kind}`, compact && 'btn-small'], href: uri,
    onClick: () => watchOpening(() => { fallback.hidden = false; }),
  }, label);

  const parts = [];
  if (plan.kind === 'no-vault') {
    parts.push(notice('Indiquez le nom de votre coffre Obsidian dans les Réglages pour envoyer directement.', 'info', ' ', h('a', { href: '#/settings' }, 'Réglages')));
  } else if (plan.kind === 'single') {
    parts.push(link(compact ? 'Envoyer' : 'Envoyer vers Obsidian', plan.uris[0]));
  } else if (plan.kind === 'split') {
    parts.push(
      notice(`Contenu trop long pour un seul lien : envoi en ${plan.uris.length} parties (la première remplace la note, les suivantes la complètent). Après chaque partie, revenez ici et déverrouillez l’app pour envoyer la suivante. Le partage de fichier est plus simple.`, 'info'),
      h('div', { class: 'actions' }, plan.uris.map((u, i) => link(`Partie ${i + 1}/${plan.uris.length}`, u, i === 0 ? 'primary' : 'secondary'))),
    );
  } else {
    parts.push(notice(`Trop long pour un lien obsidian:// (limite réglée à ${ob.maxUriLength} caractères${ob.advancedEnabled ? '' : ' ; le découpage nécessite Advanced URI'}). Utilisez le partage de fichier.`, 'info'));
  }
  parts.push(h('div', { class: 'actions' },
    button(compact ? 'Partager .md' : 'Partager le fichier .md', { kind: plan.kind === 'single' ? 'secondary' : 'primary', className: compact && 'btn-small', onClick: share }),
    compact ? null : button('Copier le texte', {
      kind: 'secondary',
      onClick: async () => {
        try { await copyText(content); toast('Markdown copié.'); } catch { toast('Copie impossible.', 'error'); }
      },
    })));
  parts.push(fallback);
  return parts;
}

export function exportView(ctx) {
  const { state, today, params } = ctx;
  const ob = state.settings.obsidian;
  const month = isValidMonthKey(params.get('mois') ?? '') ? params.get('mois') : monthKey(today);
  const path = monthNotePath(month);
  const md = buildMonthNote(state, month, ctx.ot, today);
  const monthEntries = entriesInMonth(state.entries, month);
  const monthMissions = missionsInMonth(state.missions, month);
  const totals = sumEntries(monthEntries, ctx.ot);
  const nav = (m) => `#/export?mois=${m}`;

  const detail = ob.exportDetail ? section('Fiches mission (Missions/Detail/)',
    monthMissions.length ? [
      h('ul', { class: 'list' }, monthMissions.map((m) => {
        const agency = state.agencies.find((a) => a.id === m.agencyId);
        const site = state.sites.find((s) => s.id === m.siteId);
        const notePath = missionNotePath(m, agency, site);
        return h('li', { class: 'export-item' },
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, `${siteName(state, m.siteId)} — ${agencyName(state, m.agencyId)}`), h('span', { class: 'row-sub' }, baseName(notePath))),
          h('div', { class: 'actions' }, sendBlock(ob, notePath, buildMissionNote(state, m, ctx.ot, today), { compact: true })));
      })),
      h('div', { class: 'actions pad' }, button(`Partager les ${monthMissions.length} fiche(s) en une fois`, {
        kind: 'secondary',
        onClick: async () => {
          const files = markdownFiles(monthMissions.map((m) => ({
            name: baseName(missionNotePath(m, state.agencies.find((a) => a.id === m.agencyId), state.sites.find((s) => s.id === m.siteId))),
            content: buildMissionNote(state, m, ctx.ot, today),
          })));
          await shareFiles(files, 'Fiches mission');
        },
      })),
    ] : h('p', { class: 'muted pad' }, 'Aucune mission ce mois-ci.')) : null;

  const csvExport = (from, to, name) => async () => {
    const csv = buildEntriesCsv(state, { from, to }, ctx.ot, today);
    const res = await shareFiles([makeFile(csv, name, 'text/csv')], name);
    if (res === 'downloaded') toast('Fichier téléchargé.');
  };
  const year = month.slice(0, 4);

  return page({ title: 'Exporter', back: '#/profil' },
    h('div', { class: 'cal-nav' },
      h('a', { class: 'btn btn-secondary btn-small', href: nav(addMonths(month, -1)), 'aria-label': 'Mois précédent' }, '‹'),
      h('h2', { class: 'cal-title' }, monthLabel(month)),
      h('a', { class: 'btn btn-secondary btn-small', href: nav(addMonths(month, 1)), 'aria-label': 'Mois suivant' }, '›')),

    section('Obsidian',
      h('p', { class: 'pad' }, h('strong', {}, path), h('br'),
        `${formatHours(totals.minutes)} h pointées · ${monthMissions.length} mission(s) · ${totals.days} jour(s)`),
      h('p', { class: 'hint pad' }, ob.advancedEnabled
        ? 'Écriture via Advanced URI : la note du mois est remplacée à chaque envoi.'
        : 'Création via obsidian://new. Si la note existe déjà, Obsidian peut créer une copie : pour la remplacer, activez Advanced URI dans les Réglages (après avoir vérifié sa syntaxe).'),
      h('div', { class: 'pad' }, sendBlock(ob, path, md)),
      h('details', { class: 'preview' }, h('summary', {}, 'Aperçu de la note (seules les données ci-dessous sont envoyées)'), h('pre', {}, md))),
    detail,

    section('Tableur (CSV)',
      h('p', { class: 'hint pad' }, 'Séparateur « ; », décimales à virgule. Les cellules commençant par = + - @ sont neutralisées.'),
      h('div', { class: 'actions pad' },
        button(`CSV de ${monthLabel(month)}`, { kind: 'secondary', onClick: csvExport(monthStart(month), monthEnd(month), `interim-${month}.csv`) }),
        button(`CSV de l’année ${year}`, { kind: 'secondary', onClick: csvExport(`${year}-01-01`, `${year}-12-31`, `interim-${year}.csv`) }))),

    section('Rappels dans Calendrier (.ics)',
      h('p', { class: 'hint pad' }, 'Ajoute vos jours de mission à venir dans l’app Calendrier, avec une alarme la veille et une heure avant. C’est le moyen fiable d’être prévenu même app fermée (voir README).'),
      h('div', { class: 'actions pad' }, button('Exporter les missions à venir', {
        kind: 'secondary',
        onClick: async () => {
          const ics = buildIcs(state, { from: today, today });
          const res = await shareFiles([makeFile(ics, 'missions-interim.ics', 'text/calendar')], 'Missions intérim');
          if (res === 'downloaded') toast('Fichier téléchargé : ouvrez-le pour l’ajouter au calendrier.');
        },
      })),
      h('p', { class: 'center' }, linkButton('Régler les rappels', '#/settings', { kind: 'link' }))));
}
