# Partager son espace avec un autre iPhone

Deux personnes, deux iPhone, un même espace Intérim que chacun peut consulter et modifier.
**Sans serveur** : les données ne quittent vos iPhone que dans un fichier chiffré que vous vous
échangez (AirDrop, Messages ou un dossier iCloud Drive partagé).

## Ce qu'il faut savoir

- **Pas de temps réel.** Les modifications de l'un arrivent chez l'autre quand vous échangez
  le fichier (« Envoyer mes modifications » → « Recevoir des modifications »).
- **Fusion intelligente.** L'app réunit les ajouts des deux côtés. Si le même élément a été
  modifié des deux côtés, la modification la plus récente l'emporte. Une suppression est
  propagée, sauf si l'élément a été modifié ailleurs après la suppression. Une agence ou un
  lieu encore utilisé par une mission n'est jamais supprimé. Deux agences (ou lieux) créées
  sous le même nom de chaque côté sont réunies.
- **Chacun garde** son mot de passe de déverrouillage, ses réglages et son profil.
- **Mot de passe de partage** : le même sur les deux iPhone, différent du mot de passe de
  déverrouillage, transmis **de vive voix** (jamais dans le même message que le fichier). Il est
  conservé chiffré sur chaque iPhone et n'est jamais inclus dans un fichier.

## 1. Sur votre iPhone (propriétaire de l'espace)

1. **Profil → Partager mon espace**.
2. Définissez le **mot de passe de partage** (au moins 10 caractères).
3. Touchez **Créer l'invitation** → **Envoyer** → AirDrop ou Messages vers l'autre iPhone.
4. Donnez le mot de passe de partage de vive voix.

## 2. Sur l'iPhone invité

1. Ouvrir l'adresse de l'app dans **Safari** → Partager → **Sur l'écran d'accueil**.
2. Enregistrer le fichier `interim-invitation.interim` reçu dans **Fichiers**.
3. Ouvrir l'app depuis son icône → **Restaurer une sauvegarde ou rejoindre un espace partagé**.
4. Choisir le fichier, saisir le **mot de passe de partage**, toucher **Restaurer** → **Rejoindre**.
5. Par défaut, ce mot de passe sert aussi à déverrouiller l'app. Pour un mot de passe de
   déverrouillage personnel, décochez la case et choisissez-en un.

## 3. Se synchroniser (à chaque fois que nécessaire)

Sur l'iPhone qui a des nouveautés : **Profil → Partager mon espace → Envoyer mes modifications**
→ AirDrop ou Messages.
Sur l'autre : **Profil → Partager mon espace → Recevoir des modifications** → choisir le
fichier → l'app indique ce qui va changer (ajouts, modifications, suppressions) → **Fusionner**.

Pour être à jour des deux côtés, faites l'aller-retour : A envoie à B, puis B renvoie à A.

### Astuce : un dossier iCloud partagé au lieu d'AirDrop

1. Dans **Fichiers → iCloud Drive**, créez un dossier « Intérim partagé ».
2. Appui long → **Partager** → **Collaborer** → invitez l'autre compte iCloud.
3. Chacun enregistre ses fichiers « Envoyer mes modifications » dans ce dossier, et
   choisit le fichier de l'autre lors de « Recevoir des modifications ».

## Sécurité

- Les fichiers sont chiffrés comme les sauvegardes (Argon2id + AES-256-GCM, module Rust).
  Sans le mot de passe de partage, ils sont illisibles.
- Toute personne qui a le fichier ET le mot de passe de partage a accès à tout l'espace :
  partagez-le uniquement avec quelqu'un de confiance.
- Pour arrêter le partage : changez le mot de passe de partage (les anciens fichiers ne
  pourront plus être fusionnés) ; l'autre iPhone garde sa copie jusqu'à ce qu'elle l'efface.

## Et le temps réel ?

Une synchronisation automatique et instantanée exige un serveur relais, même si celui-ci ne
voit que des données chiffrées. Cette option a été écartée pour respecter la règle de départ
« aucune donnée envoyée à un serveur ». Elle reste envisageable plus tard (relais chiffré de
bout en bout, par exemple sur Cloudflare), si vous acceptez ce compromis.
