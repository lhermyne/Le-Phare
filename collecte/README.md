# Collecter la liste X

Accumule les tweets d'une liste X (fenêtre glissante) et prépare `a-lire.txt`, le seul fichier
qu'une IA doit lire pour rédiger l'édition. Tous les fichiers sont écrasés à chaque lancement :
aucun n'est daté ni archivé.

- **Prérequis** : Node.js ≥ 18, et rien d'autre (pas de `npm install`, de compte, de cookie, de clé d'API ni de navigateur).
- **Portable** : copiez le dossier (script + `lib/`) sur n'importe quel PC ou serveur.

## Utilisation depuis le dossier collecte

```bash
node fetch-list-tweets.mjs --list https://x.com/i/lists/1896274078501126399
```

| Option       | Défaut                   | Rôle                               |
|--------------|--------------------------|------------------------------------|
| `--list`     | `1896274078501126399`    | Identifiant ou URL de la liste     |
| `--hours`    | `26`                     | Fenêtre conservée : 24 h d'édition et 2 h de marge pour un relevé tardif |
| `--data-dir` | `data/` à la racine du dépôt | Dossier des fichiers produits      |

## Fichiers produits

| Fichier               | Contenu                                                                                     |
|-----------------------|---------------------------------------------------------------------------------------------|
| `a-lire.txt`          | **Pour l'IA** : une ligne par information, pour l'édition en cours                          |
| `tweets.json`         | Pour les programmes : tous les tweets de la fenêtre, numérotés, et leurs articles (`links`) |
| `tweets-compact.json` | Ancien format, gardé tant que la publication s'en sert : blocs `new` et `context`, avec `author_name`, `published_at` (Paris), `text`    |
| `gaps.json`           | Bilan de chaque lancement, trous possibles, synthèse sur 24 h et conseil sur la fréquence   |

### `a-lire.txt`

Contenu de l'édition en cours : de 20 h à 8 h pour celle du matin (12 h), de 20 h à 20 h pour celle
du soir (24 h). Une édition reste en place 2 h après son bouclage, puis la suivante la remplace.

```
12+ x4 Texte de l'information // Résumé de l'article lié
57 @compte : Propos d'une personne [cite @autre : texte cité]
```

- **Numéro** : le plus petit libre. Il ne change pas tant que le tweet est conservé et redevient
  libre à sa purge, après 26 h.
- **`+`** : un article est lié. **`xN`** : N comptes ont publié la même information.
- **Regroupement** : les textes presque identiques des médias sont réunis, sauf si leurs chiffres
  diffèrent (nouveau bilan). Les avis ne sont réunis que s'ils sont identiques.
- **Écartés** : textes de moins de 40 caractères sans article, appels aux dons, rediffusions.
- **Longueur** : 500 caractères par texte, 300 par résumé d'article.
- **Matin** : les sujets de la veille en ligne sont rappelés en tête avec leur `id`.

Pour retrouver les sources d'un numéro, `resolveNumber(store, edition, number)` dans
`lib/reading.mjs` renvoie les posts regroupés et leurs articles. Un article dont le média refuse la
lecture automatique garde son adresse, avec un titre vide. Seules les métadonnées des pages sont
enregistrées, jamais le texte des articles.

### Pourquoi lancer le script régulièrement

