# Hypothèses à valider

Chaque point indique ce qui a été **vérifié** pendant le développement et ce qui reste **à
valider par vous**. Les plus importants sont en tête.

## 1. Syntaxe Advanced URI : NON VÉRIFIÉE

Le cahier des charges demande de vérifier la syntaxe dans la documentation du plugin. Pendant le
développement, **la documentation était inaccessible** : la politique réseau de l'environnement
bloquait `vinzent03.github.io` et `help.obsidian.md`, et l'accès au dépôt GitHub du plugin n'a pas
été autorisé. Plutôt que de supposer, l'app :

- **désactive Advanced URI par défaut** ;
- isole la syntaxe dans un **modèle modifiable** (Réglages → Obsidian → Modèles de liens),
  validé (doit commencer par `obsidian://`, variables connues uniquement) ;
- affiche un avertissement à côté de l'option.

Modèle pré-rempli, **à comparer à la page « Writing » de la documentation** :

```text
obsidian://adv-uri?vault={vault}&filepath={filepath}&data={data}&mode={mode}
```

avec `mode` = `overwrite` (première partie, ou note unique) puis `append` (parties suivantes),
eux aussi modifiables. Points à confirmer dans la documentation :

1. hôte de l'URI (`adv-uri` ?) et nom des paramètres (`vault`, `filepath`, `data`, `mode`) ;
2. `filepath` avec ou sans extension `.md` (l'app envoie `Missions/AAAA-MM.md`) ;
3. valeurs exactes de `mode` et comportement si la note n'existe pas encore (création ?) ;
4. règles d'encodage (l'app encode chaque valeur avec `encodeURIComponent` : espace → `%20`,
   `/` → `%2F`, saut de ligne → `%0A`) ;
