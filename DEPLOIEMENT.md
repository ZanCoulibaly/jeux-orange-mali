# Mise en ligne des Jeux Orange Mali sur Render

## Ce qu'il faut
- Un compte **GitHub** (ou GitLab), pour y déposer le code
- Un compte **Render** (render.com) avec une carte bancaire : le disque qui garde les inscrits et les classements
  n'existe que sur les offres payantes (offre « Starter », environ 7 $/mois + 0,25 $/mois pour le disque de 1 Go)

## Étape 1 – Déposer le code sur GitHub
1. Sur github.com, créez un dépôt **privé**, par exemple `jeux-orange-mali` (sans README).
2. Dans le dossier « Jeux Orange », lancez :
   ```
   git remote add origin https://github.com/<votre-compte>/jeux-orange-mali.git
   git push -u origin main
   ```
   (le dépôt Git local est déjà créé, avec un premier commit)

## Étape 2 – Créer le service sur Render
1. Sur dashboard.render.com : **New → Blueprint**.
2. Connectez GitHub et choisissez le dépôt `jeux-orange-mali`.
3. Render lit le fichier `render.yaml` et propose le service `jeux-orange-mali` avec son disque : cliquez **Apply**.
4. Attendez la fin du déploiement (1 à 2 minutes). L'adresse du site s'affiche en haut,
   par exemple `https://jeux-orange-mali.onrender.com`.

## Étape 3 – Vérifier
- Ouvrez `https://<votre-adresse>/jeu-memoire` et `https://<votre-adresse>/jeu-puzzle`, faites une partie test.
- Collez chaque lien dans le **Facebook Sharing Debugger** (developers.facebook.com/tools/debug)
  et cliquez « Scrape Again » : le titre, le texte et l'image doivent s'afficher.

## Étape 4 – Remettre le classement à zéro avant la publication
Les parties de test restent dans le classement. Pour vider : Render → service → **Shell**, puis :
```
rm /var/data/db.json
```
puis **Manual Deploy → Restart service**.

## Liens à publier sur Facebook (un par un)
| Jeu | Lien |
|---|---|
| Memory Cards | `https://<votre-adresse>/jeu-memoire` |
| Puzzle Image | `https://<votre-adresse>/jeu-puzzle` |

## Classement et export des joueurs (réservé aux administrateurs)
Les joueurs ne voient pas le classement : ils voient seulement leur propre score.
Le classement complet (nom, numéro, adresse, points, temps) est sur la page admin :
```
https://<votre-adresse>/admin
```
Elle demande la clé générée par Render : service → **Environment** → `ADMIN_KEY` (cliquez sur l'œil pour la voir).
Le bouton **Exporter (Excel / CSV)** de cette page télécharge la liste complète des deux jeux.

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
Render redéploie tout seul. Les inscrits et classements sont conservés (ils sont sur le disque).
