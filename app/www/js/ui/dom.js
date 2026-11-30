// Construction du DOM sans innerHTML : tout texte passe par des nœuds texte,
// ce qui rend l'injection HTML impossible. Les attributs `style` sont refusés
// (la CSP les bloquerait) : les styles passent par des classes CSS.

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'required', 'multiple', 'hidden', 'open', 'readOnly', 'defaultValue', 'defaultChecked']);
const SVG_NS = 'http://www.w3.org/2000/svg';

/** N'autorise que les liens internes et quelques schémas explicitement utiles. */
export function safeHref(value) {
  const s = String(value ?? '');
  if (s.startsWith('#') || s.startsWith('blob:')) return s;
  if (/^(obsidian|tel|mailto|maps):/i.test(s)) return s;
  if (s.startsWith('https://maps.apple.com/')) return s;
  return '#';
}

function applyProps(el, props) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : value);
    else if (key === 'text') el.textContent = value;
    else if (key === 'style') throw new Error('Attribut style interdit (CSP)');
    else if (key === 'href') el.setAttribute('href', safeHref(value));
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (PROPS.has(key)) el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** h('button', { class: 'btn', onClick }, 'Texte', autreNoeud) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  applyProps(el, props);
  return append(el, children);
}

/** Élément SVG (icônes). */
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) el.append(c);
  return el;
}

export const clear = (el) => el.replaceChildren();

/** Attend que le navigateur ait affiché la page (pour montrer un indicateur avant un calcul). */
export const nextPaint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
