// Partage d'un espace entre deux iPhone, SANS serveur.
//
// Chaque appareil garde sa copie chiffrée. Pour se synchroniser, on échange un
// fichier chiffré (AirDrop, Messages, dossier iCloud partagé) que l'autre
// appareil FUSIONNE avec sa copie :
//  - chaque agence, lieu, mission et pointage porte `updatedAt` (ms), posé
//    automatiquement à chaque modification (stampChanges) ;
//  - une suppression laisse une « pierre tombale » { id: ms } (state.deleted)
//    pour être propagée ;
//  - à la fusion, pour un même identifiant, la version la plus récente gagne ;
//    une suppression gagne sur une version plus ancienne qu'elle, une
//    modification postérieure à la suppression la fait « revivre » ;
//  - les pointages automatiques ont un identifiant déterministe
//    (auto-<mission>-<date>) : deux appareils qui pointent la même journée
//    produisent le même pointage, sans doublon.
// Les réglages, le profil et le mot de passe de partage restent propres à chaque
// appareil.

export const SYNC_COLLECTIONS = ['agencies', 'sites', 'missions', 'entries'];

/** Durée de conservation des pierres tombales (1 an). */
export const TOMBSTONE_TTL_MS = 365 * 24 * 3600 * 1000;

/** Empreinte d'un enregistrement, hors champs techniques (updatedAt, autoUntil). */
function fingerprint(record) {
  const rest = { ...record };
  delete rest.updatedAt;
  delete rest.autoUntil;
  return JSON.stringify(rest);
}

/** Instantané { collection: Map<id, empreinte> } avant modification. */
export function snapshotRecords(state) {
  const snap = {};
  for (const c of SYNC_COLLECTIONS) snap[c] = new Map(state[c].map((r) => [r.id, fingerprint(r)]));
  return snap;
}

/**
 * Après une modification : horodate les enregistrements nouveaux ou modifiés,
 * et enregistre une pierre tombale pour ceux qui ont disparu.
 * @returns {boolean} true si au moins un enregistrement a changé.
 */
export function stampChanges(before, state, now = Date.now()) {
  state.deleted ??= {};
  let changed = false;
  for (const c of SYNC_COLLECTIONS) {
    const prev = before[c];
    const present = new Set();
    for (const r of state[c]) {
      present.add(r.id);
      if (prev.get(r.id) !== fingerprint(r)) { r.updatedAt = now; changed = true; }
      if (state.deleted[r.id] !== undefined) delete state.deleted[r.id]; // recréé : plus supprimé
    }
    for (const id of prev.keys()) if (!present.has(id)) { state.deleted[id] = now; changed = true; }
  }
  return changed;
}

/** Retire les pierres tombales trop anciennes. */
export function pruneDeleted(deleted, now = Date.now()) {
  const out = {};
  for (const [id, t] of Object.entries(deleted ?? {})) if (now - t <= TOMBSTONE_TTL_MS) out[id] = t;
  return out;
}

const stamp = (r) => r?.updatedAt ?? 0;
// Même règle d'unicité que la validation : casse et accents ignorés.
const nameKey = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * Fusionne la copie `remote` (reçue d'un autre appareil) dans `local`.
 * Retourne { state, report } ; ni `local` ni `remote` ne sont modifiés.
 * report : { added, updated, removed } (vu depuis l'appareil local).
 */
export function mergeStates(local, remote, now = Date.now()) {
  const deleted = { ...(local.deleted ?? {}) };
  for (const [id, t] of Object.entries(remote.deleted ?? {})) deleted[id] = Math.max(deleted[id] ?? 0, t);

  const union = (c) => {
    const map = new Map(local[c].map((r) => [r.id, r]));
    for (const r of remote[c]) {
      const mine = map.get(r.id);
      if (!mine) { map.set(r.id, r); continue; }
      const winner = stamp(r) > stamp(mine) ? r : mine;
      // Le dernier jour traité par le pointage automatique ne fait qu'avancer.
      if (c === 'missions') {
        const autoUntil = [mine.autoUntil, r.autoUntil].filter(Boolean).sort().pop() ?? null;
        map.set(r.id, { ...winner, autoUntil });
      } else {
        map.set(r.id, winner);
      }
    }
    return [...map.values()];
  };
  const alive = (r) => !(deleted[r.id] !== undefined && deleted[r.id] >= stamp(r));

  // Deux appareils ont pu créer la même agence (ou le même lieu) sous deux
  // identifiants : on n'en garde qu'un (celui de cet appareil de préférence)
  // et on y rattache les missions, sinon l'espace deviendrait invalide.
  const remap = { agencyId: new Map(), siteId: new Map() };
  const dedupe = (c, key) => {
    const mine = new Set(local[c].map((r) => r.id));
    // Préférence : non supprimé, puis présent sur cet appareil, puis le plus ancien.
    const rank = (r) => [alive(r) ? 0 : 1, mine.has(r.id) ? 0 : 1, stamp(r)];
    const sorted = union(c).sort((x, y) => {
      const [a, b] = [rank(x), rank(y)];
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
    const keep = new Map();
    for (const r of sorted) {
      const k = nameKey(r.name);
      if (!keep.has(k)) keep.set(k, r);
      else {
        remap[key].set(r.id, keep.get(k).id);
        deleted[r.id] = Math.max(deleted[r.id] ?? 0, now);
      }
    }
    return [...keep.values()];
  };
  const agencies0 = dedupe('agencies', 'agencyId');
  const sites0 = dedupe('sites', 'siteId');

  const missions = union('missions').filter(alive).map((m) => {
    const agencyId = remap.agencyId.get(m.agencyId) ?? m.agencyId;
    const siteId = remap.siteId.get(m.siteId) ?? m.siteId;
    return agencyId === m.agencyId && siteId === m.siteId ? m : { ...m, agencyId, siteId };
  });
  const missionIds = new Set(missions.map((m) => m.id));
  // Une agence ou un lieu encore utilisé par une mission n'est jamais supprimé.
  const used = (key) => new Set(missions.map((m) => m[key]));
  const usedAgencies = used('agencyId');
  const usedSites = used('siteId');
  const agencies = agencies0.filter((a) => alive(a) || usedAgencies.has(a.id));
  const sites = sites0.filter((x) => alive(x) || usedSites.has(x.id));
  // Les pointages d'une mission supprimée disparaissent avec elle.
  const entries = union('entries').filter((e) => alive(e) && missionIds.has(e.missionId));
  // Gardées car utilisées : leur suppression est annulée.
  for (const r of [...agencies, ...sites]) if (!alive(r)) delete deleted[r.id];

  const merged = { ...local, agencies, sites, missions, entries, deleted: pruneDeleted(deleted, now) };

  const report = { added: 0, updated: 0, removed: 0 };
  for (const c of SYNC_COLLECTIONS) {
    const before = new Map(local[c].map((r) => [r.id, r]));
    const after = new Map(merged[c].map((r) => [r.id, r]));
    for (const [id, r] of after) {
      const old = before.get(id);
      if (!old) report.added++;
      else if (stamp(r) !== stamp(old) || fingerprint(r) !== fingerprint(old)) report.updated++;
    }
    for (const id of before.keys()) if (!after.has(id)) report.removed++;
  }
  return { state: merged, report };
}

/** Identifiant déterministe d'un pointage automatique (identique sur les deux appareils). */
export function autoEntryId(missionId, date) {
  const id = `auto-${missionId}-${date}`;
  return id.length <= 64 ? id : null;
}
