#!/usr/bin/env bash
# Construit l'application dans dist/ : tests Rust, WebAssembly, tests JS, copie.
# Usage : ./build.sh            (depuis la racine du dépôt)
set -euo pipefail
cd "$(dirname "$0")"

echo "== 1/4 Tests Rust (cargo test)"
(cd crypto-core && cargo test --quiet)

echo "== 2/4 Compilation WebAssembly (wasm-pack build --target web)"
(cd crypto-core && wasm-pack build --target web --release --no-typescript --no-pack --out-dir ../app/www/wasm)
rm -f app/www/wasm/.gitignore app/www/wasm/package.json app/www/wasm/README.md

echo "== 3/4 Tests JavaScript (node --test)"
(cd app && node --test --test-reporter=spec)

echo "== 4/4 Copie dans dist/"
rm -rf dist
cp -R app/www dist
BUILD="$(date -u +%Y%m%d-%H%M)-$(git rev-parse --short HEAD 2>/dev/null || echo local)"
# Un identifiant de version neuf = un nouveau cache du service worker = mise à jour proposée.
for f in dist/sw.js dist/js/ui/updates.js; do
  sed -i.bak "s/const BUILD = 'dev';/const BUILD = '${BUILD}';/" "$f" && rm -f "$f.bak"
done
grep -q "const BUILD = '${BUILD}';" dist/sw.js || { echo "Identifiant de version non appliqué" >&2; exit 1; }
# Relais temps réel (facultatif) : adresse inscrite dans l'app et dans la CSP.
if [ -n "${RELAY_URL:-}" ]; then
  node app/scripts/configure-relay.mjs dist "$RELAY_URL"
fi
echo "OK : dist/ prêt (version ${BUILD})"
