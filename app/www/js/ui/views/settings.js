// Réglages simplifiés, façon iOS : groupes courts, interrupteurs, enregistrement
// automatique à chaque modification (pas de bouton « Enregistrer »).
// Les réglages rarement utiles sont repliés sous « Avancé ».
import { h } from '../dom.js';
import {
  page, field, input, select, toggle, button, toast, notice, busy, confirmDialog,
} from '../components.js';
import { validateSettings } from '../../lib/validate.js';
import { OVERTIME_SCOPES, DEFAULT_NEW_TEMPLATE, DEFAULT_ADVANCED_TEMPLATE } from '../../lib/model.js';
import { WEEKDAYS_LETTER } from '../../lib/dates.js';
import * as session from '../../session.js';
import { MIN_PASSWORD } from './lock.js';
import { isStandalone, notificationState, testNotification } from '../notify.js';

// Sections repliables ouvertes (conservées entre deux affichages, en mémoire).
const openDetails = new Set();

function block(title, footer, ...children) {
  return h('section', { class: 'group' },
    title ? h('h2', { class: 'group-title' }, title) : null,
    h('div', { class: 'group-body settings-body' }, ...children),
    footer ? h('p', { class: 'group-footer' }, footer) : null);
}

function disclosure(id, title, ...children) {
  const d = h('details', { class: 'settings-more', open: openDetails.has(id) }, h('summary', {}, title), ...children);
  d.addEventListener('toggle', () => { if (d.open) openDetails.add(id); else openDetails.delete(id); });
  return d;
}

/** Lit le formulaire « a.b » → { a: { b } } et l'enregistre s'il est valide. */
function saveForm(ctx, form, status) {
  const nested = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    const isList = el.name.endsWith('[]');
    const path = (isList ? el.name.slice(0, -2) : el.name).split('.');
    let target = nested;
    while (path.length > 1) {
      target = (target[path[0]] ??= {});
      path.shift();
    }
    const key = path[0];
    if (isList) { target[key] ??= []; if (el.checked) target[key].push(el.value); }
    else target[key] = el.type === 'checkbox' ? el.checked : el.value;
  }
  const r = validateSettings(nested);
  for (const f of form.querySelectorAll('.field')) {
    const msg = r.errors[f.dataset.field] ?? '';
    f.querySelector('.error').textContent = msg;
    f.classList.toggle('has-error', Boolean(msg));
  }
  if (!r.ok) { status.textContent = 'À corriger'; return null; }
  ctx.mutate((s) => { s.settings = r.value; }, { render: false });
  status.textContent = 'Enregistré';
  clearTimeout(status.timer);
  status.timer = setTimeout(() => { status.textContent = ''; }, 1800);
  return r.value;
}

function reminderInfo() {
  const st = notificationState();
  if (!isStandalone()) return 'Installez l’app sur l’écran d’accueil pour recevoir des notifications.';
  if (st === 'denied') return 'Notifications refusées : Réglages iOS → Notifications → Intérim.';
  if (st === 'unsupported') return 'Notifications non prises en charge.';
  return 'Affichés quand l’app est ouverte. Pour des alarmes fiables, exportez le calendrier .ics (Profil → Exporter).';
}

