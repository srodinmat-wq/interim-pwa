# Intérim — suivi personnel et chiffré des missions

PWA personnelle, installable sur iPhone depuis Safari, qui centralise vos missions d'intérim
(agences, lieux, missions, pointage des heures, heures supplémentaires, calendrier,
statistiques) et les exporte vers votre coffre Obsidian.

L'app s'ouvre sur un **tableau de bord** (mois en cours, semaine, journée), avec une barre
d'onglets flottante **Accueil · Planning · Stats · Profil** et un bouton **+** (pointer,
nouvelle mission, importer depuis le Calendrier iOS). Les journées prévues sont **pointées
automatiquement** une fois terminées.

- **Aucun serveur, aucun compte, aucun traceur.** Les données restent sur l'iPhone.
  Un espace peut être **partagé avec un second iPhone** par fichier chiffré, sans serveur, ou en
  **temps réel** via un relais qui ne stocke que des données chiffrées (option, désactivée par
  défaut ; [docs/PARTAGE.md](docs/PARTAGE.md)).
- **Tout est chiffré avant d'être écrit** (Argon2id + AES-256-GCM), par un module Rust compilé en WebAssembly.
- **Interface en français**, mode sombre, Dynamic Type, utilisable d'une main.
- **Aucun montant ni calcul de rémunération** (volontairement absent).

> Documents complémentaires :
> [Installation sur iPhone](docs/INSTALL-IPHONE.md) ·
> [Import depuis le Calendrier iOS](docs/RACCOURCI-CALENDRIER.md) ·
> [Partage avec un second iPhone](docs/PARTAGE.md) ·
> [Scénario de test manuel](docs/TESTS-MANUELS.md) ·
> [Hypothèses à valider](docs/HYPOTHESES.md)

---

## Arborescence

```text
interim-pwa/
├── build.sh                      # tests Rust → wasm-pack → tests JS → dist/
├── .github/workflows/deploy.yml  # CI : tests + déploiement GitHub Pages
├── relay/                        # relais temps réel (Cloudflare Worker + Durable Object)
│   ├── src/index.js  wrangler.toml  scripts/deployed-url.mjs  test/
├── crypto-core/                  # TOUTE la cryptographie (Rust → WebAssembly)
│   ├── Cargo.toml / Cargo.lock
│   └── src/lib.rs                # encrypt / decrypt + tests cargo
├── app/
│   ├── package.json              # scripts npm (aucune dépendance)
│   ├── assets/icon.svg           # source des icônes
│   ├── scripts/serve.mjs         # serveur local avec en-têtes de sécurité
│   ├── scripts/make-icons.mjs    # génération des PNG (Playwright, optionnel)
│   ├── e2e/smoke.mjs             # test de bout en bout (Playwright, optionnel)
│   ├── tests/                    # tests node --test (calculs, exports, sécurité, WASM)
│   └── www/                      # ← racine publiée
│       ├── index.html            # CSP stricte, aucun script inline
│       ├── manifest.webmanifest
│       ├── sw.js                 # service worker (hors ligne)
│       ├── _headers              # en-têtes HTTP (Cloudflare Pages)
│       ├── css/app.css
│       ├── icons/                # 180, 192, 512, maskable 512
│       ├── wasm/                 # généré par wasm-pack (non versionné)
│       └── js/
│           ├── main.js           # démarrage : SW, await init() du WASM, verrou
│           ├── app.js            # routeur, onglets, verrouillage automatique
│           ├── session.js        # déverrouillage, état, enregistrement, verrouillage
│           ├── store.js          # IndexedDB (octets chiffrés uniquement)
│           ├── crypto-client.js  # messagerie vers le worker (aucune crypto)
│           ├── crypto-worker.js  # worker : charge le WASM, détient le mot de passe
│           ├── lib/              # logique métier pure (testée)
│           │   ├── dates.js  time.js  hours.js  overlap.js  filters.js
│           │   ├── autofill.js  calendar-import.js  sync.js
│           │   ├── markdown.js  obsidian.js  csv.js  ics.js  reminders.js
│           │   └── model.js  validate.js
│           └── ui/               # interface (DOM sans innerHTML)
│               ├── dom.js components.js icons.js format.js share.js fill.js
│               ├── notify.js updates.js backup-io.js
│               └── views/        # lock, dashboard, missions, entries, calendar,
│                                 # stats, profile, import, share, export,
│                                 # directory, backup, settings
└── docs/
    ├── INSTALL-IPHONE.md
    ├── RACCOURCI-CALENDRIER.md
    ├── PARTAGE.md
    ├── TESTS-MANUELS.md
    └── HYPOTHESES.md
```

