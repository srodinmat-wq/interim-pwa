// Validation et nettoyage de toutes les saisies (formulaires et import).
// Chaque fonction validateX(input, contexte) retourne { ok, value, errors, warnings }.
// `value` est l'objet propre à enregistrer ; `errors` associe un champ à un message.

import { isValidDate, isValidMonthKey, diffDays } from './dates.js';
import { parseTime, spanMinutes, TIME_RE, parseDurationInput } from './time.js';
import {
  ID_RE, STATUSES, OVERTIME_SCOPES, SCHEMA_VERSION, newId, defaultSettings, emptyState,
} from './model.js';
import { todayLocal } from './dates.js';

export const LIMITS = {
  name: 100, person: 100, phone: 30, email: 254, address: 300, notes: 2000,
  position: 100, contract: 40, entryNote: 300, vault: 100, template: 300,
};

// Caractères de contrôle, espaces de largeur nulle et caractères de contrôle
// bidirectionnel (qui peuvent maquiller un texte) : supprimés.
const INVISIBLE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Nettoie un texte : NFC, sans caractères invisibles, espaces normalisés. */
export function cleanText(value, { multiline = false } = {}) {
  let s = value === null || value === undefined ? '' : String(value);
  s = s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(INVISIBLE_RE, '');
  if (multiline) {
    s = s.split('\n').map((l) => l.replace(/[ \u00A0]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n');
  } else {
    s = s.replace(/\s+/g, ' ');
  }
  return s.trim();
}

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const PHONE_RE = /^\+?[0-9 ().-]{6,30}$/;
const CONTRACT_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._/-]*$/u;
const VAULT_FORBIDDEN_RE = /[\\/:*?"<>|]/;

function text(errors, key, raw, { required = false, max = LIMITS.name, multiline = false, pattern, patternMsg } = {}) {
  const v = cleanText(raw, { multiline });
  if (required && !v) errors[key] = 'Champ obligatoire';
  else if ([...v].length > max) errors[key] = `${max} caractères maximum`;
  else if (v && pattern && !pattern.test(v)) errors[key] = patternMsg || 'Format invalide';
  return v;
}

function intIn(errors, key, raw, min, max, { required = false, fallback = 0 } = {}) {
  if (raw === '' || raw === null || raw === undefined) {
    if (required) errors[key] = 'Champ obligatoire';
    return fallback;
  }
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(n) || n < min || n > max) {
    errors[key] = `Nombre entier entre ${min} et ${max}`;
    return fallback;
  }
  return n;
}

function numIn(errors, key, raw, min, max) {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim().replace(',', '.'));
  if (raw === '' || raw === null || raw === undefined || !Number.isFinite(n) || n < min || n > max) {
    errors[key] = `Nombre entre ${min} et ${max}`;
    return null;
  }
  return n;
}

// Horodatage de dernière modification (ms) : sert à fusionner deux appareils partagés.
const stampOf = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const keepId = (id) => (typeof id === 'string' && ID_RE.test(id) ? id : newId());
const result = (value, errors, warnings = []) => ({ ok: Object.keys(errors).length === 0, value, errors, warnings });
const sameName = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;

// --------------------------------------------------------------------------
// Agences
// --------------------------------------------------------------------------

export function validateAgency(input, { agencies = [] } = {}) {
  const errors = {};
  const value = {
    id: keepId(input.id),
    updatedAt: stampOf(input.updatedAt),
    name: text(errors, 'name', input.name, { required: true }),
    contactName: text(errors, 'contactName', input.contactName, { max: LIMITS.person }),
    phone: text(errors, 'phone', input.phone, { max: LIMITS.phone, pattern: PHONE_RE, patternMsg: 'Numéro de téléphone invalide' }),
    email: text(errors, 'email', input.email, { max: LIMITS.email, pattern: EMAIL_RE, patternMsg: 'Adresse e-mail invalide' }),
    address: text(errors, 'address', input.address, { max: LIMITS.address, multiline: true }),
    notes: text(errors, 'notes', input.notes, { max: LIMITS.notes, multiline: true }),
  };
  // Le nom sert de tag Obsidian (#agence/NOM) : il doit être unique.
  if (!errors.name && agencies.some((a) => a.id !== value.id && sameName(a.name, value.name))) {
    errors.name = 'Une agence porte déjà ce nom';
  }
  return result(value, errors);
}

