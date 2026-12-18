// Contrôleur de l'application : routeur, barre d'onglets, verrouillage
// automatique, rafraîchissement après modification.
import { h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { toast, closeOverlays, actionSheet } from './ui/components.js';
import * as session from './session.js';
import { overtimeForState } from './lib/hours.js';
import { todayLocal } from './lib/dates.js';
import { autoFillPlan } from './lib/autofill.js';
import { newId } from './lib/model.js';
import { renderUnlock, renderSetup } from './ui/views/lock.js';
import { listView, detailView, formView, resetFilters } from './ui/views/missions.js';
import { entryFormView } from './ui/views/entries.js';
import { calendarView, resetCalendar } from './ui/views/calendar.js';
import { statsView } from './ui/views/stats.js';
import { exportView } from './ui/views/export.js';
import { profileView, profileEditView, aboutView } from './ui/views/profile.js';
import { dashboardView } from './ui/views/dashboard.js';
import { importView, resetImport } from './ui/views/import.js';
import { shareView } from './ui/views/share.js';
import * as relay from './relay.js';
import { agenciesView, agencyFormView, sitesView, siteFormView } from './ui/views/directory.js';
import { backupView } from './ui/views/backup.js';
import { settingsView } from './ui/views/settings.js';
import { checkReminders } from './ui/notify.js';

export const AUTO_LOCK_MS = 60_000;

// Quatre onglets + un bouton « + » (barre flottante, inspirée des apps iOS récentes).
const TABS = [
  { id: 'home', label: 'Accueil', href: '#/accueil', icon: 'home' },
  { id: 'planning', label: 'Planning', href: '#/calendar', icon: 'calendar' },
  { id: 'stats', label: 'Stats', href: '#/stats', icon: 'stats' },
  { id: 'profile', label: 'Profil', href: '#/profil', icon: 'user' },
];

const DEFAULT_ROUTE = '/accueil';

const ROUTES = [
  ['/accueil', dashboardView, 'home'],
  ['/missions', listView, 'planning'],
  ['/missions/new', formView, 'planning'],
  ['/missions/:id/edit', formView, 'planning'],
  ['/missions/:id', detailView, 'planning'],
  ['/entries/new', entryFormView, 'planning'],
  ['/entries/:id', entryFormView, 'planning'],
  ['/calendar', calendarView, 'planning'],
  ['/stats', statsView, 'stats'],
  ['/profil', profileView, 'profile'],
  ['/profil/modifier', profileEditView, 'profile'],
  ['/more', profileView, 'profile'], // ancienne adresse « Plus »
  ['/import', importView, 'home'],
  ['/partage', shareView, 'profile'],
  ['/export', exportView, 'profile'],
  ['/about', aboutView, 'profile'],
  ['/agencies', agenciesView, 'profile'],
  ['/agencies/new', agencyFormView, 'profile'],
  ['/agencies/:id', agencyFormView, 'profile'],
  ['/sites', sitesView, 'profile'],
  ['/sites/new', siteFormView, 'profile'],
  ['/sites/:id', siteFormView, 'profile'],
  ['/backup', backupView, 'profile'],
  ['/settings', settingsView, 'profile'],
].map(([pattern, view, tab]) => ({
  re: new RegExp(`^${pattern.replace(/:id/g, '([A-Za-z0-9-]{1,64})')}$`),
  view,
  tab,
}));

let root;
let viewEl;
let tabbar;
let lastPath = null;
let lockTimer = null;
let lastActivity = Date.now();
let reminderTimer = null;

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || DEFAULT_ROUTE;
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

export function navigate(hash, { replace = false } = {}) {
  if (replace) {
    history.replaceState(null, '', hash);
    render();
  } else if (location.hash === hash) {
    render();
  } else {
    location.hash = hash;
  }
}

/** Bouton « + » : les trois actions les plus fréquentes. */
function openQuickActions() {
  actionSheet('Ajouter', [
    { href: `#/entries/new?date=${todayLocal()}`, icon: 'clock', tint: 'green', title: 'Pointer une journée', subtitle: 'Heures réelles d\u2019un jour travaillé' },
    { href: '#/missions/new', icon: 'briefcase', tint: 'accent', title: 'Nouvelle mission', subtitle: 'Agence, lieu, dates et horaires' },
    { href: '#/import', icon: 'import', tint: 'purple', title: 'Importer depuis Calendrier', subtitle: 'Missions de votre calendrier iOS' },
  ]);
}

function buildShell() {
  // Barre flottante : icônes seules, le libellé n'apparaît que sur l'onglet actif.
  tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navigation principale' },
    h('div', { class: 'tab-pill' },
      TABS.map((t) => h('a', { href: t.href, class: 'tab', dataset: { tab: t.id }, 'aria-label': t.label }, icon(t.icon), h('span', { class: 'tab-label' }, t.label)))),
    h('button', { type: 'button', class: 'tab-fab', 'aria-label': 'Ajouter', onClick: openQuickActions }, icon('plus')));
  viewEl = h('main', { id: 'view', class: 'view' });
  root.replaceChildren(
    h('div', { id: 'update', class: 'update-bar', hidden: true, role: 'status' }),
    h('div', { id: 'saving', class: 'saving', hidden: true, role: 'status' }, 'Enregistrement…'),
    viewEl,
    tabbar);
}

