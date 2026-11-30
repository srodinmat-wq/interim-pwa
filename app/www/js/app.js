// Contrôleur de l'application : routeur, barre d'onglets, verrouillage
// automatique, rafraîchissement après modification.
import { h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { toast, closeOverlays } from './ui/components.js';
import * as session from './session.js';
import { overtimeForState } from './lib/hours.js';
import { todayLocal } from './lib/dates.js';
import { renderUnlock, renderSetup } from './ui/views/lock.js';
import { listView, detailView, formView, resetFilters } from './ui/views/missions.js';
import { entryFormView } from './ui/views/entries.js';
import { calendarView, resetCalendar } from './ui/views/calendar.js';
import { statsView } from './ui/views/stats.js';
import { exportView } from './ui/views/export.js';
import { moreView, aboutView } from './ui/views/more.js';
import { agenciesView, agencyFormView, sitesView, siteFormView } from './ui/views/directory.js';
import { backupView } from './ui/views/backup.js';
import { settingsView } from './ui/views/settings.js';
import { checkReminders } from './ui/notify.js';

export const AUTO_LOCK_MS = 60_000;

const TABS = [
  { id: 'missions', label: 'Missions', href: '#/missions', icon: 'missions' },
  { id: 'calendar', label: 'Calendrier', href: '#/calendar', icon: 'calendar' },
  { id: 'stats', label: 'Stats', href: '#/stats', icon: 'stats' },
  { id: 'export', label: 'Exporter', href: '#/export', icon: 'export' },
  { id: 'more', label: 'Plus', href: '#/more', icon: 'more' },
];

const ROUTES = [
  ['/missions', listView, 'missions'],
  ['/missions/new', formView, 'missions'],
  ['/missions/:id/edit', formView, 'missions'],
  ['/missions/:id', detailView, 'missions'],
  ['/entries/new', entryFormView, 'missions'],
  ['/entries/:id', entryFormView, 'missions'],
  ['/calendar', calendarView, 'calendar'],
  ['/stats', statsView, 'stats'],
  ['/export', exportView, 'export'],
  ['/more', moreView, 'more'],
  ['/about', aboutView, 'more'],
  ['/agencies', agenciesView, 'more'],
  ['/agencies/new', agencyFormView, 'more'],
  ['/agencies/:id', agencyFormView, 'more'],
  ['/sites', sitesView, 'more'],
  ['/sites/new', siteFormView, 'more'],
  ['/sites/:id', siteFormView, 'more'],
  ['/backup', backupView, 'more'],
  ['/settings', settingsView, 'more'],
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
  const raw = location.hash.replace(/^#/, '') || '/missions';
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

function buildShell() {
  tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navigation principale' },
    TABS.map((t) => h('a', { href: t.href, class: 'tab', dataset: { tab: t.id } }, icon(t.icon), h('span', {}, t.label))));
  viewEl = h('main', { id: 'view', class: 'view' });
  root.replaceChildren(
    h('div', { id: 'update', class: 'update-bar', hidden: true, role: 'status' }),
    h('div', { id: 'saving', class: 'saving', hidden: true, role: 'status' }, 'Enregistrement…'),
    viewEl,
    tabbar);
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
    navigate('#/missions', { replace: true });
    return;
  }
  let ot = null;
  const ctx = {
    state: session.getState(),
    today: todayLocal(),
    params,
    id: match[1] ?? null,
    get ot() { return (ot ??= overtimeForState(session.getState())); },
    mutate: (fn) => session.mutate(fn),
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

function armLockTimer() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => session.lock('inactivité'), AUTO_LOCK_MS);
}

function onActivity() {
  if (session.isLocked()) return;
  const now = Date.now();
  // Les minuteries peuvent être suspendues (veille) : on vérifie aussi l'horloge.
  if (now - lastActivity > AUTO_LOCK_MS) {
    session.lock('inactivité');
    return;
  }
  lastActivity = now;
  armLockTimer();
}

function installLockTriggers() {
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart', 'scroll']) {
    document.addEventListener(type, onActivity, { capture: true, passive: true });
  }
  // Passage en arrière-plan (changement d'app, écran éteint, ouverture d'Obsidian…).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') session.lock('arrière-plan');
  });
  window.addEventListener('pagehide', () => session.lock('arrière-plan'));
  window.addEventListener('pageshow', onActivity);
  window.addEventListener('focus', onActivity);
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
    buildShell();
    render();
    const check = () => checkReminders(session.getState, session.mutate);
    check();
    clearInterval(reminderTimer);
    reminderTimer = setInterval(check, 60_000);
  });
  session.on('lock', () => {
    clearTimeout(lockTimer);
    clearInterval(reminderTimer);
    resetFilters();
    resetCalendar();
    // Remplacement immédiat de l'interface : plus aucune donnée affichée.
    root.replaceChildren(h('main', { class: 'lock' }));
    showLockScreen();
  });
  session.on('change', () => render({ keepScroll: true }));
  session.on('saving', (on) => {
    const el = document.getElementById('saving');
    if (el) el.hidden = !on;
  });
  session.on('error', (e) => toast(`Échec de l’enregistrement : ${e.message}`, 'error'));

  await showLockScreen();
}
