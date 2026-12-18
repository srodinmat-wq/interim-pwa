# Scénario de test manuel (iPhone)

À dérouler sur l'iPhone, app installée sur l'écran d'accueil (voir INSTALL-IPHONE.md).
Cochez chaque ligne ; notez toute différence avec le résultat attendu.

Mot de passe de test conseillé : `ma phrase de test 2026` (à effacer ensuite via Plus → Réglages
→ Zone de danger).

## A. Premier lancement et déverrouillage

| # | Action | Résultat attendu |
|---|---|---|
| A1 | Lancer l'app depuis l'icône | Écran « Bienvenue », plein écran, pas de barre Safari |
| A2 | Saisir 9 caractères dans les deux champs, valider | « Au moins 10 caractères. » ; les champs sont vidés |
| A3 | Saisir deux mots de passe différents | « Les deux saisies ne correspondent pas. » |
| A4 | Saisir le mot de passe de test deux fois, valider | Indicateur « Chiffrement en cours… (Argon2) » puis onglet Missions. Noter la durée ressentie (attendu : < 2 s) |
| A5 | Plus → Verrouiller maintenant | Écran « Application verrouillée », aucune donnée visible |
| A6 | Saisir un mauvais mot de passe | « Mot de passe incorrect ou données illisibles. », champ vidé |
| A7 | Faire 3 échecs au total, puis retenter aussitôt | Message « Trop d'essais. Patientez N s. » (5 s, puis 10 s, 20 s…) |
| A8 | Après le délai, saisir le bon mot de passe | Indicateur de déchiffrement puis retour à la dernière page |
| A9 | Ne plus toucher l'écran pendant 1 min 05 | L'app se verrouille seule |
| A10 | Déverrouiller, puis revenir à l'écran d'accueil iOS et rouvrir l'app | Verrouillée |
| A11 | Déverrouiller, ouvrir le sélecteur d'apps (balayage vers le haut) | L'aperçu de l'app ne montre aucune donnée (écran de verrouillage) |
| A12 | Déverrouiller, verrouiller l'iPhone (bouton latéral), le rallumer | App verrouillée |
| A13 | Fermer l'app de force (sélecteur d'apps), la relancer | Écran « Application verrouillée » |

## A bis. Accueil, navigation, profil

| # | Action | Résultat attendu |
|---|---|---|
| AB1 | Déverrouiller | L'app s'ouvre sur l'Accueil : salutation, date, carte « Ce mois-ci » (heures effectuées / prévues, anneau %), « Ma semaine », la journée |
| AB2 | Toucher un jour de la frise | La chronologie affiche les postes de ce jour (à venir, en cours avec %, pointé) |
| AB3 | Barre du bas : Accueil, Planning, Stats, Profil | Chaque icône ouvre son onglet ; le libellé apparaît sur l'onglet actif |
| AB4 | Bouton **+** | Feuille « Pointer une journée / Nouvelle mission / Importer depuis Calendrier » |
| AB5 | Profil → Modifier le profil : prénom, nom, métier | « Bonjour Prénom » sur l'Accueil ; initiales dans l'avatar |
| AB6 | Réglages : basculer un interrupteur | « Enregistré » s'affiche en haut, sans bouton à toucher |

## A ter. Pointage automatique et import Calendrier

| # | Action | Résultat attendu |
|---|---|---|
| AT1 | Créer une mission commencée il y a 5 jours (horaires 08:00–16:00) | Message « N journée(s) pointée(s) automatiquement » ; les jours passés portent « auto » ; aujourd'hui n'est pointé qu'après 16:00 |
| AT2 | Supprimer un pointage « auto » (absence), rouvrir l'app | Il ne revient pas |
| AT3 | Réglages → Pointage automatique désactivé | Plus aucun pointage créé seul |
| AT4 | Créer le raccourci (docs/RACCOURCI-CALENDRIER.md), l'exécuter | Texte copié |
| AT5 | Intérim → + → Importer → Coller depuis le presse-papiers | Missions proposées, agence/lieu reconnus ou « Créer … » ; jours déjà au planning signalés |
| AT6 | Ajouter au planning | Missions créées (Planning → Missions) ; les journées passées sont pointées automatiquement |
| AT7 | Importer un fichier .ics (invitation) | Même résultat |