// --------------------------------------------------------------------------
// Lieux de travail
// --------------------------------------------------------------------------

export function validateSite(input, { sites = [] } = {}) {
  const errors = {};
  const value = {
    id: keepId(input.id),
    updatedAt: stampOf(input.updatedAt),
    name: text(errors, 'name', input.name, { required: true }),
    address: text(errors, 'address', input.address, { max: LIMITS.address, multiline: true }),
    contactName: text(errors, 'contactName', input.contactName, { max: LIMITS.person }),
    contactPhone: text(errors, 'contactPhone', input.contactPhone, { max: LIMITS.phone, pattern: PHONE_RE, patternMsg: 'Numéro de téléphone invalide' }),
    instructions: text(errors, 'instructions', input.instructions, { max: LIMITS.notes, multiline: true }),
    geo: null,
  };
  const geo = input.geo ?? { lat: input.lat, lon: input.lon };
  const latEmpty = geo?.lat === '' || geo?.lat === null || geo?.lat === undefined;
  const lonEmpty = geo?.lon === '' || geo?.lon === null || geo?.lon === undefined;
  if (!(latEmpty && lonEmpty)) {
    const lat = numIn(errors, 'lat', geo.lat, -90, 90);
    const lon = numIn(errors, 'lon', geo.lon, -180, 180);
    if (lat !== null && lon !== null) {
      value.geo = { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
    }
  }
  if (!errors.name && sites.some((s) => s.id !== value.id && sameName(s.name, value.name))) {
    errors.name = 'Un lieu porte déjà ce nom';
  }
  return result(value, errors);
}

// --------------------------------------------------------------------------
// Missions
// --------------------------------------------------------------------------

export const MAX_MISSION_DAYS = 1100; // ~3 ans

function workDaysOf(raw, errors) {
  const list = Array.isArray(raw) ? raw : [];
  const days = [...new Set(list.map(Number))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
  if (days.length === 0) errors.workDays = 'Choisissez au moins un jour travaillé';
  return days;
}

export function validateMission(input, { agencies = [], sites = [] } = {}) {
  const errors = {};
  const value = {
    id: keepId(input.id),
    updatedAt: stampOf(input.updatedAt),
    agencyId: String(input.agencyId ?? ''),
    siteId: String(input.siteId ?? ''),
    position: text(errors, 'position', input.position, { required: true, max: LIMITS.position }),
    startDate: String(input.startDate ?? ''),
    endDate: String(input.endDate ?? ''),
    plannedStart: null,
    plannedEnd: null,
    plannedBreak: 0,
    workDays: workDaysOf(input.workDays, errors),
    status: STATUSES.includes(input.status) ? input.status : 'auto',
    contractNumber: text(errors, 'contractNumber', input.contractNumber, { max: LIMITS.contract, pattern: CONTRACT_RE, patternMsg: 'Lettres, chiffres, espaces et . _ / - uniquement' }),
    notes: text(errors, 'notes', input.notes, { max: LIMITS.notes, multiline: true }),
    autoUntil: isValidDate(input.autoUntil) ? input.autoUntil : null,
  };
  if (!agencies.some((a) => a.id === value.agencyId)) errors.agencyId = 'Choisissez une agence';
  if (!sites.some((s) => s.id === value.siteId)) errors.siteId = 'Choisissez un lieu';
  if (!isValidDate(value.startDate)) errors.startDate = 'Date invalide';
  if (!isValidDate(value.endDate)) errors.endDate = 'Date invalide';
  if (!errors.startDate && !errors.endDate) {
    const days = diffDays(value.startDate, value.endDate);
    if (days < 0) errors.endDate = 'La fin doit être postérieure ou égale au début';
    else if (days > MAX_MISSION_DAYS) errors.endDate = 'Mission trop longue (3 ans maximum)';
  }

  const ps = input.plannedStart || '';
  const pe = input.plannedEnd || '';
  if (ps || pe) {
    if (!TIME_RE.test(ps)) errors.plannedStart = 'Heure invalide';
    if (!TIME_RE.test(pe)) errors.plannedEnd = 'Heure invalide';
    if (!errors.plannedStart && !errors.plannedEnd) {
      const span = spanMinutes(ps, pe);
      if (span === null) errors.plannedEnd = "L'heure de fin doit différer de l'heure de début";
      value.plannedStart = ps;
      value.plannedEnd = pe;
      value.plannedBreak = intIn(errors, 'plannedBreak', input.plannedBreak, 0, 720);
      if (span !== null && !errors.plannedBreak && value.plannedBreak >= span) {
        errors.plannedBreak = 'La pause doit être plus courte que la journée';
      }
    }
  }
  return result(value, errors);
}

// --------------------------------------------------------------------------
// Pointages
// --------------------------------------------------------------------------

export function validateEntry(input, { missions = [] } = {}) {
  const errors = {};
  const warnings = [];
  const mode = input.mode ?? (input.durationMinutes !== null && input.durationMinutes !== undefined && input.durationMinutes !== '' ? 'duree' : 'horaires');
  const value = {
    id: keepId(input.id),
    updatedAt: stampOf(input.updatedAt),
    missionId: String(input.missionId ?? ''),
    date: String(input.date ?? ''),
    start: null,
    end: null,
    breakMinutes: 0,
    durationMinutes: null,
    note: text(errors, 'note', input.note, { max: LIMITS.entryNote }),
    auto: input.auto === true,
  };
  const mission = missions.find((m) => m.id === value.missionId);
  if (!mission) errors.missionId = 'Choisissez une mission';
  if (!isValidDate(value.date)) errors.date = 'Date invalide';
  else if (mission && (value.date < mission.startDate || value.date > mission.endDate)) {
    warnings.push('Ce jour est en dehors des dates de la mission.');
  }

  if (mode === 'duree') {
    const d = typeof input.durationMinutes === 'number' ? input.durationMinutes : parseDurationInput(String(input.duration ?? input.durationMinutes ?? ''));
    if (!Number.isInteger(d) || d < 1 || d > 1440) errors.duration = 'Durée invalide (ex. 7:30 ou 7,5)';
    else value.durationMinutes = d;
  } else {
    if (parseTime(input.start) === null) errors.start = 'Heure invalide';
    if (parseTime(input.end) === null) errors.end = 'Heure invalide';
    if (!errors.start && !errors.end) {
      const span = spanMinutes(input.start, input.end);
      if (span === null) errors.end = "L'heure de départ doit différer de l'heure d'arrivée";
      value.start = input.start;
      value.end = input.end;
      value.breakMinutes = intIn(errors, 'breakMinutes', input.breakMinutes, 0, 720);
      if (span !== null && !errors.breakMinutes && value.breakMinutes >= span) {
        errors.breakMinutes = 'La pause doit être plus courte que la présence';
      }
    }
  }
  return result(value, errors, warnings);
}

// --------------------------------------------------------------------------
// Réglages
// --------------------------------------------------------------------------

const TEMPLATE_PLACEHOLDERS = ['vault', 'file', 'filepath', 'content', 'data', 'mode'];

/** Un modèle d'URI doit commencer par obsidian:// et n'utiliser que des variables connues. */
export function validateTemplate(template, required) {
  const t = cleanText(template);
  if (!t.startsWith('obsidian://')) return { ok: false, value: t, error: 'Doit commencer par obsidian://' };
  if (/[\s"'<>`]/.test(t)) return { ok: false, value: t, error: 'Caractères interdits dans le modèle' };
  if ([...t].length > LIMITS.template) return { ok: false, value: t, error: 'Modèle trop long' };
  const used = [...t.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]);
  const unknown = used.filter((p) => !TEMPLATE_PLACEHOLDERS.includes(p));
  if (unknown.length) return { ok: false, value: t, error: `Variable inconnue : {${unknown[0]}}` };
  const missing = required.filter((p) => !used.includes(p));
  if (missing.length) return { ok: false, value: t, error: `Variable manquante : {${missing[0]}}` };
  return { ok: true, value: t, error: null };
}

export function validateSettings(input) {
  const errors = {};
  const d = defaultSettings();
  const ot = input.overtime ?? {};
  const ob = input.obsidian ?? {};
  const rem = input.reminders ?? {};
  const def = input.defaults ?? {};

  const t1 = numIn(errors, 'threshold1', ot.threshold1 ?? d.overtime.threshold1, 1, 168);
  const t2 = numIn(errors, 'threshold2', ot.threshold2 ?? d.overtime.threshold2, 1, 168);
  if (t1 !== null && t2 !== null && t2 < t1) errors.threshold2 = 'Le second seuil doit être supérieur ou égal au premier';

  const vault = text(errors, 'vault', ob.vault ?? '', { max: LIMITS.vault });
  if (vault && VAULT_FORBIDDEN_RE.test(vault)) errors.vault = 'Caractères interdits : \\ / : * ? " < > |';

  const newT = validateTemplate(ob.newTemplate ?? d.obsidian.newTemplate, ['vault', 'file', 'content']);
  if (!newT.ok) errors.newTemplate = newT.error;
  const advT = validateTemplate(ob.advancedTemplate ?? d.obsidian.advancedTemplate, ['vault', 'filepath', 'data', 'mode']);
  if (!advT.ok) errors.advancedTemplate = advT.error;
  const MODE_RE = /^[a-z-]{1,20}$/;
  const modeOverwrite = cleanText(ob.modeOverwrite ?? d.obsidian.modeOverwrite);
  const modeAppend = cleanText(ob.modeAppend ?? d.obsidian.modeAppend);
  if (!MODE_RE.test(modeOverwrite)) errors.modeOverwrite = 'Valeur invalide';
  if (!MODE_RE.test(modeAppend)) errors.modeAppend = 'Valeur invalide';

  const dayBeforeTime = TIME_RE.test(rem.dayBeforeTime ?? '') ? rem.dayBeforeTime : d.reminders.dayBeforeTime;
  const plannedStart = TIME_RE.test(def.plannedStart ?? '') ? def.plannedStart : d.defaults.plannedStart;
  const plannedEnd = TIME_RE.test(def.plannedEnd ?? '') ? def.plannedEnd : d.defaults.plannedEnd;
  const defErrors = {};
  const defWorkDays = workDaysOf(def.workDays ?? d.defaults.workDays, defErrors);
  if (defErrors.workDays) errors.defaultWorkDays = defErrors.workDays;

  const lockGrace = [0, 30, 120].includes(Number(input.lockGrace)) ? Number(input.lockGrace) : d.lockGrace;
  const monthlyBase = numIn(errors, 'monthlyBase', input.monthlyBase ?? d.monthlyBase, 1, 400);
  const value = {
    autoFill: input.autoFill !== false,
    lockGrace,
    monthlyBase: monthlyBase ?? d.monthlyBase,
    overtime: {
      threshold1: t1 ?? d.overtime.threshold1,
      threshold2: t2 ?? d.overtime.threshold2,
      scope: Object.hasOwn(OVERTIME_SCOPES, ot.scope) ? ot.scope : d.overtime.scope,
    },
    obsidian: {
      vault,
      exportDetail: ob.exportDetail === true,
      maxUriLength: intIn(errors, 'maxUriLength', ob.maxUriLength ?? d.obsidian.maxUriLength, 1000, 1_000_000),
      newTemplate: newT.value,
      advancedEnabled: ob.advancedEnabled === true,
      advancedTemplate: advT.value,
      modeOverwrite,
      modeAppend,
    },
    reminders: {
      enabled: rem.enabled === true,
      dayBefore: rem.dayBefore !== false,
      dayBeforeTime,
      hourBefore: rem.hourBefore !== false,
      everyDay: rem.everyDay === true,
    },
    geolocation: input.geolocation === true,
    defaults: {
      plannedStart,
      plannedEnd,
      plannedBreak: intIn(errors, 'defaultBreak', def.plannedBreak ?? d.defaults.plannedBreak, 0, 720),
      workDays: defWorkDays.length ? defWorkDays : d.defaults.workDays,
    },
  };
  return result(value, errors);
}

// --------------------------------------------------------------------------
// Profil (privé, jamais exporté)
// --------------------------------------------------------------------------

export function validateProfile(input = {}) {
  const errors = {};
  const value = {
    firstName: text(errors, 'firstName', input.firstName, { max: 60 }),
    lastName: text(errors, 'lastName', input.lastName, { max: 60 }),
    job: text(errors, 'job', input.job, { max: LIMITS.position }),
  };
  return result(value, errors);
}

// --------------------------------------------------------------------------
// État complet (déchiffrement au lancement et restauration d'une sauvegarde)
// --------------------------------------------------------------------------

export class StateError extends Error {}

/** Suppressions à propager aux appareils partagés : { id: horodatage ms }. */
function validDeleted(raw) {
  const out = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) if (ID_RE.test(k) && Number.isSafeInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}

/** Partage : mot de passe commun (stocké chiffré avec le reste) et dates des derniers échanges. */
function validShare(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const password = typeof r.password === 'string' && [...r.password].length <= 200 ? r.password : '';
  const stamp = (v) => (Number.isSafeInteger(v) && v > 0 ? v : null);
  const rl = r.relay && typeof r.relay === 'object' ? r.relay : {};
  return {
    password, lastSent: stamp(r.lastSent), lastReceived: stamp(r.lastReceived),
    // Relais temps réel : activé ?, dernière version connue, modifications à envoyer.
    relay: {
      enabled: rl.enabled === true,
      version: Number.isSafeInteger(rl.version) && rl.version >= 0 ? rl.version : 0,
      dirty: rl.dirty === true,
      lastSync: stamp(rl.lastSync),
    },
  };
}

/** Saisie en cours conservée au verrouillage : { hash, at, fields: [[formIdx, elIdx, name, value]] }. */
function validDraft(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.hash !== 'string' || !raw.hash.startsWith('#/') || raw.hash.length > 300) return null;
  if (!Number.isSafeInteger(raw.at) || !Array.isArray(raw.fields) || raw.fields.length > 300) return null;
  const fields = raw.fields.filter((f) => Array.isArray(f) && f.length === 4 && Number.isInteger(f[0]) && Number.isInteger(f[1])
    && typeof f[2] === 'string' && f[2].length <= 100 && typeof f[3] === 'string' && f[3].length <= 5000);
  return { hash: raw.hash, at: raw.at, fields };
}

/**
 * Valide en profondeur un état importé : chaque entité repasse par son
 * validateur, les relations sont vérifiées, les champs inconnus sont ignorés.
 * Lève StateError si les données sont incohérentes.
 */
export function validateState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new StateError('Données illisibles');
  if (raw.version !== SCHEMA_VERSION) throw new StateError(`Version de données non prise en charge (${String(raw.version).slice(0, 10)})`);
  for (const key of ['agencies', 'sites', 'missions', 'entries']) {
    if (!Array.isArray(raw[key])) throw new StateError(`Section « ${key} » manquante`);
  }
  const state = emptyState();
  const fail = (kind, i, r) => {
    const [field, msg] = Object.entries(r.errors)[0];
    throw new StateError(`${kind} n° ${i + 1} invalide (${field} : ${msg})`);
  };
  const seen = new Set();
  const unique = (kind, i, id) => {
    if (seen.has(id)) throw new StateError(`${kind} n° ${i + 1} : identifiant en double`);
    seen.add(id);
  };

  raw.agencies.forEach((a, i) => {
    const r = validateAgency(a ?? {}, { agencies: state.agencies });
    if (!r.ok) fail('Agence', i, r);
    unique('Agence', i, r.value.id);
    state.agencies.push(r.value);
  });
  raw.sites.forEach((s, i) => {
    const r = validateSite(s ?? {}, { sites: state.sites });
    if (!r.ok) fail('Lieu', i, r);
    unique('Lieu', i, r.value.id);
    state.sites.push(r.value);
  });
  raw.missions.forEach((m, i) => {
    const r = validateMission(m ?? {}, state);
    if (!r.ok) fail('Mission', i, r);
    unique('Mission', i, r.value.id);
    state.missions.push(r.value);
  });
  raw.entries.forEach((e, i) => {
    const r = validateEntry(e ?? {}, state);
    if (!r.ok) fail('Pointage', i, r);
    unique('Pointage', i, r.value.id);
    state.entries.push(r.value);
  });
  const settings = validateSettings(raw.settings ?? {});
  if (!settings.ok) {
    const [field, msg] = Object.entries(settings.errors)[0];
    throw new StateError(`Réglages invalides (${field} : ${msg})`);
  }
  state.settings = settings.value;
  const profile = validateProfile(raw.profile ?? {});
  if (!profile.ok) throw new StateError('Profil invalide');
  state.profile = profile.value;
  state.createdAt = isValidDate(raw.createdAt) ? raw.createdAt : todayLocal();
  state.deleted = validDeleted(raw.deleted);
  state.share = validShare(raw.share);
  state.draft = validDraft(raw.draft);
  if (raw.notified && typeof raw.notified === 'object') {
    for (const [k, v] of Object.entries(raw.notified)) {
      if (/^[A-Za-z0-9:-]{1,120}$/.test(k) && isValidDate(v)) state.notified[k] = v;
    }
  }
  return state;
}

export { isValidMonthKey };
