// Écran de verrouillage : création du coffre, déverrouillage, restauration.
import { h } from '../dom.js';
import { field, input, button, busy, notice, confirmDialog, toast, checkbox } from '../components.js';
import { icon } from '../icons.js';
import * as session from '../../session.js';
import { readBackup, summarize } from '../backup-io.js';
import { StateError } from '../../lib/validate.js';

export const MIN_PASSWORD = 10;

let failures = 0;
let blockedUntil = 0;

const passwordInput = (name, autocomplete) => input(name, '', {
  type: 'password', autocomplete, autocapitalize: 'off', spellcheck: 'false', required: true, minlength: MIN_PASSWORD,
});

/** Lit puis vide immédiatement les champs mot de passe du formulaire. */
function takePasswords(form) {
  const out = {};
  for (const el of form.querySelectorAll('input[type=password]')) {
    out[el.name] = el.value;
    el.value = '';
  }
  return out;
}

function checkNewPassword(pw, confirm) {
  if ([...pw].length < MIN_PASSWORD) return `Au moins ${MIN_PASSWORD} caractères.`;
  if (pw !== confirm) return 'Les deux saisies ne correspondent pas.';
  return null;
}

// Champ caché « nom d'utilisateur » : permet au trousseau iCloud, si vous le
// souhaitez, d'associer le mot de passe à l'app (remplissage par Face ID).
const usernameField = () => h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'interim', hidden: true, readOnly: true, tabindex: '-1', 'aria-hidden': 'true' });

function shell(...content) {
  return h('main', { class: 'lock' },
    h('div', { class: 'lock-card' }, h('div', { class: 'lock-icon' }, icon('lock')), ...content));
}

export function renderUnlock(root) {
  const error = h('p', { class: 'lock-error', role: 'alert' });
  const pw = passwordInput('password', 'current-password');
  const form = h('form', { class: 'form', novalidate: true }, usernameField(),
    field('Mot de passe', pw),
    error,
    button('Déverrouiller', { type: 'submit', className: 'btn-block' }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    if (Date.now() < blockedUntil) {
      error.textContent = `Trop d'essais. Patientez ${Math.ceil((blockedUntil - Date.now()) / 1000)} s.`;
      return;
    }
    const { password } = takePasswords(form);
    if (!password) return;
    const hide = await busy('Déchiffrement en cours… (dérivation de la clé Argon2)');
    try {
      await session.unlock(password);
      failures = 0;
    } catch (err) {
      failures++;
      // Délai croissant après 3 échecs : 5 s, 10 s, 20 s… (max 5 min).
      if (failures >= 3) blockedUntil = Date.now() + Math.min(300, 5 * 2 ** (failures - 3)) * 1000;
      error.textContent = err.message.startsWith('Données déchiffrées') ? err.message : 'Mot de passe incorrect ou données illisibles.';
      pw.focus();
    } finally {
      hide();
    }
  });

  const forgot = h('details', { class: 'lock-forgot' },
    h('summary', {}, 'Mot de passe oublié ?'),
    h('p', {}, "Vos données sont chiffrées avec votre mot de passe : personne ne peut les récupérer sans lui, pas même le développeur. Vous pouvez tout effacer puis restaurer une sauvegarde chiffrée dont vous connaissez le mot de passe."),
    button('Effacer toutes les données', {
      kind: 'danger',
      onClick: async () => {
        if (!await confirmDialog('Toutes les missions, agences, lieux et heures enregistrés sur cet appareil seront définitivement supprimés.', { title: 'Tout effacer ?', ok: 'Effacer', danger: true, typeToConfirm: 'EFFACER' })) return;
        await session.destroy();
        toast('Données effacées.');
        renderSetup(root);
      },
    }));

  root.replaceChildren(shell(
    h('h1', {}, 'Intérim'),
    h('p', { class: 'lock-sub' }, 'Application verrouillée'),
    form,
    forgot));
  pw.focus();
}

