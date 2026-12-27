# Le Phare
Lire data/tweets-compact.json à la révision du commit main retenu. Écrire uniquement envoi.json. Exemple à adapter :

```json
{"date":"2026-12-25","edition":20,"revision":"SHA_DU_COMMIT","essential":[{"ref":"sujet","text":"Fait principal en une phrase."}],"sections":[{"id":"france","title":"France","topics":[{"id":"sujet","title":"Titre précis","summary":"Synthèse factuelle.","detail":["Développement et éléments de contexte."],"posts":[{"heure":"2026-12-25 15:24","compte":"Nom exact","extrait":"Extrait exact du texte"}],"articles":[{"media":"Média","url":"https://example.org/article","title":"Titre de la source"}]}]}],"updates":[],"brief":[],"changed":[],"watch":[]}
```
Chaque sujet a un id unique en minuscules ASCII et tirets débutant par une lettre, au moins un paragraphe de détail, un post (published_at, author_name, extrait exact contigu de 16 caractères minimum ou texte entier si plus court) et un article consulté avec média, titre et URL HTTPS directe. Chaque essentiel ou brève renvoie à un sujet via ref et text.
À 8 h, updates contient ref de la veille, kind ajout ou correction, text, posts et articles. Si fil présent sans nouveauté vérifiée, rienDeNouveau=true et listes vides.
