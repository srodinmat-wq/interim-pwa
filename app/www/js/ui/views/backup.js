// Sauvegarde chiffrée complète et restauration.
import { h } from '../dom.js';
import { page, section, field, input, button, busy, confirmDialog, toast, notice } from '../components.js';
import { shareFiles, makeFile } from '../share.js';
import { encryptBackup, decryptBackup, summarize } from '../backup-io.js';
import { StateError } from '../../lib/validate.js';
import { MIN_PASSWORD } from './lock.js';
import * as session from '../../session.js';

const pw = (name, autocomplete = 'off') => input(name, '', { type: 'password', autocomplete, autocapitalize: 'off', spellcheck: 'false' });

function takePasswords(form) {
  const out = {};
  for (const el of form.querySelectorAll('input[type=password]')) { out[el.name] = el.value; el.value = ''; }
  return out;
}

export function backupView(ctx) {
  const exportError = h('p', { class: 'lock-error', role: 'alert' });
  const exportForm = h('form', { class: 'form', novalidate: true },
    h('p', { class: 'hint pad' }, 'Le fichier contient toutes vos données (agences, lieux, missions, heures, réglages), chiffrées (Argon2id + AES-256-GCM). Vous pouvez reprendre votre mot de passe habituel ou en choisir un autre.'),
    field('Mot de passe de la sauvegarde', pw('password', 'new-password'), { hint: `Au moins ${MIN_PASSWORD} caractères.` }),
    field('Confirmer', pw('confirm', 'new-password')),
    exportError,
    button('Créer la sauvegarde chiffrée', { type: 'submit', className: 'btn-block' }));

  exportForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    exportError.textContent = '';
    const { password, confirm } = takePasswords(exportForm);
    if ([...password].length < MIN_PASSWORD) { exportError.textContent = `Au moins ${MIN_PASSWORD} caractères.`; return; }
    if (password !== confirm) { exportError.textContent = 'Les deux saisies ne correspondent pas.'; return; }
    const hide = await busy('Chiffrement de la sauvegarde (Argon2)…');
    let file;
    try {
      const bytes = await encryptBackup(ctx.state, password);
      file = makeFile(bytes, `interim-sauvegarde-${ctx.today}.interim`, 'application/octet-stream');
    } catch (err) {
      exportError.textContent = `Échec : ${err.message}`;
      return;
    } finally {
      hide();
    }
    // Le partage exige un geste récent : on le propose dans une boîte de dialogue.
    if (await confirmDialog('Sauvegarde prête. Choisissez ensuite « Enregistrer dans Fichiers » (iCloud Drive ou l’iPhone).', { title: 'Sauvegarde chiffrée', ok: 'Partager le fichier' })) {
      const res = await shareFiles([file], 'Sauvegarde Intérim');
      if (res === 'downloaded') toast('Fichier téléchargé.');
    }
  });

  const importError = h('p', { class: 'lock-error', role: 'alert' });
  const file = h('input', { type: 'file', name: 'file', accept: '.interim,application/octet-stream' });
  const importForm = h('form', { class: 'form', novalidate: true },
    notice('La restauration REMPLACE toutes les données actuelles de l’app. Votre mot de passe principal reste inchangé.', 'warn'),
    field('Fichier (.interim)', file),
    field('Mot de passe de la sauvegarde', pw('password')),
    importError,
    button('Restaurer', { type: 'submit', kind: 'secondary', className: 'btn-block' }));

  importForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    importError.textContent = '';
    const { password } = takePasswords(importForm);
    if (!file.files[0]) { importError.textContent = 'Choisissez un fichier.'; return; }
    const hide = await busy('Déchiffrement de la sauvegarde…');
    let restored;
    try {
      restored = await decryptBackup(file.files[0], password);
    } catch (err) {
      importError.textContent = err instanceof StateError ? err.message : 'Mot de passe incorrect ou fichier illisible.';
      return;
    } finally {
      hide();
    }
    if (!await confirmDialog(`Remplacer toutes les données actuelles (${summarize(ctx.state)}) par celles de la sauvegarde (${summarize(restored)}) ?`, { title: 'Restaurer ?', ok: 'Remplacer', danger: true })) return;
    // Le mot de passe de partage est propre à cet iPhone : il n'est jamais dans un fichier.
    restored.share = ctx.state.share;
    session.replaceState(restored);
    await session.flush();
    toast('Sauvegarde restaurée.');
    ctx.navigate('#/missions');
  });

  return page({ title: 'Sauvegarde', back: '#/profil' },
    section('Exporter une sauvegarde chiffrée', exportForm),
    section('Restaurer une sauvegarde', importForm),
    h('p', { class: 'hint pad' }, 'Conseil : faites une sauvegarde chaque mois et conservez-la dans Fichiers. Sans sauvegarde, une perte de l’iPhone ou un effacement des données de Safari fait tout perdre.'));
}
