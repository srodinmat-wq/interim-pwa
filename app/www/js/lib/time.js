// Heures de la journée (« HH:MM ») et durées (en minutes entières).

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const MINUTES_PER_DAY = 1440;

const pad = (n) => String(n).padStart(2, '0');

/** « 08:30 » → 510 ; null si le format est invalide. */
export function parseTime(s) {
  const m = TIME_RE.exec(typeof s === 'string' ? s : '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 510 → « 08:30 » (modulo 24 h). */
export function formatTime(min) {
  const v = ((Math.round(min) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
}

/**
 * Amplitude entre deux heures, en minutes.
 * Règle métier : si l'heure de départ est antérieure à l'heure d'arrivée,
 * le poste se termine le lendemain (travail de nuit) : 22:00 → 06:00 = 8 h.
 * Des heures identiques sont refusées (null) : 0 h et 24 h seraient ambigus.
 */
export function spanMinutes(start, end) {
  const s = parseTime(start);
  const e = parseTime(end);
  if (s === null || e === null || s === e) return null;
  return e > s ? e - s : e + MINUTES_PER_DAY - s;
}

/** Le poste déborde-t-il sur le lendemain ? */
export function crossesMidnight(start, end) {
  const s = parseTime(start);
  const e = parseTime(end);
  return s !== null && e !== null && e < s;
}

/**
 * Heures travaillées = amplitude − pause. La pause doit être strictement
 * inférieure à l'amplitude. Retourne null si la saisie est incohérente.
 */
export function workedMinutes(start, end, breakMinutes = 0) {
  const span = spanMinutes(start, end);
  if (span === null) return null;
  const b = Number(breakMinutes) || 0;
  if (!Number.isInteger(b) || b < 0 || b >= span) return null;
  return span - b;
}

/** 450 → « 7 h 30 » ; 420 → « 7 h » ; -15 → « −0 h 15 ». */
export function formatDuration(min) {
  const sign = min < 0 ? '−' : '';
  const abs = Math.abs(Math.round(min));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m ? `${sign}${h} h ${pad(m)}` : `${sign}${h} h`;
}

/** Heures décimales arrondies au centième : 450 → 7.5. */
export const hoursNumber = (min) => Math.round((min / 60) * 100) / 100;

/** Heures décimales à la française : 450 → « 7,5 ». */
export const formatHours = (min) => String(hoursNumber(min)).replace('.', ',');

/**
 * Saisie d'une durée directe : « 7:30 », « 7h30 », « 7 h 30 », « 7h », « 7,5 », « 7.5 », « 7 ».
 * Retourne des minutes (1 à 1440) ou null.
 */
export function parseDurationInput(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  let minutes = null;
  let m;
  if ((m = /^(\d{1,2})(?::|h)(\d{1,2})?$/.exec(s))) {
    const mm = m[2] === undefined ? 0 : Number(m[2]);
    if (mm < 60) minutes = Number(m[1]) * 60 + mm;
  } else if ((m = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(s))) {
    const dec = m[2] === undefined ? 0 : Number(`0.${m[2]}`);
    minutes = Math.round((Number(m[1]) + dec) * 60);
  }
  if (minutes === null || minutes < 1 || minutes > MINUTES_PER_DAY) return null;
  return minutes;
}
