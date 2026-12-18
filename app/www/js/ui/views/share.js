// Partager son espace avec un autre iPhone, sans serveur (voir lib/sync.js).
//  1. Mot de passe de partage (le même sur les deux iPhone, donné de vive voix).
//  2. Inviter : un fichier chiffré à envoyer par AirDrop ou Messages ; l'autre
//     iPhone l'ouvre au premier lancement (« rejoindre un espace partagé »).
//  3. Synchroniser : chacun envoie ses modifications ; l'autre les fusionne.
import { h } from '../dom.js';
import {
  page, group, field, input, button, busy, confirmDialog, toast, notice, toggle,
} from '../components.js';
import * as relay from '../../relay.js';
import { icon } from '../icons.js';
import { shareFiles, makeFile } from '../share.js';
import { encryptBackup, readBackup } from '../backup-io.js';
import { mergeStates } from '../../lib/sync.js';
import { validateState, StateError } from '../../lib/validate.js';
import { safeFileName } from '../../lib/markdown.js';
import { formatDateFr, todayLocal } from '../../lib/dates.js';
import * as session from '../../session.js';
import { MIN_PASSWORD } from './lock.js';

const pw = (name) => input(name, '', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
const when = (ms) => (ms ? `${formatDateFr(todayLocal(new Date(ms)), { year: false })} à ${new Date(ms).toTimeString().slice(0, 5)}` : 'jamais');

function passwordForm(ctx, hasPassword) {
  const error = h('p', { class: 'lock-error', role: 'alert' });
  const form = h('form', { class: 'form', novalidate: true },
    field(hasPassword ? 'Nouveau mot de passe de partage' : 'Mot de passe de partage', pw('p1'), { hint: `Au moins ${MIN_PASSWORD} caractères, différent de votre mot de passe de déverrouillage. Donnez-le de vive voix, jamais par message.` }),
    field('Confirmer', pw('p2')),
    error,
    button(hasPassword ? 'Changer' : 'Définir le mot de passe', { type: 'submit', kind: hasPassword ? 'secondary' : 'primary', className: 'btn-block' }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const p1 = form.elements.p1.value;
    const p2 = form.elements.p2.value;
    form.elements.p1.value = '';
    form.elements.p2.value = '';
    if ([...p1].length < MIN_PASSWORD) { error.textContent = `Au moins ${MIN_PASSWORD} caractères.`; return; }
    if (p1 !== p2) { error.textContent = 'Les deux saisies ne correspondent pas.'; return; }
    const relayWasOn = ctx.state.share.relay.enabled;
    // L'espace sur le relais dépend du mot de passe : le changer coupe le temps réel.
    if (relayWasOn) relay.stop();
    ctx.mutate((s) => { s.share = { ...s.share, password: p1, relay: { ...s.share.relay, enabled: false, version: 0, dirty: false } }; });
    toast(relayWasOn ? 'Mot de passe changé. Réactivez le temps réel sur les deux iPhone.' : 'Mot de passe de partage enregistré.');
  });
  return form;
}

async function sendFile(ctx, kind) {
  const { state } = ctx;
  const from = state.profile.firstName || 'iPhone';
  const hide = await busy('Chiffrement du fichier de partage (Argon2)…');
  let file;
  try {
    const bytes = await encryptBackup(state, state.share.password, { kind: 'share', from });
    const name = kind === 'invite'
      ? 'interim-invitation.interim'
      : `interim-sync-${safeFileName(from, 20).replace(/\s+/g, '-')}-${ctx.today}.interim`;
    file = makeFile(bytes, name, 'application/octet-stream');
  } catch (err) {
    toast(`Échec : ${err.message}`, 'error');
    return;
  } finally {
    hide();
  }
  // Le partage iOS exige un geste récent : il part de la boîte de dialogue.
  const ok = await confirmDialog(kind === 'invite'
    ? 'Invitation prête. Envoyez-la par AirDrop ou Messages, puis donnez le mot de passe de partage de vive voix.'
    : 'Fichier prêt. Envoyez-le par AirDrop ou Messages, ou enregistrez-le dans votre dossier iCloud partagé.', { title: 'Partager', ok: 'Envoyer' });
  if (!ok) return;
  const res = await shareFiles([file], 'Intérim');
  if (res !== 'cancelled') ctx.mutate((s) => { s.share = { ...s.share, lastSent: Date.now() }; }, { render: false });
  if (res === 'downloaded') toast('Fichier téléchargé.');
}

async function receiveFile(ctx, file) {
  const local = ctx.state;
  const hide = await busy('Déchiffrement et fusion…');
  let remote;
  let merged;
  let report;
  try {
    remote = await readBackup(file, local.share.password);
    const result = mergeStates(local, remote.state);
    // Revalidation complète : un espace fusionné invalide n'est jamais appliqué.
    merged = validateState(JSON.parse(JSON.stringify(result.state)));
    merged.share = { ...local.share, lastReceived: Date.now() };
    merged.draft = null;
    ({ report } = result);
  } catch (err) {
    toast(err instanceof StateError ? err.message : 'Fichier illisible ou mot de passe de partage différent.', 'error');
    return;
  } finally {
    hide();
  }
  const total = report.added + report.updated + report.removed;
  if (!total) {
    ctx.mutate((s) => { s.share = { ...s.share, lastReceived: Date.now() }; });
    toast('Déjà à jour : aucune modification à fusionner.');
    return;
  }
  const from = remote.from ? ` de ${remote.from}` : '';
  if (!await confirmDialog(`Modifications${from} : ${report.added} ajout(s), ${report.updated} modification(s), ${report.removed} suppression(s). Les fusionner avec votre espace ?`, { title: 'Synchroniser', ok: 'Fusionner' })) return;
  session.replaceState(merged);
  await session.flush();
  toast('Espace synchronisé.');
}

export function shareView(ctx) {
  const { state } = ctx;
  const hasPassword = Boolean(state.share.password);
  const fileInput = h('input', { type: 'file', accept: '.interim,application/octet-stream', hidden: true });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) receiveFile(ctx, fileInput.files[0]); });

  return page({ title: 'Partager mon espace', back: '#/profil' },
    h('section', { class: 'card feature-card' },
      h('div', { class: 'feature' },
        h('span', { class: 'feature-icon', 'aria-hidden': 'true' }, icon('user')),
        h('h2', {}, 'Un espace, deux iPhone'),
        h('p', { class: 'muted' }, 'Sans serveur : vous échangez un fichier chiffré (AirDrop, Messages ou dossier iCloud partagé). Chacun peut tout modifier ; l\u2019app fusionne les changements.'))),

    group('1. Mot de passe de partage', [passwordForm(ctx, hasPassword)],
      hasPassword ? 'Défini. Il est conservé chiffré sur cet iPhone et sert à ouvrir les fichiers échangés.' : 'À définir une fois, le même sur les deux iPhone.'),

    hasPassword ? group('2. Inviter un iPhone', [
      h('div', { class: 'pad stack' },
        button([icon('export'), ' Créer l\u2019invitation'], { kind: 'primary', className: 'btn-block', onClick: () => sendFile(ctx, 'invite') }),
        h('ol', { class: 'steps' },
          h('li', {}, 'Sur l\u2019autre iPhone, ouvrir l\u2019adresse de l\u2019app dans Safari et l\u2019ajouter à l\u2019écran d\u2019accueil.'),
          h('li', {}, 'Enregistrer le fichier reçu dans Fichiers.'),
          h('li', {}, 'Ouvrir l\u2019app → « Restaurer une sauvegarde ou rejoindre un espace partagé » → choisir le fichier → saisir le mot de passe de partage.'))),
    ]) : null,

    hasPassword ? group('3. Synchroniser', [
      h('div', { class: 'pad stack' },
        button([icon('export'), ' Envoyer mes modifications'], { kind: 'primary', className: 'btn-block', onClick: () => sendFile(ctx, 'sync') }),
        button([icon('import'), ' Recevoir des modifications'], { kind: 'secondary', className: 'btn-block', onClick: () => fileInput.click() }),
        fileInput,
        h('p', { class: 'hint' }, `Dernier envoi : ${when(state.share.lastSent)} · dernière réception : ${when(state.share.lastReceived)}`)),
    ], 'Astuce : un dossier iCloud Drive partagé entre vos deux comptes (Fichiers → dossier → Partager) évite l\u2019AirDrop : chacun y enregistre son fichier et ouvre celui de l\u2019autre.') : null,

    hasPassword && relay.isAvailable() ? relaySection(ctx) : null,

    notice('Sans le temps réel : les modifications passent quand vous échangez le fichier. En cas de modification du même élément des deux côtés, la plus récente l\u2019emporte. Réglages, profil et mot de passe de déverrouillage restent propres à chaque iPhone.', 'info'));
}

