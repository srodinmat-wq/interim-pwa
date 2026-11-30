// Menu « Plus » et page « Sécurité & confidentialité ».
import { h } from '../dom.js';
import { page, section, row, button } from '../components.js';
import { icon } from '../icons.js';
import * as session from '../../session.js';
import { BUILD } from '../updates.js';

export function moreView(ctx) {
  const { state } = ctx;
  return page({ title: 'Plus' },
    section(null, h('ul', { class: 'list' },
      h('li', {}, row({ href: '#/agencies', title: 'Agences', meta: String(state.agencies.length) })),
      h('li', {}, row({ href: '#/sites', title: 'Lieux de travail', meta: String(state.sites.length) })))),
    section(null, h('ul', { class: 'list' },
      h('li', {}, row({ href: '#/backup', title: 'Sauvegarde et restauration' })),
      h('li', {}, row({ href: '#/settings', title: 'Réglages' })),
      h('li', {}, row({ href: '#/about', title: 'Sécurité et confidentialité' })))),
    h('div', { class: 'pad' }, button([icon('lock'), ' Verrouiller maintenant'], { kind: 'secondary', className: 'btn-block', onClick: () => session.lock('manuel') })));
}

export function aboutView() {
  const li = (t) => h('li', {}, t);
  return page({ title: 'Sécurité', back: '#/more' },
    section('Ce que fait l’app', h('ul', { class: 'bullets' },
      li('Toutes les données sont chiffrées avant d’être écrites (IndexedDB) : Argon2id (19 Mio, 2 passes, 1 voie) puis AES-256-GCM, avec un sel et un nonce neufs à chaque enregistrement.'),
      li('Le chiffrement est fait par un module Rust compilé en WebAssembly, exécuté dans un worker isolé qui seul détient le mot de passe pendant la session.'),
      li('Verrouillage après 1 minute d’inactivité et dès que l’app passe en arrière-plan : l’écran est masqué, l’état déchiffré abandonné, le mot de passe effacé.'),
      li('Aucun serveur, aucun compte, aucune statistique d’usage, aucune ressource externe. Politique de sécurité du contenu stricte.'),
      li('Obsidian n’est qu’une destination : l’app n’y lit rien. Les notes envoyées sont en clair et ne contiennent que dates, horaires, heures, lieux, agences et statuts.'))),
    section('Limites à connaître', h('ul', { class: 'bullets' },
      li('Mot de passe oublié = données perdues. Faites des sauvegardes chiffrées.'),
      li('JavaScript ne permet pas d’effacer de force une chaîne de la mémoire : l’app supprime toutes les références, le système récupère la mémoire ensuite.'),
      li('Les rappels ne s’affichent que lorsque l’app est ouverte ; pour des alarmes fiables, exportez le calendrier .ics.'))),
    h('p', { class: 'hint pad center' }, `Version ${BUILD}`));
}
