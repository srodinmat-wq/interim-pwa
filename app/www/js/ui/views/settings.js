// Réglages : heures sup, Obsidian, rappels, valeurs par défaut, localisation,
// mot de passe, effacement.
import { h } from '../dom.js';
import {
  page, section, field, input, select, checkbox, button, readForm, showErrors, toast, notice, busy, confirmDialog,
} from '../components.js';
import { validateSettings } from '../../lib/validate.js';
import { OVERTIME_SCOPES, DEFAULT_NEW_TEMPLATE, DEFAULT_ADVANCED_TEMPLATE } from '../../lib/model.js';
import { WEEKDAYS_LETTER } from '../../lib/dates.js';
import * as session from '../../session.js';
import { MIN_PASSWORD } from './lock.js';
import { isStandalone, notificationState, testNotification } from '../notify.js';

function remindersInfo() {
  const st = notificationState();
  const lines = [];
  if (!isStandalone()) lines.push('L’app n’est pas installée sur l’écran d’accueil : iOS n’autorise pas les notifications dans Safari.');
  if (st === 'unsupported') lines.push('Notifications non prises en charge par ce navigateur.');
  if (st === 'denied') lines.push('Notifications refusées : réactivez-les dans Réglages iOS → Notifications → Intérim.');
  lines.push('Une PWA ne tourne pas en arrière-plan : ces rappels ne s’affichent que lorsque l’app est ouverte et déverrouillée. Pour être prévenu à coup sûr, exportez le calendrier .ics (onglet Exporter).');
  return notice(lines.join(' '), 'info');
}

