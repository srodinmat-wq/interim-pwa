// Partage entre deux iPhone : horodatage, suppressions, fusion ; remplissage du mois.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshotRecords, stampChanges, mergeStates, autoEntryId, pruneDeleted, TOMBSTONE_TTL_MS } from '../www/js/lib/sync.js';
import { autoFillPlan } from '../www/js/lib/autofill.js';
import { monthFill } from '../www/js/lib/hours.js';
import { validateState } from '../www/js/lib/validate.js';
import { state, mission, entry } from './fixtures.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const edit = (s, fn, now) => { const before = snapshotRecords(s); fn(s); stampChanges(before, s, now); return s; };

test('horodatage : nouveau, modifié, inchangé, supprimé', () => {
  const s = state({ entries: [entry({ id: 'e1' }), entry({ id: 'e2', date: '2026-11-03' })] });
  edit(s, (x) => {
    x.entries[0].note = 'retard';
    x.entries = x.entries.filter((e) => e.id !== 'e2');
    x.agencies.push({ id: 'a9', name: 'Nouvelle', contactName: '', phone: '', email: '', address: '', notes: '' });
  }, 1000);
  assert.equal(s.entries[0].updatedAt, 1000);
  assert.equal(s.agencies.find((a) => a.id === 'a9').updatedAt, 1000);
  assert.equal(s.agencies[0].updatedAt, undefined, 'inchangé : pas d\u2019horodatage');
  assert.deepEqual(s.deleted, { e2: 1000 });
  // Le pointage automatique qui avance autoUntil ne compte pas comme une modification.
  edit(s, (x) => { x.missions[0].autoUntil = '2026-11-10'; }, 2000);
  assert.equal(s.missions[0].updatedAt, undefined);
});

test('fusion : union des ajouts des deux appareils', () => {
  const base = state({ entries: [] });
  const a = edit(clone(base), (x) => { x.entries.push(entry({ id: 'ea', date: '2026-11-02' })); }, 100);
  const b = edit(clone(base), (x) => { x.entries.push(entry({ id: 'eb', date: '2026-11-03' })); }, 200);
  const { state: m, report } = mergeStates(a, b);
  assert.deepEqual(m.entries.map((e) => e.id).sort(), ['ea', 'eb']);
  assert.deepEqual(report, { added: 1, updated: 0, removed: 0 });
});

test('fusion : la modification la plus récente gagne', () => {
  const base = state({ entries: [entry({ id: 'e1', note: 'base' })] });
  const a = edit(clone(base), (x) => { x.entries[0].note = 'A'; }, 100);
  const b = edit(clone(base), (x) => { x.entries[0].note = 'B'; }, 200);
  assert.equal(mergeStates(a, b).state.entries[0].note, 'B');
  assert.equal(mergeStates(b, a).state.entries[0].note, 'B');
  assert.equal(mergeStates(a, b).report.updated, 1);
});

test('fusion : suppression propagée, sauf modification postérieure', () => {
  const base = state({ entries: [entry({ id: 'e1' }), entry({ id: 'e2', date: '2026-11-03' })] });
  const a = edit(clone(base), (x) => { x.entries = []; }, 100); // A supprime les deux
  const b = edit(clone(base), (x) => { x.entries[1].note = 'modifié après'; }, 200); // B modifie e2 plus tard
  const { state: m, report } = mergeStates(b, a);
  assert.deepEqual(m.entries.map((e) => e.id), ['e2']);
  assert.equal(report.removed, 1);
  // Dans l'autre sens, même résultat (fusion symétrique).
  assert.deepEqual(mergeStates(a, b).state.entries.map((e) => e.id), ['e2']);
});

test('fusion : une agence utilisée par une mission n\u2019est jamais supprimée', () => {
  const base = state({ missions: [] });
  const a = edit(clone(base), (x) => { x.agencies = x.agencies.filter((ag) => ag.id !== 'a2'); }, 100);
  const b = edit(clone(base), (x) => { x.missions.push(mission({ id: 'mb', agencyId: 'a2' })); }, 200);
  const m = mergeStates(a, b).state;
  assert.ok(m.agencies.some((ag) => ag.id === 'a2'));
  assert.equal(m.deleted.a2, undefined);
  assert.doesNotThrow(() => validateState(m));
});

test('fusion : les pointages d\u2019une mission supprimée disparaissent', () => {
  const base = state();
  const a = edit(clone(base), (x) => { x.missions = []; x.entries = []; }, 300);
  const b = edit(clone(base), (x) => { x.entries.push(entry({ id: 'late' })); }, 200);
  const m = mergeStates(a, b).state;
  assert.equal(m.missions.length, 0);
  assert.equal(m.entries.length, 0);
  assert.doesNotThrow(() => validateState(m));
});

