# Importer ses missions depuis le Calendrier iOS

## Pourquoi un raccourci ?

Une application web (PWA) **ne peut pas lire le Calendrier d'iOS** : Apple ne fournit aucune
interface pour cela aux sites web, et le principe « aucun serveur » exclut toute synchronisation
en ligne. Le pont le plus direct, et 100 % local, est un **raccourci iOS** (app Raccourcis,
fournie par Apple) qui copie vos événements dans le presse-papiers. Intérim les lit ensuite
après un toucher sur « Coller », et crée les missions.

Avec l'automatisation (étape 3), le raccourci tourne seul chaque jour : il ne vous reste qu'à
toucher **+ → Importer depuis Calendrier → Coller** dans Intérim.

> Les libellés des actions ci-dessous sont ceux de l'app Raccourcis en français ; ils peuvent
> varier légèrement selon la version d'iOS (à vérifier lors de la création).

## 1. Dans Calendrier

1. Créez un calendrier dédié : **Calendrier → Calendriers → Ajouter un calendrier → « Intérim »**.
2. Ajoutez vos missions dans ce calendrier, une par jour travaillé (ou un seul événement
   « du lundi 8 h au vendredi 16 h » : Intérim le découpe en journées, week-end exclu).
3. Titre conseillé : **`Poste @ Lieu (Agence)`**, par exemple `Cariste @ Entrepôt Nord (Adecco)`.
   Reconnus aussi : `Poste - Lieu - Agence`, un nom d'agence ou de lieu déjà connu d'Intérim
   écrit n'importe où, ou une ligne `Agence : X` dans les notes. Le champ **Lieu** de
   l'événement sert d'adresse.

## 2. Créer le raccourci « Envoyer à Intérim »

Dans l'app **Raccourcis** → **+** (nouveau raccourci) :

1. **Rechercher des événements de calendrier**
   - Filtre : *Calendrier* **est** *Intérim*
   - Filtre : *Date de début* **est dans les prochains** *60 jours* (ou une autre période)
2. **Répéter avec chaque élément**
   - à l'intérieur, action **Texte**, avec ce contenu (en insérant les variables de
     l'*Élément de répétition*) :
     `Titre | Date de début | Date de fin | Lieu`
   - pour *Date de début* et *Date de fin* : touchez la variable → **Format de date : ISO 8601**,
     avec l'heure.
3. Après *Fin de la répétition* : **Combiner le texte** → *Résultats de la répétition*, séparateur
   **Nouvelles lignes**.
4. **Copier dans le presse-papiers**.
5. Nommez le raccourci **Envoyer à Intérim**.

Exemple de texte produit (une ligne par événement) :

```text
Cariste @ Entrepôt Nord (Adecco) | 2026-12-08T08:00:00+01:00 | 2026-12-08T16:00:00+01:00 | ZI Nord, Lyon
```

Intérim accepte aussi les dates `2026-12-08 08:00`, `08/12/2026 08:00` et
`8 déc. 2026 à 08:00`, ainsi que les fichiers **.ics** (invitations reçues par e-mail).

## 3. Automatiser (facultatif)

Raccourcis → **Automatisation** → **+** → **Heure de la journée** (par exemple 7 h, tous les
jours) → **Exécuter immédiatement** → choisir **Envoyer à Intérim**.

## 4. Importer dans Intérim

1. Ouvrez Intérim → bouton **+** → **Importer depuis Calendrier**.
2. Touchez **Coller depuis le presse-papiers** (iOS demande l'autorisation de coller : *Autoriser*).
3. Vérifiez chaque mission proposée : poste, agence, lieu. Les agences et lieux inconnus sont
   créés. Les jours déjà présents au planning sont signalés « Déjà au planning » et décochés.
4. Touchez **Ajouter au planning**.

Les jours identiques et successifs (même poste, lieu, agence et horaires) forment une seule
mission dont les jours travaillés reproduisent exactement le calendrier. Ensuite, le
**pointage automatique** compte chaque journée dès qu'elle est terminée.

## Confidentialité

Le texte transite par le presse-papiers de l'iPhone, sans réseau. Les missions importées sont
chiffrées comme le reste. Pensez que tout ce qui est copié reste dans le presse-papiers
jusqu'à la copie suivante.
