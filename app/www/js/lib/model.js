// Modèle de données.
//
//   Agency 1───* Mission *───1 Site
//                   │
//                   1
//                   │
//                   * TimeEntry
//
// Agency    { id, name, contactName, phone, email, address, notes }
// Site      { id, name, address, contactName, contactPhone, instructions, geo: {lat, lon} | null }
// Mission   { id, agencyId, siteId, position, startDate, endDate,
//             plannedStart, plannedEnd, plannedBreak, workDays: [1..7],
//             status: 'auto' | 'a_venir' | 'en_cours' | 'terminee', contractNumber, notes }
// TimeEntry { id, missionId, date, start, end, breakMinutes, durationMinutes, note }
//             – saisie « horaires » : start/end/breakMinutes renseignés, durationMinutes = null
//             – saisie « durée »    : durationMinutes renseigné, start/end = null
// Settings  voir defaultSettings()
// Profile   { firstName, lastName, job } — privé, jamais exporté
//
// Champs ajoutés sans changer de version (valeurs par défaut à la lecture) :
//   Mission.autoUntil  dernier jour traité par le pointage automatique (ou null)
//   TimeEntry.auto     true si le pointage a été créé automatiquement
//   Settings.autoFill  pointage automatique des journées prévues terminées
//   *.updatedAt        horodatage (ms) de dernière modification, pour la fusion
//   State.deleted      { id: ms } suppressions à propager aux appareils partagés
//   State.share        mot de passe de partage (chiffré avec le reste) et derniers échanges
//   State.draft        saisie en cours conservée au verrouillage
//
// L'état complet est sérialisé en JSON puis chiffré d'un seul bloc par crypto-core.

import { todayLocal } from './dates.js';

export const SCHEMA_VERSION = 1;

export const STATUSES = ['auto', 'a_venir', 'en_cours', 'terminee'];
export const STATUS_LABELS = {
  auto: 'Automatique (selon les dates)',
  a_venir: 'À venir',
  en_cours: 'En cours',
  terminee: 'Terminée',
};

export const OVERTIME_SCOPES = {
  agency: 'Par agence (employeur)',
  mission: 'Par mission',
  global: 'Toutes missions confondues',
};

// Modèles d'URI. `obsidian://new` suit la syntaxe donnée dans le cahier des charges.
// Le modèle Advanced URI n'a PAS pu être vérifié dans la documentation du plugin
// (site inaccessible depuis l'environnement de développement) : il est désactivé
// par défaut et modifiable dans les Réglages. Voir docs/HYPOTHESES.md.
export const DEFAULT_NEW_TEMPLATE = 'obsidian://new?vault={vault}&file={file}&content={content}';
export const DEFAULT_ADVANCED_TEMPLATE = 'obsidian://adv-uri?vault={vault}&filepath={filepath}&data={data}&mode={mode}';

export function defaultSettings() {
  return {
    // Pointage automatique : une journée prévue est comptée dès que son horaire est passé.
    autoFill: true,
    // Délai avant verrouillage quand l'app passe en arrière-plan (secondes) : 0, 30 ou 120.
    lockGrace: 30,
    // Base mensuelle de référence pour le taux de remplissage du planning (heures).
    monthlyBase: 151,
    overtime: { threshold1: 35, threshold2: 43, scope: 'agency' },
    obsidian: {
      vault: '',
      exportDetail: false,
      maxUriLength: 8000,
      newTemplate: DEFAULT_NEW_TEMPLATE,
      advancedEnabled: false,
      advancedTemplate: DEFAULT_ADVANCED_TEMPLATE,
      modeOverwrite: 'overwrite',
      modeAppend: 'append',
    },
    reminders: { enabled: false, dayBefore: true, dayBeforeTime: '18:00', hourBefore: true, everyDay: false },
    geolocation: false,
    defaults: { plannedStart: '08:00', plannedEnd: '16:00', plannedBreak: 30, workDays: [1, 2, 3, 4, 5] },
  };
}

export function emptyProfile() {
  return { firstName: '', lastName: '', job: '' };
}

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    agencies: [],
    sites: [],
    missions: [],
    entries: [],
    settings: defaultSettings(),
    profile: emptyProfile(),
    createdAt: todayLocal(),
    // Partage entre appareils (voir lib/sync.js) : suppressions à propager, mot de passe commun.
    deleted: {},
    share: { password: '', lastSent: null, lastReceived: null, relay: { enabled: false, version: 0, dirty: false, lastSync: null } },
    // Saisie en cours conservée lors d'un verrouillage (restaurée après déverrouillage).
    draft: null,
    // Clés des rappels déjà affichés : { "missionId:veille": "2026-11-30" }
    notified: {},
  };
}

/** Identifiant aléatoire (pas une primitive cryptographique : un simple identifiant). */
export function newId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

/** Index par identifiant. */
export function byId(list) {
  return new Map(list.map((x) => [x.id, x]));
}
