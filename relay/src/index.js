// Relais de synchronisation de l'app Intérim (Cloudflare Worker + Durable Object).
//
// Rôle : garder la DERNIÈRE version chiffrée d'un espace partagé et prévenir en
// direct les iPhone connectés qu'une nouvelle version existe.
//
// Ce que le relais ne peut PAS faire : lire les données. Elles arrivent chiffrées
// par l'app (Argon2id + AES-256-GCM, module Rust) avec le mot de passe de partage,
// que le relais ne reçoit jamais. Il ne voit qu'un identifiant d'espace et un
// jeton d'accès, tous deux dérivés de ce mot de passe par Argon2 dans l'app.
//
// API (toutes les requêtes portent le jeton) :
//   GET    /v1/spaces/:id/state   → dernière version (corps binaire), en-tête X-Version
//   PUT    /v1/spaces/:id/state   → nouvelle version ; If-Match = version de départ
//                                   (409 si quelqu'un a écrit entre-temps : l'app
//                                   récupère, fusionne, puis réessaie)
//   DELETE /v1/spaces/:id/state   → efface l'espace du relais
//   GET    /v1/spaces/:id/ws      → WebSocket : { type: "version", version }
// Jeton : en-tête « Authorization: Bearer <hex> » ; pour la WebSocket, sous-protocoles
// « interim-v1, <hex> » (un navigateur ne peut pas y mettre d'en-tête).
// Le premier envoi réserve l'espace à ce jeton (seule son empreinte SHA-256 est gardée).

import { DurableObject } from 'cloudflare:workers';

const ID_RE = /^[0-9a-f]{32}$/;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const MAX_BYTES = 10 * 1024 * 1024; // 10 Mo
const MIN_BYTES = 44; // sel + nonce + tag
const CHUNK = 1024 * 1024; // lignes SQLite de 1 Mo maximum
const PROTOCOL = 'interim-v1';

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, If-Match, If-None-Match, Content-Type',
    'Access-Control-Expose-Headers': 'X-Version, X-Server-Time',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

const json = (body, status, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    const origin = request.headers.get('Origin');
    if (origin && !cors) return json({ error: 'origine refusée' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors ?? {} });
    if (url.pathname === '/v1/health') return json({ ok: true }, 200, cors ?? {});

    const m = /^\/v1\/spaces\/([^/]+)\/(state|ws)$/.exec(url.pathname);
    if (!m || !ID_RE.test(m[1])) return json({ error: 'introuvable' }, 404, cors ?? {});
    const stub = env.SPACES.get(env.SPACES.idFromName(m[1]));
    const res = await stub.fetch(request);
    if (m[2] === 'ws' || !cors) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};

async function sha256hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparaison à temps constant de deux chaînes de même format. */
function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class Space extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.init();
  }

  init() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS chunks (idx INTEGER PRIMARY KEY, data BLOB NOT NULL)');
  }

  meta(k) {
    const row = this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0];
    return row ? row.v : null;
  }

  setMeta(k, v) {
    this.sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, String(v));
  }

  version() {
    return Number(this.meta('version') ?? 0);
  }

  /** true : jeton valide ; null : espace encore libre ; false : refusé. */
  async check(token) {
    if (!TOKEN_RE.test(token ?? '')) return false;
    const stored = this.meta('token');
    if (!stored) return null;
    return sameString(await sha256hex(token), stored);
  }

  headers(extra = {}) {
    return { 'X-Version': String(this.version()), 'X-Server-Time': String(Date.now()), 'Cache-Control': 'no-store', ...extra };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/ws')) return this.openSocket(request);
    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const auth = await this.check(token);

    if (request.method === 'GET') {
      // Espace libre ou jeton refusé : même réponse (aucun indice pour un tiers).
      if (auth !== true) return new Response(null, { status: 404, headers: this.headers({ 'X-Version': '0' }) });
      const v = String(this.version());
      if (request.headers.get('If-None-Match') === v) return new Response(null, { status: 304, headers: this.headers() });
      const parts = this.sql.exec('SELECT data FROM chunks ORDER BY idx').toArray().map((r) => new Uint8Array(r.data));
      const body = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let offset = 0;
      for (const p of parts) { body.set(p, offset); offset += p.length; }
      return new Response(body, { status: 200, headers: this.headers({ 'Content-Type': 'application/octet-stream' }) });
    }

    if (request.method === 'PUT') {
      if (auth === false) return new Response(null, { status: 403, headers: this.headers() });
      if (request.headers.get('If-Match') !== String(this.version())) {
        return new Response(null, { status: 409, headers: this.headers() });
      }
      const body = new Uint8Array(await request.arrayBuffer());
      if (body.length > MAX_BYTES) return new Response(null, { status: 413, headers: this.headers() });
      if (body.length < MIN_BYTES) return new Response(null, { status: 400, headers: this.headers() });
      const tokenHash = auth === null ? await sha256hex(token) : null;
      const next = this.version() + 1;
      this.ctx.storage.transactionSync(() => {
        if (tokenHash) this.setMeta('token', tokenHash); // premier envoi : l'espace est réservé à ce jeton
        this.sql.exec('DELETE FROM chunks');
        for (let i = 0; i * CHUNK < body.length; i++) {
          this.sql.exec('INSERT INTO chunks (idx, data) VALUES (?, ?)', i, body.slice(i * CHUNK, (i + 1) * CHUNK).buffer);
        }
        this.setMeta('version', next);
      });
      this.broadcast(next);
      return new Response(null, { status: 200, headers: this.headers() });
    }

    if (request.method === 'DELETE') {
      if (auth !== true) return new Response(null, { status: 404, headers: this.headers({ 'X-Version': '0' }) });
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(4000, 'espace effacé'); } catch { /* déjà fermée */ } }
      await this.ctx.storage.deleteAll();
      this.init(); // l'objet reste en mémoire : ses tables doivent exister à nouveau
      return new Response(null, { status: 204 });
    }

    return new Response(null, { status: 405 });
  }

  async openSocket(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 426 });
    const protocols = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((s) => s.trim());
    if (protocols[0] !== PROTOCOL || (await this.check(protocols[1])) !== true) return new Response(null, { status: 403 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server); // API « hibernation » : aucun coût tant que rien ne se passe
    server.send(JSON.stringify({ type: 'version', version: this.version() }));
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': PROTOCOL } });
  }

  webSocketMessage(ws, message) {
    if (message === 'ping') ws.send('pong');
  }

  webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, 'fin'); } catch { /* déjà fermée */ }
  }

  broadcast(version) {
    const msg = JSON.stringify({ type: 'version', version });
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* fermée */ } }
  }
}
