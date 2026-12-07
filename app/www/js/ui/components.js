// Composants d'interface réutilisables (charte « type Apple » : grands titres,
// listes groupées arrondies, interrupteurs, cartes blanches sur fond gris).
import { h, svg, nextPaint } from './dom.js';
import { icon } from './icons.js';

/** Barre de navigation compacte des sous-pages : retour, titre centré, action. */
export function header({ title, back, action }) {
  return h('header', { class: 'bar' },
    back ? h('a', { class: 'bar-back', href: back, 'aria-label': 'Retour' }, icon('back'), h('span', {}, 'Retour')) : h('span', { class: 'bar-spacer' }),
    h('h1', { class: 'bar-title', tabindex: '-1' }, title),
    action ?? h('span', { class: 'bar-spacer' }));
}

/** Grand titre des onglets principaux (comme dans les apps d'Apple). */
export function largeHeader({ title, eyebrow, action }) {
  return h('header', { class: 'large-header' },
    h('div', { class: 'large-titles' },
      eyebrow ? h('p', { class: 'eyebrow' }, eyebrow) : null,
      h('h1', { tabindex: '-1' }, title)),
    action ?? null);
}

export function page({ title, back, action, large, eyebrow }, ...content) {
  const head = large ? largeHeader({ title, eyebrow, action }) : header({ title, back, action });
  return [head, h('div', { class: 'content' }, ...content)];
}

export function section(title, ...children) {
  return h('section', { class: 'group' }, title ? h('h2', { class: 'group-title' }, title) : null, h('div', { class: 'group-body' }, ...children));
}

/** Carte blanche à coins arrondis. */
export function card(...children) {
  return h('div', { class: 'card' }, ...children);
}

/** Ligne de réglage façon iOS : pastille d'icône colorée, titre, valeur, chevron. */
export function navRow({ href, onClick, icon: name, tint = 'accent', title, value, danger }) {
  const inner = [
    name ? h('span', { class: ['row-icon', `tint-${tint}`], 'aria-hidden': 'true' }, icon(name)) : null,
    h('span', { class: ['row-title', danger && 'danger-text'] }, title),
    value !== undefined && value !== null ? h('span', { class: 'row-meta' }, value) : null,
    href || onClick ? icon('chevron') : null,
  ];
  if (href) return h('a', { class: 'row nav-row', href }, ...inner);
  if (onClick) return h('button', { type: 'button', class: 'row nav-row', onClick }, ...inner);
  return h('div', { class: 'row nav-row' }, ...inner);
}

/** Liste groupée (titre en petites capitales, pied de note facultatif). */
export function group(title, rows, footer) {
  return h('section', { class: 'group' },
    title ? h('h2', { class: 'group-title' }, title) : null,
    h('div', { class: 'group-body' }, h('ul', { class: 'list' }, rows.filter(Boolean).map((r) => h('li', {}, r)))),
    footer ? h('p', { class: 'group-footer' }, footer) : null);
}

/** Interrupteur iOS (case à cocher stylée, rôle « switch »). */
export function toggle(name, label, checked, { hint, ...attrs } = {}) {
  return h('label', { class: 'switch-row' },
    h('span', { class: 'switch-text' }, h('span', {}, label), hint ? h('small', { class: 'hint' }, hint) : null),
    h('input', { type: 'checkbox', role: 'switch', name, checked: Boolean(checked), class: 'switch', ...attrs }));
}

/**
 * Anneau de progression (SVG). `parts` : [{ value, className }] en proportion de `total`.
 * Le texte central est fourni par l'appelant.
 */
