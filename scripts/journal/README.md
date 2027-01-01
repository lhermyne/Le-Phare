# Publication du Phare

Seul un changement de `redaction/envoi.json` sur main déclenche une édition. La collecte renouvelle ses propres fichiers indépendamment.

- `flux.mjs` lit les bornes parisiennes et indexe les numéros et alias de l’instantané.
- `edition.mjs` valide les renvois, retrouve les posts et fusionne les articles par URL. Le nombre de sources d’une fiche est le maximum des reprises, indépendant du nombre de liens.
- `publier.mjs` écrit le journal de 20 h dans `site/brief.json` et réinitialise `site/update.json`. À 8 h, seul le complément change. Le compteur partagé avec le site inclut la veille. Les dépassements sont signalés dans le résumé GitHub Actions.
- `illustrer.mjs` conserve les références de la une dans le fichier une.json, sans photo dans Git.
- `verifier-site.mjs` compare le fichier public avec celui qui a été déployé.

Tests hors ligne : `node --test scripts/journal/*.test.mjs`. Les données fictives restent dans un répertoire temporaire. Les vérifications de forme ne remplacent pas le recoupement des faits.

### Photos des flux publics

Quand la page ne fournit aucun visuel utilisable, `recherche-photos.mjs` consulte les flux RSS des médias reconnus, une fois par média et par exécution. La notice doit renvoyer au même article et le serveur de la photo doit figurer dans la liste du média. Si le lien a quitté le flux ou si la photo est illisible, la recherche continue avec les autres méthodes. Les flux sont lus en mémoire, sans ajout au dépôt.

### Durée de vie des illustrations

Le catalogue publié associe chaque article à une URL HTTPS utilisable pour le site et le partage.
Le navigateur applique la trame en mémoire. Quand les médias cités refusent la lecture des pixels
nécessaire à la carte, le déploiement peut préparer un tirage WebP de secours dans site/photos/.
Ce dossier est ignoré par Git et reconstruit à chaque publication. Le catalogue précédent peut
dépanner pour une adresse encore citée. Après 24 h sans nouvelle édition, un contrôle deux fois
par jour retire les secours à la prochaine exécution réussie. L’artefact Pages est conservé un jour.
