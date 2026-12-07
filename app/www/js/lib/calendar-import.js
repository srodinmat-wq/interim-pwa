// Import de missions depuis le Calendrier iOS.
//
// Une PWA ne peut pas lire le Calendrier d'iOS (aucune API web, et pas de
// serveur). Le pont, 100 % local, est un raccourci iOS (app Raccourcis) qui
// copie les événements dans le presse-papiers, une ligne par événement :
//
//     Titre | Début | Fin | Lieu | Notes
//
// L'app lit ce texte (après un toucher), ou un fichier .ics, puis propose les
// missions correspondantes. Voir docs/RACCOURCI-CALENDRIER.md.
//
// Convention de titre conseillée : « Poste @ Lieu (Agence) ». Les variantes
// « Poste - Lieu - Agence », « Intérim : … » et les noms d'agence ou de lieu
// déjà connus de l'app sont aussi reconnus.

import { cleanText, validateAgency, validateSite, validateMission } from './validate.js';
import { isValidDate, isoWeekday, eachDay, addDays, diffDays } from './dates.js';
import { spanMinutes } from './time.js';
import { normalizeSearch } from './filters.js';
import { isPlannedDay } from './hours.js';

const pad = (n) => String(n).padStart(2, '0');

const MONTHS_FR = {
  jan: 1, janv: 1, janvier: 1, fev: 2, fevr: 2, fevrier: 2, mar: 3, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6,
  juil: 7, juillet: 7, aou: 8, aout: 8, sep: 9, sept: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11,
  dec: 12, decembre: 12,
};

function build(y, mo, d, hh, mm) {
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  if (!isValidDate(date)) return null;
  if (hh === undefined || hh === null) return { date, time: null };
  const h = Number(hh);
  const mi = Number(mm);
  if (h > 23 || mi > 59) return null;
  return { date, time: `${pad(h)}:${pad(mi)}` };
}

const fromDate = (d) => ({ date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });

/**
 * Date/heure tolérante → { date: 'AAAA-MM-JJ', time: 'HH:MM' | null } (heure locale de l'iPhone).
 * Formats : ISO 8601 (avec ou sans fuseau), 08/12/2026 08:00, 8 déc. 2026 à 08:00,
 * 20261208T080000(Z) (iCalendar).
 */