## Prérequis

- Rust stable (testé avec 1.97) et la cible WebAssembly : `rustup target add wasm32-unknown-unknown`
- wasm-pack (testé avec 0.15.1) : `cargo install wasm-pack --locked`
- Node.js 20 ou plus récent (testé avec 22), uniquement pour les tests et le serveur local.
  L'application elle-même n'a **aucune dépendance npm**.

## Commandes

Tests Rust (aller-retour, mauvais mot de passe, octet altéré, sorties différentes, données trop courtes…) :

```bash
cd crypto-core && cargo test
```

Compilation WebAssembly (sortie directement dans l'application) :

```bash
cd crypto-core && wasm-pack build --target web --release --no-typescript --no-pack --out-dir ../app/www/wasm
```

Tests JavaScript (calculs d'heures et d'heures sup, chevauchements, Markdown, URI, CSV, ICS,
validation, contrôles de sécurité statiques, module WASM compilé) :

```bash
cd app && node --test
```

Tout d'un coup (tests Rust, WASM, tests JS, puis copie dans `dist/` avec un numéro de version) :

```bash
./build.sh
```

Lancement local (ouvrir ensuite http://127.0.0.1:8080 dans Safari ou Chrome sur l'ordinateur) :

```bash
cd app && npm run serve
```

Relais temps réel en local (pour développer et tester) :

```bash
cd relay && npm ci && npm run dev
```

```bash
cd relay && npm test
```

Tester le relais déployé (les espaces de test sont effacés à la fin) :

```bash
cd relay && RELAY_TEST_URL=https://interim-relay.<nom>.workers.dev npm test
```

Test de bout en bout facultatif (nécessite Playwright et Chromium ; l'app doit être servie) :

```bash
cd app && node e2e/smoke.mjs
```

> Le service worker et les notifications exigent HTTPS (sauf sur `localhost`). Pour tester sur
> l'iPhone, déployez l'application (ci-dessous) plutôt que d'utiliser le serveur local.

## Déploiement sur un hébergement statique gratuit

### GitHub Pages (recommandé : tout est automatisé)

1. Créez un dépôt GitHub et poussez ce dossier sur la branche `main`. Le dépôt peut être public :
   il ne contient que le code, jamais vos données.
2. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Chaque push sur `main` lance `.github/workflows/deploy.yml` : tests Rust, compilation WASM,
   tests JS, puis publication de `dist/`.
4. L'adresse est affichée dans l'onglet Actions : `https://<utilisateur>.github.io/<dépôt>/`.

GitHub Pages ne permet pas de définir d'en-têtes HTTP : la CSP est appliquée par la balise
`<meta>` de `index.html` (`frame-ancestors` n'est alors pas applicable, sans incidence pour une
app installée).

### Cloudflare Pages (envoi direct)

```bash
./build.sh
```

```bash
npx wrangler pages deploy dist --project-name interim
```

Le fichier `www/_headers` (copié dans `dist/`) envoie la CSP en en-tête HTTP, avec
`frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy` et `Permissions-Policy`.
(La construction automatique par Cloudflare depuis Git est possible, mais son environnement
de build ne fournit pas Rust ni wasm-pack : l'envoi direct est plus simple.)

### Relais temps réel (Cloudflare Workers, facultatif)

Sans relais, l'app fonctionne normalement et le partage se fait par fichier ; la section
« Temps réel » n'apparaît pas. Pour l'activer, le workflow GitHub déploie le relais lui-même :

1. **Compte Cloudflare** (gratuit) : ouvrez une fois **Workers & Pages** dans le tableau de bord,
   ce qui crée votre sous-domaine `<nom>.workers.dev`.
2. **Jeton d'API** : *My Profile → API Tokens → Create Token →* modèle **Edit Cloudflare
   Workers** *→ Use template → Continue to summary → Create Token*, puis bouton **Copy**.
   (Jamais la « Global API Key ».)
3. **Secret GitHub** : dans le dépôt, *Settings → Secrets and variables → Actions → New
   repository secret*. Nom : `CLOUDFLARE_API_TOKEN` ; valeur : le jeton seul.
4. *Facultatif*, seulement si le jeton donne accès à plusieurs comptes : variable de dépôt
   (*onglet Variables*) `CLOUDFLARE_ACCOUNT_ID`.
5. **Lancer** : *Actions → Tests et déploiement → Run workflow* (ou tout push sur `main`).

Le workflow installe wrangler (version figée, sans exposer le jeton aux scripts
d'installation), déploie `relay/`, vérifie que `/v1/health` répond, puis construit l'app avec
`RELAY_URL` : `build.sh` l'inscrit dans `js/config.js` et dans la CSP (`connect-src`).
L'adresse du relais s'affiche dans le résumé de l'exécution. Si une de ces étapes échoue, rien
n'est publié et la version déjà en ligne reste en place.

Le relais n'accepte que l'origine indiquée par `ALLOWED_ORIGINS` dans `relay/wrangler.toml`
(par défaut `https://srodinmat-wq.github.io`) : adaptez-la si l'app est publiée ailleurs.
Pour retirer le temps réel, supprimez le secret (la publication suivante n'aura plus de relais),
puis supprimez le Worker `interim-relay` dans le tableau de bord Cloudflare.

Déploiement à la main, depuis un ordinateur :

```bash
cd relay && npm ci && npx wrangler deploy
```

```bash
RELAY_URL=https://interim-relay.<nom>.workers.dev ./build.sh
```

### Mettre à jour l'application

Chaque push sur `main` redéploie l'app ; `build.sh` donne à `sw.js` un identifiant de version
neuf. Sur l'iPhone, la mise à jour est **automatique** : à l'ouverture (ou au retour au premier
plan), l'app télécharge la nouvelle version ; si elle est verrouillée, elle se recharge aussitôt,
sinon elle affiche « Mise à jour installée » et l'applique au prochain verrouillage (ou tout de
suite avec « Redémarrer »). Les données ne sont jamais touchées. La version installée est
indiquée dans Plus → Sécurité et confidentialité.

## Installation sur iPhone

Résumé (détails et captures d'étapes dans [docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md)) :
ouvrir l'adresse dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**,
puis lancer l'app depuis son icône et créer le mot de passe.

## Notifications : la limite d'iOS (à lire)

- Les notifications des PWA ne fonctionnent sur iPhone **que si l'app est installée sur l'écran
  d'accueil** (iOS 16.4 ou plus récent) et que vous les avez autorisées. Dans un onglet Safari,
  elles sont impossibles.
- Une PWA **ne s'exécute pas en arrière-plan**. Pour afficher une notification à une heure
  précise app fermée, il faudrait du Web Push, donc un serveur d'envoi : c'est exclu par le
  principe « aucun serveur ». L'app affiche donc les rappels (veille, une heure avant) **quand
  elle est ouverte et déverrouillée**, avec rattrapage à chaque déverrouillage.
- **Pour des rappels fiables**, l'onglet *Exporter* génère un fichier calendrier `.ics` avec une
  alarme la veille et une heure avant chaque mission. Importé dans l'app Calendrier d'iOS, il
  déclenche les alarmes même app fermée, hors ligne. Conseil : importez-le dans un calendrier
  dédié « Intérim », que vous videz avant chaque nouvel import pour éviter les doublons.

## Export vers Obsidian

- L'app **n'écrit que vers** Obsidian et **ne lit jamais** le coffre.
- Note mensuelle `Missions/AAAA-MM.md` : frontmatter `mois`, `heures_totales`, `nb_missions`,
  tableau (date, agence, lieu, horaires, heures, heures sup), liste des missions du mois et statut.
- Fiche par mission (option) `Missions/Detail/…md`, avec `#interim` et `#agence/NOM`.
- Seuls dates, horaires, heures, lieux (nom), agences (nom) et statuts sont exportés.
  Jamais de contact, d'adresse, de poste, de numéro de contrat ni de note.
- Envoi :
  1. `obsidian://new?vault=…&file=…&content=…` si la note tient dans un lien ;
  2. avec le plugin **Advanced URI** (option, désactivée par défaut) : écriture dans la note
     existante, et découpage en plusieurs liens si le contenu est trop long ;
  3. sinon, ou si Obsidian ne s'ouvre pas (détecté après 2,5 s) : **partage du fichier `.md`**
     par la feuille de partage iOS → *Enregistrer dans Fichiers* → iCloud Drive → Obsidian →
     votre coffre → `Missions`.
- ⚠️ La syntaxe Advanced URI **n'a pas pu être vérifiée** dans sa documentation pendant le
  développement (site inaccessible depuis l'environnement de travail). Elle est isolée dans un
  modèle modifiable (Réglages → Obsidian → Modèles de liens). Voir [HYPOTHESES.md](docs/HYPOTHESES.md).
- Ouvrir Obsidian fait passer l'app en arrière-plan : elle se **verrouille** (comportement voulu).

## Sécurité

### Chiffrement (crypto-core, Rust → WebAssembly)

| Élément | Choix |
|---|---|
| Dérivation de clé | Argon2id, paramètres par défaut du crate `argon2` 0.6.0 : m = 19 456 Kio, t = 2, p = 1, v0x13, clé de 32 octets |
| Chiffrement | AES-256-GCM (`aes-gcm` 0.11.1), nonce de 12 octets, tag de 16 octets |
| Aléa | `getrandom` 0.2 (feature `js` → `crypto.getRandomValues`) |
| Format | `sel (16) ‖ nonce (12) ‖ texte chiffré ‖ tag (16)` ; nouveau sel et nouveau nonce à chaque chiffrement |
| API | `encrypt(password, plaintext) → Vec<u8>` et `decrypt(password, data) → Vec<u8>` (octets UTF-8 en entrée) |
| Erreurs | tout échec de déchiffrement donne le même message « Déchiffrement impossible » |
| Mémoire | mot de passe et clé dérivée effacés (`zeroize`) dans la mémoire du module WASM |

- Le JavaScript n'implémente aucune primitive : il transmet des octets au worker de chiffrement
  et ne stocke que des octets chiffrés. Un test statique le vérifie (`tests/static.test.js`).
- Le module WASM est chargé et initialisé (`await init()`) avant toute opération, dans un
  **worker dédié** : Argon2 (quelques centaines de ms sur iPhone) ne fige pas l'interface, et
  un indicateur s'affiche pendant la dérivation.
- Tout l'état est un seul bloc chiffré : un déverrouillage = une dérivation Argon2, un
  enregistrement = une dérivation Argon2 (nouveau sel à chaque fois).

### Stockage et verrouillage

- IndexedDB contient un seul enregistrement `{ format: 1, bytes: <octets chiffrés> }`.
  Rien dans `localStorage`, `sessionStorage` ni les cookies (vérifié par les tests).
- Verrouillage au lancement, après **1 minute d'inactivité**, et en **arrière-plan** : l'écran
  est masqué aussitôt (l'aperçu du sélecteur d'apps ne montre rien) ; si vous revenez avant le
  délai choisi (30 s par défaut, réglable : immédiat, 30 s, 2 min), tout est intact ; au-delà,
  l'app se verrouille, l'état déchiffré est abandonné et le worker remet à zéro les octets du
  mot de passe. La **saisie en cours** est conservée (chiffrée) et remise en place après le
  déverrouillage.
- Limite honnête : JavaScript ne permet pas d'effacer de force une chaîne de la mémoire ; l'app
  supprime toutes les références et les tampons transférés, le moteur libère ensuite la mémoire.
- Après 3 échecs de mot de passe, délai croissant (5 s, 10 s, 20 s… jusqu'à 5 min). La vraie
  protection contre une attaque hors ligne est Argon2.
- Mot de passe oublié = données irrécupérables : faites des **sauvegardes chiffrées**
  (Plus → Sauvegarde). Le fichier `.interim` a le même format chiffré.

### Navigateur

- CSP : `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; …` —
  aucun script ni style inline, aucune ressource externe. `'wasm-unsafe-eval'` autorise
  uniquement la compilation WebAssembly (pas `eval`).
- Le DOM est construit sans `innerHTML` : aucun texte saisi ne peut devenir du HTML.
- Toutes les saisies sont validées et nettoyées (caractères de contrôle et bidirectionnels
  supprimés, longueurs bornées, formats vérifiés, relations contrôlées, import revalidé).
- Exports CSV : cellules commençant par `= + - @` (ou tabulation) neutralisées par une apostrophe.
- Exports Markdown : syntaxe Obsidian échappée (`| [ ] # * _ ` ~ = $ % ^ < >`).
- Permissions : **notifications** (sur demande, depuis les Réglages) ; **localisation** uniquement
  si vous l'activez, et seulement au toucher du bouton « Utiliser ma position actuelle ».

## Modèle de données

```text
Agency 1───* Mission *───1 Site
                │1
                │
                *
            TimeEntry
Settings (unique)
```

| Entité | Champs |
|---|---|
| **Agency** | id, name (unique), contactName, phone, email, address, notes |
| **Site** | id, name (unique), address, contactName, contactPhone, instructions, geo `{lat, lon}` ou null |
| **Mission** | id, agencyId → Agency, siteId → Site, position, startDate, endDate, plannedStart, plannedEnd, plannedBreak, workDays `[1..7]`, status `auto \| a_venir \| en_cours \| terminee`, contractNumber, notes |
| **TimeEntry** | id, missionId → Mission, date, start, end, breakMinutes, durationMinutes (saisie directe), note |
| **Settings** | autoFill, overtime `{threshold1, threshold2, scope}`, obsidian `{vault, exportDetail, maxUriLength, modèles…}`, reminders, geolocation, defaults |
| **Profile** | firstName, lastName, job (privé, jamais exporté) |
| **Partage** | `updatedAt` (ms) sur chaque agence, lieu, mission, pointage ; `deleted` { id: ms } ; `share` (mot de passe de partage chiffré, jamais exporté) |

Règles : une agence ou un lieu utilisé par une mission ne peut pas être supprimé ; supprimer une
mission supprime ses pointages. Le planning de la mission donne les heures **prévues** ; les
pointages donnent les heures **réelles** (l'écart est affiché).

## Règles de calcul (résumé)

- Heures travaillées = départ − arrivée − pause. Départ avant l'arrivée = poste de nuit
  (fin le lendemain). Saisie directe d'une durée possible (« 7:30 », « 7,5 »).
- Heures sup : semaine ISO (lundi–dimanche), au-delà du seuil 1 (35 h) jusqu'au seuil 2 (43 h),
  puis au-delà ; seuils réglables ; base par agence (défaut), par mission ou globale. Un poste
  est rattaché à la semaine de son jour de début ; les heures sup sont attribuées au jour qui
  franchit le seuil.
- Pointage automatique : une journée prévue est comptée dès que son horaire de fin est passé
  (désactivable). Un pointage supprimé (absence) ne revient pas.
- Remplissage du mois (onglet Planning) : heures prévues ÷ base mensuelle (151 h par défaut,
  ≈ 35 h × 52 ÷ 12, réglable), avec les heures effectuées et ce qu'il manque.
- Statistiques : pour le mois choisi, heures **prévues** (planning), **effectuées** (pointages) et
  **reste prévu** (ou écart pour un mois passé), avec la courbe des 12 derniers mois.
- Détails et cas limites : [docs/HYPOTHESES.md](docs/HYPOTHESES.md).