export function ring(parts, total, { size = 120, stroke = 12, center, label } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const root = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'ring', role: 'img', 'aria-label': label ?? '' },
    svg('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-track', 'stroke-width': stroke, fill: 'none' }));
  let offset = 0;
  for (const p of parts) {
    const frac = total > 0 ? Math.max(0, Math.min(1 - offset, p.value / total)) : 0;
    if (frac <= 0) continue;
    // Petit espace entre deux segments (2 px), arrondi des extrémités.
    const len = Math.max(0, frac * c - (parts.length > 1 ? 3 : 0));
    root.append(svg('circle', {
      cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': stroke, 'stroke-linecap': 'round',
      class: ['ring-part', p.className].join(' '),
      'stroke-dasharray': `${len} ${c}`, 'stroke-dashoffset': `${-offset * c}`,
      transform: `rotate(-90 ${size / 2} ${size / 2})`,
    }));
    offset += frac;
  }
  return h('div', { class: 'ring-wrap' }, root, center ? h('div', { class: 'ring-center' }, center) : null);
}

/** Feuille d'actions en bas d'écran (bouton « + »). */
export function actionSheet(title, actions) {
  const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(
    h('div', { class: 'sheet-grabber', 'aria-hidden': 'true' }),
    h('h2', { class: 'sheet-title' }, title),
    h('ul', { class: 'list sheet-list' }, actions.map((a) => h('li', {},
      h('a', { class: 'row nav-row', href: a.href, onClick: close },
        h('span', { class: ['row-icon', `tint-${a.tint ?? 'accent'}`], 'aria-hidden': 'true' }, icon(a.icon)),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, a.title), a.subtitle ? h('span', { class: 'row-sub' }, a.subtitle) : null),
        icon('chevron'))))),
    h('button', { type: 'button', class: 'btn btn-secondary btn-block', onClick: close }, 'Annuler'));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Ligne de liste cliquable (lien) ou statique. */
export function row({ href, onClick, title, subtitle, meta, badge: b, className, chevron = Boolean(href || onClick) }) {
  const inner = [
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, title),
      subtitle ? h('span', { class: 'row-sub' }, subtitle) : null),
    meta ? h('span', { class: 'row-meta' }, meta) : null,
    b ?? null,
    chevron ? icon('chevron') : null,
  ];
  if (href) return h('a', { class: ['row', className], href }, ...inner);
  if (onClick) return h('button', { type: 'button', class: ['row', className], onClick }, ...inner);
  return h('div', { class: ['row', className] }, ...inner);
}

export function badge(text, kind = '') {
  return h('span', { class: ['badge', kind && `badge-${kind}`] }, text);
}

export const STATUS_BADGE = { a_venir: 'info', en_cours: 'ok', terminee: 'muted' };

export function button(label, { kind = 'primary', type = 'button', onClick, disabled, className, ...rest } = {}) {
  return h('button', { type, class: ['btn', `btn-${kind}`, className], onClick, disabled, ...rest }, label);
}

export function linkButton(label, href, { kind = 'secondary', className, ...rest } = {}) {
  return h('a', { class: ['btn', `btn-${kind}`, className], href, ...rest }, label);
}

export function empty(text, ...actions) {
  return h('div', { class: 'empty' }, h('p', {}, text), ...actions);
}

export function notice(text, kind = 'warn', ...extra) {
  return h('div', { class: ['notice', `notice-${kind}`], role: kind === 'error' ? 'alert' : 'status' },
    kind === 'warn' || kind === 'error' ? icon('warning') : null, h('div', {}, text, ...extra));
}

// ---------------------------------------------------------------------------
// Formulaires
// ---------------------------------------------------------------------------

let fieldSeq = 0;

/** Champ avec libellé, aide et zone d'erreur (data-field = nom du champ). */
export function field(label, control, { hint, name } = {}) {
  const id = control.id || `f${++fieldSeq}`;
  control.id = id;
  const key = name ?? control.name;
  return h('div', { class: 'field', dataset: { field: key ?? '' } },
    h('label', { for: id }, label),
    control,
    hint ? h('small', { class: 'hint' }, hint) : null,
    h('small', { class: 'error', 'aria-live': 'polite' }));
}

export function input(name, value = '', attrs = {}) {
  return h('input', { type: 'text', name, value: value ?? '', autocomplete: 'off', ...attrs });
}

export function textarea(name, value = '', attrs = {}) {
  const el = h('textarea', { name, rows: 3, ...attrs });
  el.value = value ?? '';
  return el;
}

