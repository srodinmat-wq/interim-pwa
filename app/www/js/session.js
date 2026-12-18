// Session : déverrouillage, état déchiffré en mémoire, enregistrement chiffré,
// verrouillage.
//
// Au verrouillage :
//  1. l'interface est remplacée immédiatement par l'écran de verrouillage
//     (avant même la capture d'écran du sélecteur d'apps iOS) ;
//  2. la référence à l'état déchiffré est supprimée ;
//  3. un éventuel enregistrement en cours est terminé ;
//  4. le worker efface le mot de passe (octets remis à zéro).
// Limite : les chaînes JavaScript sont immuables et libérées par le ramasse-
// miettes ; on supprime toutes les références, sans pouvoir forcer l'effacement
// immédiat de leur mémoire (voir README, « Sécurité »).

import * as cryptoClient from './crypto-client.js';
import * as store from './store.js';
import { emptyState } from './lib/model.js';
import { validateState } from './lib/validate.js';
import { snapshotRecords, stampChanges } from './lib/sync.js';

let state = null;
let locked = true;
let dirty = false;
let saveChain = Promise.resolve();
let lockChain = Promise.resolve();

const listeners = { lock: new Set(), unlock: new Set(), change: new Set(), saving: new Set(), error: new Set(), records: new Set() };

// Décalage entre l'horloge de cet iPhone et celle du relais : les horodatages
// suivent l'heure du relais, pour que « la modification la plus récente gagne »
// ne dépende pas de l'heure des téléphones.
let clockOffset = 0;
export function setClockOffset(ms) { clockOffset = Number.isFinite(ms) ? Math.round(ms) : 0; }
export const now = () => Date.now() + clockOffset;
export function on(event, fn) {
  listeners[event].add(fn);
  return () => listeners[event].delete(fn);
}
function emit(event, payload) {
  for (const fn of listeners[event]) {
    try { fn(payload); } catch (e) { console.error(e); }
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encode = (s) => encoder.encode(s);

export const isLocked = () => locked;
export const hasVault = async () => (await store.readVault()) !== null;

export function getState() {
  if (!state) throw new Error('Session verrouillée');
  return state;
}

/** Déverrouille avec le mot de passe saisi. Erreur générique en cas d'échec. */
export async function unlock(passwordText) {
  await lockChain;
  const data = await store.readVault();
  if (!data) throw new Error('Aucune donnée à déverrouiller');
  const plaintext = await cryptoClient.unlock(encode(passwordText), data);
  let parsed;
  try {
    parsed = validateState(JSON.parse(decoder.decode(plaintext)));
  } catch (e) {
    await cryptoClient.lock();
    throw new Error(`Données déchiffrées mais invalides : ${e.message}`);
  } finally {
    plaintext.fill(0);
  }
  state = parsed;
  locked = false;
  dirty = false;
  emit('unlock');
}

/** Crée le coffre (premier lancement ou restauration). */
export async function create(passwordText, initial = emptyState()) {
  await lockChain;
  const ciphertext = await cryptoClient.create(encode(passwordText), encode(JSON.stringify(initial)));
  await store.writeVault(ciphertext);
  state = initial;
  locked = false;
  dirty = false;
  emit('unlock');
}

/**
 * Applique une modification à l'état puis l'enregistre (chiffré).
 * `render: false` : l'écran courant gère lui-même son affichage (réglages
 * enregistrés automatiquement, sans redessiner le formulaire en cours de saisie).
 */
export function mutate(fn, { render = true } = {}) {
  if (!state) throw new Error('Session verrouillée');
  // Horodatage automatique des enregistrements modifiés et mémoire des
  // suppressions : indispensable pour fusionner deux iPhone partagés.
  const before = snapshotRecords(state);
  const out = fn(state);
  const changed = stampChanges(before, state, now());
  if (changed && state.share?.relay?.enabled) state.share.relay.dirty = true;
  scheduleSave();
  emit('change', { render });
  if (changed) emit('records');
  return out;
}

/** Remplace tout l'état (restauration, synchronisation). `render: false` : ne pas redessiner. */
export function replaceState(next, { render = true } = {}) {
  if (!state) throw new Error('Session verrouillée');
  state = next;
  scheduleSave();
  emit('change', { render });
}

function scheduleSave() {
  dirty = true;
  const snapshot = state; // l'enregistrement survit au verrouillage
  saveChain = saveChain
    .then(() => saveNow(snapshot))
    .catch((e) => emit('error', e));
  return saveChain;
}

async function saveNow(snapshot) {
  if (!dirty) return;
  dirty = false;
  emit('saving', true);
  try {
    const ciphertext = await cryptoClient.encrypt(encode(JSON.stringify(snapshot)));
    await store.writeVault(ciphertext);
  } catch (e) {
    dirty = true;
    throw e;
  } finally {
    emit('saving', false);
  }
}

/** Attend la fin des enregistrements en cours. */
export const flush = () => saveChain;

/** Verrouille : interface masquée tout de suite, puis effacement du mot de passe. */
export function lock(reason = 'manuel') {
  if (locked) return lockChain;
  locked = true;
  state = null;
  emit('lock', reason);
  lockChain = (async () => {
    try {
      await saveChain;
    } finally {
      await cryptoClient.lock().catch(() => {});
    }
  })();
  return lockChain;
}

/** Vérifie un mot de passe en déchiffrant le coffre enregistré (sans le garder). */
export async function verifyPassword(passwordText) {
  await saveChain;
  const data = await store.readVault();
  try {
    const out = await cryptoClient.decryptWith(encode(passwordText), data);
    out.fill(0);
    return true;
  } catch {
    return false;
  }
}

/** Change le mot de passe : vérifie l'ancien, puis rechiffre tout avec le nouveau. */
export async function changePassword(currentText, nextText) {
  if (!(await verifyPassword(currentText))) throw new Error('Mot de passe actuel incorrect');
  await cryptoClient.setPassword(encode(nextText));
  // Enregistrement immédiat ; contrairement à scheduleSave, l'erreur éventuelle
  // remonte à l'appelant (on ne doit pas annoncer un succès qui n'a pas eu lieu).
  const snapshot = getState();
  const attempt = saveChain.then(() => {
    dirty = true;
    return saveNow(snapshot);
  });
  saveChain = attempt.catch((e) => emit('error', e));
  await attempt;
}

/** Efface définitivement toutes les données. */
export async function destroy() {
  await lock('effacement');
  await store.clearVault();
}
