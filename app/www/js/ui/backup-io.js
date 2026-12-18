// Format des sauvegardes et des fichiers de partage :
// JSON { format, version, exportedAt, kind, from, state } chiffré par crypto-core
// (sel || nonce || texte chiffré et tag).
//  - kind 'backup' : sauvegarde personnelle ;
//  - kind 'share'  : invitation ou synchronisation entre iPhone partagés.
// Le mot de passe de partage et la saisie en cours ne sortent JAMAIS de l'appareil.
import * as cryptoClient from '../crypto-client.js';
import { validateState, StateError } from '../lib/validate.js';

export const BACKUP_FORMAT = 'interim-pwa-backup';
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const encoder = new TextEncoder();

/** Copie exportable de l'état : sans secret ni brouillon. */
export function exportableState(state) {
  return { ...state, share: { password: '', lastSent: null, lastReceived: null, relay: { enabled: false, version: 0, dirty: false, lastSync: null } }, draft: null };
}

/** Chiffre l'espace complet avec le mot de passe donné. → Uint8Array */
export function encryptBackup(state, passwordText, { kind = 'backup', from = '', now = new Date() } = {}) {
  // `relay` : l'espace est synchronisé en temps réel ; l'iPhone invité l'active aussi.
  const relay = kind === 'share' && state.share?.relay?.enabled === true;
  const payload = JSON.stringify({
    format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), kind, from, relay, state: exportableState(state),
  });
  return cryptoClient.encryptWith(encoder.encode(passwordText), encoder.encode(payload));
}

/**
 * Lit, déchiffre et valide un fichier.
 * @returns {Promise<{ state, kind: 'backup' | 'share', from: string, exportedAt: string }>}
 */
export async function readBackup(file, passwordText) {
  if (file.size > MAX_BACKUP_BYTES) throw new StateError('Fichier trop volumineux');
  return readBackupBytes(new Uint8Array(await file.arrayBuffer()), passwordText);
}

/** Même lecture, à partir d'octets (fichier ou relais). */
export async function readBackupBytes(data, passwordText) {
  if (data.length > MAX_BACKUP_BYTES) throw new StateError('Données trop volumineuses');
  const plaintext = await cryptoClient.decryptWith(encoder.encode(passwordText), data);
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new StateError('Fichier illisible');
  } finally {
    plaintext.fill(0);
  }
  if (!parsed || parsed.format !== BACKUP_FORMAT || parsed.version !== 1) throw new StateError("Ce fichier n'est pas une sauvegarde de l'application");
  return {
    state: validateState(parsed.state),
    kind: parsed.kind === 'share' ? 'share' : 'backup',
    relay: parsed.relay === true,
    from: typeof parsed.from === 'string' ? parsed.from.slice(0, 60) : '',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt.slice(0, 40) : '',
  };
}

/** Compatibilité : seul l'état. */
export async function decryptBackup(file, passwordText) {
  return (await readBackup(file, passwordText)).state;
}

export const summarize = (s) => `${s.agencies.length} agence(s), ${s.sites.length} lieu(x), ${s.missions.length} mission(s), ${s.entries.length} pointage(s)`;
