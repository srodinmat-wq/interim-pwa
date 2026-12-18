// Synchronisation en temps réel via le relais chiffré (facultative, Partager mon espace).
//
// Principe : le relais garde la dernière version CHIFFRÉE de l'espace (même
// format que les fichiers de partage, chiffré en Rust avec le mot de passe de
// partage). Chaque iPhone :
//  - à l'ouverture, au retour au premier plan et quand le relais signale une
//    nouvelle version (WebSocket) : récupère, déchiffre, FUSIONNE (lib/sync.js) ;
//  - après une modification locale (1,2 s plus tard) : récupère, fusionne,
//    puis envoie la version fusionnée. Le relais refuse un envoi basé sur une
//    version périmée (409) : on recommence alors, rien n'est perdu.
// Accès au relais : identifiant d'espace + jeton dérivés du mot de passe de
// partage par Argon2 (module Rust), oubliés au verrouillage.
// Aucune primitive cryptographique ici : uniquement du transport.

import * as cryptoClient from './crypto-client.js';
import * as session from './session.js';
import { RELAY_URL } from './config.js';
import { encryptBackup, readBackupBytes } from './ui/backup-io.js';
import { mergeStates } from './lib/sync.js';
import { validateState } from './lib/validate.js';

const encoder = new TextEncoder();
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const clone = (x) => JSON.parse(JSON.stringify(x));
const PUSH_DELAY_MS = 1200;
const MAX_CONFLICT_RETRIES = 3;

let creds = null; // { id, token } — effacés au verrouillage
let running = false;
let socket = null;
let socketRetries = 0;
let reconnectTimer = null;
let pushTimer = null;
let retryTimer = null;
let chain = Promise.resolve();
let queued = false;
let changeGen = 0; // incrémenté à chaque modification locale
let hooks = { isEditing: () => false, onReceived: () => {} };
let status = { state: 'off', detail: '', at: null };
const statusListeners = new Set();

export const isAvailable = () => Boolean(RELAY_URL);
export const getStatus = () => status;
export function onStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}
/** isEditing : un formulaire est en cours de saisie ; onReceived(report, from) : modifications reçues. */
export function configure(h) { hooks = { ...hooks, ...h }; }

function setStatus(state, detail = '') {
  status = { state, detail, at: Date.now() };
  for (const fn of statusListeners) { try { fn(status); } catch { /* écran fermé */ } }
}

function enabled() {
  try {
    const s = session.getState();
    return Boolean(RELAY_URL && s.share.relay.enabled && s.share.password);
  } catch {
    return false;
  }
}

async function credentials() {
  if (creds) return creds;
  const raw = await cryptoClient.relayKeys(encoder.encode(session.getState().share.password));
  creds = { id: hex(raw.subarray(0, 16)), token: hex(raw.subarray(16, 48)) };
  raw.fill(0);
  return creds;
}

async function call(method, headers = {}, body) {
  const { id, token } = await credentials();
  const sent = Date.now();
  const res = await fetch(`${RELAY_URL}/v1/spaces/${id}/state`, {
    method, body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { Authorization: `Bearer ${token}`, ...headers },
  });
  // L'heure du relais fait foi pour horodater les modifications (voir session.now).
  const server = Number(res.headers.get('X-Server-Time'));
  if (Number.isFinite(server) && server > 0) session.setClockOffset(server - (sent + Date.now()) / 2);
  return res;
}

function markSynced(version, generation) {
  session.mutate((s) => {
    // Une modification faite pendant l'envoi reste à envoyer.
    s.share.relay = { ...s.share.relay, version, dirty: generation !== changeGen, lastSync: Date.now() };
  }, { render: false });
  setStatus('ok', 'À jour');
  if (generation !== changeGen) schedulePush();
}

async function push(base, retries) {
  const generation = changeGen;
  const st = session.getState();
  const bytes = await encryptBackup(st, st.share.password, { kind: 'share', from: st.profile.firstName || 'iPhone' });
  const res = await call('PUT', { 'If-Match': String(base), 'Content-Type': 'application/octet-stream' }, bytes);
  if (res.status === 200) return markSynced(Number(res.headers.get('X-Version')), generation);
  if (res.status === 409 && retries < MAX_CONFLICT_RETRIES) return syncOnce(retries + 1); // quelqu'un a écrit entre-temps
  if (res.status === 403) throw new Error('accès refusé par le relais');
  if (res.status === 413) throw new Error('espace trop volumineux pour le relais');
  throw new Error(`réponse ${res.status} du relais`);
}

