# Mise en ligne gratuite des Jeux Orange Mali (Firebase, offre Spark)

**Adresse publique : https://dfacom.web.app** (site Firebase Hosting « dfacom » du projet jeux-orange-mali)

- Les pages, images et jeux sont servis par **Firebase Hosting** ; les inscriptions / parties sont dans
  **Firestore** et la connexion admin dans **Firebase Auth** (offre gratuite Spark, aucune carte bancaire).
- `firebase.json` publie deux sites : **dfacom** (le site, dossier `dist/`) et **jeux-orange-mali** (ancienne adresse
  jeux-orange-mali.web.app, dossier `outils/redirection/`) qui redirige tout vers dfacom.web.app.
- Les adresses Cloudflare en `.pages.dev` (dfacom, orangemali) ne sont **pas joignables en données mobiles** sur
  certains réseaux au Mali : elles ne servent plus qu'à rediriger vers dfacom.web.app.
- Pour un nom de domaine à vous (ex. jeux-dfacom.com) : le brancher dans Firebase Hosting (console > Hosting >
  Ajouter un domaine personnalisé), changer `PUBLIC_URL` dans `build.js`, l'ajouter aux « Domaines autorisés » de
  Firebase Authentication et aux sites autorisés de la clé API (console Google Cloud > Identifiants).

**Publier une modification :** `firebase deploy --only hosting,firestore:rules` (le site est reconstruit automatiquement).

**Configuration Firebase :** elle est dans `firebase.config.json`, qui n'est **pas** envoyé sur GitHub.
Sur un nouvel ordinateur : copiez `firebase.config.exemple.json` en `firebase.config.json` et remplissez-le
(console Firebase > Paramètres du projet > Vos applications > Configuration). Dans le site publié, elle est codée.

La sécurité anti-fraude est assurée par les **règles Firestore** (`firestore.rules`) :
- une seule partie par numéro et par jeu (l'identifiant de la partie est `numéro_jeu`) ;
- heures de début et de fin données par Firebase, pas par le téléphone (le chrono ne peut pas être truqué) ;
- victoire refusée si elle arrive après la fin du chrono, ou si elle est trop rapide / avec trop peu de coups ;
- une partie terminée ne peut plus être modifiée ni supprimée ;
- la liste des joueurs et des parties n'est lisible que par les comptes administrateurs.

## Étape 1 – Créer le projet Firebase
1. Sur **console.firebase.google.com** : **Créer un projet**, nom par exemple `jeux-orange-mali`
   (Google Analytics : inutile, vous pouvez le désactiver). Le projet reste sur l'offre **Spark** (gratuite).
2. **Firestore Database → Créer une base de données** → mode **production** → emplacement **eur3 (Europe)**.
3. **Authentication → Commencer → Adresse e-mail/Mot de passe → Activer**.
4. **Paramètres du projet (roue dentée) → Vos applications → icône `</>` (Web)** → nom `jeux` → **Enregistrer**.
   Copiez l'objet `firebaseConfig` affiché et collez ses valeurs dans `public/js/firebase-config.js`.
5. Dans `.firebaserc`, remplacez `demo-jeux-orange` par l'**ID du projet** (visible dans les paramètres du projet).

## Étape 2 – Publier
Dans le dossier « Jeux Orange », une seule fois :
```
firebase login
npm install
```
(`npm install` installe l'outil qui compresse le code et donne des noms illisibles aux fichiers publiés.)
Puis à chaque mise en ligne :
```
firebase deploy --only hosting,firestore:rules
```
(`node build.js` est lancé automatiquement avant l'envoi.) L'adresse du site s'affiche à la fin,
par exemple `https://jeux-orange-mali.web.app`.

## Étape 3 – Créer le compte administrateur
1. **Authentication → Utilisateurs → Ajouter un utilisateur** : e-mail et mot de passe de l'administrateur.
2. Copiez son **UID** (colonne « UID utilisateur »).
3. **Firestore Database → Démarrer une collection** : identifiant de la collection `admins`,
   identifiant du document = **l'UID copié**, un champ `email` (chaîne) avec son adresse → **Enregistrer**.
4. Ouvrez `https://<votre-adresse>/admin` et connectez-vous.

Pour ajouter un autre administrateur : refaites ces 3 étapes avec son compte.
Un compte qui n'est pas dans `admins` ne voit rien, même connecté.

## Étape 4 – Vérifier avant la publication sur Facebook
- Ouvrez `https://<votre-adresse>/memoire`, `/puzzle` et `/roue`, faites une partie test.
- Collez chaque lien dans le **Facebook Sharing Debugger** (developers.facebook.com/tools/debug)
  et cliquez « Scrape Again » : le titre, le texte et l'image doivent s'afficher.
- Videz les parties de test : **Firestore Database** → collection `plays` → **⋮ → Supprimer la collection**,
  puis de même pour `players`. Ne supprimez **pas** `admins`.

## Liens à publier sur Facebook (un par un)
| Jeu | Lien |
|---|---|
| Memory Cards | `https://dfacom.web.app/memoire` |
| Puzzle Image | `https://dfacom.web.app/puzzle` |
| Roue des cadeaux | `https://dfacom.web.app/roue` |

Lots et chances de la roue : `public/js/regles.js` (section `roue`). À fixer **avant** la publication du lien : les lots déjà obtenus sont recalculés à partir de cette liste.
Tirage au sort : page `/admin`, onglet « Tirage au sort ».

## Classement et export des joueurs (réservé aux administrateurs)
Les joueurs ne voient que leur propre score. Le classement complet (nom, numéro, adresse, points, chrono,
date et heure) est sur `https://<votre-adresse>/admin`, triable par points, chrono ou date et heure.
Le bouton **Exporter (Excel / CSV)** télécharge la liste complète des deux jeux.

## Limites de l'offre gratuite (Spark)
Par jour : 360 Mo de transfert Hosting (environ 1 500 à 2 500 visiteurs), 50 000 lectures et 20 000 écritures Firestore.
Une participation coûte environ 4 écritures et 5 lectures : cela laisse de la marge pour plusieurs milliers
de joueurs par jour. Chaque ouverture de la page admin lit toutes les parties : évitez de l'actualiser en boucle.
Si une limite est atteinte, le service s'arrête jusqu'au lendemain (aucun frais n'est facturé).

## Modifier les jeux plus tard
- Images : remplacez les fichiers des dossiers `jeu de memoire card` et `jeu Puzzle`.
- Durées, nombre de paires ou de pièces : `public/js/regles.js` **et** `firestore.rules` (les deux ensemble).
- Image d'aperçu Facebook personnalisée : déposez `partage-memoire.jpg` ou `partage-puzzle.jpg` (1200×630 px)
  à la racine du dossier.

Puis `firebase deploy --only hosting,firestore:rules`, et enregistrez sur GitHub :
```
git add -A
git commit -m "Mise à jour"
git push
```

## Tester sur son ordinateur (sans rien envoyer en ligne)
Double-cliquez **Lancer les jeux.bat** (ou `npm run local`) : le site s'ouvre sur `http://localhost:5000`
avec une base de test locale (émulateur Firebase). Les données de test sont gardées dans `emulator-data/`.
Pour tester `/admin` en local : `http://localhost:4000` → **Authentication** (ajouter un utilisateur),
puis **Firestore** (collection `admins`, document = son UID).