## A quater. Partage, retour rapide, remplissage

| # | Action | Résultat attendu |
|---|---|---|
| AQ1 | Ouvrir une saisie (Pointer), taper une note, revenir à l'écran d'accueil iOS 2 s, rouvrir | App non verrouillée, note toujours là ; l'aperçu du sélecteur d'apps ne montrait que « Intérim » |
| AQ2 | Même chose en restant 1 min hors de l'app | Verrouillée ; après déverrouillage : « Saisie en cours restaurée », note remise |
| AQ3 | Réglages → Verrouillage → Immédiatement, puis sortir 2 s | Verrouillée aussitôt, saisie restaurée après déverrouillage |
| AQ4 | Planning | Carte « Remplissage · mois » : % des heures prévues sur 151 h, heures effectuées, « Il manque … h » |
| AQ5 | Réglages → Heures → Base mensuelle = 140 | Le pourcentage du Planning change |
| AQ6 | Profil → Partager mon espace → mot de passe de partage → Créer l'invitation → AirDrop | Fichier reçu sur l'autre iPhone |
| AQ7 | Autre iPhone : installer l'app, « rejoindre un espace partagé » avec le fichier et le mot de passe | L'espace complet apparaît |
| AQ8 | Chacun ajoute une mission ; B → Envoyer ; A → Recevoir | Résumé « ajouts / modifications / suppressions », puis les deux missions chez A |
| AQ9 | A supprime une mission ; A → Envoyer ; B → Recevoir | La mission disparaît chez B |
| AQ10 | B change le mot de passe de partage puis reçoit un fichier de A | « mot de passe de partage différent », rien n'est modifié |

## A quinquies. Temps réel (relais chiffré)

| # | Action | Résultat attendu |
|---|---|---|
| TR1 | A : Partager mon espace → Synchronisation en temps réel | « Temps réel activé », état « À jour » |
| TR2 | A : Créer l'invitation ; B rejoint avec le fichier et le mot de passe | Chez B, Partager mon espace → temps réel activé, « À jour » |
| TR3 | Apps ouvertes des deux côtés ; A ajoute une mission | Elle apparaît chez B en 1 à 2 s, message « Mis à jour par … » |
| TR4 | B ferme l'app ; A modifie ; B rouvre et déverrouille | Modification présente chez B |
| TR5 | Mode avion chez A, A modifie, mode avion désactivé | La modification part et arrive chez B |
| TR6 | A et B modifient presque en même temps (éléments différents) | Les deux modifications présentes des deux côtés |
| TR7 | B remplit un formulaire pendant qu'A modifie | La saisie de B n'est pas effacée |
| TR8 | « Effacer l'espace du relais » | Temps réel désactivé, données toujours présentes sur l'iPhone |

## B. Saisie des données

| # | Action | Résultat attendu |
|---|---|---|
| B1 | Missions → + | Message « Créez d'abord au moins une agence et un lieu », boutons de création |
| B2 | Créer une agence « Agence Test » avec le téléphone `=1+1` | Erreur « Numéro de téléphone invalide » |
| B3 | Corriger le téléphone (`04 00 00 00 00`), enregistrer | Retour au formulaire de mission |
| B4 | Créer un lieu « Entrepôt Nord », consignes « Badge à l'accueil » | Retour au formulaire de mission |
| B5 | Mission : poste « Cariste », début = il y a 10 jours, fin = dans 15 jours, 08:00–16:00, pause 30 | Fiche mission, statut « En cours », 7 h 30/j |
| B6 | Fiche → « Pointer N jour(s) passé(s) selon le planning » → Créer | N pointages créés, heures sup éventuelles affichées |
| B7 | Créer une 2ᵉ mission au même lieu, dates qui recoupent la 1ʳᵉ, mêmes horaires | Boîte « Chevauchement » ; après « Enregistrer », bandeau orange dans la liste |
| B8 | Modifier la 2ᵉ mission : horaires 17:00–21:00 | Plus de chevauchement signalé |
| B9 | Pointer un jour : arrivée 22:00, départ 06:00, pause 0 | « 8 h travaillées · se termine le lendemain » |
| B10 | Pointer un jour : mode Durée, « 7,5 » | 7 h 30 ; écart avec le planning affiché si différent |
| B11 | Pointer un jour : arrivée 08:10, départ 16:20, pause 30 | « 7 h 40 », badge « écart +0 h 10 » |
| B12 | Saisir arrivée = départ | Erreur sur le départ |
| B13 | Supprimer l'agence utilisée | « Suppression impossible » (missions liées) |

