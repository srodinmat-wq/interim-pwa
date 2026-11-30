// Point d'entrée : service worker, module de chiffrement, puis écran de verrouillage.
import { startCrypto } from './crypto-client.js';
import { start } from './app.js';
import { registerServiceWorker } from './ui/updates.js';
import { h } from './ui/dom.js';

const root = document.getElementById('app');

function fatal(message) {
  root.replaceChildren(h('main', { class: 'lock' }, h('div', { class: 'lock-card' },
    h('h1', {}, 'Démarrage impossible'),
    h('p', {}, message),
    h('p', { class: 'hint' }, 'Il faut iOS 17 ou plus récent (Safari), avec JavaScript et WebAssembly activés.'))));
}

registerServiceWorker();

root.replaceChildren(h('main', { class: 'lock' }, h('div', { class: 'lock-card' },
  h('div', { class: 'spinner', 'aria-hidden': 'true' }),
  h('p', { role: 'status' }, 'Chargement du module de chiffrement…'))));

try {
  // Le module WebAssembly doit être chargé et initialisé avant toute opération.
  await startCrypto();
  await start(root);
} catch (e) {
  console.error(e);
  fatal(`Le module de chiffrement n’a pas pu être chargé (${e.message}).`);
}
