// Service worker : enregistrement et mises à jour automatiques.
//
// Le nouveau service worker s'active seul dès qu'il est téléchargé (skipWaiting
// dans sw.js). La page recharge alors la nouvelle version :
//  - immédiatement si l'app est verrouillée (aucune donnée en mémoire, rien à perdre) ;
//  - sinon au prochain verrouillage (inactivité, passage en arrière-plan), après
//    la fin des enregistrements en cours. Un bandeau permet de le faire tout de suite.
import { h } from './dom.js';
import * as session from '../session.js';

// Remplacé à la construction (scripts/build.sh) par la date et le commit.
export const BUILD = 'dev';

let reloadPending = false;

function reloadSafely() {
  session.flush().catch(() => {}).finally(() => location.reload());
}

function showReadyBanner() {
  const bar = document.getElementById('update');
  if (!bar) return;
  bar.replaceChildren(
    h('span', {}, 'Mise à jour installée.'),
    h('button', { type: 'button', class: 'btn btn-small btn-primary', onClick: reloadSafely }, 'Redémarrer'));
  bar.hidden = false;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  // Au tout premier lancement, le service worker prend le contrôle de la page
  // (clients.claim) : ce n'est pas une mise à jour.
  let firstControl = !navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (firstControl) { firstControl = false; return; }
    if (reloadPending) return;
    reloadPending = true;
    if (session.isLocked()) reloadSafely();
    else showReadyBanner();
  });
  session.on('lock', () => { if (reloadPending) reloadSafely(); });
  // Le bandeau vit dans l'interface déverrouillée : on le réaffiche après un déverrouillage.
  session.on('unlock', () => { if (reloadPending) setTimeout(showReadyBanner); });

  navigator.serviceWorker.register('sw.js', { scope: './', type: 'classic', updateViaCache: 'none' }).then((reg) => {
    // Recherche d'une nouvelle version à chaque retour au premier plan, et toutes les 30 min.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60_000);
  }).catch((e) => console.warn('Service worker non enregistré', e));
}
