// Notifications de rappel (voir lib/reminders.js pour les règles et les limites iOS).
import { dueReminders, pruneNotified } from '../lib/reminders.js';
import { todayLocal } from '../lib/dates.js';

/** L'app tourne-t-elle installée (écran d'accueil) ? Requis par iOS pour les notifications. */
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** 'unsupported' | 'default' | 'granted' | 'denied' */
export function notificationState() {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

async function show(title, body, tag) {
  const reg = await navigator.serviceWorker?.ready;
  if (!reg) throw new Error('Service worker indisponible');
  await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'fr' });
}

export async function testNotification() {
  if (!isStandalone()) return 'Installez d’abord l’app sur l’écran d’accueil.';
  const st = notificationState();
  if (st === 'unsupported') return 'Notifications non prises en charge.';
  if (st === 'default' && (await Notification.requestPermission()) !== 'granted') return 'Notifications non autorisées.';
  if (Notification.permission !== 'granted') return 'Notifications refusées dans les réglages iOS.';
  try {
    await show('Intérim', 'Les notifications fonctionnent.', 'test');
    return 'Notification envoyée.';
  } catch (e) {
    return `Échec : ${e.message}`;
  }
}

/** Affiche les rappels dus, puis les mémorise (état chiffré) pour ne pas les répéter. */
export async function checkReminders(getState, mutate) {
  let state;
  try { state = getState(); } catch { return; }
  if (notificationState() !== 'granted') return;
  const due = dueReminders(state);
  if (!due.length) return;
  for (const r of due) {
    try { await show(r.title, r.body, r.key); } catch { return; }
  }
  const today = todayLocal();
  try {
    mutate((s) => {
      for (const r of due) s.notified[r.key] = today;
      s.notified = pruneNotified(s.notified, today);
    });
  } catch { /* verrouillé entre-temps */ }
}
