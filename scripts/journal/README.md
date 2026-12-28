# Publication du Phare

Seul un changement de `redaction/envoi.json` sur main déclenche une édition. La collecte renouvelle ses propres fichiers indépendamment.

- `flux.mjs` lit les bornes parisiennes et indexe les numéros et alias de l’instantané.
- `edition.mjs` valide les renvois, retrouve les posts et fusionne les articles par URL. Le nombre de sources d’une fiche est le maximum des reprises, indépendant du nombre de liens.
- `publier.mjs` écrit le journal de 20 h dans `site/brief.json` et réinitialise `site/update.json`. À 8 h, seul le complément change. Le compteur partagé avec le site inclut la veille. Les dépassements sont signalés dans le résumé GitHub Actions.
- `illustrer.mjs` choisit la photo de la une. Une relance manuelle d’une édition déjà composée réutilise aussi sa photo et ses fichiers, sans lire les sources qui ont tourné.
- `verifier-site.mjs` compare le fichier public avec celui qui a été déployé.

Tests hors ligne : `node --test scripts/journal/*.test.mjs`. Les données fictives restent dans un répertoire temporaire. Les vérifications de forme ne remplacent pas le recoupement des faits.