// ---------------------------------------------------------------------------
// Pointage automatique des journées prévues terminées (voir lib/autofill.js)
// ---------------------------------------------------------------------------

let autoFilling = false;
function runAutoFill() {
  if (autoFilling || session.isLocked()) return;
  autoFilling = true;
  try {
    const { entries, marks } = autoFillPlan(session.getState());
    if (!entries.length && !marks.size) return;
    session.mutate((s) => {
      for (const e of entries) s.entries.push({ ...e, id: e.id ?? newId() });
      s.missions = s.missions.map((m) => (marks.has(m.id) ? { ...m, autoUntil: marks.get(m.id) } : m));
    });
    if (entries.length) toast(`${entries.length} journée(s) pointée(s) automatiquement.`);
  } finally {
    autoFilling = false;
  }
}

/** Affiche la page courante. `keepScroll` : après une modification, on reste à la même position. */
export function render({ keepScroll = false } = {}) {
  if (session.isLocked()) return;
  if (!viewEl || !root.contains(viewEl)) buildShell();
  const { path, params } = parseHash();
  let match = null;
  let route = null;
  for (const r of ROUTES) {
    match = r.re.exec(path);
    if (match) { route = r; break; }
  }
  if (!route) {
    navigate(`#${DEFAULT_ROUTE}`, { replace: true });
    return;
  }
  let ot = null;
  const ctx = {
    state: session.getState(),
    today: todayLocal(),
    params,
    id: match[1] ?? null,
    get ot() { return (ot ??= overtimeForState(session.getState())); },
    mutate: (fn, opts) => session.mutate(fn, opts),
    navigate,
  };
  const scroll = window.scrollY;
  let content;
  try {
    content = route.view(ctx);
  } catch (e) {
    console.error(e);
    content = h('div', { class: 'content' }, h('p', { class: 'notice notice-error' }, `Erreur d’affichage : ${e.message}`));
  }
  viewEl.replaceChildren(...[content].flat(Infinity).filter(Boolean));
  formBaseline = JSON.stringify(serializeForms());
  for (const a of tabbar.querySelectorAll('.tab')) {
    const on = a.dataset.tab === route.tab;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const samePage = path === lastPath;
  lastPath = path;
  if (keepScroll || samePage) window.scrollTo(0, scroll);
  else {
    window.scrollTo(0, 0);
    viewEl.querySelector('h1')?.focus({ preventScroll: true });
  }
}

// ---------------------------------------------------------------------------
// Verrouillage automatique
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Saisie en cours : conservée (chiffrée) au verrouillage, restaurée ensuite
// ---------------------------------------------------------------------------

let formBaseline = null;
const SKIPPED_TYPES = new Set(['password', 'file', 'submit', 'button', 'reset', 'hidden']);

/** Valeurs des formulaires de la page : [indexFormulaire, indexChamp, nom, valeur]. */
function serializeForms() {
  const out = [];
  viewEl?.querySelectorAll('form').forEach((form, fi) => {
    [...form.elements].forEach((el, ei) => {
      if (!el.name || SKIPPED_TYPES.has(el.type) || el.name === 'username') return;
      out.push([fi, ei, el.name, el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '1' : '0') : String(el.value ?? '')]);
    });
  });
  return out;
}

/** Avant un verrouillage automatique : mémorise ce qui a été saisi et pas encore enregistré. */
function captureDraft() {
  if (session.isLocked() || !viewEl) return;
  const fields = serializeForms();
  if (!fields.length || JSON.stringify(fields) === formBaseline) return;
  try {
    session.mutate((s) => { s.draft = { hash: location.hash || `#${DEFAULT_ROUTE}`, at: Date.now(), fields }; }, { render: false });
  } catch { /* déjà verrouillé */ }
}

/**
 * Après déverrouillage : remet la saisie en place. Si iOS a fermé l'app entre-temps
 * (on repart alors de l'accueil), on revient d'abord sur la page de la saisie.
 */
function restoreDraft() {
  const d = session.getState().draft;
  if (!d) return;
  session.mutate((s) => { s.draft = null; }, { render: false });
  const age = Date.now() - d.at;
  if (age > 24 * 3600_000) return;
  if (d.hash !== (location.hash || `#${DEFAULT_ROUTE}`)) {
    if (age > 15 * 60_000) return;
    history.replaceState(null, '', d.hash);
    render();
  }
  const forms = viewEl.querySelectorAll('form');
  let restored = 0;
  for (const [fi, ei, name, value] of d.fields) {
    const el = forms[fi]?.elements[ei];
    if (!el || el.name !== name) continue;
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = value === '1';
    else el.value = value;
    restored++;
  }
  forms.forEach((f) => f.dispatchEvent(new Event('input', { bubbles: true })));
  if (restored) toast('Saisie en cours restaurée.');
}

