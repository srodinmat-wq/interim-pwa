// Onglet Profil : identité (privée, jamais exportée), compteurs, et accès simple
// à tout le reste (agences, lieux, échanges, réglages, sécurité).
import { h } from '../dom.js';
import {
  page, group, navRow, field, input, button, linkButton, readForm, showErrors, toast,
} from '../components.js';
import { icon } from '../icons.js';
import { validateProfile } from '../../lib/validate.js';
import { monthPlan } from '../../lib/hours.js';
import { monthKey, monthLabel } from '../../lib/dates.js';
import { formatHours } from '../../lib/time.js';
import * as session from '../../session.js';
import { BUILD } from '../updates.js';
import { avatar } from './dashboard.js';

const stat = (value, label) => h('div', { class: 'stat' }, h('strong', {}, value), h('span', {}, label));

export function profileView(ctx) {
  const { state, today } = ctx;
  const p = state.profile;
  const name = [p.firstName, p.lastName].filter(Boolean).join(' ');
  const plan = monthPlan(state, monthKey(today), today);
  const incomplete = !p.firstName || !p.job;

  return page({
    large: true,
    title: 'Profil',
    action: h('a', { href: '#/settings', class: 'icon-btn icon-btn-lg', 'aria-label': 'Réglages' }, icon('settings')),
  },
  h('section', { class: 'profile-head' },
    avatar(p, 'lg'),
    h('div', { class: 'profile-id' },
      h('p', { class: 'profile-name' }, name || 'Mon profil'),
      p.job ? h('p', { class: 'muted' }, p.job) : null,
      h('div', { class: 'stats-row' },
        stat(String(state.missions.length), 'missions'),
        stat(String(state.agencies.length), 'agences'),
        stat(`${formatHours(plan.done)} h`, 'ce mois')))),
  h('p', { class: 'muted member' }, `Membre depuis ${monthLabel(monthKey(state.createdAt))}`),
  h('div', { class: 'button-row' },
    linkButton('Modifier le profil', '#/profil/modifier', { kind: 'outline' }),
    linkButton('Sauvegarde', '#/backup', { kind: 'outline' }),
    h('a', { href: '#/import', class: 'btn btn-outline btn-square', 'aria-label': 'Importer depuis Calendrier' }, icon('import'))),
  incomplete ? h('a', { class: 'card link-card', href: '#/profil/modifier' },
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, 'Ton profil est presque complet'),
      h('span', { class: 'row-sub' }, 'Ajoute ton prénom et ton métier pour personnaliser l’accueil.')),
    icon('chevron')) : null,
  group('Mon activité', [
    navRow({ href: '#/missions', icon: 'briefcase', tint: 'accent', title: 'Missions', value: String(state.missions.length) }),
    navRow({ href: '#/agencies', icon: 'agency', tint: 'indigo', title: 'Agences', value: String(state.agencies.length) }),
    navRow({ href: '#/sites', icon: 'pin', tint: 'orange', title: 'Lieux de travail', value: String(state.sites.length) }),
  ]),
  group('Échanges', [
    navRow({ href: '#/partage', icon: 'user', tint: 'indigo', title: 'Partager mon espace', value: state.share.password ? 'Activé' : null }),
    navRow({ href: '#/import', icon: 'import', tint: 'green', title: 'Importer depuis Calendrier' }),
    navRow({ href: '#/export', icon: 'export', tint: 'purple', title: 'Exporter (Obsidian, CSV, Calendrier)' }),
    navRow({ href: '#/backup', icon: 'archive', tint: 'gray', title: 'Sauvegarde et restauration' }),
  ]),
  group('Application', [
    navRow({ href: '#/settings', icon: 'settings', tint: 'gray', title: 'Réglages' }),
    navRow({ href: '#/about', icon: 'shield', tint: 'accent', title: 'Sécurité et confidentialité' }),
    navRow({ onClick: () => session.lock('manuel'), icon: 'lock', tint: 'red', title: 'Verrouiller maintenant' }),
  ], `Version ${BUILD}. Vos données restent sur cet iPhone, chiffrées.`));
}

export function profileEditView(ctx) {
  const p = ctx.state.profile;
  const form = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'profile-edit-head' }, avatar(p, 'lg')),
    group(null, [
      field('Prénom', input('firstName', p.firstName, { maxlength: 60, autocapitalize: 'words', autocomplete: 'given-name' })),
      field('Nom', input('lastName', p.lastName, { maxlength: 60, autocapitalize: 'words', autocomplete: 'family-name' })),
      field('Métier', input('job', p.job, { maxlength: 100, autocapitalize: 'sentences', placeholder: 'ex. Cariste, préparateur de commandes' })),
    ], 'Ces informations restent privées : elles ne sont jamais exportées vers Obsidian.'),
    h('div', { class: 'form-actions' }, button('Enregistrer', { type: 'submit', className: 'btn-block' })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = validateProfile(readForm(form));
    if (showErrors(form, r.errors)) return;
    ctx.mutate((s) => { s.profile = r.value; });
    toast('Profil enregistré.');
    ctx.navigate('#/profil', { replace: true });
  });
  return page({ title: 'Modifier le profil', back: '#/profil' }, form);
}

export function aboutView() {
  const li = (t) => h('li', {}, t);
  return page({ title: 'Sécurité', back: '#/profil' },
    group('Ce que fait l’app', [
      h('ul', { class: 'bullets' },
        li('Toutes les données sont chiffrées avant d’être écrites : Argon2id puis AES-256-GCM, par un module Rust compilé en WebAssembly, avec un sel et un nonce neufs à chaque enregistrement.'),
        li('Verrouillage après 1 minute d’inactivité et dès que l’app passe en arrière-plan.'),
        li('Aucun serveur, aucun compte, aucune statistique d’usage, aucune ressource externe.'),
        li('Obsidian n’est qu’une destination : seuls dates, horaires, heures, lieux, agences et statuts y sont envoyés.')),
    ]),
    group('Limites à connaître', [
      h('ul', { class: 'bullets' },
        li('Mot de passe oublié = données perdues. Faites des sauvegardes chiffrées.'),
        li('Les rappels ne s’affichent que lorsque l’app est ouverte ; pour des alarmes fiables, exportez le calendrier .ics.'),
        li('L’import depuis le Calendrier iOS passe par un raccourci et le presse-papiers : une PWA ne peut pas lire le Calendrier directement.')),
    ], `Version ${BUILD}`));
}
