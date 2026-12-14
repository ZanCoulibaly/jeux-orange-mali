# Mise en ligne gratuite des Jeux Orange Mali (Render + Neon)

Le site tourne sur **Render** (offre gratuite) et les inscrits / classements sont enregistrés dans une base
**PostgreSQL gratuite chez Neon**. Les données ne sont donc jamais perdues, même quand Render redémarre le site.

## Ce qu'il faut
- Le dépôt GitHub `ZanCoulibaly/jeux-orange-mali` (déjà en place)
- Un compte **Neon** (neon.tech) – gratuit, sans carte bancaire
- Un compte **Render** (render.com) – offre gratuite

## Étape 1 – Créer la base de données (Neon)
1. Sur neon.tech, créez un compte (connexion possible avec GitHub).
2. Créez un projet : nom `jeux-orange-mali`, région **AWS Europe Central (Frankfurt)** (la plus proche de Render Frankfurt).
3. Sur le tableau de bord du projet, cliquez **Connect** et copiez la **chaîne de connexion**. Elle ressemble à :
   ```
   postgresql://utilisateur:motdepasse@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
   Gardez-la secrète : elle donne accès à toutes les données des joueurs.

Les tables sont créées automatiquement par le site au premier démarrage : rien d'autre à faire chez Neon.

## Étape 2 – Créer le site (Render)
1. Sur dashboard.render.com : **New → Blueprint**.
2. Choisissez le dépôt `ZanCoulibaly/jeux-orange-mali`
   (s'il n'apparaît pas : github.com/settings/installations → Render → Configure → donner accès au dépôt).
3. Render lit `render.yaml` (offre **Free**, sans disque) et demande la valeur de **DATABASE_URL** :
   collez la chaîne de connexion Neon de l'étape 1.
4. Cliquez **Apply**. Après 2 à 3 minutes, l'adresse du site s'affiche, par exemple
   `https://jeux-orange-mali.onrender.com`.
5. Dans **Logs**, la ligne `Données : PostgreSQL (...)` confirme que la base Neon est bien utilisée.

## Étape 3 – Vérifier
- Ouvrez `https://<votre-adresse>/jeu-memoire` et `https://<votre-adresse>/jeu-puzzle`, faites une partie test.
- Collez chaque lien dans le **Facebook Sharing Debugger** (developers.facebook.com/tools/debug)
  et cliquez « Scrape Again » : le titre, le texte et l'image doivent s'afficher.

## Étape 4 – Remettre le classement à zéro avant la publication
Chez Neon : projet → **SQL Editor**, puis exécutez :
```sql
DELETE FROM plays;
DELETE FROM players;
```
Puis sur Render : **Manual Deploy → Restart service** (le site recharge la base vide).

## Liens à publier sur Facebook (un par un)
| Jeu | Lien |
|---|---|
| Memory Cards | `https://<votre-adresse>/jeu-memoire` |
| Puzzle Image | `https://<votre-adresse>/jeu-puzzle` |

## Éviter la mise en veille (recommandé)
Sur l'offre gratuite, Render endort le site après environ 15 minutes sans visite : le visiteur suivant attend
30 à 60 secondes. Pour l'éviter pendant la campagne, utilisez un service gratuit de « ping » :
1. Créez un compte sur **cron-job.org** (gratuit).
2. Ajoutez une tâche qui appelle `https://<votre-adresse>/api/config` **toutes les 10 minutes**.

Un seul service allumé en permanence reste dans le quota gratuit mensuel de Render.

## Classement et export des joueurs (réservé aux administrateurs)
Les joueurs ne voient pas le classement : ils voient seulement leur propre score.
Le classement complet (nom, numéro, adresse, points, chrono, date et heure) est sur la page admin :
```
https://<votre-adresse>/admin
```
Elle demande la clé générée par Render : service → **Environment** → `ADMIN_KEY` (cliquez sur l'œil pour la voir).
La liste se trie par points, chrono ou date et heure ; le bouton **Exporter (Excel / CSV)** télécharge la liste
complète des deux jeux.

Ne communiquez la clé et l'adresse /admin qu'aux personnes autorisées : elles donnent accès aux numéros
complets et aux adresses des joueurs.

## Nom de domaine Orange (optionnel)
Render → service → **Settings → Custom Domains** → ajoutez par exemple `jeux.orangemali.com`,
puis créez chez le gestionnaire DNS d'Orange Mali l'enregistrement CNAME indiqué par Render.
Le certificat HTTPS est fourni automatiquement.

## Modifier les jeux plus tard
Changez les fichiers (images, durées dans `server.js`…), puis :
```
git add -A
git commit -m "Mise à jour"
git push
```
Render redéploie tout seul. Les inscrits et classements sont conservés (ils sont chez Neon).

## Tester sur son ordinateur
```
npm install
node server.js
```
Sans `DATABASE_URL`, les données sont enregistrées dans `data/db.json` (supprimez ce fichier pour repartir de zéro).
