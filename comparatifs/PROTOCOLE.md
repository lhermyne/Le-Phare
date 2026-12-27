# Comparer les modèles pour Le Phare

**Statut : protocole uniquement. Aucun nouvel essai autorisé tant que la consommation exacte sur le cycle de cinq heures ne peut pas être vérifiée.**

## Condition préalable : mesurer réellement le quota

L’outil disponible fournit le pourcentage global consommé du compte sur la fenêtre de cinq heures et son heure de réinitialisation. La valeur observée est un pourcentage entier. Il ne fournit pas de consommation exacte attribuée à une exécution ou à un modèle.

La soustraction de deux pourcentages arrondis serait une estimation, influencée aussi par les autres chats, tâches et opérations de pilotage. Une durée d’exécution, un nombre de mots ou un nombre de requêtes ne mesure pas le quota consommé. Un total de crédits par conversation ne doit pas être converti arbitrairement en pourcentage du cycle de cinq heures.

**Le lancement reste bloqué.** Il faudra d’abord disposer d’un relevé suffisamment précis, relié à l’exécution et à la même fenêtre de cinq heures. Il faudra vérifier les unités, la granularité, les délais de remontée et ce que ce relevé inclut. Une interface qui ne donne qu’un compteur global arrondi ne remplit pas cette condition.

Documentation de référence : [utilisation de Codex avec un abonnement ChatGPT](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) et [disponibilité des statistiques détaillées](https://help.openai.com/en/articles/20001478-reviewing-work-and-codex-usage-and-using-personal-analytics-in-chatgpt-desktop). Les possibilités varient selon le compte et l’espace de travail ; aucun menu ni compteur détaillé n’est présumé disponible.

## Ce qui doit rester identique

- Un compact complet figé à un SHA Git et un bouclage précis, identiques pour tous les modèles.
- Les mêmes consignes éditoriales et le même format JSON, avec une empreinte des instructions.
- Le même effort de raisonnement : Moyen. Enregistrer l’identifiant exact du modèle et les autres réglages visibles ; marquer ceux qui ne sont pas exposés.
- Les mêmes outils cloud : GitHub lhermyne et Exa ; trois résultats par recherche et lecture complémentaire limitée initialement à 3 000 caractères par page.
- Les mêmes critères de sélection : événements regroupés, récurrence entre sources distinctes, priorité aux faits majeurs et à la politique française, recoupement indépendant des faits sensibles.
- La longueur de l’essai Astra validée comme référence, une police Georgia identique et la même présentation pour tous.

Pour réduire la densité, le point de départ proposé est **20 à 25 sujets au maximum, y compris la une**, sans minimum ni remplissage. Les sujets secondaires sont écartés ou regroupés quand ils concernent le même événement. Ce réglage reste une proposition du protocole, pas une nouvelle série déjà lancée.

## Première série, après levée du blocage et accord

Un essai par modèle, dans des conversations cloud neuves et séparées, exécutés successivement. Liste des modèles à valider : Luna, Sol et Astra, tous en Moyen. Tirer et conserver l’ordre de passage. Aucun essai supplémentaire ni relance automatique. La première série reste exploratoire ; elle ne démontre pas à elle seule un classement stable.

Éviter toute autre activité sur le compte pendant la mesure et tout chevauchement avec les éditions quotidiennes. Ne pas commencer à proximité d’une remise à zéro. Si un compteur change de fenêtre ou si une activité concurrente rend l’attribution impossible, marquer la mesure invalide. Ne pas relancer automatiquement.

Les recherches en ligne restent une partie de l’exercice réel. Leurs résultats et le cache peuvent varier : conserver les liens consultés et documenter cette variabilité. On compare alors le travail complet de rédaction et de recherche, pas uniquement un prix théorique de tokens.

## Pages et résultats indépendants

Chaque modèle produira un brouillon et une page d’aperçu distincts. La page d’accueil du journal et l’édition en ligne restent séparées de ces essais. La page de comparaison indiquera le modèle, ses réglages, le corpus, les heures, la consommation vérifiée, la durée et le lien du résultat.

Ne publier aucun identifiant de compte ni relevé brut de quota. Conserver les justificatifs de mesure localement ; afficher seulement la consommation attribuée au test et la précision de la mesure si elle est réellement disponible.

## Évaluer la qualité et le coût ensemble

Contrôler : couverture des sujets importants, politique française, absence de doublons, qualité de la hiérarchie, profondeur utile des articles, exactitude des citations et des dates, sources réellement consultées, distinction entre faits et déclarations, et conformité du JSON.

Mesurer : nombre de sujets, mots des résumés et des détails, durée d’exécution, résultat de validation, consommation exacte vérifiable sur la fenêtre de cinq heures. Si cette dernière est indisponible, écrire « indisponible » ; ne pas lui substituer une estimation présentée comme exacte.

Comparer le coût d’une édition qui atteint le niveau de qualité demandé. Une réponse incomplète, courte ou erronée ne devient pas un bon résultat du seul fait qu’elle consomme moins. Un seul passage par modèle ne suffit pas pour conclure en cas de résultats proches.

## Essai Astra déjà réalisé

L’[essai exploratoire Astra](https://lhermyne.github.io/Le-Phare/essai-astra.html) contient 46 sujets. Sa consommation exacte sur la fenêtre de cinq heures n’a pas été mesurée. Les consignes de nombre d’articles diffèrent du futur protocole. Il sert de référence visuelle et rédactionnelle ; il n’entre pas dans un classement de consommation.
