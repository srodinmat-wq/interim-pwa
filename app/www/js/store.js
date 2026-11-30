// Stockage IndexedDB : uniquement des octets chiffrés.
// Un seul enregistrement : { format: 1, bytes: Uint8Array } sous la clé « main ».
// Aucune autre donnée n'est écrite, ni ici ni dans localStorage.

const DB_NAME = 'interim-pwa';
const STORE = 'vault';
const KEY = 'main';
const FORMAT = 1;

let dbPromise = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet'));
  });
}

const db = () => (dbPromise ??= openDb().catch((e) => { dbPromise = null; throw e; }));

async function run(mode, fn) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode, { durability: 'strict' });
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction annulée'));
  });
}

/** Octets chiffrés du coffre, ou null s'il n'existe pas encore. */
export async function readVault() {
  const rec = await run('readonly', (s) => s.get(KEY));
  if (!rec) return null;
  if (rec.format !== FORMAT || !(rec.bytes instanceof Uint8Array)) throw new Error('Format de stockage inconnu');
  return rec.bytes;
}

export function writeVault(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Octets chiffrés attendus');
  return run('readwrite', (s) => s.put({ format: FORMAT, bytes }, KEY));
}

export function clearVault() {
  return run('readwrite', (s) => s.clear());
}