export function renderSetup(root) {
  const error = h('p', { class: 'lock-error', role: 'alert' });
  const form = h('form', { class: 'form', novalidate: true }, usernameField(),
    field('Nouveau mot de passe', passwordInput('password', 'new-password'), { hint: `Au moins ${MIN_PASSWORD} caractères. Une phrase de passe est idéale.` }),
    field('Confirmer le mot de passe', passwordInput('confirm', 'new-password')),
    notice("Aucune récupération possible : si vous oubliez ce mot de passe, vos données seront perdues. Pensez aux sauvegardes chiffrées.", 'warn'),
    error,
    button('Créer mon espace chiffré', { type: 'submit', className: 'btn-block' }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { password, confirm } = takePasswords(form);
    const problem = checkNewPassword(password, confirm);
    if (problem) { error.textContent = problem; return; }
    const hide = await busy('Chiffrement en cours… (dérivation de la clé Argon2)');
    try {
      await session.create(password);
    } catch (err) {
      error.textContent = `Création impossible : ${err.message}`;
    } finally {
      hide();
    }
  });

  root.replaceChildren(shell(
    h('h1', {}, 'Bienvenue'),
    h('p', { class: 'lock-sub' }, 'Vos missions restent sur cet iPhone, chiffrées. Choisissez un mot de passe.'),
    form,
    restoreBlock()));
}

/** Restauration d'une sauvegarde au premier lancement (nouvel appareil). */
function restoreBlock() {
  const error = h('p', { class: 'lock-error', role: 'alert' });
  const file = h('input', { type: 'file', name: 'file', accept: '.interim,application/octet-stream' });
  const keep = checkbox('keep', 'Utiliser aussi ce mot de passe pour déverrouiller l\u2019app', true);
  const newFields = h('div', { hidden: true },
    field('Nouveau mot de passe', passwordInput('password', 'new-password')),
    field('Confirmer', passwordInput('confirm', 'new-password')));
  keep.querySelector('input').addEventListener('change', (e) => { newFields.hidden = e.target.checked; });

  const form = h('form', { class: 'form', novalidate: true },
    field('Fichier (.interim)', file),
    field('Mot de passe de la sauvegarde', passwordInput('backupPassword', 'off'), { hint: 'Pour un espace partagé : le mot de passe de partage.' }),
    keep, newFields, error,
    button('Restaurer', { type: 'submit', kind: 'secondary', className: 'btn-block' }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    const keepPw = form.elements.keep.checked;
    const { backupPassword, password, confirm } = takePasswords(form);
    if (!file.files[0]) { error.textContent = 'Choisissez un fichier.'; return; }
    if (!keepPw) {
      const problem = checkNewPassword(password, confirm);
      if (problem) { error.textContent = problem; return; }
    } else if ([...backupPassword].length < MIN_PASSWORD) {
      error.textContent = `Ce mot de passe est trop court pour devenir le mot de passe principal (${MIN_PASSWORD} caractères minimum).`;
      return;
    }
    let restored;
    let kind = 'backup';
    let relayOn = false;
    let hide = await busy('Déchiffrement…');
    try {
      ({ state: restored, kind, relay: relayOn } = await readBackup(file.files[0], backupPassword));
      // Invitation d'un espace partagé : on garde le mot de passe de partage
      // (chiffré avec le reste) pour les synchronisations suivantes, et le temps
      // réel est activé si l'espace l'utilise.
      if (kind === 'share') {
        restored.share = {
          password: backupPassword, lastSent: null, lastReceived: Date.now(),
          relay: { enabled: relayOn, version: 0, dirty: false, lastSync: null },
        };
      }
    } catch (err) {
      error.textContent = err instanceof StateError ? err.message : 'Mot de passe incorrect ou fichier illisible.';
      return;
    } finally {
      hide();
    }
    const what = kind === 'share' ? 'Espace partagé' : 'Sauvegarde valide';
    if (!await confirmDialog(`${what} : ${summarize(restored)}. L\u2019installer sur cet appareil ?`, { ok: kind === 'share' ? 'Rejoindre' : 'Restaurer' })) return;
    hide = await busy('Chiffrement des données restaurées…');
    try {
      await session.create(keepPw ? backupPassword : password, restored);
      toast('Sauvegarde restaurée.');
    } catch (err) {
      error.textContent = `Restauration impossible : ${err.message}`;
    } finally {
      hide();
    }
  });

  return h('details', { class: 'lock-forgot' }, h('summary', {}, 'Restaurer une sauvegarde ou rejoindre un espace partagé'), form);
}
