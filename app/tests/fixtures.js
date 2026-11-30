// Jeux de données de test.
import { emptyState } from '../www/js/lib/model.js';

export function mission(over = {}) {
  return {
    id: 'm1', agencyId: 'a1', siteId: 's1', position: 'Cariste',
    startDate: '2026-11-02', endDate: '2026-11-27',
    plannedStart: '08:00', plannedEnd: '16:00', plannedBreak: 30,
    workDays: [1, 2, 3, 4, 5], status: 'auto', contractNumber: '', notes: '',
    ...over,
  };
}

export function entry(over = {}) {
  return {
    id: `e-${over.date ?? '2026-11-02'}-${over.start ?? 'x'}-${over.missionId ?? 'm1'}`,
    missionId: 'm1', date: '2026-11-02', start: '08:00', end: '16:00',
    breakMinutes: 30, durationMinutes: null, note: '',
    ...over,
  };
}

export function state(over = {}) {
  const s = emptyState();
  s.agencies = [
    { id: 'a1', name: 'Adecco Lyon', contactName: 'Mme Martin', phone: '04 00 00 00 00', email: 'agence@example.org', address: '1 rue X', notes: '' },
    { id: 'a2', name: 'Manpower', contactName: '', phone: '', email: '', address: '', notes: '' },
  ];
  s.sites = [
    { id: 's1', name: 'Entrepôt Nord', address: 'ZI Nord, Lyon', contactName: 'M. Chef', contactPhone: '', instructions: 'Badge accueil', geo: null },
    { id: 's2', name: 'Usine Sud', address: '', contactName: '', contactPhone: '', instructions: '', geo: { lat: 45.7, lon: 4.8 } },
  ];
  s.missions = [mission()];
  s.entries = [];
  return Object.assign(s, over);
}
