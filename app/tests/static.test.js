// Vérifications statiques de sécurité et de complétude de la PWA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const WWW = fileURLToPath(new URL('../www/', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const rel = (p) => relative(WWW, p).split(sep).join('/');
const read = (p) => readFileSync(p, 'utf8');
// Code sans commentaires (les commentaires peuvent citer ce qui est interdit).
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const ownJs = walk(join(WWW, 'js')).filter((p) => p.endsWith('.js'));
const wasmGenerated = existsSync(join(WWW, 'wasm', 'crypto_core.js'));

const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";

test('service worker : tous les fichiers de l’app sont mis en cache, et ils existent', () => {
  const sw = read(join(WWW, 'sw.js'));
  const assets = [...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const a of assets) {
    if (a === './' || (a.startsWith('wasm/') && !wasmGenerated)) continue;
    assert.ok(existsSync(join(WWW, a)), `fichier manquant : ${a}`);
  }
  const files = walk(WWW).map(rel).filter((f) => !['sw.js', '_headers'].includes(f));
  for (const f of files) assert.ok(assets.includes(f), `absent du cache hors ligne : ${f}`);
});

test('CSP : stricte, identique dans index.html, _headers et le serveur local', async () => {
  const html = read(join(WWW, 'index.html'));
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(meta, CSP);
  assert.ok(!/unsafe-inline|unsafe-eval'|\*|https?:/.test(meta.replace("'wasm-unsafe-eval'", '')));
  assert.ok(read(join(WWW, '_headers')).includes(`Content-Security-Policy: ${CSP}; frame-ancestors 'none'`));
  const { cspFor } = await import('../scripts/serve.mjs');
  assert.equal(cspFor(WWW), `${CSP}; frame-ancestors 'none'`);
});

test('HTML : aucun script ni style inline', () => {
  const html = read(join(WWW, 'index.html'));
  for (const tag of html.match(/<script\b[^>]*>/g)) assert.match(tag, /\bsrc="/);
  assert.ok(!/<script\b[^>]*>\s*\S/.test(html.replace(/<script\b[^>]*src="[^"]+"[^>]*><\/script>/g, '')));
  assert.ok(!/<style\b/i.test(html));
  assert.ok(!/\sstyle=/i.test(html));
  assert.ok(!/\son[a-z]+=/i.test(html));
});

test('JS : pas d’injection HTML, pas d’eval, pas d’attribut style', () => {
  for (const f of ownJs) {
    const src = code(f);
    for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', "setAttribute('style'", 'setAttribute("style"']) {
      assert.ok(!src.includes(bad), `${rel(f)} contient ${bad}`);
    }
  }
});

test('JS : rien en clair dans localStorage / sessionStorage / cookies', () => {
  for (const f of ownJs) {
    const src = code(f);
    for (const bad of ['localStorage', 'sessionStorage', 'document.cookie']) assert.ok(!src.includes(bad), `${rel(f)} utilise ${bad}`);
  }
});

test('JS : aucune primitive cryptographique hors du module Rust', () => {
  for (const f of ownJs) {
    const src = code(f);
    for (const bad of ['crypto.subtle', 'getRandomValues', 'SubtleCrypto', 'importKey', 'deriveKey']) {
      assert.ok(!src.includes(bad), `${rel(f)} contient ${bad}`);
    }
  }
  // Le seul module qui appelle encrypt/decrypt WebAssembly est le worker.
  const importers = ownJs.filter((f) => read(f).includes('wasm/crypto_core.js'));
  assert.deepEqual(importers.map(rel), ['js/crypto-worker.js']);
});

test('aucune ressource externe chargée à l’exécution', () => {
  const allowed = ['https://maps.apple.com/', 'http://www.w3.org/2000/svg'];
  for (const f of [...ownJs, join(WWW, 'index.html'), join(WWW, 'css', 'app.css'), join(WWW, 'sw.js'), join(WWW, 'manifest.webmanifest')]) {
    const urls = read(f).match(/https?:\/\/[^\s'"`)]+/g) ?? [];
    for (const u of urls) assert.ok(allowed.some((a) => u.startsWith(a)), `${rel(f)} référence ${u}`);
  }
  assert.ok(!/@import|url\(\s*['"]?https?:/.test(read(join(WWW, 'css', 'app.css'))));
  // Seul le module du relais (facultatif) parle au réseau ; son adresse est fixée à la construction.
  for (const f of ownJs.filter((x) => !x.endsWith(`${sep}relay.js`))) {
    assert.ok(!/\bfetch\(|new WebSocket\(/.test(code(f)), `${rel(f)} ne doit pas appeler le réseau`);
  }
  assert.match(read(join(WWW, 'js', 'config.js')), /export const RELAY_URL = '';/);
});

test('aucun caractère invisible dans les sources', () => {
  const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2069\uFEFF]/;
  for (const f of [...ownJs, ...walk(fileURLToPath(new URL('.', import.meta.url))), join(WWW, 'css', 'app.css'), join(WWW, 'index.html')]) {
    assert.ok(!INVISIBLE.test(read(f)), `${f} contient un caractère invisible littéral`);
  }
});

test('manifest : installable en mode standalone', () => {
  const m = JSON.parse(read(join(WWW, 'manifest.webmanifest')));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.start_url && m.theme_color && m.background_color);
  assert.equal(m.lang, 'fr');
  for (const size of ['192x192', '512x512']) assert.ok(m.icons.some((i) => i.sizes === size && (i.purpose ?? 'any') === 'any'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(join(WWW, i.src)), `icône manquante ${i.src}`);
  assert.ok(read(join(WWW, 'index.html')).includes('rel="apple-touch-icon"'));
});

test('cibles tactiles d’au moins 44 px et Dynamic Type', () => {
  const css = read(join(WWW, 'css', 'app.css'));
  assert.ok(css.includes('--touch: max(44px, 2.75rem)'));
  assert.ok(css.includes('font: -apple-system-body'));
  assert.ok(css.includes('prefers-color-scheme: dark'));
  for (const sel of ['.btn {', '.row {', '.tab {', 'input, select, textarea {']) {
    const block = css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
    assert.ok(block.includes('min-height: var(--touch)'), `${sel} sans hauteur tactile minimale`);
  }
});
