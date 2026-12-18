# Installation sur iPhone, étape par étape

Prérequis : iPhone sous **iOS 17 ou plus récent**, application déployée sur une adresse
**HTTPS** (GitHub Pages ou Cloudflare Pages, voir le README).

## 1. Installer l'application

1. Ouvrez **Safari** (pas Chrome ni Firefox : sur iPhone, l'installation avec notifications
   passe par Safari).
2. Saisissez l'adresse de l'app, par exemple `https://<utilisateur>.github.io/<dépôt>/`.
3. Attendez l'écran « Bienvenue » (le module de chiffrement se charge une fois).
4. Touchez le bouton **Partager** (carré avec une flèche vers le haut).
5. Faites défiler et touchez **Sur l'écran d'accueil**.
   - Sur les versions récentes d'iOS, vérifiez que l'option **Ouvrir comme app web** est activée
     si elle est proposée.
6. Laissez le nom « Intérim » et touchez **Ajouter**.
7. Fermez Safari. Lancez l'app depuis sa **nouvelle icône** sur l'écran d'accueil : elle s'ouvre
   en plein écran, sans barre d'adresse.

> Les données sont liées à l'app installée : celles saisies dans un onglet Safari ne sont pas
> les mêmes que celles de l'icône. Utilisez toujours l'icône.

## 2. Premier lancement

1. Choisissez un mot de passe d'au moins 10 caractères (une phrase est idéale), puis confirmez.
2. Touchez **Créer mon espace chiffré**. Un indicateur s'affiche pendant la dérivation de la clé.
3. Facultatif : iOS peut proposer d'enregistrer le mot de passe dans le trousseau iCloud. Si vous
   acceptez, le déverrouillage pourra se faire par Face ID (remplissage automatique). C'est un
   choix de confort : le mot de passe est alors protégé par votre compte Apple.

**Aucune récupération n'est possible si le mot de passe est perdu.** Faites une sauvegarde
chiffrée dès que vous avez saisi vos premières données (Plus → Sauvegarde).

## 3. Autoriser les notifications (facultatif)

1. Dans l'app : **Plus → Réglages → Rappels**, cochez **Activer les notifications de rappel**,
   puis **Enregistrer les réglages**.
2. iOS demande l'autorisation : touchez **Autoriser**.
3. Touchez **Tester une notification** pour vérifier.
4. Si vous avez refusé par erreur : Réglages iOS → Notifications → Intérim → Autoriser.

Rappel : ces notifications ne s'affichent que lorsque l'app est ouverte. Pour des rappels
fiables, utilisez **Exporter → Rappels dans Calendrier (.ics)** (étape 5).

## 4. Préparer Obsidian

1. Installez **Obsidian** depuis l'App Store.
2. Créez (ou ouvrez) un coffre **stocké dans iCloud** (option « Store in iCloud » à la création).
3. Notez le **nom exact du coffre** (respectez majuscules et espaces).
4. Dans l'app Intérim : **Plus → Réglages → Obsidian → Nom du coffre**, puis Enregistrer.
5. Facultatif, plugin Advanced URI (pour remplacer la note du mois au lieu d'en créer une copie) :
   1. Dans Obsidian : Réglages → Plugins communautaires → activer → Parcourir → « Advanced URI »
      → Installer → Activer.
   2. **Vérifiez la syntaxe** d'écriture dans la documentation du plugin (page « Writing ») et
      comparez-la au modèle pré-rempli dans Intérim (Réglages → Obsidian → Modèles de liens).
      Corrigez le modèle si besoin.
   3. Cochez **Utiliser le plugin Advanced URI**, puis Enregistrer.

## 4 bis. Importer vos missions depuis le Calendrier iOS (facultatif)

Suivez [RACCOURCI-CALENDRIER.md](RACCOURCI-CALENDRIER.md) : un raccourci iOS copie vos
événements « Intérim », puis dans l'app **+ → Importer depuis Calendrier → Coller**.

## 4 ter. Partager l'espace avec un second iPhone (facultatif)

Voir [PARTAGE.md](PARTAGE.md) : Profil → Partager mon espace → mot de passe de partage →
invitation par AirDrop ; l'autre iPhone choisit « rejoindre un espace partagé » au premier
lancement.

## 5. Importer les rappels dans Calendrier (recommandé)

1. Dans l'app Calendrier d'iOS, créez un calendrier « Intérim » (Calendriers → Ajouter un calendrier).
2. Dans Intérim : **Exporter → Exporter les missions à venir**.
3. Dans la feuille de partage, choisissez **Calendrier** (ou ouvrez le fichier depuis Fichiers),
   puis **Tout ajouter** dans le calendrier « Intérim ».
4. Refaites l'export quand vos missions changent (supprimez d'abord les anciens événements de
   ce calendrier pour éviter les doublons).

## 6. Mises à jour

Automatiques : ouvrez simplement l'app. Si une nouvelle version est en ligne, elle se télécharge
puis l'app se recharge d'elle-même sur l'écran de verrouillage (quelques secondes). Si vous étiez
en train de l'utiliser, un bandeau « Mise à jour installée » apparaît : la nouvelle version
s'applique au prochain verrouillage, ou tout de suite avec « Redémarrer ». Vos données sont
conservées. Version installée : Plus → Sécurité et confidentialité (en bas).

## 7. Désinstaller

Appui long sur l'icône → **Supprimer l'app**. **Toutes les données de l'app sont effacées.**
Faites une sauvegarde chiffrée avant.

## Dépannage

| Problème | Solution |
|---|---|
| « Démarrage impossible » | iOS trop ancien ou WebAssembly désactivé (Réglages → Safari → Avancé → fonctionnalités). |
| Pas de notifications | L'app doit être lancée depuis l'icône (pas Safari) et autorisée dans Réglages iOS → Notifications. |
| « Obsidian ne s'est pas ouvert ? » | Vérifiez qu'Obsidian est installé et le nom du coffre exact ; sinon utilisez **Partager le fichier .md**. |
| L'app se verrouille en revenant d'Obsidian | Normal : verrouillage dès le passage en arrière-plan. |
| La note du mois est en double dans Obsidian | Sans Advanced URI, `obsidian://new` ne peut pas remplacer une note existante. Supprimez l'ancienne ou activez Advanced URI. |
