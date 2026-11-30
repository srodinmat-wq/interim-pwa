// Génère les icônes PNG à partir de assets/icon.svg (outil de développement).
// Nécessite Playwright + Chromium : node scripts/make-icons.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Playwright peut être installé localement ou globalement.
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const svg = await readFile(here('../assets/icon.svg'), 'utf8');
const out = here('../www/icons/');

// [fichier, taille, marge] : l'icône « maskable » garde le motif dans la zone sûre (80 %).
const targets = [
  ['apple-touch-icon.png', 180, 0],
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['icon-maskable-512.png', 512, 0.1],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, margin] of targets) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * margin));
  const body = svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `);
  await page.setContent(`<html><body style="margin:0;background:#0a4f99;display:grid;place-items:center;width:${size}px;height:${size}px">${body}</body></html>`);
  await page.screenshot({ path: out + name, omitBackground: false });
  console.log('icône', name);
}
await browser.close();
