// Côté fil principal : envoie des octets au worker de chiffrement et reçoit des
// octets. Aucune cryptographie ici.
//
// Les tampons du mot de passe et du texte clair sont *transférés* au worker
// (postMessage avec liste de transfert) : ils sont détachés côté fil principal,
// aucune copie n'y subsiste.

let worker = null;
let seq = 0;
const pending = new Map();

export class CryptoError extends Error {}

function rejectAll(message) {
  for (const p of pending.values()) p.reject(new CryptoError(message));
  pending.clear();
}

function call(op, payload = {}, transfer = []) {
  if (!worker) return Promise.reject(new CryptoError('Module de chiffrement non chargé'));
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, ...payload }, transfer);
  });
}

/** Démarre le worker et attend que le module WebAssembly soit initialisé. */
export function startCrypto() {
  worker = new Worker(new URL('./crypto-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.ok) p.resolve(data.result);
    else p.reject(new CryptoError(data.error));
  };
  worker.onerror = (event) => {
    event.preventDefault();
    rejectAll('Module de chiffrement indisponible');
  };
  return call('init');
}

const buf = (bytes) => [bytes.buffer];

/** Déchiffre le coffre et confie le mot de passe au worker. → texte clair (octets). */
export const unlock = (password, data) => call('unlock', { password, data }, buf(password));

/** Premier chiffrement d'un nouveau coffre. → octets chiffrés. */
export const create = (password, plaintext) => call('create', { password, plaintext }, [password.buffer, plaintext.buffer]);

/** Chiffre avec le mot de passe de la session. → octets chiffrés. */
export const encrypt = (plaintext) => call('encrypt', { plaintext }, buf(plaintext));

/** Chiffre avec un autre mot de passe (sauvegarde). */
export const encryptWith = (password, plaintext) => call('encryptWith', { password, plaintext }, [password.buffer, plaintext.buffer]);

/** Déchiffre avec un autre mot de passe (restauration, vérification). */
export const decryptWith = (password, data) => call('decryptWith', { password, data }, buf(password));

/** Accès au relais (identifiant d'espace 16 octets || jeton 32 octets), dérivés en Rust. */
export const relayKeys = (password) => call('relayKeys', { password }, buf(password));

/** Remplace le mot de passe de la session (changement de mot de passe). */
export const setPassword = (password) => call('setPassword', { password }, buf(password));

/** Efface le mot de passe du worker. */
export const lock = () => call('lock');
