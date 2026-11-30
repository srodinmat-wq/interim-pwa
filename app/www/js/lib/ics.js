// Export iCalendar (.ics) avec alarmes, à importer dans l'app Calendrier d'iOS.
//
// Pourquoi : une PWA ne peut pas programmer de notification locale à heure fixe
// sur iOS (pas d'API de notification différée, et le Web Push exige un
// serveur, exclu ici). Le Calendrier d'iOS, lui, déclenche les alarmes de
// façon fiable, hors ligne, même app fermée.
//
// Les heures sont « flottantes » (sans fuseau) : 08:00 reste 08:00 à l'heure
// locale de l'iPhone, y compris lors des changements d'heure.

import { cleanText } from './validate.js';
import { isPlannedDay, firstPlannedDay, effectiveStatus } from './hours.js';
import { eachDay, maxDate, addDays } from './dates.js';
import { spanMinutes, parseTime } from './time.js';
import { byId } from './model.js';

export const MAX_EVENTS = 500;

/** Échappement d'une valeur TEXT (RFC 5545 §3.3.11). */
export function icsEscape(value) {
  return cleanText(value, { multiline: true })
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/** Pliage des lignes à 75 octets (RFC 5545 §3.1), sans couper un caractère UTF-8. */
export function foldLine(line) {
  const enc = new TextEncoder();
  let out = '';
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      out += `${cur}\r\n `;
      cur = '';
      bytes = 0;
      limit = 74; // l'espace de continuation compte dans les 75 octets
    }
    cur += ch;
    bytes += b;
  }
  return out + cur;
}

const pad = (n) => String(n).padStart(2, '0');
const compactDate = (d) => d.replaceAll('-', '');

/** Date-heure locale flottante « 20261103T080000 ». */
export function localDateTime(date, minutesFromMidnight) {
  const dayOffset = Math.floor(minutesFromMidnight / 1440);
  const m = minutesFromMidnight - dayOffset * 1440;
  return `${compactDate(addDays(date, dayOffset))}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`;
}

export function utcStamp(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function alarm(trigger, description) {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(description)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
}

/**
 * Calendrier des jours travaillés prévus à partir de `from`, pour les missions
 * non terminées. Alarmes : la veille (-P1D, ou 18 h la veille pour une journée
 * sans horaires) et une heure avant (-PT1H), le premier jour ou chaque jour.
 */
export function buildIcs(state, { from, now = new Date(), today = from } = {}) {
  const agencies = byId(state.agencies);
  const sites = byId(state.sites);
  const { dayBefore, hourBefore, everyDay } = state.settings.reminders;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Interim PWA//Missions//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Missions intérim',
  ];
  let count = 0;
  const missions = state.missions
    .filter((m) => effectiveStatus(m, today) !== 'terminee' && m.endDate >= from)
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));

  for (const m of missions) {
    const agency = agencies.get(m.agencyId);
    const site = sites.get(m.siteId);
    const first = firstPlannedDay(m);
    const summary = `Mission – ${site?.name ?? 'Lieu'} (${agency?.name ?? 'Agence'})`;
    const location = [site?.name, site?.address].filter(Boolean).join(', ');
    for (const d of eachDay(maxDate(m.startDate, from), m.endDate)) {
      if (!isPlannedDay(m, d)) continue;
      if (++count > MAX_EVENTS) break;
      const ev = ['BEGIN:VEVENT', `UID:${m.id}-${compactDate(d)}@interim-pwa`, `DTSTAMP:${utcStamp(now)}`];
      const isFirst = d === first;
      if (m.plannedStart && m.plannedEnd) {
        const s = parseTime(m.plannedStart);
        ev.push(`DTSTART:${localDateTime(d, s)}`, `DTEND:${localDateTime(d, s + spanMinutes(m.plannedStart, m.plannedEnd))}`);
      } else {
        ev.push(`DTSTART;VALUE=DATE:${compactDate(d)}`, `DTEND;VALUE=DATE:${compactDate(addDays(d, 1))}`);
      }
      ev.push(`SUMMARY:${icsEscape(summary)}`);
      if (location) ev.push(`LOCATION:${icsEscape(location)}`);
      ev.push(`DESCRIPTION:${icsEscape(`Poste : ${m.position}`)}`);
      if (dayBefore && isFirst) {
        ev.push(...alarm(m.plannedStart ? '-P1D' : '-PT6H', `Demain : ${summary}`));
      }
      if (hourBefore && m.plannedStart && (everyDay || isFirst)) {
        ev.push(...alarm('-PT1H', `Dans 1 h : ${summary}`));
      }
      ev.push('END:VEVENT');
      lines.push(...ev);
    }
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
