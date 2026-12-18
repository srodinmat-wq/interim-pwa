// Worker dédié au chiffrement.
//
// - Il charge le module WebAssembly crypto-core et attend son initialisation
//   (`await init()`) avant TOUTE opération.
// - Il conserve le mot de passe (en octets) pendant la session, et lui seul :
//   le fil principal le lui transfère au déverrouillage et n'en garde aucune copie.
// - Il n'implémente aucune primitive : encrypt/decrypt viennent de Rust.
// - Argon2 tourne ici, hors du fil principal : l'interface reste fluide et
//   l'indicateur de progression s'anime pendant la dérivation.

import init, { encrypt, decrypt, relay_keys as relayKeys } from '../wasm/crypto_core.js';

const GENERIC_ERROR = 'Déchiffrement impossible';

let ready = null;
let password = null; // Uint8Array, effacé au verrouillage
let queue = Promise.resolve();

const wipe = (bytes) => { if (bytes) bytes.fill(0); };
function forget() {
  wipe(password);
  password = null;
}

function ensureReady() {
  ready ??= init().catch((e) => {
    ready = null; // nouvel essai possible au message suivant
    throw e;
  });
  return ready;
}

function handle(msg) {
  switch (msg.op) {
    case 'init':
      return {};

    case 'unlock': {
      let plaintext;
      try {
        plaintext = decrypt(msg.password, msg.data);
      } catch {
        wipe(msg.password);
        throw new Error(GENERIC_ERROR);
      }
      forget();
      password = msg.password;
      return { result: plaintext, transfer: [plaintext.buffer] };
    }

    case 'create': {
      forget();
      password = msg.password;
      const out = encrypt(password, msg.plaintext);
      wipe(msg.plaintext);
      return { result: out, transfer: [out.buffer] };
    }

    case 'encrypt': {
      if (!password) throw new Error('Session verrouillée');
      const out = encrypt(password, msg.plaintext);
      wipe(msg.plaintext);
      return { result: out, transfer: [out.buffer] };
    }

    case 'encryptWith': {
      try {
        const out = encrypt(msg.password, msg.plaintext);
        return { result: out, transfer: [out.buffer] };
      } finally {
        wipe(msg.password);
        wipe(msg.plaintext);
      }
    }

    case 'decryptWith': {
      try {
        const out = decrypt(msg.password, msg.data);
        return { result: out, transfer: [out.buffer] };
      } catch {
        throw new Error(GENERIC_ERROR);
      } finally {
        wipe(msg.password);
      }
    }

    case 'relayKeys': {
      try {
        const out = relayKeys(msg.password);
        return { result: out, transfer: [out.buffer] };
      } finally {
        wipe(msg.password);
      }
    }

    case 'setPassword':
      forget();
      password = msg.password;
      return {};

    case 'lock':
      forget();
      return {};

    default:
      throw new Error('Opération inconnue');
  }
}

self.onmessage = (event) => {
  // File d'attente : les opérations s'exécutent strictement dans l'ordre reçu
  // (un « lock » envoyé après un « encrypt » n'efface le mot de passe qu'après).
  queue = queue.then(async () => {
    const { id } = event.data;
    try {
      await ensureReady();
      const { result, transfer = [] } = handle(event.data);
      self.postMessage({ id, ok: true, result }, transfer);
    } catch (e) {
      self.postMessage({ id, ok: false, error: e instanceof Error ? e.message : GENERIC_ERROR });
    }
  });
};
