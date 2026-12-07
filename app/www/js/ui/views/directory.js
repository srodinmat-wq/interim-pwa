// Agences et lieux de travail : listes et formulaires.
import { h } from '../dom.js';
import {
  page, section, row, field, input, textarea, button, empty, readForm, showErrors, confirmDialog, toast, notice,
} from '../components.js';
import { icon } from '../icons.js';
import { validateAgency, validateSite } from '../../lib/validate.js';
import { periodText, statusBadge } from '../format.js';

const phoneHref = (p) => `tel:${p.replace(/[^+0-9]/g, '')}`;

function missionsOf(ctx, key, id) {
  const list = ctx.state.missions.filter((m) => m[key] === id).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  if (!list.length) return null;
  return section(`Missions (${list.length})`, h('ul', { class: 'list' }, list.map((m) => h('li', {}, row({
    href: `#/missions/${m.id}`, title: m.position, subtitle: periodText(m), badge: statusBadge(m, ctx.today),
  })))));
}

async function removeEntity(ctx, { kind, key, id, collection, back }) {
  const used = ctx.state.missions.filter((m) => m[key] === id).length;
  if (used) {
    await confirmDialog(`Ce${kind === 'agence' ? 'tte agence' : ' lieu'} est utilisé${kind === 'agence' ? 'e' : ''} par ${used} mission(s). Supprimez ou modifiez d’abord ces missions.`, { title: 'Suppression impossible', ok: 'Compris', cancel: 'Fermer' });
    return;
  }
  if (!await confirmDialog(`Supprimer ce${kind === 'agence' ? 'tte agence' : ' lieu'} ?`, { ok: 'Supprimer', danger: true })) return;
  ctx.mutate((s) => { s[collection] = s[collection].filter((x) => x.id !== id); });
  toast('Supprimé.');
  ctx.navigate(back, { replace: true });
}

// ---------------------------------------------------------------------------
// Agences
// ---------------------------------------------------------------------------

export function agenciesView(ctx) {
  const list = [...ctx.state.agencies].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return page({ title: 'Agences', back: '#/profil', action: h('a', { class: 'bar-action', href: '#/agencies/new', 'aria-label': 'Nouvelle agence' }, icon('plus')) },
      list.length
        ? h('ul', { class: 'list' }, list.map((a) => h('li', {}, row({
          href: `#/agencies/${a.id}`, title: a.name,
          subtitle: [a.contactName, a.phone].filter(Boolean).join(' · ') || null,
          meta: `${ctx.state.missions.filter((m) => m.agencyId === a.id).length} mission(s)`,
        }))))
        : empty('Aucune agence.', h('a', { class: 'btn btn-primary', href: '#/agencies/new' }, 'Ajouter une agence')));
}

