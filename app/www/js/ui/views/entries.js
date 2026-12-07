// Pointage d'une journée : arrivée / départ / pause, ou durée directe.
import { h } from '../dom.js';
import {
  page, section, field, input, select, readForm, showErrors, button, empty, confirmDialog, toast, notice,
} from '../components.js';
import { validateEntry } from '../../lib/validate.js';
import { findEntryOverlaps } from '../../lib/overlap.js';
import { entryMinutes, plannedMinutesOn, effectiveStatus, isPlannedDay } from '../../lib/hours.js';
import { workedMinutes, crossesMidnight, parseDurationInput, formatDuration } from '../../lib/time.js';
import { isValidDate, formatDateFr } from '../../lib/dates.js';
import { missionLabel } from '../format.js';

export function entryFormView(ctx) {
  const { state, today, params } = ctx;
  const existing = ctx.id ? state.entries.find((e) => e.id === ctx.id) : null;
  if (ctx.id && !existing) return page({ title: 'Pointage', back: '#/missions' }, empty('Pointage introuvable.'));
  if (!state.missions.length) {
    return page({ title: 'Pointage', back: '#/missions' }, empty('Créez d’abord une mission.', h('a', { class: 'btn btn-primary', href: '#/missions/new' }, 'Nouvelle mission')));
  }

  const date0 = existing?.date ?? (isValidDate(params.get('date') ?? '') ? params.get('date') : today);
  // Sans mission indiquée (bouton +), on propose celle prévue ce jour-là.
  const missionId = existing?.missionId ?? params.get('mission')
    ?? state.missions.find((m) => isPlannedDay(m, date0))?.id ?? '';
  const mission0 = state.missions.find((m) => m.id === missionId);
  const e = existing ?? {
    missionId,
    date: date0,
    start: mission0?.plannedStart ?? '',
    end: mission0?.plannedEnd ?? '',
    breakMinutes: mission0?.plannedStart ? mission0.plannedBreak : 0,
    durationMinutes: null,
    note: '',
  };
  const mode0 = Number.isInteger(e.durationMinutes) ? 'duree' : (e.start || !mission0 || mission0.plannedStart ? 'horaires' : 'duree');
  const back = missionId ? `#/missions/${missionId}` : '#/missions';

  // Missions proposées : en cours d'abord.
  const order = { en_cours: 0, a_venir: 1, terminee: 2 };
  const missions = [...state.missions].sort((a, b) => order[effectiveStatus(a, today)] - order[effectiveStatus(b, today)] || (a.startDate < b.startDate ? 1 : -1));

  const segmented = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Mode de saisie' },
    [['horaires', 'Arrivée / départ'], ['duree', 'Durée']].map(([value, label]) => h('label', {},
      h('input', { type: 'radio', name: 'mode', value, checked: mode0 === value }), h('span', {}, label))));

  const timesBlock = h('div', {},
    h('div', { class: 'field-row' },
      field('Arrivée', input('start', e.start ?? '', { type: 'time' })),
      field('Départ', input('end', e.end ?? '', { type: 'time' }))),
    field('Pause (minutes)', input('breakMinutes', String(e.breakMinutes ?? 0), { type: 'number', inputmode: 'numeric', min: 0, max: 720, step: 5 })));
  const durationBlock = field('Durée travaillée', input('duration', Number.isInteger(e.durationMinutes) ? `${Math.floor(e.durationMinutes / 60)}:${String(e.durationMinutes % 60).padStart(2, '0')}` : '', { inputmode: 'decimal', placeholder: 'ex. 7:30 ou 7,5' }), { name: 'duration' });
  const summary = h('div', { class: 'summary', 'aria-live': 'polite' });

  const form = h('form', { class: 'form', novalidate: true },
    section(null,
      field('Mission', select('missionId', [{ value: '', label: 'Choisir…' }, ...missions.map((m) => ({ value: m.id, label: missionLabel(state, m) }))], e.missionId)),
      field('Date', input('date', e.date, { type: 'date' })),
      segmented, timesBlock, durationBlock,
      field('Note (privée, jamais exportée)', input('note', e.note ?? '', { maxlength: 300 })),
      summary),
    h('div', { class: 'form-actions' }, button(existing ? 'Enregistrer' : 'Enregistrer le pointage', { type: 'submit', className: 'btn-block' })),
    existing ? h('div', { class: 'danger-zone' }, button('Supprimer ce pointage', {
      kind: 'danger',
      onClick: async () => {
        if (!await confirmDialog('Supprimer ce pointage ?', { ok: 'Supprimer', danger: true })) return;
        ctx.mutate((s) => { s.entries = s.entries.filter((x) => x.id !== existing.id); });
        toast('Pointage supprimé.');
        ctx.navigate(back, { replace: true });
      },
    })) : null);

  // Calcul en direct : heures travaillées, écart avec le planning, poste de nuit.
  const update = () => {
    const v = readForm(form);
    timesBlock.hidden = v.mode !== 'horaires';
    durationBlock.hidden = v.mode !== 'duree';
    const m = state.missions.find((x) => x.id === v.missionId);
    const worked = v.mode === 'duree'
      ? parseDurationInput(v.duration)
      : workedMinutes(v.start, v.end, Number(v.breakMinutes) || 0);
    const planned = m && isValidDate(v.date) ? plannedMinutesOn(m, v.date) : null;
    const parts = [];
    if (worked === null) parts.push(h('span', { class: 'muted' }, 'Saisie incomplète'));
    else {
      parts.push(h('strong', {}, `${formatDuration(worked)} travaillées`));
      if (v.mode === 'horaires' && crossesMidnight(v.start, v.end)) parts.push(h('span', { class: 'badge badge-info' }, 'se termine le lendemain'));
      if (planned) {
        const gap = worked - planned;
        parts.push(h('span', { class: 'muted' }, `prévu ${formatDuration(planned)}`));
        if (gap) parts.push(h('span', { class: ['badge', gap > 0 ? 'badge-info' : 'badge-warn'] }, `écart ${gap > 0 ? '+' : ''}${formatDuration(gap)}`));
      } else if (m && planned === 0) {
        parts.push(h('span', { class: 'muted' }, 'jour non prévu au planning'));
      }
    }
    summary.replaceChildren(...parts);
  };
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = readForm(form);
    const r = validateEntry({ ...v, id: existing?.id }, state);
    if (showErrors(form, r.errors)) return;
    if (r.warnings.length && !await confirmDialog(`${r.warnings.join(' ')} Enregistrer quand même ?`, { ok: 'Enregistrer' })) return;

    const others = state.entries.filter((x) => x.id !== r.value.id);
    const clash = findEntryOverlaps([...others, r.value]).find((p) => p.a.id === r.value.id || p.b.id === r.value.id);
    if (clash) {
      const other = clash.a.id === r.value.id ? clash.b : clash.a;
      const m = state.missions.find((x) => x.id === other.missionId);
      if (!await confirmDialog(`Ces horaires chevauchent un autre pointage (${formatDateFr(other.date)}, ${other.start}–${other.end}${m ? `, ${m.position}` : ''}). Enregistrer quand même ?`, { title: 'Chevauchement', ok: 'Enregistrer' })) return;
    }
    ctx.mutate((s) => {
      if (existing) s.entries = s.entries.map((x) => (x.id === existing.id ? r.value : x));
      else s.entries.push(r.value);
    });
    toast(`Pointage enregistré : ${formatDuration(entryMinutes(r.value))}.`);
    ctx.navigate(`#/missions/${r.value.missionId}`, { replace: true });
  });

  const sameDay = !existing && mission0 ? state.entries.filter((x) => x.missionId === mission0.id && x.date === e.date) : [];
  return page({ title: existing ? 'Modifier le pointage' : 'Pointer', back },
    sameDay.length ? notice(`Un pointage existe déjà ce jour-là pour cette mission. Vous pouvez en ajouter un second (coupure) ou `, 'info',
      h('a', { href: `#/entries/${sameDay[0].id}` }, 'modifier l’existant'), '.') : null,
    form);
}