Sans connexion, X ne fournit que **les ~100 derniers tweets de la liste** (endpoint public
d'intégration `syndication.twitter.com`), soit 25 à 50 min d'activité en journée. Le script doit
donc tourner régulièrement, **toutes les 15 min** par défaut : chaque lancement ajoute les nouveaux
tweets à `tweets.json` et supprime ceux de plus de 26 h.

**Trou possible** : si tous les tweets récupérés sont plus récents que le dernier tweet déjà
connu, des tweets ont pu être publiés entre les deux sans être vus. Le trou est noté dans
`gaps.json` (durée, heures de début et de fin) et dans `tweets.json` (`possible_gaps`).
Si `gaps.json` signale des trous, rapprochez les lancements.

`coverage_complete: true` signifie que la fenêtre est entièrement couverte, sans trou.

## Exemple de `tweets-compact.json`

```json
{
  "list_name": "Info Patrie France",
  "timezone": "Europe/Paris",
  "generated_at": "2026-11-05 23:39",
  "period": "du 2026-11-04 23:39 au 2026-11-05 23:39",
  "new_period": "du 2026-11-05 20:00 au 2026-11-05 23:39",
  "context_period": "du 2026-11-04 23:39 au 2026-11-05 20:00",
  "coverage_complete": false,
  "new_count": 94,
  "context_count": 223,
  "duplicates_merged": 4,
  "empty_removed": 0,
  "new": [
    {
      "author_name": "Le Parisien | politique",
      "published_at": "2026-11-05 21:40",
      "text": "Budget de l’État 2027 : … ➡️ https://l.leparisien.fr/xxxx",
      "also_by": ["Le Parisien"]
    }
  ],
  "context": []
}
```

- **`new`** : tweets à résumer, depuis le dernier horaire de résumé (8 h ou 20 h, heure de Paris).
  Pendant les 2 h qui suivent un horaire, `new` couvre encore la période qui vient de se finir :
  un résumé lancé à 20 h 05 voit donc bien 8 h → 20 h 05.
- **`context`** : le reste des 24 h, déjà couvert par le résumé précédent, pour signaler les suites.
- **Doublons** : dans chaque bloc, les tweets au contenu identique (liens exclus) sont fusionnés
  sur le plus ancien ; `also_by` liste les autres comptes. Les textes de moins de 30 caractères
  ne sont pas fusionnés.
- **Tweets vides** (ni texte ni citation) : retirés.

Les retweets commencent par `[Retweet de @auteur]` ; les citations ajoutent `[Cite @auteur] texte cité`
(tronqué par X à ~280 caractères).

## Lancement automatique

Les fichiers publiés sont lisibles à l'adresse :

```
https://raw.githubusercontent.com/lhermyne/Le-Phare/main/data/a-lire.txt
```

### Lanceur local (principal)

`watch-and-push.mjs` lance un cycle toutes les 15 min tant que le terminal reste ouvert, une minute
après chaque quart d'heure, donc à 8 h 01 et 20 h 01 :

```bash
node watch-and-push.mjs
```

| Option        | Défaut                         | Rôle                             |
|---------------|--------------------------------|----------------------------------|
| `--interval`  | `15`                           | Minutes entre deux cycles (diviseur de 60) |
| `--once`      | désactivé                      | Un seul cycle, puis arrêt        |
| `--remote`    | `Le-Phare` sur GitHub    | Dépôt à alimenter                |
| `--clone-dir` | `~/.l-hermyne-actu`            | Clone réservé au lanceur         |

Chaque cycle aligne le clone sur la version en ligne, fusionne les tweets sans doublon, puis fait
`commit` et `push`. Si le push est refusé, il recommence depuis la version en ligne (3 essais).
Le clone est réinitialisé à chaque cycle : n'y modifiez rien à la main.

Un cycle qui échoue est retenté 4 min plus tard. Chaque résultat est noté dans
`~/.l-hermyne-actu.log`, hors du dépôt : la cause d'un trou y est lisible.

Le lanceur utilise les programmes de son propre dossier, pas ceux du clone : après une modification
du crawler, mettez ce dossier à jour puis relancez `lancer.cmd`.

Le push utilise les identifiants Git de la machine : ils doivent être ceux du compte `lhermyne`.

### GitHub Actions (secours)

Le workflow `.github/workflows/scrape.yml` prend le relais quand le PC est éteint. Son cron demande
un lancement toutes les 30 min, mais GitHub ne l'a exécuté que toutes les 6 à 8 h (mesuré en
novembre 2026) : seul, il laisse de grands trous.

## Limites

- L'endpoint n'est pas documenté : si X le modifie, le script s'arrête avec un message explicite.