export function settingsView(ctx) {
  const s = ctx.state.settings;
  const status = h('span', { class: 'save-status', 'aria-live': 'polite' });
  const scopes = Object.entries(OVERTIME_SCOPES).map(([value, label]) => ({ value, label }));
  const advWarning = notice('Vérifiez la syntaxe Advanced URI dans la documentation du plugin avant de l’activer (voir docs/HYPOTHESES.md).', 'warn');
  advWarning.hidden = !s.obsidian.advancedEnabled;

  const form = h('form', { class: 'form settings', novalidate: true },
    block('Pointage', 'Les journées prévues sont comptées dès qu’elles sont terminées. Supprimez un pointage pour une absence : il ne revient pas.',
      toggle('autoFill', 'Pointage automatique', s.autoFill),
      h('div', { class: 'field-row' },
        field('Arrivée', input('defaults.plannedStart', s.defaults.plannedStart, { type: 'time' })),
        field('Départ', input('defaults.plannedEnd', s.defaults.plannedEnd, { type: 'time' }))),
      field('Pause par défaut (min)', input('defaults.plannedBreak', String(s.defaults.plannedBreak), { type: 'number', inputmode: 'numeric', min: 0, max: 720, step: 5 }), { name: 'defaultBreak' }),
      h('fieldset', { class: 'field', dataset: { field: 'defaultWorkDays' } }, h('legend', {}, 'Jours travaillés par défaut'),
        h('div', { class: 'chips' }, WEEKDAYS_LETTER.map((l, i) => h('label', { class: 'chip' },
          h('input', { type: 'checkbox', name: 'defaults.workDays[]', value: String(i + 1), checked: s.defaults.workDays.includes(i + 1) }),
          h('span', { 'aria-label': ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'][i] }, l)))),
        h('small', { class: 'error' }))),

    block('Heures', 'Base mensuelle : sert au taux de remplissage du Planning (151 h ≈ 35 h × 52 semaines ÷ 12). Heures sup : au-delà de 35 h puis de 43 h par semaine (lundi–dimanche).',
      field('Base mensuelle (h)', input('monthlyBase', String(s.monthlyBase), { inputmode: 'decimal' }), { name: 'monthlyBase' }),
      h('div', { class: 'field-row' },
        field('Seuil heures sup 1 (h)', input('overtime.threshold1', String(s.overtime.threshold1), { inputmode: 'decimal' }), { name: 'threshold1' }),
        field('Seuil heures sup 2 (h)', input('overtime.threshold2', String(s.overtime.threshold2), { inputmode: 'decimal' }), { name: 'threshold2' })),
      field('Calcul', select('overtime.scope', scopes, s.overtime.scope))),

    block('Rappels', reminderInfo(),
      toggle('reminders.enabled', 'Notifications', s.reminders.enabled),
      toggle('reminders.dayBefore', 'La veille d’une mission', s.reminders.dayBefore),
      field('À partir de', input('reminders.dayBeforeTime', s.reminders.dayBeforeTime, { type: 'time' })),
      toggle('reminders.hourBefore', 'Une heure avant', s.reminders.hourBefore),
      toggle('reminders.everyDay', 'Chaque jour travaillé', s.reminders.everyDay, { hint: 'Sinon : premier jour de la mission seulement.' }),
      button('Tester une notification', { kind: 'link', onClick: async () => toast(await testNotification()) })),

    block('Obsidian', 'Seuls dates, horaires, heures, lieux, agences et statuts sont envoyés.',
      field('Nom du coffre', input('obsidian.vault', s.obsidian.vault, { maxlength: 100, autocapitalize: 'off', spellcheck: 'false', placeholder: 'Exactement comme dans Obsidian' }), { name: 'vault' }),
      toggle('obsidian.exportDetail', 'Une fiche par mission', s.obsidian.exportDetail),
      disclosure('obsidian', 'Avancé',
        field('Longueur maximale d’un lien', input('obsidian.maxUriLength', String(s.obsidian.maxUriLength), { type: 'number', inputmode: 'numeric', min: 1000, max: 1000000, step: 500 }), { name: 'maxUriLength' }),
        toggle('obsidian.advancedEnabled', 'Plugin Advanced URI', s.obsidian.advancedEnabled, { hint: 'Remplace la note existante et découpe les longs contenus.' }),
        advWarning,
        field('Modèle « nouvelle note »', input('obsidian.newTemplate', s.obsidian.newTemplate, { autocapitalize: 'off', spellcheck: 'false' }), { name: 'newTemplate' }),
        field('Modèle Advanced URI', input('obsidian.advancedTemplate', s.obsidian.advancedTemplate, { autocapitalize: 'off', spellcheck: 'false' }), { name: 'advancedTemplate' }),
        h('div', { class: 'field-row' },
          field('Mode remplacer', input('obsidian.modeOverwrite', s.obsidian.modeOverwrite, { autocapitalize: 'off' }), { name: 'modeOverwrite' }),
          field('Mode ajouter', input('obsidian.modeAppend', s.obsidian.modeAppend, { autocapitalize: 'off' }), { name: 'modeAppend' })),
        button('Rétablir les modèles', {
          kind: 'link',
          onClick: () => {
            form.elements['obsidian.newTemplate'].value = DEFAULT_NEW_TEMPLATE;
            form.elements['obsidian.advancedTemplate'].value = DEFAULT_ADVANCED_TEMPLATE;
            form.elements['obsidian.modeOverwrite'].value = 'overwrite';
            form.elements['obsidian.modeAppend'].value = 'append';
            saveForm(ctx, form, status);
          },
        }))),

    block('Verrouillage', 'Si vous revenez dans l\u2019app avant ce délai, tout est intact sans mot de passe. Après, elle se verrouille et la saisie en cours est conservée. Inactivité : verrouillage après 1 minute.',
      field('En arrière-plan', select('lockGrace', [
        { value: '0', label: 'Verrouiller immédiatement' },
        { value: '30', label: 'Après 30 secondes' },
        { value: '120', label: 'Après 2 minutes' },
      ], String(s.lockGrace)))),

    block('Confidentialité', 'La position n’est demandée que lorsque vous touchez « Utiliser ma position » sur la fiche d’un lieu.',
      toggle('geolocation', 'Localisation des lieux', s.geolocation)));

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => {
    const t = e.target;
    // L'autorisation des notifications se demande pendant le geste de l'utilisateur.
    if (t.name === 'reminders.enabled' && t.checked && notificationState() === 'default' && isStandalone()) {
      Notification.requestPermission().then((res) => { if (res !== 'granted') toast('Notifications non autorisées.'); });
    }
    if (t.name === 'obsidian.advancedEnabled') advWarning.hidden = !t.checked;
    saveForm(ctx, form, status);
  });

  return page({ title: 'Réglages', back: '#/profil', action: status }, form, securitySection(), dangerSection());
}

function securitySection() {
  const error = h('p', { class: 'lock-error', role: 'alert' });
  const pw = (name, autocomplete) => input(name, '', { type: 'password', autocomplete, autocapitalize: 'off', spellcheck: 'false' });
  const form = h('form', { class: 'form', novalidate: true },
    h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'interim', hidden: true, readOnly: true, tabindex: '-1', 'aria-hidden': 'true' }),
    field('Mot de passe actuel', pw('current', 'current-password')),
    field('Nouveau mot de passe', pw('next', 'new-password'), { hint: `Au moins ${MIN_PASSWORD} caractères.` }),
    field('Confirmer', pw('confirm', 'new-password')),
    error,
    button('Changer le mot de passe', { type: 'submit', kind: 'secondary', className: 'btn-block' }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    const vals = {};
    for (const el of form.querySelectorAll('input[type=password]')) { vals[el.name] = el.value; el.value = ''; }
    if ([...vals.next].length < MIN_PASSWORD) { error.textContent = `Au moins ${MIN_PASSWORD} caractères.`; return; }
    if (vals.next !== vals.confirm) { error.textContent = 'Les deux saisies ne correspondent pas.'; return; }
    const hide = await busy('Vérification puis rechiffrement (Argon2)…');
    try {
      await session.changePassword(vals.current, vals.next);
      toast('Mot de passe changé.');
    } catch (err) {
      error.textContent = err.message;
    } finally {
      hide();
    }
  });
  return h('section', { class: 'group' }, h('h2', { class: 'group-title' }, 'Sécurité'),
    h('div', { class: 'group-body settings-body' }, disclosure('password', 'Changer le mot de passe', form)));
}

function dangerSection() {
  return h('section', { class: 'group' },
    h('div', { class: 'group-body settings-body' },
      button('Effacer toutes les données', {
        kind: 'link', className: 'danger-text',
        onClick: async () => {
          if (!await confirmDialog('Toutes les données de cet appareil seront supprimées définitivement. Faites d’abord une sauvegarde.', { title: 'Tout effacer ?', ok: 'Effacer', danger: true, typeToConfirm: 'EFFACER' })) return;
          await session.destroy();
          location.hash = '#/accueil';
          location.reload();
        },
      })));
}