5. si `append` ajoute lui-même un saut de ligne. Le découpage est conçu pour être correct dans
   les deux cas (chaque partie commence par une ligne vide et, au milieu d'un tableau, répète
   l'en-tête du tableau).

## 2. URI `obsidian://new`

- Syntaxe reprise du cahier des charges : `obsidian://new?vault=…&file=…&content=…`
  (la documentation officielle d'Obsidian était, elle aussi, inaccessible).
- Hypothèse : `file` est un chemin dans le coffre **sans** extension (`Missions/2026-11`),
  Obsidian ajoutant `.md` et créant le dossier `Missions` s'il manque. À vérifier (test E3).
- Hypothèse : si la note existe déjà, `new` ne la remplace pas (copie ou simple ouverture). D'où
  le recours à Advanced URI pour « écrire dans une note existante ». À observer (test E5).
- Longueur maximale d'un lien : **8 000 caractères par défaut** (réglable de 1 000 à 1 000 000).
  Valeur prudente, non mesurée : iOS et Obsidian acceptent peut-être bien plus. Au-delà, l'app
  découpe (avec Advanced URI) ou propose le partage du fichier.
- Détection d'échec : si la page reste visible 2,5 s après le toucher, l'app considère
  qu'Obsidian ne s'est pas ouvert et affiche le partage de fichier.

## 3. Paramètres Argon2 et versions des crates (vérifiés)

- `argon2` **0.6.0**, `Argon2::default()` : vérifié dans le code source du crate →
  **Argon2id, version 0x13, m = 19 456 Kio (19 Mio), t = 2, p = 1**, sortie de 32 octets.
- Coût sur iPhone : estimé à quelques centaines de millisecondes, **non mesuré sur appareil**
  (test A4). La dérivation tourne dans un worker, l'interface reste fluide.
- Un nouveau sel à chaque chiffrement implique **une dérivation Argon2 à chaque enregistrement**
  (conforme à la demande). Si cela vous semble lent, une évolution possible serait de dériver
  la clé une fois par session, mais cela changerait l'API demandée.
- Versions : `aes-gcm` 0.11.1, `argon2` 0.6.0, `getrandom` 0.2.17 avec la feature `js` (c'est la
  série 0.2 qui porte ce nom de feature ; les séries 0.3/0.4 l'ont renommée `wasm_js`),
  `wasm-bindgen` 0.2.130. Fonctionnalités par défaut d'`aes-gcm` et d'`argon2` désactivées pour
  qu'aucun autre générateur aléatoire ne soit tiré.
- **Ajout** par rapport à la liste demandée : `zeroize` (effacement garanti du mot de passe et de
  la clé dérivée dans la mémoire du WASM). Retirable si vous tenez à la liste stricte.
- Format sans octet de version (conforme à la demande) : un changement futur des paramètres
  Argon2 demanderait une migration.

## 4. API du module WASM

- `encrypt(password, plaintext)` et `decrypt(password, data)` prennent des **octets** (UTF-8),
  pas une chaîne : le JavaScript peut ainsi remettre à zéro ses tampons, ce qui est impossible
  avec une chaîne JavaScript.
- Les deux fonctions reçoivent le mot de passe par valeur (`Vec<u8>`) pour pouvoir l'effacer.
- `encrypt` refuse un mot de passe vide. Tout échec de `decrypt` renvoie le même message
  « Déchiffrement impossible » (données trop courtes comprises).

## 5. Règles de calcul des heures

- Heures travaillées = départ − arrivée − pause. Si le départ est avant l'arrivée, le poste
  **finit le lendemain** (nuit). Arrivée = départ est refusé (0 h ou 24 h ambigus). Pause
  strictement inférieure à l'amplitude. Saisie directe : 1 min à 24 h.
- Un pointage est rattaché à son **jour d'arrivée** (un poste 22 h → 6 h du 3 au 4 compte le 3).
- Heures **prévues** = planning de la mission (horaires, pause, jours travaillés) ; heures
  **réelles** = pointages. Statistiques et exports ne comptent que les heures **pointées**.
- Heures supplémentaires :
  - semaine civile ISO, du lundi 0 h au dimanche 24 h ;
  - « 35 h, 43 h » interprété comme : de la 36ᵉ à la 43ᵉ heure = 1ʳᵉ tranche, au-delà de la 43ᵉ =
    2ᵉ tranche (aucun taux de majoration n'est affiché, conformément à « aucun montant ») ;
  - base de calcul **par agence** par défaut (l'agence est l'employeur), options « par mission »
    et « toutes missions confondues » ;
  - attribution chronologique : les heures sup tombent sur le pointage qui franchit le seuil ;
    une semaine à cheval sur deux mois est calculée en entier (les heures sup d'un 1ᵉʳ du mois
    tiennent compte des jours du mois précédent) ;
  - non gérés : jours fériés, contingent annuel, modulation/annualisation, conventions
    collectives, temps partiel (heures complémentaires), repos compensateur.
- Chevauchement de missions : intervalles horaires prévus qui se recoupent un jour travaillé
  commun (y compris les débordements de nuit) ; sans horaires, un jour travaillé commun suffit.
  L'alerte n'empêche pas l'enregistrement. Les pointages qui se recoupent sont aussi signalés.

## 6. Onglet Statistiques (récapitulatif mensuel)

- **Prévues** : pour chaque mission, jours travaillés planifiés du mois × durée journalière
  prévue (arrivée − départ − pause) ; un poste de nuit compte au jour de son début.
  Les missions **sans horaires** ne sont pas comptées (elles sont signalées sous la carte).
  Une mission dont le statut est forcé à « Terminée » ne compte plus d'heures prévues après
  aujourd'hui.
- **Effectuées** : somme des pointages datés du mois (heures réelles).
- **Reste prévu** (mois en cours ou futur) : heures planifiées des jours à partir d'aujourd'hui
  qui ne sont pas encore pointés. Pour un mois passé, la case affiche l'**écart** effectué − prévu.
- **Courbe** : heures effectuées des 12 mois se terminant au mois affiché ; le mois en cours est
  incomplet (point creux, segment en pointillé). Totaux et moyennes arrondis à l'heure.

## 6 bis. Pointage automatique et import depuis le Calendrier iOS

- **Pointage automatique** (activé par défaut, Réglages → Pointage) : chaque journée prévue au
  planning d'une mission est pointée aux horaires prévus dès que son heure de fin est passée
  (un poste 22:00 → 06:00 est compté le lendemain à 6 h). Le dernier jour traité est mémorisé
  par mission : **un pointage automatique supprimé ne revient pas** (absence). Non concernées :
  les missions sans horaires et celles forcées « Terminée ». Les pointages auto portent la
  mention « auto » ; une fois modifiés, ils deviennent manuels.
- À la première ouverture après cette mise à jour, les journées passées non pointées de vos
  missions existantes sont comptées d'un coup : supprimez celles qui correspondent à des absences.
- **Import Calendrier** : une PWA ne peut pas lire le Calendrier d'iOS. L'import passe par un
  raccourci iOS + presse-papiers (ou un fichier .ics), puis un toucher sur « Coller ». Ce n'est
  donc pas instantané : voir docs/RACCOURCI-CALENDRIER.md. Les libellés exacts des actions
  Raccourcis n'ont pas pu être vérifiés sur un appareil : à confirmer.
- Interprétation des titres : `Poste @ Lieu (Agence)`, `Poste - Lieu - Agence`, ou noms connus.
  Les dates avec fuseau sont converties à l'heure de l'iPhone. Un événement unique couvrant
  plusieurs jours devient une journée par jour (week-end exclu s'il commence et finit en
  semaine). Les règles de répétition d'un .ics ne sont pas développées (le raccourci, lui,
  renvoie chaque occurrence). Pause par défaut appliquée si l'événement dure 6 h ou plus.

## 6 ter. Partage, reprise après sortie, remplissage

- **Partage entre deux iPhone** : cette fonction revient sur deux règles de départ (« usage
  strictement personnel, pas de partage ») à votre demande. Elle respecte la troisième (« aucun
  serveur ») : synchronisation par échange de fichiers chiffrés, fusion « la modification la
  plus récente gagne », suppressions propagées pendant un an, agences/lieux utilisés jamais
  supprimés, homonymes réunis. Pas de temps réel (il faudrait un serveur relais).
- Les horloges des deux iPhone servent à départager deux modifications du même élément : elles
  doivent être à l'heure (réglage automatique d'iOS).
- **Sortie de l'app** : délai de 30 s par défaut avant verrouillage (au lieu d'immédiat dans le
  cahier des charges initial), à votre demande ; réglable sur « immédiat ». Pendant ce délai, le
  mot de passe reste dans le worker. La saisie des formulaires est conservée chiffrée au
  verrouillage (24 h max ; si iOS ferme l'app, elle est restaurée dans les 15 min).
- **Remplissage** : base 151 h (≈ 151,67 h légales, arrondie comme demandé), calculé sur les
  heures **prévues** au planning du mois (missions avec horaires), avec les heures effectuées
  en second indicateur.

## 6 quater. Relais temps réel (Cloudflare)

- À votre demande, la règle « aucune donnée envoyée à un serveur » est levée **pour l'option
  temps réel uniquement** (désactivée par défaut). Les données envoyées sont chiffrées par le
  module Rust ; le relais ne peut pas les lire. Métadonnées visibles par Cloudflare : taille,
  heure des échanges, adresses IP.
- Accès : identifiant d'espace (16 octets) et jeton (32 octets) dérivés du mot de passe de
  partage par Argon2id avec un sel fixe propre à cet usage (`interim-relay-v1`) ; le relais ne
  garde que l'empreinte SHA-256 du jeton. Un mot de passe de partage faible permettrait une
  attaque par dictionnaire : phrase de 4 mots ou plus recommandée.
- Le relais garde uniquement la dernière version (pas d'historique), 10 Mo maximum, sans
  journal des requêtes (observabilité Cloudflare désactivée). Offre gratuite Cloudflare :
  100 000 requêtes/jour, très au-delà de l'usage de deux personnes.
- iOS ne synchronise pas une app web fermée : le « temps réel » vaut quand l'app est ouverte ;
  sinon la mise à jour se fait à l'ouverture. Une notification « modifié par … » serait possible
  ensuite (Web Push), non implémentée.
- Une mise à jour reçue pendant la saisie d'un formulaire n'efface pas la saisie : l'écran est
  actualisé au rendu suivant.
- Seule l'app publiée (https://srodinmat-wq.github.io) peut appeler le relais depuis un
  navigateur (CORS) ; la CSP de l'app n'autorise que cette origine de relais en plus de 'self'.

## 7. Statut des missions

Par défaut **« Automatique »** : à venir avant le début, en cours entre les dates, terminée
après la fin. Vous pouvez forcer l'un des trois statuts.

## 8. Contenu des exports

- Note mensuelle : frontmatter limité à `mois` (texte), `heures_totales` (nombre décimal à point),
  `nb_missions` (missions dont la période recoupe le mois). Tableau : une ligne par jour pointé,
  heures en décimales à virgule (« 7,5 »), ligne de total. Liste « Missions du mois » avec statut.
- Fiche mission : frontmatter `agence`, `lieu`, `debut`, `fin`, `statut`, `horaires`,
  `heures_totales`, `heures_sup`, `tags` ; corps avec `#interim #agence/NOM`.
  Nom du fichier : `Missions/Detail/AAAA-MM-JJ Agence - Lieu (xxxxxx).md` (stable : un nouvel
  envoi vise le même fichier).
- Tag d'agence : lettres (accents conservés), chiffres, `_` et `-` ; tout le reste devient `-`
  (« Adecco Lyon / Part-Dieu » → `#agence/Adecco-Lyon-Part-Dieu`). Les noms d'agence sont uniques.
- Exclus : poste, numéro de contrat, contacts, adresses, consignes, coordonnées, notes.
- CSV (usage tableur personnel, hors Obsidian) : séparateur `;`, décimales à virgule, BOM UTF-8 ;
  contient aussi le poste. Cellules `= + - @` neutralisées par une apostrophe.
- Calendrier `.ics` : heures « flottantes » (heure locale de l'iPhone), un événement par jour
  prévu à venir, 500 au plus ; alarmes −1 jour et −1 h (journée sans horaires : la veille à 18 h).
  Le lieu (nom et adresse) figure dans l'événement : le calendrier peut être synchronisé par
  iCloud ; ne l'utilisez pas si vous ne le souhaitez pas.

## 9. Sécurité et confort

- Verrouillage automatique : 60 s d'inactivité (fixe) et dès que la page est masquée. Ouvrir
  Obsidian, prendre un appel ou changer d'app verrouille donc l'app.
- Mot de passe : 10 caractères minimum. Délai croissant après 3 échecs (en mémoire seulement).
- Le trousseau iCloud peut proposer d'enregistrer le mot de passe (attributs `autocomplete`) :
  c'est votre choix.
- `navigator.storage.persist()` n'est pas appelé (pour ne demander aucune autre permission).
  Les apps installées sur l'écran d'accueil ne sont pas soumises à l'effacement automatique de
  Safari après 7 jours d'inutilisation ; les sauvegardes chiffrées restent indispensables.
- « Ouvrir dans Plans » (fiche d'un lieu géolocalisé) ouvre Plans avec les coordonnées : c'est la
  seule action qui transmet une donnée hors de l'app, et seulement si vous la touchez.
- Couleurs d'agence : palette de 8 teintes validée pour le daltonisme, attribuée selon l'ordre
  de création des agences.
- Le module WASM n'est pas optimisé par `wasm-opt` (désactivé pour une compilation hors ligne
  reproductible) : environ 110 Ko.