const STATUS_TEXT = {
  off: 'Désactivé',
  syncing: 'Synchronisation…',
  ok: 'À jour',
  offline: 'Hors ligne : envoi au retour du réseau',
  error: 'Erreur',
};

function relaySection(ctx) {
  const r = ctx.state.share.relay;
  const line = h('p', { class: 'relay-status', 'aria-live': 'polite' });
  const paint = (st) => {
    line.replaceChildren(h('span', { class: ['relay-dot', `relay-${st.state}`], 'aria-hidden': 'true' }),
      `${STATUS_TEXT[st.state] ?? st.state}${st.state === 'error' && st.detail ? ` : ${st.detail}` : ''}`,
      st.state === 'ok' && r.lastSync ? h('span', { class: 'muted' }, ` · ${when(Date.now())}`) : null);
  };
  paint(r.enabled ? relay.getStatus() : { state: 'off' });
  const unsubscribe = relay.onStatus((st) => { if (!line.isConnected) unsubscribe(); else paint(st); });

  const sw = toggle('relay', 'Synchronisation en temps réel', r.enabled, {
    hint: 'Les modifications arrivent sur l\u2019autre iPhone en quelques secondes (app ouverte), sinon à son ouverture.',
  });
  sw.querySelector('input').addEventListener('change', async (e) => {
    if (e.target.checked) {
      ctx.mutate((s) => { s.share.relay = { ...s.share.relay, enabled: true, version: 0, dirty: true }; }, { render: false });
      const hide = await busy('Connexion au relais (dérivation Argon2)…');
      try { await relay.restart(); } finally { hide(); }
      toast(relay.getStatus().state === 'ok' ? 'Temps réel activé.' : `Temps réel : ${relay.getStatus().detail || 'en attente'}`);
    } else {
      relay.stop();
      ctx.mutate((s) => { s.share.relay = { ...s.share.relay, enabled: false }; }, { render: false });
      paint({ state: 'off' });
    }
  });

  return group('4. Temps réel (relais chiffré)', [
    h('div', { class: 'pad stack' },
      sw,
      line,
      r.enabled ? button('Synchroniser maintenant', { kind: 'secondary', className: 'btn-block', onClick: () => relay.syncNow() }) : null,
      r.enabled ? button('Effacer l\u2019espace du relais', {
        kind: 'link', className: 'danger-text',
        onClick: async () => {
          if (!await confirmDialog('Les données chiffrées seront effacées du relais et le temps réel désactivé sur cet iPhone. Vos données restent sur les iPhone.', { title: 'Effacer du relais ?', ok: 'Effacer', danger: true })) return;
          try {
            await relay.deleteRemote();
            relay.stop();
            ctx.mutate((s) => { s.share.relay = { enabled: false, version: 0, dirty: false, lastSync: null }; });
            toast('Espace effacé du relais.');
          } catch (err) {
            toast(`Échec : ${err.message}`, 'error');
          }
        },
      }) : null),
  ], 'Le relais (Cloudflare) ne stocke que des données chiffrées sur vos iPhone ; il ne connaît ni le mot de passe de partage ni la clé. Il voit seulement la taille et l\u2019heure des échanges. Pour l\u2019autre iPhone : activer aussi le temps réel (ou l\u2019inviter après l\u2019avoir activé).');
}