## C. Heures supplémentaires

| # | Action | Résultat attendu |
|---|---|---|
| C1 | Sur une semaine (lundi→vendredi), pointer 5 jours de 07:00 à 16:00 sans pause (45 h) | Calendrier → Semaine : 45 h, heures sup 10 h (8 h au-delà de 35 h, 2 h au-delà de 43 h) |
| C2 | Réglages : seuil 1 = 39, seuil 2 = 43, enregistrer | La même semaine affiche 6 h sup |
| C3 | Remettre 35 / 43 | Retour à 10 h |
| C4 | Pointer un dimanche 22:00 → lundi 06:00 | Les 8 h comptent dans la semaine du dimanche |

## D. Calendrier, recherche, statistiques

| # | Action | Résultat attendu |
|---|---|---|
| D1 | Calendrier → Mois | Barres colorées les jours prévus, pastille verte et heures les jours pointés, hachures les jours sans mission |
| D2 | Toucher un jour | Détail du jour sous la grille, bouton « Pointer » si non pointé |
| D3 | Calendrier → Semaine, flèches ‹ › | Jours de la semaine, total, heures sup par agence |
| D4 | Missions : rechercher « entrepot » (sans accent) | Les missions du lieu « Entrepôt Nord » |
| D5 | Filtres : statut « Terminée », période | Liste filtrée, compteur à jour |
| D6 | Stats (mois en cours) | Carte : heures **prévues**, **effectuées à ce jour**, **reste prévu**, barre de progression et % ; courbe des 12 derniers mois, dernier point creux et pointillé « en cours » ; toucher un mois affiche ses heures ; « Voir le tableau » |
| D6b | Stats : flèche ‹ vers un mois passé | La 3ᵉ case devient « écart avec le prévu » (vert si positif, orange si négatif) ; répartition par agence et par lieu de ce mois |
| D7 | Réglages iOS → Affichage → Taille du texte au maximum, revenir | Textes agrandis, rien de tronqué de façon gênante |
| D8 | Passer l'iPhone en mode sombre | Interface sombre lisible |

## E. Export vers Obsidian

Prérequis : Obsidian installé, coffre dans iCloud, nom du coffre saisi dans Réglages.

| # | Action | Résultat attendu |
|---|---|---|
| E1 | Exporter → « Aperçu de la note » | Frontmatter `mois`, `heures_totales`, `nb_missions` ; tableau Date / Agence / Lieu / Horaires / Heures / Heures sup |
| E2 | Vérifier l'aperçu | AUCUN téléphone, adresse, consigne, poste, numéro de contrat ni note |
| E3 | Toucher **Envoyer vers Obsidian** | Obsidian s'ouvre et crée `Missions/AAAA-MM.md` avec ce contenu |
| E4 | Revenir dans Intérim | App verrouillée (normal) ; déverrouiller |
| E5 | Renvoyer la même note (sans Advanced URI) | Comportement d'Obsidian à noter (copie ou ouverture de l'existante : voir HYPOTHESES.md) |
| E6 | Réglages : longueur maximale = 1000, Enregistrer ; Exporter | « Trop long pour un lien… Utilisez le partage de fichier » |
| E7 | **Partager le fichier .md** → Enregistrer dans Fichiers → iCloud Drive → Obsidian → coffre → Missions | Le fichier apparaît dans Obsidian |
| E8 | Agence renommée `Test | [[x]] #tag` puis aperçu | Les caractères sont échappés (`\|`, `\[\[`, `\#`), le tableau garde 6 colonnes |
| E9 | Réglages : cocher « fiche par mission » ; Exporter | Section « Fiches mission » ; une fiche contient `#interim #agence/…` |
| E10 | « Partager les N fiches en une fois » → Enregistrer dans `Missions/Detail` | Toutes les fiches enregistrées |
| E11 | (Advanced URI installé, syntaxe vérifiée et activée) Envoyer deux fois | La note du mois est remplacée, pas dupliquée |
| E12 | (Advanced URI) longueur maximale = 2000 | Boutons « Partie 1/N »… ; envoyer chaque partie (déverrouiller entre chaque) ; la note finale est complète, tableaux valides |
| E13 | Mettre un nom de coffre inexistant, Envoyer | Obsidian affiche une erreur OU rien ne s'ouvre → après 2,5 s, encadré « Obsidian ne s'est pas ouvert ? » avec le partage |
| E14 | Désinstaller Obsidian (ou tester sur un appareil sans) et toucher Envoyer | Encadré de repli affiché |