export function select(name, options, value = '', attrs = {}) {
  return h('select', { name, ...attrs },
    options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label)));
}

export function checkbox(name, label, checked, attrs = {}) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', name, checked: Boolean(checked), ...attrs }),
    h('span', {}, label));
}

/** Lit un formulaire : les noms finissant par [] donnent des tableaux, les cases à cocher seules des booléens. */
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.name.endsWith('[]')) {
      const key = el.name.slice(0, -2);
      out[key] ??= [];
      if ((el.type === 'checkbox' || el.type === 'radio') ? el.checked : true) out[key].push(el.value);
    } else if (el.type === 'checkbox') {
      out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else {
      out[el.name] = el.value;
    }
  }
  return out;
}

/** Affiche les erreurs de validation sous les champs ; retourne true s'il y en a. */
export function showErrors(form, errors) {
  for (const f of form.querySelectorAll('.field')) {
    const msg = errors[f.dataset.field] ?? '';
    f.querySelector('.error').textContent = msg;
    f.classList.toggle('has-error', Boolean(msg));
  }
  const first = form.querySelector('.has-error input, .has-error select, .has-error textarea');
  if (first) first.focus();
  return Object.keys(errors).length > 0;
}

// ---------------------------------------------------------------------------
// Retours visuels
// ---------------------------------------------------------------------------

export function toast(message, kind = 'info') {
  const zone = document.getElementById('toasts') ?? document.body.appendChild(h('div', { id: 'toasts', 'aria-live': 'polite' }));
  const el = h('div', { class: ['toast', `toast-${kind}`], role: kind === 'error' ? 'alert' : 'status' }, message);
  zone.append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 6000 : 2500);
  while (zone.children.length > 2) zone.firstElementChild.remove();
}

/** Indicateur bloquant (dérivation Argon2…). Retourne une fonction pour le masquer. */
export async function busy(text) {
  const el = h('div', { class: 'busy', role: 'alertdialog', 'aria-busy': 'true', 'aria-label': text },
    h('div', { class: 'busy-card' }, h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', {}, text)));
  document.body.append(el);
  await nextPaint();
  return () => el.remove();
}

/** Boîte de confirmation accessible (élément <dialog>). → Promise<boolean> */
export function confirmDialog(message, { title = 'Confirmation', ok = 'Confirmer', cancel = 'Annuler', danger = false, typeToConfirm } = {}) {
  return new Promise((resolve) => {
    const typed = typeToConfirm ? input('confirm', '', { autocapitalize: 'characters', 'aria-label': `Saisissez ${typeToConfirm}` }) : null;
    const okBtn = button(ok, { kind: danger ? 'danger' : 'primary', type: 'submit', disabled: Boolean(typeToConfirm) });
    // Fermeture explicite en JavaScript (pas de <form method="dialog">) : rien ne
    // dépend de la façon dont le navigateur combine ce mode et la CSP form-action.
    let dlg;
    const form = h('form', { novalidate: true },
      h('h2', {}, title),
      h('p', {}, message),
      typed ? h('p', { class: 'hint' }, `Saisissez « ${typeToConfirm} » pour confirmer.`) : null,
      typed,
      h('div', { class: 'dialog-actions' },
        button(cancel, { kind: 'secondary', onClick: () => dlg.close('cancel') }),
        okBtn));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!okBtn.disabled) dlg.close('ok');
    });
    dlg = h('dialog', { class: 'dialog' }, form);
    if (typed) typed.addEventListener('input', () => { okBtn.disabled = typed.value.trim().toUpperCase() !== typeToConfirm; });
    dlg.addEventListener('close', () => {
      const confirmed = dlg.returnValue === 'ok';
      dlg.remove();
      resolve(confirmed);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Ferme toutes les boîtes de dialogue et indicateurs (au verrouillage). */
export function closeOverlays() {
  for (const d of document.querySelectorAll('dialog')) d.remove();
  for (const b of document.querySelectorAll('.busy')) b.remove();
}
