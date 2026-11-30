// Format des sauvegardes : JSON { format, version, exportedAt, state }
// chiffré par crypto-core (sel || nonce || texte chiffré et tag).
import * as cryptoClient from '../crypto-client.js';
import { validateState, StateError } from '../lib/validate.js';

export const BACKUP_FORMAT = 'interim-pwa-backup';
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const encoder = new TextEncoder();

/** Chiffre une sauvegarde complète avec le mot de passe donné. → Uint8Array */
export function encryptBackup(state, passwordText, now = new Date()) {
  const payload = JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), state });
  return cryptoClient.encryptWith(encoder.encode(passwordText), encoder.encode(payload));
}

/** Lit, déchiffre et valide un fichier de sauvegarde. → état propre */
export async function decryptBackup(file, passwordText) {
  if (file.size > MAX_BACKUP_BYTES) throw new StateError('Fichier trop volumineux');
  const data = new Uint8Array(await file.arrayBuffer());
  const plaintext = await cryptoClient.decryptWith(encoder.encode(passwordText), data);
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new StateError('Sauvegarde illisible');
  } finally {
    plaintext.fill(0);
  }
  if (!parsed || parsed.format !== BACKUP_FORMAT || parsed.version !== 1) throw new StateError("Ce fichier n'est pas une sauvegarde de l'application");
  return validateState(parsed.state);
}

export const summarize = (s) => `${s.agencies.length} agence(s), ${s.sites.length} lieu(x), ${s.missions.length} mission(s), ${s.entries.length} pointage(s)`;