export function settingsView(ctx) {
  const { state } = ctx;
  const s = state.settings;
  const scopeOptions = Object.entries(OVERTIME_SCOPES).map(([value, label]) => ({ value, label }));

  const advToggle = checkbox('obsidian.advancedEnabled', 'Utiliser le plugin Advanced URI (écrire dans une note existante, découper les longs contenus)', s.obsidian.advancedEnabled);
  const form = h('form', { class: 'form', novalidate: true },
    section('Heures supplémentaires',
      h('div', { class: 'field-row' },
        field('Seuil 1 (h/semaine)', input('overtime.threshold1', String(s.overtime.threshold1), { inputmode: 'decimal' }), { name: 'threshold1' }),
        field('Seuil 2 (h/semaine)', input('overtime.threshold2', String(s.overtime.threshold2), { inputmode: 'decimal' }), { name: 'threshold2' })),
      field('Base de calcul', select('overtime.scope', scopeOptions, s.overtime.scope),
        { hint: 'Règle légale par défaut : au-delà de 35 h, puis de 43 h, par semaine civile (lundi–dimanche).' })),

    section('Obsidian',
      field('Nom du coffre (vault)', input('obsidian.vault', s.obsidian.vault, { maxlength: 100, autocapitalize: 'off', spellcheck: 'false' }), { name: 'vault', hint: 'Exactement comme affiché dans Obsidian.' }),
      checkbox('obsidian.exportDetail', 'Proposer aussi une fiche par mission (Missions/Detail/)', s.obsidian.exportDetail),
      field('Longueur maximale d’un lien (caractères)', input('obsidian.maxUriLength', String(s.obsidian.maxUriLength), { type: 'number', inputmode: 'numeric', min: 1000, max: 1000000, step: 500 }), { name: 'maxUriLength', hint: 'Au-delà : découpage (Advanced URI) ou partage du fichier.' }),
      advToggle,
      notice('La syntaxe Advanced URI pré-remplie n’a pas pu être vérifiée dans la documentation du plugin. Comparez-la à la page « Writing » de sa documentation avant de l’activer (voir docs/HYPOTHESES.md).', 'warn'),
      h('details', { class: 'advanced' }, h('summary', {}, 'Modèles de liens (avancé)'),
        field('Création de note', input('obsidian.newTemplate', s.obsidian.newTemplate, { autocapitalize: 'off', spellcheck: 'false' }), { name: 'newTemplate', hint: 'Variables : {vault} {file} {content}' }),
        field('Advanced URI', input('obsidian.advancedTemplate', s.obsidian.advancedTemplate, { autocapitalize: 'off', spellcheck: 'false' }), { name: 'advancedTemplate', hint: 'Variables : {vault} {filepath} {data} {mode}' }),
        h('div', { class: 'field-row' },
          field('Mode « remplacer »', input('obsidian.modeOverwrite', s.obsidian.modeOverwrite, { autocapitalize: 'off' }), { name: 'modeOverwrite' }),
          field('Mode « ajouter »', input('obsidian.modeAppend', s.obsidian.modeAppend, { autocapitalize: 'off' }), { name: 'modeAppend' })),
        button('Rétablir les modèles par défaut', {
          kind: 'secondary',
          onClick: () => {
            form.elements['obsidian.newTemplate'].value = DEFAULT_NEW_TEMPLATE;
            form.elements['obsidian.advancedTemplate'].value = DEFAULT_ADVANCED_TEMPLATE;
            form.elements['obsidian.modeOverwrite'].value = 'overwrite';
            form.elements['obsidian.modeAppend'].value = 'append';
          },
        }))),

    section('Rappels',
      checkbox('reminders.enabled', 'Activer les notifications de rappel', s.reminders.enabled),
      checkbox('reminders.dayBefore', 'La veille d’une mission', s.reminders.dayBefore),
      field('À partir de', input('reminders.dayBeforeTime', s.reminders.dayBeforeTime, { type: 'time' })),
      checkbox('reminders.hourBefore', 'Une heure avant le début', s.reminders.hourBefore),
      checkbox('reminders.everyDay', 'Chaque jour travaillé (sinon : premier jour seulement)', s.reminders.everyDay),
      remindersInfo(),
      h('div', { class: 'pad' }, button('Tester une notification', { kind: 'secondary', onClick: async () => toast(await testNotification()) }))),

    section('Nouvelles missions',
      h('div', { class: 'field-row' },
        field('Arrivée', input('defaults.plannedStart', s.defaults.plannedStart, { type: 'time' })),
        field('Départ', input('defaults.plannedEnd', s.defaults.plannedEnd, { type: 'time' }))),
      field('Pause (minutes)', input('defaults.plannedBreak', String(s.defaults.plannedBreak), { type: 'number', inputmode: 'numeric', min: 0, max: 720, step: 5 }), { name: 'defaultBreak' }),
      h('fieldset', { class: 'field', dataset: { field: 'defaultWorkDays' } }, h('legend', {}, 'Jours travaillés'),
        h('div', { class: 'chips' }, WEEKDAYS_LETTER.map((l, i) => h('label', { class: 'chip' },
          h('input', { type: 'checkbox', name: 'defaults.workDays[]', value: String(i + 1), checked: s.defaults.workDays.includes(i + 1) }),
          h('span', {}, l)))),
        h('small', { class: 'error' }))),

    section('Localisation',
      checkbox('geolocation', 'Permettre de relever la position d’un lieu (demandée seulement quand vous touchez le bouton)', s.geolocation)),

    h('div', { class: 'form-actions' }, button('Enregistrer les réglages', { type: 'submit', className: 'btn-block' })));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // La demande d'autorisation doit partir du geste de l'utilisateur, avant tout « await ».
    const wantNotif = form.elements['reminders.enabled'].checked;
    const permission = wantNotif && notificationState() === 'default' && isStandalone()
      ? Notification.requestPermission() : null;

    const flat = readForm(form);
    const nested = {};
    for (const [k, v] of Object.entries(flat)) {
      const [group, key] = k.split('.');
      if (key) (nested[group] ??= {})[key] = v;
      else nested[group] = v;
    }
    const r = validateSettings(nested);
    if (showErrors(form, r.errors)) return;
    ctx.mutate((st) => { st.settings = r.value; });
    if (permission) {
      const res = await permission;
      toast(res === 'granted' ? 'Réglages enregistrés. Notifications autorisées.' : 'Réglages enregistrés. Notifications non autorisées.');
    } else {
      toast('Réglages enregistrés.');
    }
  });

  return page({ title: 'Réglages', back: '#/more' }, form, passwordSection(), dangerSection(ctx));
}

function passwordSection() {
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
  return section('Mot de passe', form);
}

function dangerSection() {
  return section('Zone de danger', h('div', { class: 'pad' },
    h('p', { class: 'hint' }, 'Efface définitivement toutes les données de cet appareil. Faites d’abord une sauvegarde.'),
    button('Effacer toutes les données', {
      kind: 'danger',
      onClick: async () => {
        if (!await confirmDialog('Toutes les données de cet appareil seront supprimées définitivement.', { title: 'Tout effacer ?', ok: 'Effacer', danger: true, typeToConfirm: 'EFFACER' })) return;
        await session.destroy();
        location.hash = '#/missions';
        location.reload();
      },
    })));
}
