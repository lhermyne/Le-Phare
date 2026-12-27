# Programmes de publication — aucun réglage éditorial ici

Ces programmes sont exécutés par GitHub Actions après la mise à jour de redaction/envoi.json.

| Programme | Rôle |
| --- | --- |
| publier.mjs | Contrôle le brouillon puis enregistre les éditions. |
| flux.mjs | Sélectionne les heures et repère les interruptions dans les collectes. |
| edition.mjs | Vérifie les sources et transforme le brouillon en cartes. |
| illustrer.mjs | Trouve la photo de la une, sans IA. |
| verifier-site.mjs | Contrôle que le fichier public correspond au déploiement. |
| *.test.mjs | Tests locaux à lancer avec `node --test scripts/journal/*.test.mjs`. |

À 20 h, publier.mjs écrit site/brief.json et vide site/update.json. À 8 h, il écrit seulement site/update.json en rattachant les suites aux identifiants du soir. Le navigateur assemble les deux. Les tests sont lancés séparément. Les programmes vérifient les extraits et la forme des liens, la rédaction vérifie les faits.

Les consignes à lire sont dans [redaction](../../redaction/).
