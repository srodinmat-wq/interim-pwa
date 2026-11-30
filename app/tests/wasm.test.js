// Test d'intégration du module WebAssembly réellement compilé (wasm-pack).
// Ignoré si le module n'a pas encore été construit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const glue = new URL('../www/wasm/crypto_core.js', import.meta.url);
const wasm = fileURLToPath(new URL('../www/wasm/crypto_core_bg.wasm', import.meta.url));
const built = existsSync(wasm);

test('WebAssembly : API encrypt/decrypt depuis JavaScript', { skip: !built && 'module non construit (lancez build.sh)' }, async () => {
  const { default: init, encrypt, decrypt } = await import(glue.href);
  // Le module doit être initialisé avant toute opération.
  await init({ module_or_path: readFileSync(wasm) });

  const enc = new TextEncoder();
  const pw = () => enc.encode('mot de passe de test');
  const text = enc.encode('{"missions":[]}');

  const a = encrypt(pw(), text);
  const b = encrypt(pw(), text);
  assert.ok(a instanceof Uint8Array);
  assert.equal(a.length, 16 + 12 + text.length + 16);
  assert.notDeepEqual(a, b);
  assert.deepEqual(decrypt(pw(), a), text);

  const generic = (fn) => assert.throws(fn, (e) => e.message === 'Déchiffrement impossible');
  generic(() => decrypt(enc.encode('autre'), a));
  const tampered = a.slice();
  tampered[30] ^= 1;
  generic(() => decrypt(pw(), tampered));
  generic(() => decrypt(pw(), new Uint8Array(10)));
  generic(() => decrypt(pw(), new Uint8Array(0)));
  assert.throws(() => encrypt(new Uint8Array(0), text));
});