export function parseDateTime(raw) {
  const s = cleanText(raw).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (!s) return null;
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[t ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(z|[+-]\d{2}:?\d{2})?$/.exec(s))) {
    if (m[7] && m[4] !== undefined) {
      const zone = m[7] === 'z' ? 'Z' : m[7].includes(':') ? m[7] : `${m[7].slice(0, 3)}:${m[7].slice(3)}`;
      const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${pad(m[4])}:${m[5]}:${m[6] ?? '00'}${zone}`);
      return Number.isNaN(d.getTime()) ? null : fromDate(d);
    }
    return build(m[1], m[2], m[3], m[4], m[5]);
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*(?:a|,)?\s*(\d{1,2})[:h](\d{2}))?$/.exec(s))) {
    return build(m[3], m[2], m[1], m[4], m[5]);
  }
  if ((m = /^(?:[a-z]+\.?,?\s+)?(\d{1,2})(?:er)?\s+([a-z]+)\.?\s+(\d{4})(?:\s*(?:a|,)?\s*(\d{1,2})[:h](\d{2}))?$/.exec(s))) {
    const mo = MONTHS_FR[m[2]];
    return mo ? build(m[3], mo, m[1], m[4], m[5]) : null;
  }
  if ((m = /^(\d{4})(\d{2})(\d{2})(?:t(\d{2})(\d{2})(\d{2})?(z)?)?$/.exec(s))) {
    if (m[7]) return fromDate(new Date(Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] ?? 0)));
    return build(m[1], m[2], m[3], m[4], m[5]);
  }
  return null;
}

/** Événements normalisés : { title, location, notes, date, start, end } (start/end null = journée entière). */
function expand(title, location, notes, start, end) {
  const out = [];
  const base = { title: cleanText(title), location: cleanText(location), notes: cleanText(notes, { multiline: true }) };
  if (!start) return out;
  if (start.time === null) {
    // Journée entière ; DTEND iCalendar est exclusif.
    const last = end && end.date > start.date ? addDays(end.date, -1) : start.date;
    for (const d of eachDay(start.date, last)) out.push({ ...base, date: d, start: null, end: null });
    return out;
  }
  if (!end || end.time === null) return [{ ...base, date: start.date, start: start.time, end: null }];
  const days = diffDays(start.date, end.date);
  if (days >= 1 && end.time > start.time) {
    // Un seul événement couvrant plusieurs jours (« du lundi 8 h au vendredi 16 h ») :
    // un poste par jour, week-end exclu si l'événement commence et finit en semaine.
    const weekdaysOnly = isoWeekday(start.date) <= 5 && isoWeekday(end.date) <= 5;
    for (const d of eachDay(start.date, end.date)) {
      if (!weekdaysOnly || isoWeekday(d) <= 5) out.push({ ...base, date: d, start: start.time, end: end.time });
    }
    return out;
  }
  return [{ ...base, date: start.date, start: start.time, end: end.time }];
}

const unescapeIcs = (v = '') => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function addDuration(start, duration) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i.exec(duration ?? '');
  if (!m || !start?.time) return null;
  const [y, mo, d] = start.date.split('-').map(Number);
  const [h, mi] = start.time.split(':').map(Number);
  return fromDate(new Date(y, mo - 1, d + Number(m[1] ?? 0), h + Number(m[2] ?? 0), mi + Number(m[3] ?? 0)));
}

/** Fichier iCalendar (.ics) → événements. Les règles de répétition ne sont pas développées. */
export function parseIcs(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur?.DTSTART) {
        const start = parseDateTime(cur.DTSTART);
        const end = cur.DTEND ? parseDateTime(cur.DTEND) : addDuration(start, cur.DURATION);
        events.push(...expand(unescapeIcs(cur.SUMMARY), unescapeIcs(cur.LOCATION), unescapeIcs(cur.DESCRIPTION), start, end));
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const name = line.slice(0, i).split(';')[0].toUpperCase();
    if (!(name in cur)) cur[name] = line.slice(i + 1);
  }
  return events;
}

/** Texte du raccourci : « Titre | Début | Fin | Lieu | Notes », une ligne par événement. */
export function parseShortcutText(text) {
  const events = [];
  const rejected = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.includes('|')) continue;
    const [title = '', start = '', end = '', location = '', ...notes] = line.split('|').map((s) => s.trim());
    const s = parseDateTime(start);
    if (!s) { rejected.push(line.slice(0, 80)); continue; }
    events.push(...expand(title, location, notes.join(' | '), s, parseDateTime(end)));
  }
  return { events, rejected };
}

/** Détecte le format (iCalendar ou lignes du raccourci). */
export function parseCalendarText(text) {
  const t = String(text ?? '');
  if (/BEGIN:VEVENT/.test(t)) return { events: parseIcs(t), rejected: [] };
  return parseShortcutText(t);
}

// ---------------------------------------------------------------------------
// Interprétation et regroupement en missions
// ---------------------------------------------------------------------------

const findByName = (list, name) => {
  const n = normalizeSearch(name);
  return n ? list.find((x) => normalizeSearch(x.name) === n) ?? null : null;
};
// Mots seuls (ponctuation ignorée) : « (Adecco Lyon) » mentionne bien « Adecco Lyon ».
const words = (s) => normalizeSearch(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const findMentioned = (list, text) => {
  const t = ` ${words(text)} `;
  return list
    .filter((x) => words(x.name).length >= 3 && t.includes(` ${words(x.name)} `))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
};

/** Titre/lieu/notes → { position, agencyName, siteName } (noms connus de l'app reconnus). */
export function interpretEvent(ev, state) {
  let t = ev.title.replace(/^\s*(int[ée]rim|mission)\s*[:\-–—]\s*/i, '').trim();
  let agencyName = '';
  let siteName = '';
  const paren = /\(([^()]+)\)\s*$/.exec(t);
  if (paren) { agencyName = paren[1].trim(); t = t.slice(0, paren.index).trim(); }
  if (!agencyName) {
    const line = /agence\s*[:=]\s*([^\n]+)/i.exec(ev.notes);
    if (line) agencyName = line[1].trim();
  }
  let position = t;
  const at = t.split(/\s+@\s+/);
  const dash = t.split(/\s+[-–—]\s+/);
  if (at.length >= 2) { [position, siteName] = [at[0], at.slice(1).join(' @ ')]; }
  else if (dash.length >= 2) {
    [position, siteName] = dash;
    if (!agencyName && dash[2]) agencyName = dash.slice(2).join(' - ');
  }
  const haystack = `${ev.title} ${ev.location} ${ev.notes}`;
  const agency = (agencyName && findByName(state.agencies, agencyName)) || findMentioned(state.agencies, haystack);
  const site = (siteName && findByName(state.sites, siteName))
    || findByName(state.sites, ev.location.split(/[,\n]/)[0])
    || findMentioned(state.sites, haystack);
  if (!siteName) siteName = site?.name ?? ev.location.split(/[,\n]/)[0].trim();
  return {
    position: cleanText(position) || 'Mission',
    agencyId: agency?.id ?? null,
    agencyName: agency?.name ?? cleanText(agencyName),
    siteId: site?.id ?? null,
    siteName: site?.name ?? cleanText(siteName),
    address: ev.location,
  };
}

const plannedSet = (dates, workDays) => eachDay(dates[0], dates[dates.length - 1]).filter((d) => workDays.includes(isoWeekday(d)));
const sameDays = (a, b) => a.length === b.length && a.every((d, i) => d === b[i]);

/**
 * Événements → brouillons de mission. Les événements identiques (même poste,
 * lieu, agence et horaires) sur des jours successifs forment une mission dont
 * le planning (jours travaillés) reproduit EXACTEMENT les jours du calendrier ;
 * sinon la série est coupée en plusieurs missions.
 */
export function buildDrafts(events, state) {
  const groups = new Map();
  for (const ev of events) {
    const info = interpretEvent(ev, state);
    const key = [normalizeSearch(info.position), normalizeSearch(info.siteName), normalizeSearch(info.agencyName), ev.start, ev.end].join('|');
    if (!groups.has(key)) groups.set(key, { info, ev, dates: new Set() });
    groups.get(key).dates.add(ev.date);
  }

  const breakDefault = state.settings.defaults.plannedBreak;
  const drafts = [];
  for (const { info, ev, dates } of groups.values()) {
    const sorted = [...dates].sort();
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const workDays = [...new Set(run.map(isoWeekday))].sort();
      const span = ev.start && ev.end ? spanMinutes(ev.start, ev.end) : null;
      const draft = {
        key: `${drafts.length}`,
        ...info,
        startDate: run[0],
        endDate: run[run.length - 1],
        dates: run,
        workDays,
        plannedStart: span ? ev.start : null,
        plannedEnd: span ? ev.end : null,
        plannedBreak: span && span >= 360 ? Math.min(breakDefault, span - 1) : 0,
        notes: ev.notes,
      };
      // Déjà dans le planning : chaque jour est couvert par une mission du même lieu aux mêmes horaires.
      draft.exists = Boolean(info.siteId) && run.every((d) => state.missions.some((m) => m.siteId === info.siteId
        && isPlannedDay(m, d) && (m.plannedStart ?? null) === draft.plannedStart));
      drafts.push(draft);
      run = [];
    };
    for (const d of sorted) {
      const candidate = [...run, d];
      const wd = [...new Set(candidate.map(isoWeekday))];
      if (!run.length || sameDays(plannedSet(candidate, wd), candidate)) run = candidate;
      else { flush(); run = [d]; }
    }
    flush();
  }
  return drafts.sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));
}

/**
 * Crée les agences, lieux et missions d'une sélection de brouillons.
 * @returns {{ agencies, sites, missions, errors }} — rien n'est modifié dans `state`.
 */
export function materializeDrafts(state, drafts) {
  const agencies = [];
  const sites = [];
  const missions = [];
  const errors = [];
  const allAgencies = () => [...state.agencies, ...agencies];
  const allSites = () => [...state.sites, ...sites];

  for (const d of drafts) {
    let agencyId = d.agencyId && allAgencies().some((a) => a.id === d.agencyId) ? d.agencyId : null;
    if (!agencyId && d.agencyName) {
      const found = findByName(allAgencies(), d.agencyName);
      if (found) agencyId = found.id;
      else {
        const r = validateAgency({ name: d.agencyName }, { agencies: allAgencies() });
        if (r.ok) { agencies.push(r.value); agencyId = r.value.id; }
      }
    }
    let siteId = d.siteId && allSites().some((s) => s.id === d.siteId) ? d.siteId : null;
    if (!siteId && d.siteName) {
      const found = findByName(allSites(), d.siteName);
      if (found) siteId = found.id;
      else {
        const r = validateSite({ name: d.siteName, address: d.address && d.address !== d.siteName ? d.address : '' }, { sites: allSites() });
        if (r.ok) { sites.push(r.value); siteId = r.value.id; }
      }
    }
    if (!agencyId) { errors.push(`${d.position} : agence manquante`); continue; }
    if (!siteId) { errors.push(`${d.position} : lieu manquant`); continue; }
    const r = validateMission({
      agencyId, siteId, position: d.position, startDate: d.startDate, endDate: d.endDate,
      plannedStart: d.plannedStart ?? '', plannedEnd: d.plannedEnd ?? '', plannedBreak: d.plannedBreak,
      workDays: d.workDays, status: 'auto', contractNumber: '', notes: [...(d.notes ?? '')].slice(0, 2000).join(''),
    }, { agencies: allAgencies(), sites: allSites() });
    if (!r.ok) { errors.push(`${d.position} : ${Object.values(r.errors)[0]}`); continue; }
    missions.push(r.value);
  }
  return { agencies, sites, missions, errors };
}
