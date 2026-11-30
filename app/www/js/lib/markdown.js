// Génération des notes Markdown pour Obsidian.
//
// Les notes sont en clair : on n'y écrit QUE des dates, horaires, heures,
// noms de lieux, noms d'agences et statuts. Jamais de contact, d'adresse,
// de poste, de numéro de contrat ni de note libre.

import { cleanText } from './validate.js';
import {
  entriesInMonth, missionsInMonth, entryMinutes, effectiveStatus, compareEntries,
} from './hours.js';
import { monthLabel, WEEKDAYS_SHORT } from './dates.js';
import { formatHours, hoursNumber, crossesMidnight } from './time.js';
import { STATUS_LABELS, OVERTIME_SCOPES, byId } from './model.js';

/**
 * Échappe un texte libre pour l'insérer dans du Markdown Obsidian
 * (cellule de tableau, titre, élément de liste) :
 *  - & < > deviennent des entités (pas de HTML interprété) ;
 *  - \ ` * _ [ ] # | ~ = $ % ^ sont précédés d'une barre oblique inverse
 *    (pas d'emphase, de lien [[…]], de #tag, de colonne de tableau, de
 *    surlignage ==…==, de formule $…$, de commentaire %%…%% ni de ^bloc) ;
 *  - retours à la ligne et caractères invisibles supprimés.
 */
export function escapeMd(value) {
  return cleanText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]#|~=$%^]/g, (c) => `\\${c}`);
}

/** Chaîne YAML entre guillemets doubles (le JSON est du YAML valide). */
export function yamlString(value) {
  return JSON.stringify(cleanText(value));
}

/**
 * Partie de tag Obsidian dérivée d'un nom : lettres, chiffres, _ et -.
 * « Adecco Lyon / Part-Dieu » → « Adecco-Lyon-Part-Dieu ».
 */
export function tagSlug(name) {
  const s = cleanText(name)
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'sans-nom';
}