// ---------------------------------------------------------------------------
// Verrouillage automatique
// ---------------------------------------------------------------------------

function lockNow(reason) {
  captureDraft();
  session.lock(reason);
}

function armLockTimer() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => lockNow('inactivité'), AUTO_LOCK_MS);
}

function onActivity() {
  if (session.isLocked() || hiddenAt !== null) return;
  const now = Date.now();
  // Les minuteries peuvent être suspendues (veille) : on vérifie aussi l'horloge.
  if (now - lastActivity > AUTO_LOCK_MS) {
    lockNow('inactivité');
    return;
  }
  lastActivity = now;
  armLockTimer();
}

// Passage en arrière-plan : l'écran est masqué aussitôt (aperçu du sélecteur
// d'apps) ; si l'on revient avant le délai choisi (Réglages, 30 s par défaut),
// tout est intact ; au-delà, l'app se verrouille (la saisie est conservée).
let hiddenAt = null;
const graceMs = () => {
  try { return session.getState().settings.lockGrace * 1000; } catch { return 0; }
};

function onHidden() {
  relay.onVisibility(false);
  if (session.isLocked() || hiddenAt !== null) return;
  if (graceMs() <= 0) { lockNow('arrière-plan'); return; }
  hiddenAt = Date.now();
  document.documentElement.classList.add('privacy');
  captureDraft(); // au cas où iOS fermerait l'app pendant qu'elle est en arrière-plan
}

function onVisible() {
  if (hiddenAt !== null) {
    const away = Date.now() - hiddenAt;
    hiddenAt = null;
    if (!session.isLocked() && away > graceMs()) lockNow('arrière-plan');
    else if (!session.isLocked()) {
      lastActivity = Date.now();
      armLockTimer();
      // Retour rapide : la page et sa saisie sont intactes, le brouillon est inutile.
      if (session.getState().draft) session.mutate((s) => { s.draft = null; }, { render: false });
    }
  }
  document.documentElement.classList.remove('privacy');
  if (!session.isLocked()) relay.onVisibility(true);
}

function installLockTriggers() {
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart', 'scroll']) {
    document.addEventListener(type, onActivity, { capture: true, passive: true });
  }
  // Passage en arrière-plan (changement d'app, écran éteint, ouverture d'Obsidian…).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHidden(); else onVisible();
  });
  window.addEventListener('pagehide', onHidden);
  window.addEventListener('pageshow', () => { onVisible(); onActivity(); });
  window.addEventListener('focus', onActivity);
  // Retour du réseau : les modifications en attente partent vers le relais.
  window.addEventListener('online', () => relay.syncNow());
}

async function showLockScreen() {
  closeOverlays();
  viewEl = null;
  lastPath = null;
  if (await session.hasVault()) renderUnlock(root);
  else renderSetup(root);
}

export async function start(container) {
  root = container;
  window.addEventListener('hashchange', () => render());
  installLockTriggers();

  session.on('unlock', () => {
    lastActivity = Date.now();
    armLockTimer();
    hiddenAt = null;
    document.documentElement.classList.remove('privacy');
    buildShell();
    runAutoFill(); // avant l'affichage : la saisie restaurée ne doit pas être effacée par un nouveau rendu
    render();
    restoreDraft();
    relay.start(); // temps réel (si activé dans Partager mon espace)
    const tick = () => {
      runAutoFill();
      checkReminders(session.getState, session.mutate);
      // L'accueil affiche l'état des postes du jour (à venir, en cours…) : on le rafraîchit.
      if (parseHash().path === DEFAULT_ROUTE && !document.querySelector('dialog')) render({ keepScroll: true });
    };
    checkReminders(session.getState, session.mutate);
    clearInterval(reminderTimer);
    reminderTimer = setInterval(tick, 60_000);
  });
  session.on('lock', () => {
    clearTimeout(lockTimer);
    clearInterval(reminderTimer);
    relay.stop(); // jeton d'accès au relais oublié
    resetFilters();
    resetCalendar();
    resetImport();
    // Remplacement immédiat de l'interface : plus aucune donnée affichée.
    root.replaceChildren(h('main', { class: 'lock' }));
    showLockScreen();
  });
  session.on('change', (p) => {
    if (p?.render !== false) render({ keepScroll: true });
    runAutoFill(); // une mission ajoutée ou modifiée peut avoir des journées déjà passées
  });
  session.on('saving', (on) => {
    const el = document.getElementById('saving');
    if (el) el.hidden = !on;
  });
  session.on('error', (e) => toast(`Échec de l’enregistrement : ${e.message}`, 'error'));
  // Modifications des données : envoi au relais (temps réel).
  session.on('records', () => relay.notifyLocalChange());
  relay.configure({
    // Saisie en cours : une mise à jour reçue n'efface pas le formulaire (affichée au prochain rendu).
    isEditing: () => Boolean(viewEl) && JSON.stringify(serializeForms()) !== formBaseline,
    onReceived: (report, from) => toast(`Mis à jour${from ? ` par ${from}` : ''} : ${report.added + report.updated + report.removed} changement(s).`),
  });

  await showLockScreen();
}
