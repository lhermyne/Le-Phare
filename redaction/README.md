# Le Phare

Lis uniquement `data/a-lire.txt` pour le fil. Reprends sa date et son édition (8 ou 20). À 8 h, les identifiants de la veille figurent en tête. Écris uniquement `redaction/envoi.json`.

## Rédaction

Une fiche par événement. Privilégie les faits majeurs même isolés et les reprises par des comptes distincts. Une dépêche relayée reste une seule origine. Priorité à la politique française, aux institutions, à la souveraineté, à la sécurité, aux libertés et aux grands faits internationaux. Angle conservateur et souverainiste, ton factuel, sans signature ni avis personnel. Titres explicites. Attribue les déclarations, respecte la présomption d’innocence et précise les incertitudes utiles dans le récit, sans avertissement final systématique.

Repères souples, sans répétition ni remplissage. Résumé autonome de 60 à 80 mots. Détails souhaitable de 30 à 120 mots supplémentaires au total. Complément du matin limité aux nouveautés ou corrections, jusqu’à 120 mots par sujet. Page entière, veille comprise, à 220 mots/min : 8 à 16 min visibles (1 760 à 3 520 mots hors détails), 32 min maximum avec détails. Avant envoi, vérifie le minimum sans compter les détails. Si le texte est trop court, recherche d’abord les sujets importants laissés de côté et les faits utiles absents des résumés. Préserve les faits importants même très courts.

## Rubriques

Classe chaque sujet une seule fois selon son angle principal. Utilise seulement ces `id` : politique, elections, europe (UE et pays européens), international (dont diplomatie et défense), justice, securite (dont immigration), economie (dont industrie et énergie), ruralite (dont agriculture et pêche), environnement, societe, sante, education, culture, sciences (dont numérique). Omettre les rubriques vides. Seul l’identifiant est requis pour nommer une rubrique. Place la une en premier.

## Envoi

```json
{"date":"2026-12-28","edition":20,"essential":[{"ref":"sujet","text":"Fait clé"}],"sections":[{"id":"politique","topics":[{"id":"sujet","title":"Titre concret","summary":"Résumé","detail":[],"posts":[12,57],"articles":[{"media":"Média","title":"Titre","url":"https://example.org/article"}]}]}],"updates":[],"brief":[],"changed":[],"watch":[]}
```

Identifiants uniques en minuscules ASCII, chiffres et tirets, première lettre obligatoire. Renvois par `ref` et `text`. Dix essentiels au plus hors une. À 8 h, seuls les sujets nouveaux vont dans `sections`. Pour une suite, utilise `updates` avec `{"ref":"sujet-de-la-veille","kind":"ajout","text":"Fait nouveau","posts":[31],"articles":[]}` ou le type `correction`. Sans nouveauté vérifiée le matin, ajoute `rienDeNouveau:true` et laisse les listes vides.

Chaque sujet et complément cite au moins un numéro du fil dans `posts`. Le signe + indique un article lié. Pour « à vérifier », ouvre le lien court en priorité ou retrouve l’article chez le média indiqué par le texte du post. Vérifie les articles et recoupe les faits sensibles. Réserve `articles` aux liens directs HTTPS supplémentaires consultés. Si aucun numéro cité ne fournit d’article, ajoute impérativement une source vérifiée.
