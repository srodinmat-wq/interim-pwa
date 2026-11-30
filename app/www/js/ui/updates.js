// Service worker : enregistrement et proposition de mise à jour.
import { h } from './dom.js';
import * as session from '../session.js';

// Remplacé à la construction (scripts/build.sh) par la date et le commit.
export const BUILD = 'dev';

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js', { scope: './', type: 'classic', updateViaCache: 'none' }).then((reg) => {
    const offer = (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return; // première installation : rien à proposer
      const bar = document.getElementById('update');
      if (!bar) return;
      bar.replaceChildren(
        h('span', {}, 'Nouvelle version disponible.'),
        h('button', {
          type: 'button', class: 'btn btn-small btn-primary',
          onClick: async () => {
            // Les modifications en cours sont enregistrées avant le rechargement.
            await session.flush();
            worker.postMessage({ type: 'skip-waiting' });
          },
        }, 'Mettre à jour'));
      bar.hidden = false;
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // Vérifie une mise à jour à chaque retour au premier plan.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((e) => console.warn('Service worker non enregistré', e));

  // Au tout premier lancement, le service worker prend le contrôle de la page
  // (clients.claim) : ce n'est pas une mise à jour, on ne recharge pas.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}