export function agencyFormView(ctx) {
  const { state } = ctx;
  const a = ctx.id ? state.agencies.find((x) => x.id === ctx.id) : null;
  if (ctx.id && !a) return page({ title: 'Agence', back: '#/agencies' }, empty('Agence introuvable.'));
  const v = a ?? { name: '', contactName: '', phone: '', email: '', address: '', notes: '' };

  const form = h('form', { class: 'form', novalidate: true },
    section(null,
      field('Nom de l’agence', input('name', v.name, { required: true, maxlength: 100, autocapitalize: 'words' }), { hint: 'Sert aussi de tag Obsidian : #agence/Nom' }),
      field('Contact', input('contactName', v.contactName, { maxlength: 100, autocapitalize: 'words' })),
      field('Téléphone', input('phone', v.phone, { type: 'tel', inputmode: 'tel', maxlength: 30 })),
      field('E-mail', input('email', v.email, { type: 'email', inputmode: 'email', autocapitalize: 'off', maxlength: 254 })),
      field('Adresse', textarea('address', v.address, { maxlength: 300, rows: 2 })),
      field('Notes', textarea('notes', v.notes, { maxlength: 2000 }))),
    a && (a.phone || a.email) ? h('div', { class: 'actions pad' },
      a.phone ? h('a', { class: 'btn btn-secondary', href: phoneHref(a.phone) }, 'Appeler') : null,
      a.email ? h('a', { class: 'btn btn-secondary', href: `mailto:${a.email}` }, 'Écrire') : null) : null,
    h('div', { class: 'form-actions' }, button(a ? 'Enregistrer' : 'Créer l’agence', { type: 'submit', className: 'btn-block' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = validateAgency({ ...readForm(form), id: a?.id }, state);
    if (showErrors(form, r.errors)) return;
    ctx.mutate((s) => {
      if (a) s.agencies = s.agencies.map((x) => (x.id === a.id ? r.value : x));
      else s.agencies.push(r.value);
    });
    toast(a ? 'Agence enregistrée.' : 'Agence créée.');
    ctx.navigate(!a && ctx.params.get('retour') === 'mission' ? '#/missions/new' : '#/agencies', { replace: true });
  });

  return page({ title: a ? a.name : 'Nouvelle agence', back: '#/agencies' },
    form,
    a ? missionsOf(ctx, 'agencyId', a.id) : null,
    a ? h('div', { class: 'danger-zone' }, button('Supprimer l’agence', { kind: 'danger', onClick: () => removeEntity(ctx, { kind: 'agence', key: 'agencyId', id: a.id, collection: 'agencies', back: '#/agencies' }) })) : null);
}

// ---------------------------------------------------------------------------
// Lieux
// ---------------------------------------------------------------------------

export function sitesView(ctx) {
  const list = [...ctx.state.sites].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return page({ title: 'Lieux de travail', back: '#/profil', action: h('a', { class: 'bar-action', href: '#/sites/new', 'aria-label': 'Nouveau lieu' }, icon('plus')) },
      list.length
        ? h('ul', { class: 'list' }, list.map((s) => h('li', {}, row({
          href: `#/sites/${s.id}`, title: s.name, subtitle: s.address ? s.address.split('\n')[0] : null,
          meta: `${ctx.state.missions.filter((m) => m.siteId === s.id).length} mission(s)`,
        }))))
        : empty('Aucun lieu.', h('a', { class: 'btn btn-primary', href: '#/sites/new' }, 'Ajouter un lieu')));
}

export function siteFormView(ctx) {
  const { state } = ctx;
  const s = ctx.id ? state.sites.find((x) => x.id === ctx.id) : null;
  if (ctx.id && !s) return page({ title: 'Lieu', back: '#/sites' }, empty('Lieu introuvable.'));
  const v = s ?? { name: '', address: '', contactName: '', contactPhone: '', instructions: '', geo: null };
  const geoAllowed = state.settings.geolocation;

  const lat = input('lat', v.geo ? String(v.geo.lat) : '', { inputmode: 'decimal', placeholder: 'ex. 45.7640' });
  const lon = input('lon', v.geo ? String(v.geo.lon) : '', { inputmode: 'decimal', placeholder: 'ex. 4.8357' });
  const geoStatus = h('p', { class: 'hint', 'aria-live': 'polite' });

  // La position n'est demandée qu'au toucher de ce bouton, et seulement si
  // l'option est activée dans les Réglages.
  const locate = () => {
    if (!('geolocation' in navigator)) { geoStatus.textContent = 'Géolocalisation indisponible.'; return; }
    geoStatus.textContent = 'Localisation en cours…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        lat.value = pos.coords.latitude.toFixed(6);
        lon.value = pos.coords.longitude.toFixed(6);
        geoStatus.textContent = `Position relevée (précision ± ${Math.round(pos.coords.accuracy)} m). Pensez à enregistrer.`;
      },
      (err) => { geoStatus.textContent = err.code === 1 ? 'Autorisation refusée.' : 'Position indisponible.'; },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const form = h('form', { class: 'form', novalidate: true },
    section(null,
      field('Nom du lieu', input('name', v.name, { required: true, maxlength: 100, autocapitalize: 'words' })),
      field('Adresse', textarea('address', v.address, { maxlength: 300, rows: 2 })),
      field('Contact sur place', input('contactName', v.contactName, { maxlength: 100, autocapitalize: 'words' })),
      field('Téléphone du contact', input('contactPhone', v.contactPhone, { type: 'tel', inputmode: 'tel', maxlength: 30 })),
      field('Consignes (accès, EPI, badge…)', textarea('instructions', v.instructions, { maxlength: 2000, rows: 4 }))),
    section('Position (facultatif)',
      h('div', { class: 'field-row' }, field('Latitude', lat), field('Longitude', lon)),
      geoAllowed
        ? h('div', { class: 'pad' }, button('Utiliser ma position actuelle', { kind: 'secondary', onClick: locate }), geoStatus)
        : h('p', { class: 'hint pad' }, 'Pour relever la position automatiquement, activez la localisation dans Réglages. Sinon, saisissez-la à la main.'),
      s?.geo ? h('p', { class: 'pad' }, h('a', { href: `https://maps.apple.com/?ll=${s.geo.lat},${s.geo.lon}&q=${encodeURIComponent(s.name)}`, rel: 'noreferrer' }, 'Ouvrir dans Plans')) : null),
    s?.contactPhone ? h('div', { class: 'actions pad' }, h('a', { class: 'btn btn-secondary', href: phoneHref(s.contactPhone) }, 'Appeler le contact')) : null,
    h('div', { class: 'form-actions' }, button(s ? 'Enregistrer' : 'Créer le lieu', { type: 'submit', className: 'btn-block' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = validateSite({ ...readForm(form), id: s?.id }, state);
    if (showErrors(form, r.errors)) return;
    ctx.mutate((st) => {
      if (s) st.sites = st.sites.map((x) => (x.id === s.id ? r.value : x));
      else st.sites.push(r.value);
    });
    toast(s ? 'Lieu enregistré.' : 'Lieu créé.');
    ctx.navigate(!s && ctx.params.get('retour') === 'mission' ? '#/missions/new' : '#/sites', { replace: true });
  });

  return page({ title: s ? s.name : 'Nouveau lieu', back: '#/sites' },
    s && s.instructions ? notice(s.instructions, 'info') : null,
    form,
    s ? missionsOf(ctx, 'siteId', s.id) : null,
    s ? h('div', { class: 'danger-zone' }, button('Supprimer le lieu', { kind: 'danger', onClick: () => removeEntity(ctx, { kind: 'lieu', key: 'siteId', id: s.id, collection: 'sites', back: '#/sites' }) })) : null);
}
