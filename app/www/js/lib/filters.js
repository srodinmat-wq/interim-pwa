// Recherche et filtres des missions : agence, lieu, statut, période, texte libre.

import { cleanText } from './validate.js';
import { effectiveStatus } from './hours.js';
import { byId } from './model.js';

/** Minuscules sans accents, pour une recherche tolérante (« entrepot » trouve « Entrepôt »). */
export function normalizeSearch(s) {
  return cleanText(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

const STATUS_ORDER = { en_cours: 0, a_venir: 1, terminee: 2 };

/**
 * @param filters { q, agencyId, siteId, status, from, to } — champs vides ignorés.
 * La période retient les missions qui recoupent [from, to].
 * Tri : en cours, puis à venir (la plus proche d'abord), puis terminées (la plus récente d'abord).
 */
export function filterMissions(state, filters, today) {
  const { q = '', agencyId = '', siteId = '', status = '', from = '', to = '' } = filters;
  const agencies = byId(state.agencies);
  const sites = byId(state.sites);
  const words = normalizeSearch(q).split(' ').filter(Boolean);

  return state.missions
    .map((m) => ({ m, st: effectiveStatus(m, today) }))
    .filter(({ m, st }) => {
      if (agencyId && m.agencyId !== agencyId) return false;
      if (siteId && m.siteId !== siteId) return false;
      if (status && st !== status) return false;
      if (from && m.endDate < from) return false;
      if (to && m.startDate > to) return false;
      if (words.length) {
        const hay = normalizeSearch([
          m.position, m.contractNumber, m.notes, agencies.get(m.agencyId)?.name, sites.get(m.siteId)?.name,
        ].join(' '));
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.st !== b.st) return STATUS_ORDER[a.st] - STATUS_ORDER[b.st];
      const cmp = a.m.startDate < b.m.startDate ? -1 : a.m.startDate > b.m.startDate ? 1 : 0;
      return a.st === 'terminee' ? -cmp : cmp;
    })
    .map(({ m }) => m);
}
