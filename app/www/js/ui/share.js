// Partage de fichiers via la feuille de partage iOS (Web Share API niveau 2),
// avec repli sur un téléchargement si le partage n'est pas disponible.
import { h } from './dom.js';

export function makeFile(content, name, type) {
  return new File([content], name, { type });
}

/** Fichier Markdown ; certains systèmes refusent text/markdown au partage → text/plain. */
export function markdownFiles(items) {
  const md = items.map(({ name, content }) => makeFile(content, name, 'text/markdown'));
  if (canShareFiles(md)) return md;
  return items.map(({ name, content }) => makeFile(content, name, 'text/plain'));
}

export function canShareFiles(files) {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files });
  } catch {
    return false;
  }
}

export function download(file) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Partage les fichiers (Enregistrer dans Fichiers, AirDrop…).
 * @returns 'shared' | 'cancelled' | 'downloaded'
 */
export async function shareFiles(files, title) {
  if (canShareFiles(files)) {
    try {
      await navigator.share({ files, title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // Autre erreur (ex. activation utilisateur expirée) : on télécharge.
    }
  }
  for (const f of files) download(f);
  return 'downloaded';
}

export async function copyText(text) {
  await navigator.clipboard.writeText(text);
}
