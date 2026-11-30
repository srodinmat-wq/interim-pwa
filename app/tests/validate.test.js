import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanText, validateAgency, validateSite, validateMission, validateEntry, validateSettings, validateState, validateTemplate, StateError,
} from '../www/js/lib/validate.js';
import { emptyState } from '../www/js/lib/model.js';
import { dueReminders, pruneNotified } from '../www/js/lib/reminders.js';
import { filterMissions, normalizeSearch } from '../www/js/lib/filters.js';
import { state, mission, entry } from './fixtures.js';

test('nettoyage : invisibles, espaces, retours à la ligne', () => {
  assert.equal(cleanText('  a \t b  '), 'a b');
  assert.equal(cleanText('a\u0000b\u202Ec\uFEFF'), 'abc');
  assert.equal(cleanText('l1\r\n\n\n\nl2', { multiline: true }), 'l1\n\nl2');
  assert.equal(cleanText(null), '');
  assert.equal(cleanText('é'), 'é'); // NFC
});

test('agence : obligatoire, formats, unicité du nom', () => {
  assert.equal(validateAgency({ name: '' }).errors.name, 'Champ obligatoire');
  assert.ok(validateAgency({ name: 'x'.repeat(101) }).errors.name);
  assert.ok(validateAgency({ name: 'A', email: 'pas-un-mail' }).errors.email);
  assert.ok(validateAgency({ name: 'A', phone: '=1+1' }).errors.phone);
  assert.ok(validateAgency({ name: 'A', phone: '+33 4 00 00 00 00' }).ok);
  const r = validateAgency({ name: 'adecco LYON' }, { agencies: state().agencies });
  assert.equal(r.errors.name, 'Une agence porte déjà ce nom');
});

test('lieu : géolocalisation facultative et bornée', () => {
  assert.equal(validateSite({ name: 'S' }).value.geo, null);
  assert.deepEqual(validateSite({ name: 'S', lat: '45,75', lon: '4.85' }).value.geo, { lat: 45.75, lon: 4.85 });
  assert.ok(validateSite({ name: 'S', lat: '95', lon: '4' }).errors.lat);
  assert.ok(validateSite({ name: 'S', lat: '45', lon: '' }).errors.lon);
});

test('mission : relations, dates, horaires, pause', () => {
  const ctx = state();
  const base = { agencyId: 'a1', siteId: 's1', position: 'Cariste', startDate: '2026-11-02', endDate: '2026-11-27', workDays: ['1', '2'] };
  assert.ok(validateMission(base, ctx).ok);
  assert.deepEqual(validateMission(base, ctx).value.workDays, [1, 2]);
  assert.ok(validateMission({ ...base, agencyId: 'inconnue' }, ctx).errors.agencyId);
  assert.ok(validateMission({ ...base, endDate: '2026-11-01' }, ctx).errors.endDate);
  assert.ok(validateMission({ ...base, startDate: '2026-02-30' }, ctx).errors.startDate);
  assert.ok(validateMission({ ...base, plannedStart: '08:00' }, ctx).errors.plannedEnd);
  assert.ok(validateMission({ ...base, plannedStart: '08:00', plannedEnd: '08:00' }, ctx).errors.plannedEnd);
  assert.ok(validateMission({ ...base, plannedStart: '08:00', plannedEnd: '09:00', plannedBreak: '60' }, ctx).errors.plannedBreak);
  assert.ok(validateMission({ ...base, plannedStart: '22:00', plannedEnd: '06:00', plannedBreak: '30' }, ctx).ok);
  assert.ok(validateMission({ ...base, workDays: [] }, ctx).errors.workDays);
  assert.ok(validateMission({ ...base, contractNumber: '<script>' }, ctx).errors.contractNumber);
  assert.ok(validateMission({ ...base, contractNumber: 'CT-2026/001' }, ctx).ok);
  assert.equal(validateMission({ ...base, status: 'pirate' }, ctx).value.status, 'auto');
});

test('pointage : horaires, nuit, durée directe, hors période', () => {
  const ctx = state();
  assert.ok(validateEntry({ missionId: 'm1', date: '2026-11-02', start: '22:00', end: '06:00', breakMinutes: '30' }, ctx).ok);
  assert.ok(validateEntry({ missionId: 'm1', date: '2026-11-02', start: '08:00', end: '08:00' }, ctx).errors.end);
  assert.ok(validateEntry({ missionId: 'm1', date: '2026-11-02', start: '08:00', end: '09:00', breakMinutes: '90' }, ctx).errors.breakMinutes);
  const d = validateEntry({ missionId: 'm1', date: '2026-11-02', mode: 'duree', duration: '7,5' }, ctx);
  assert.ok(d.ok);
  assert.equal(d.value.durationMinutes, 450);
  assert.equal(d.value.start, null);
  assert.ok(validateEntry({ missionId: 'm1', date: '2026-11-02', mode: 'duree', duration: '30' }, ctx).errors.duration);
  const hors = validateEntry({ missionId: 'm1', date: '2026-12-15', start: '08:00', end: '12:00' }, ctx);
  assert.ok(hors.ok);
  assert.equal(hors.warnings.length, 1);
});