/** Nom de fichier sûr pour Obsidian, iCloud Drive et le partage iOS. */
export function safeFileName(value, max = 80) {
  let s = cleanText(value)
    .replace(/[\\/:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  s = [...s].slice(0, max).join('').trim();
  return s || 'sans-nom';
}

export const monthNotePath = (month) => `Missions/${month}.md`;

export function missionNotePath(mission, agency, site) {
  const a = safeFileName(agency?.name ?? 'Agence', 40);
  const s = safeFileName(site?.name ?? 'Lieu', 40);
  return `Missions/Detail/${mission.startDate} ${a} - ${s} (${mission.id.slice(0, 6)}).md`;
}

/** « 08:00–16:00 (pause 30 min) », « 22:00–06:00 (+1 j) » ou « durée saisie ». */
export function scheduleLabel(entry) {
  if (Number.isInteger(entry.durationMinutes)) return 'durée saisie';
  const extra = [];
  if (crossesMidnight(entry.start, entry.end)) extra.push('+1 j');
  if (entry.breakMinutes) extra.push(`pause ${entry.breakMinutes} min`);
  return `${entry.start}–${entry.end}${extra.length ? ` (${extra.join(', ')})` : ''}`;
}

const fmtThreshold = (h) => String(h).replace('.', ',');

/**
 * Note mensuelle `Missions/AAAA-MM.md`.
 * - heures_totales : somme des heures pointées dans le mois ;
 * - nb_missions : missions dont la période recoupe le mois ;
 * - une ligne de tableau par jour pointé.
 */
export function buildMonthNote(state, month, ot, today) {
  const agencies = byId(state.agencies);
  const sites = byId(state.sites);
  const missions = byId(state.missions);
  const rows = entriesInMonth(state.entries, month);
  const monthMissions = missionsInMonth(state.missions, month);
  let total = 0;
  let totalOt = 0;

  const table = [];
  for (const e of rows) {
    const m = missions.get(e.missionId);
    const worked = entryMinutes(e);
    const extra = ot.byEntry.get(e.id)?.overtime ?? 0;
    total += worked;
    totalOt += extra;
    table.push(`| ${e.date} | ${escapeMd(agencies.get(m?.agencyId)?.name ?? '?')} | ${escapeMd(sites.get(m?.siteId)?.name ?? '?')} | ${scheduleLabel(e)} | ${formatHours(worked)} | ${formatHours(extra)} |`);
  }

  const lines = [
    '---',
    `mois: ${yamlString(month)}`,
    `heures_totales: ${hoursNumber(total)}`,
    `nb_missions: ${monthMissions.length}`,
    '---',
    '',
    `# Missions — ${monthLabel(month)}`,
    '',
  ];
  if (table.length) {
    lines.push(
      '| Date | Agence | Lieu | Horaires | Heures | Heures sup |',
      '| --- | --- | --- | --- | ---: | ---: |',
      ...table,
      `| **Total** | | | | **${formatHours(total)}** | **${formatHours(totalOt)}** |`,
    );
  } else {
    lines.push('_Aucune heure pointée ce mois-ci._');
  }
  lines.push('', '## Missions du mois', '');
  if (monthMissions.length) {
    for (const m of monthMissions) {
      lines.push(`- ${escapeMd(agencies.get(m.agencyId)?.name ?? '?')} — ${escapeMd(sites.get(m.siteId)?.name ?? '?')} : du ${m.startDate} au ${m.endDate} — ${STATUS_LABELS[effectiveStatus(m, today)]}`);
    }
  } else {
    lines.push('_Aucune mission._');
  }
  const { threshold1, threshold2, scope } = state.settings.overtime;
  lines.push(
    '',
    `> Heures sup : décompte par semaine (lundi–dimanche) au-delà de ${fmtThreshold(threshold1)} h, second seuil ${fmtThreshold(threshold2)} h, ${OVERTIME_SCOPES[scope].toLowerCase()}.`,
  );
  return `${lines.join('\n')}\n`;
}

/** Note de détail d'une mission, avec les tags #interim et #agence/NOM. */
export function buildMissionNote(state, mission, ot, today) {
  const agency = state.agencies.find((a) => a.id === mission.agencyId);
  const site = state.sites.find((s) => s.id === mission.siteId);
  const entries = state.entries.filter((e) => e.missionId === mission.id).sort(compareEntries);
  const status = STATUS_LABELS[effectiveStatus(mission, today)];
  const tag = `agence/${tagSlug(agency?.name ?? '')}`;
  let total = 0;
  let totalOt = 0;
  const table = entries.map((e) => {
    const worked = entryMinutes(e);
    const extra = ot.byEntry.get(e.id)?.overtime ?? 0;
    total += worked;
    totalOt += extra;
    return `| ${e.date} | ${scheduleLabel(e)} | ${formatHours(worked)} | ${formatHours(extra)} |`;
  });
  const schedule = mission.plannedStart
    ? `${mission.plannedStart}–${mission.plannedEnd}${mission.plannedBreak ? ` (pause ${mission.plannedBreak} min)` : ''}`
    : null;

  const lines = [
    '---',
    `agence: ${yamlString(agency?.name ?? '')}`,
    `lieu: ${yamlString(site?.name ?? '')}`,
    `debut: ${mission.startDate}`,
    `fin: ${mission.endDate}`,
    `statut: ${yamlString(status)}`,
    ...(schedule ? [`horaires: ${yamlString(schedule)}`] : []),
    `heures_totales: ${hoursNumber(total)}`,
    `heures_sup: ${hoursNumber(totalOt)}`,
    'tags:',
    '  - interim',
    `  - ${yamlString(tag)}`,
    '---',
    '',
    `# ${escapeMd(agency?.name ?? '?')} — ${escapeMd(site?.name ?? '?')}`,
    '',
    `#interim #${tag}`,
    '',
    `- Période : du ${mission.startDate} au ${mission.endDate}`,
    `- Statut : ${status}`,
    ...(schedule ? [`- Horaires prévus : ${schedule}`] : []),
    `- Jours travaillés : ${mission.workDays.map((d) => WEEKDAYS_SHORT[d - 1]).join(' ')}`,
    `- Heures pointées : ${formatHours(total)} (dont ${formatHours(totalOt)} h sup)`,
    '',
  ];
  if (table.length) {
    lines.push('| Date | Horaires | Heures | Heures sup |', '| --- | --- | ---: | ---: |', ...table);
  } else {
    lines.push('_Aucune heure pointée._');
  }
  return `${lines.join('\n')}\n`;
}