## F. Autres exports

| # | Action | Résultat attendu |
|---|---|---|
| F1 | Agence nommée `=HYPERLINK("http://x")` ; Exporter → CSV du mois → ouvrir dans Numbers | La cellule affiche le texte `'=HYPERLINK(...)`, aucune formule |
| F2 | Exporter les missions à venir (.ics) → Calendrier → Tout ajouter | Un événement par jour prévu, alarmes la veille et 1 h avant (1ᵉʳ jour) |
| F3 | Réglages : « Chaque jour travaillé » puis réexporter | Alarme 1 h avant sur chaque jour |

## G. Rappels

| # | Action | Résultat attendu |
|---|---|---|
| G1 | Réglages → Rappels → activer, Enregistrer | Demande d'autorisation iOS |
| G2 | « Tester une notification » | Notification « Les notifications fonctionnent. » |
| G3 | Créer une mission qui commence demain, après 18 h ouvrir l'app | Notification « Mission demain » (une seule fois) |
| G4 | Mission qui commence dans 45 min, ouvrir l'app | Notification « Mission dans 45 min » |

## H. Sauvegarde et restauration

| # | Action | Résultat attendu |
|---|---|---|
| H1 | Plus → Sauvegarde → mot de passe → Créer → Partager → Enregistrer dans Fichiers | Fichier `interim-sauvegarde-AAAA-MM-JJ.interim` |
| H2 | Ouvrir ce fichier avec un éditeur de texte | Contenu illisible (binaire), aucun nom en clair |
| H3 | Restaurer avec un mauvais mot de passe | « Mot de passe incorrect ou fichier illisible. » |
| H4 | Réglages → Zone de danger → Effacer (saisir EFFACER) | Retour à « Bienvenue » |
| H5 | « Restaurer une sauvegarde » → fichier + mot de passe | Résumé (agences, lieux, missions, pointages) puis données revenues |
| H6 | Réglages → Mot de passe → changer ; verrouiller | L'ancien est refusé, le nouveau fonctionne |

## I. Hors ligne, mise à jour, confidentialité

| # | Action | Résultat attendu |
|---|---|---|
| I1 | Mode avion, fermer l'app de force, la relancer | L'app démarre, se déverrouille, tout fonctionne (sauf l'ouverture de Plans) |
| I2 | Déployer une nouvelle version, rouvrir l'app (écran verrouillé) | Rechargement automatique en quelques secondes ; Plus → Sécurité affiche la nouvelle version ; données intactes |
| I2b | Déployer une version pendant que l'app est déverrouillée, puis revenir au premier plan | Bandeau « Mise à jour installée » ; « Redémarrer » (ou le prochain verrouillage) applique la version |
| I3 | (Mac) Safari → Développement → iPhone → Intérim → Stockage → IndexedDB | Un seul enregistrement `{format, bytes}`, rien de lisible ; Stockage local vide |
| I4 | (Mac) Inspecteur → Réseau, utiliser l'app | Aucune requête hors de l'adresse de l'app |
| I5 | Réglages → Localisation désactivée ; fiche d'un lieu | Pas de bouton de localisation, aucune demande d'autorisation |
| I6 | Activer la localisation ; « Utiliser ma position actuelle » | Demande iOS uniquement à ce moment ; coordonnées remplies |