test('fusion : réglages, profil et partage restent ceux de l\u2019appareil local', () => {
  const a = state();
  a.settings.overtime.threshold1 = 39;
  a.profile = { firstName: 'Samuel', lastName: '', job: '' };
  const b = clone(state());
  b.profile = { firstName: 'Léa', lastName: '', job: '' };
  const m = mergeStates(a, b).state;
  assert.equal(m.settings.overtime.threshold1, 39);
  assert.equal(m.profile.firstName, 'Samuel');
});

test('pointage auto : même identifiant sur deux appareils, pas de doublon après fusion', () => {
  const now = new Date(2026, 10, 4, 12);
  const a = state();
  const b = clone(state());
  for (const s of [a, b]) {
    const { entries, marks } = autoFillPlan(s, now);
    s.entries.push(...entries);
    s.missions[0].autoUntil = marks.get('m1');
  }
  assert.equal(a.entries[0].id, autoEntryId('m1', '2026-11-02'));
  assert.equal(mergeStates(a, b).state.entries.length, 2);
});

test('pointage auto : une journée supprimée sur un appareil n\u2019est pas recréée sur l\u2019autre', () => {
  const now = new Date(2026, 10, 4, 12);
  const a = state();
  const { entries } = autoFillPlan(a, now);
  a.entries.push(...entries);
  const b = clone(a);
  edit(a, (x) => { x.entries = x.entries.filter((e) => e.date !== '2026-11-02'); }, Date.now());
  const merged = mergeStates(b, a).state;
  assert.deepEqual(merged.entries.map((e) => e.date), ['2026-11-03']);
  merged.missions[0].autoUntil = null; // même si l'autre appareil n'a pas encore avancé
  assert.equal(autoFillPlan(merged, now).entries.length, 0);
});

test('pierres tombales : conservées un an', () => {
  const now = Date.now();
  assert.deepEqual(pruneDeleted({ vieux: now - TOMBSTONE_TTL_MS - 1, recent: now - 1000 }, now), { recent: now - 1000 });
});

test('import : horodatages, suppressions et partage relus et validés', () => {
  const s = state({ entries: [entry({ id: 'e1', updatedAt: 123 })] });
  s.deleted = { x1: 5, 'mauvais id !': 6, x2: -1 };
  s.share = { password: 'secret partagé', lastSent: 10, lastReceived: 'hier' };
  s.draft = { hash: '#/entries/new', at: 1, fields: [[0, 1, 'note', 'brouillon'], ['x']] };
  const v = validateState(clone(s));
  assert.equal(v.entries[0].updatedAt, 123);
  assert.equal(v.agencies[0].updatedAt, 0);
  assert.deepEqual(v.deleted, { x1: 5 });
  assert.deepEqual(v.share, { password: 'secret partagé', lastSent: 10, lastReceived: null, relay: { enabled: false, version: 0, dirty: false, lastSync: null } });
  assert.deepEqual(v.draft.fields, [[0, 1, 'note', 'brouillon']]);
  assert.equal(validateState(clone({ ...s, draft: { hash: 'javascript:x', at: 1, fields: [] } })).draft, null);
});

test('remplissage du mois sur une base de 151 h', () => {
  const f = monthFill({ planned: 127.5 * 60, done: 38 * 60 }, 151);
  assert.deepEqual([f.plannedPct, f.donePct, f.missing, f.over], [84, 25, 23.5 * 60, 0]);
  const over = monthFill({ planned: 160 * 60, done: 0 }, 151);
  assert.deepEqual([over.plannedPct, over.missing, over.over], [106, 0, 9 * 60]);
});

test('fusion : agences et lieux homonymes créés des deux côtés → un seul, missions rattachées', () => {
  const base = state({ missions: [] });
  const a = edit(clone(base), (x) => {
    x.agencies.push({ id: 'syn-a', name: 'Synergie', contactName: '', phone: '', email: '', address: '', notes: '' });
    x.missions.push(mission({ id: 'ma', agencyId: 'syn-a' }));
  }, 100);
  const b = edit(clone(base), (x) => {
    x.agencies.push({ id: 'syn-b', name: 'SYNERGIE', contactName: '', phone: '', email: '', address: '', notes: '' });
    x.missions.push(mission({ id: 'mb', agencyId: 'syn-b', startDate: '2026-12-01', endDate: '2026-12-05' }));
  }, 200);
  const m = mergeStates(a, b).state;
  assert.equal(m.agencies.filter((ag) => ag.name.toLowerCase() === 'synergie').length, 1);
  assert.deepEqual(m.missions.map((x) => x.agencyId), ['syn-a', 'syn-a']);
  assert.doesNotThrow(() => validateState(clone(m)));
});