test('réglages : seuils, coffre, modèles d’URI', () => {
  assert.ok(validateSettings({}).ok);
  assert.ok(validateSettings({ overtime: { threshold1: 40, threshold2: 35 } }).errors.threshold2);
  assert.ok(validateSettings({ obsidian: { vault: 'a/b' } }).errors.vault);
  assert.ok(!validateTemplate('https://evil.example/?{vault}{file}{content}', ['vault', 'file', 'content']).ok);
  assert.ok(!validateTemplate('obsidian://new?vault={vault}&file={file}', ['vault', 'file', 'content']).ok);
  assert.ok(!validateTemplate('obsidian://new?v={vault}&f={file}&c={content}&x={secret}', ['vault', 'file', 'content']).ok);
  assert.ok(validateTemplate('obsidian://new?vault={vault}&file={file}&content={content}&silent=true', ['vault', 'file', 'content']).ok);
});

test('import : état valide accepté, champs inconnus ignorés', () => {
  const s = state({ entries: [entry()] });
  s.agencies[0].pirate = '<script>';
  const clean = validateState(JSON.parse(JSON.stringify(s)));
  assert.equal(clean.agencies.length, 2);
  assert.equal(clean.agencies[0].pirate, undefined);
  assert.equal(clean.entries.length, 1);
});

test('import : données incohérentes rejetées', () => {
  assert.throws(() => validateState(null), StateError);
  assert.throws(() => validateState({ ...emptyState(), version: 99 }), /Version/);
  assert.throws(() => validateState({ ...emptyState(), missions: 'x' }), StateError);
  const orphan = state({ entries: [entry({ missionId: 'inexistante' })] });
  assert.throws(() => validateState(JSON.parse(JSON.stringify(orphan))), /Pointage n° 1/);
  const dup = state();
  dup.missions.push({ ...dup.missions[0] });
  assert.throws(() => validateState(JSON.parse(JSON.stringify(dup))), /double/);
});

test('rappels : la veille après l’heure choisie, et une heure avant', () => {
  const s = state();
  s.missions = [mission({ startDate: '2026-12-01', endDate: '2026-12-05' })]; // mardi 01/12, 08:00
  s.settings.reminders = { enabled: true, dayBefore: true, dayBeforeTime: '18:00', hourBefore: true, everyDay: false };
  assert.deepEqual(dueReminders(s, new Date(2026, 10, 30, 17, 0)), []);
  assert.deepEqual(dueReminders(s, new Date(2026, 10, 30, 18, 5)).map((r) => r.key), ['m1:veille']);
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 7, 10)).map((r) => r.key), ['m1:2026-12-01:1h']);
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 6, 30)), []);
  s.notified['m1:2026-12-01:1h'] = '2026-12-01';
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 7, 10)), []);
  // Le lendemain : pas de rappel « 1 h avant » sauf si « chaque jour » est activé.
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 2, 7, 10)), []);
  s.settings.reminders.everyDay = true;
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 2, 7, 10)).map((r) => r.key), ['m1:2026-12-02:1h']);
  s.settings.reminders.enabled = false;
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 2, 7, 10)), []);
  assert.deepEqual(pruneNotified({ a: '2026-01-01', b: '2026-11-01' }, '2026-11-30'), { b: '2026-11-01' });
});

test('rappel « 1 h avant » d’un poste qui commence après minuit', () => {
  const s = state();
  s.missions = [mission({ startDate: '2026-12-01', endDate: '2026-12-01', workDays: [2], plannedStart: '00:30', plannedEnd: '06:00', plannedBreak: 0 })];
  s.settings.reminders = { enabled: true, dayBefore: false, dayBeforeTime: '18:00', hourBefore: true, everyDay: false };
  assert.deepEqual(dueReminders(s, new Date(2026, 10, 30, 23, 45)).map((r) => r.key), ['m1:2026-12-01:1h']);
});

test('recherche et filtres', () => {
  const s = state();
  s.missions = [
    mission({ id: 'x1', position: 'Préparateur de commandes', startDate: '2026-10-01', endDate: '2026-10-31' }),
    mission({ id: 'x2', agencyId: 'a2', siteId: 's2', position: 'Cariste', startDate: '2026-11-02', endDate: '2026-12-31' }),
    mission({ id: 'x3', startDate: '2027-01-04', endDate: '2027-01-29' }),
  ];
  const today = '2026-11-30';
  assert.deepEqual(filterMissions(s, {}, today).map((m) => m.id), ['x2', 'x3', 'x1']);
  assert.deepEqual(filterMissions(s, { q: 'entrepot' }, today).map((m) => m.id), ['x3', 'x1']);
  assert.deepEqual(filterMissions(s, { q: 'PREPARATEUR commandes' }, today).map((m) => m.id), ['x1']);
  assert.deepEqual(filterMissions(s, { agencyId: 'a2' }, today).map((m) => m.id), ['x2']);
  assert.deepEqual(filterMissions(s, { siteId: 's1', status: 'terminee' }, today).map((m) => m.id), ['x1']);
  assert.deepEqual(filterMissions(s, { from: '2026-12-15', to: '2027-01-10' }, today).map((m) => m.id), ['x2', 'x3']);
  assert.equal(normalizeSearch('Éèà'), 'eea');
});
