// Export CSV (tableur), séparateur « ; » et décimales à virgule (usage français).
//
// Sécurité : une cellule qui commence par = + - @ (ou par une tabulation /
// un retour chariot, éventuellement précédés d'espaces) serait interprétée
// comme une formule par Excel, Numbers ou LibreOffice (« CSV injection »).
// On la neutralise en la préfixant d'une apostrophe.

import { cleanText } from './validate.js';
import { entryMinutes, effectiveStatus, compareEntries } from './hours.js';
import { formatHours } from './time.js';
import { STATUS_LABELS, byId } from './model.js';

const FORMULA_RE = /^[\s\u00A0]*[=+\-@]|^[\t\r]/;

export function neutralizeCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return FORMULA_RE.test(s) ? `'${s}` : s;
}

export function csvCell(value, sep = ';') {
  const s = neutralizeCell(value);
  const needsQuotes = s.includes(sep) || /["\n\r]/.test(s) || s !== s.trim();
  return needsQuotes ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Lignes → texte CSV, avec BOM UTF-8 pour qu'Excel lise correctement les accents. */
export function toCsv(rows, sep = ';') {
  return `\uFEFF${rows.map((r) => r.map((c) => csvCell(c, sep)).join(sep)).join('\r\n')}\r\n`;
}

export const CSV_HEADER = ['Date', 'Agence', 'Lieu', 'Poste', 'Statut', 'Arrivée', 'Départ', 'Pause (min)', 'Heures', 'Heures sup'];

/** CSV des pointages compris entre `from` et `to` (inclus). */
export function buildEntriesCsv(state, { from, to }, ot, today) {
  const agencies = byId(state.agencies);
  const sites = byId(state.sites);
  const missions = byId(state.missions);
  const rows = [CSV_HEADER];
  const entries = state.entries.filter((e) => e.date >= from && e.date <= to).sort(compareEntries);
  for (const e of entries) {
    const m = missions.get(e.missionId);
    rows.push([
      e.date,
      cleanText(agencies.get(m?.agencyId)?.name ?? ''),
      cleanText(sites.get(m?.siteId)?.name ?? ''),
      cleanText(m?.position ?? ''),
      m ? STATUS_LABELS[effectiveStatus(m, today)] : '',
      e.start ?? '',
      e.end ?? '',
      Number.isInteger(e.durationMinutes) ? '' : String(e.breakMinutes ?? 0),
      formatHours(entryMinutes(e)),
      formatHours(ot.byEntry.get(e.id)?.overtime ?? 0),
    ]);
  }
  return toCsv(rows);
}
