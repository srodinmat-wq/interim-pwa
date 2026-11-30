// Dates « calendaires » au format ISO AAAA-MM-JJ.
// Tous les calculs passent par un numéro de jour (jours depuis le 1970-01-01)
// calculé en UTC : aucun décalage lié au fuseau horaire ni au changement d'heure.

const DAY_MS = 86_400_000;
export const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MONTH_RE = /^(\d{4})-(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');

export function isValidDate(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2200) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function isValidMonthKey(s) {
  if (typeof s !== 'string') return false;
  const m = MONTH_RE.exec(s);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && isValidDate(`${s}-01`);
}

export function toDayNumber(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n) {
  const t = new Date(n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const addDays = (s, n) => fromDayNumber(toDayNumber(s) + n);
export const diffDays = (a, b) => toDayNumber(b) - toDayNumber(a);
export const minDate = (a, b) => (a <= b ? a : b);
export const maxDate = (a, b) => (a >= b ? a : b);

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
export function isoWeekday(s) {
  const dow = new Date(toDayNumber(s) * DAY_MS).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Lundi de la semaine contenant `s`. */
export const weekStart = (s) => addDays(s, 1 - isoWeekday(s));

/**
 * Semaine ISO 8601 : la semaine 1 est celle qui contient le premier jeudi
 * de l'année. Le 2026-12-31 (jeudi) est donc en 2026-W53, et le
 * 2027-01-01 (vendredi) aussi.
 */
export function isoWeek(s) {
  const thursday = addDays(s, 4 - isoWeekday(s));
  const year = Number(thursday.slice(0, 4));
  const week = Math.floor(diffDays(`${year}-01-01`, thursday) / 7) + 1;
  return { year, week };
}

export function isoWeekKey(s) {
  const { year, week } = isoWeek(s);
  return `${year}-W${pad(week)}`;
}

export const monthKey = (s) => s.slice(0, 7);
export const monthStart = (key) => `${key}-01`;

export function monthEnd(key) {
  const [y, m] = key.split('-').map(Number);
  return fromDayNumber(Math.round(Date.UTC(y, m, 1) / DAY_MS) - 1);
}

export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Liste des jours de `start` à `end` inclus. */
export function eachDay(start, end) {
  const out = [];
  for (let n = toDayNumber(start), e = toDayNumber(end); n <= e; n++) out.push(fromDayNumber(n));
  return out;
}

/** Deux périodes [aStart, aEnd] et [bStart, bEnd] (bornes incluses) se recouvrent-elles ? */
export const rangesOverlap = (aStart, aEnd, bStart, bEnd) => aStart <= bEnd && bStart <= aEnd;

/** Date du jour dans le fuseau local de l'appareil. */
export function todayLocal(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const WEEKDAYS_SHORT = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
export const WEEKDAYS_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const WEEKDAYS_LETTER = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
  'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.',
  'oct.', 'nov.', 'déc.'];

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** « lun. 3 nov. 2026 » (formatage manuel : stable quelle que soit la locale). */
export function formatDateFr(s, { weekday = true, year = true, long = false } = {}) {
  const [y, m, d] = s.split('-').map(Number);
  const parts = [];
  if (weekday) parts.push((long ? WEEKDAYS_LONG : WEEKDAYS_SHORT)[isoWeekday(s) - 1]);
  parts.push(d === 1 ? '1er' : String(d));
  parts.push((long ? MONTHS : MONTHS_SHORT)[m - 1]);
  if (year) parts.push(String(y));
  return parts.join(' ');
}

/** « 03/11/2026 ». */
export function formatDateShort(s) {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}