async function syncOnce(retries = 0) {
  if (!running || !enabled()) return;
  const local0 = session.getState();
  const res = await call('GET', { 'If-None-Match': String(local0.share.relay.version) });
  let base = Number(res.headers.get('X-Version') ?? 0);
  let mustPush = local0.share.relay.dirty;

  if (res.status === 200) {
    const remote = await readBackupBytes(new Uint8Array(await res.arrayBuffer()), local0.share.password);
    const local = session.getState(); // l'utilisateur a pu modifier pendant le téléchargement
    const { state: merged, report } = mergeStates(local, remote.state, session.now());
    const next = validateState(clone(merged));
    // Ce qui est propre à cet iPhone ne vient jamais du relais.
    Object.assign(next, { settings: local.settings, profile: local.profile, notified: local.notified, draft: local.draft, createdAt: local.createdAt });
    // Cet iPhone a-t-il quelque chose que le relais n'a pas ?
    const ahead = Object.values(mergeStates(remote.state, next).report).some((n) => n > 0);
    mustPush = mustPush || ahead;
    next.share = { ...local.share, relay: { ...local.share.relay, version: base, dirty: mustPush, lastSync: Date.now() } };
    const received = report.added + report.updated + report.removed;
    session.replaceState(next, { render: received > 0 && !hooks.isEditing() });
    if (received) hooks.onReceived(report, remote.from);
  } else if (res.status === 404) {
    base = 0; // espace pas encore créé sur le relais : cet iPhone l'initialise
    mustPush = true;
  } else if (res.status !== 304) {
    throw new Error(`réponse ${res.status} du relais`);
  }

  if (mustPush) await push(base, retries);
  else markSynced(base, changeGen);
}

/** Synchronise dès que possible (une seule synchronisation en attente à la fois). */
export function syncNow() {
  if (!running) return Promise.resolve();
  if (queued) return chain;
  queued = true;
  chain = chain.then(async () => {
    queued = false;
    clearTimeout(retryTimer);
    if (!running) return;
    if (!navigator.onLine) { setStatus('offline', 'Hors ligne : envoi au retour du réseau'); return; }
    setStatus('syncing', 'Synchronisation…');
    try {
      await syncOnce();
    } catch (e) {
      setStatus('error', e.message);
      retryTimer = setTimeout(syncNow, 30_000); // nouvel essai plus tard
    }
  });
  return chain;
}

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, PUSH_DELAY_MS);
}

/** À appeler après chaque modification locale des données. */
export function notifyLocalChange() {
  changeGen++;
  if (running) schedulePush();
}

function connect() {
  if (!running || socket || !creds || document.visibilityState !== 'visible') return;
  const ws = new WebSocket(`${RELAY_URL.replace(/^http/, 'ws')}/v1/spaces/${creds.id}/ws`, ['interim-v1', creds.token]);
  socket = ws;
  ws.onopen = () => { socketRetries = 0; };
  ws.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data);
      if (m.type === 'version' && m.version > session.getState().share.relay.version) syncNow();
    } catch { /* message inattendu ignoré */ }
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    if (!running) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, Math.min(30_000, 2000 * 2 ** socketRetries++));
  };
  ws.onerror = () => { try { ws.close(); } catch { /* déjà fermée */ } };
}

function disconnect() {
  clearTimeout(reconnectTimer);
  if (socket) {
    const ws = socket;
    socket = null;
    try { ws.close(1000, 'pause'); } catch { /* déjà fermée */ }
  }
}

/** Démarre après déverrouillage (si le temps réel est activé). */
export async function start() {
  if (running || !enabled()) return;
  running = true;
  setStatus('syncing', 'Connexion…');
  try {
    await credentials();
  } catch {
    running = false;
    setStatus('error', 'accès au relais impossible');
    return;
  }
  await syncNow();
  connect();
}

/** Arrête et oublie les accès (verrouillage, désactivation). */
export function stop() {
  running = false;
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  disconnect();
  creds = null;
  setStatus('off');
}

export async function restart() {
  stop();
  await start();
}

/** Premier plan : rattrape les nouveautés et se reconnecte ; arrière-plan : se déconnecte. */
export function onVisibility(visible) {
  if (!running) return;
  if (visible) { syncNow(); connect(); } else disconnect();
}

/** Efface l'espace du relais (arrêt du temps réel). */
export async function deleteRemote() {
  const res = await call('DELETE');
  if (res.status !== 204 && res.status !== 404) throw new Error(`réponse ${res.status} du relais`);
}
