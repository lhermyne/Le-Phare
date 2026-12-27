# Comparatif manuel des modèles — Le Phare

**Statut : première série terminée. Les résultats Astra, Sol et Luna sont accessibles depuis la page de suivi. Toute nouvelle exécution nécessitera un nouvel accord et des relevés frais.**

## Ordre validé

1. Astra 6.3 — Moyen.
2. Sol 6.2 — Moyen.
3. Luna 6 — Moyen.

Un seul essai à la fois, dans un chat cloud neuf. Aucun enchaînement ni nouvelle tentative automatique : chaque modèle attend une validation explicite de l’utilisateur.

## Données et paramètres figés

- Compact : [révision b93f7e11a9e5035395c026c375d5a69e67b5f95a](https://raw.githubusercontent.com/lhermyne/Le-Phare/b93f7e11a9e5035395c026c375d5a69e67b5f95a/data/tweets-compact.json), 884 publications avant filtrage.
- Fenêtre : du 26/12/2026 à 02:18 au 27/12/2026 à 02:18, heure de Paris ; début inclus, fin exclue.
- [Instructions communes](INSTRUCTIONS.md), dont l’empreinte est conservée dans [serie.json](serie.json). Seul le chemin de sortie est remplacé pour chaque modèle.
- Même effort Moyen, mêmes outils cloud GitHub lhermyne et Exa, mêmes règles de vérification et de sélection. Les autres réglages non exposés sont marqués comme tels.
- Au maximum 25 sujets, sans minimum, longueur des articles calée sur l’essai Astra apprécié et même présentation Georgia avec les tailles de texte approuvées.

Le corpus, le bouclage et les instructions ne changent pas entre les trois passages. Si une modification est nécessaire, terminer cette série comme non comparable et convenir d’une nouvelle série, sans relance automatique.

## Mesure acceptée : variation des pourcentages affichés

L’utilisateur fournit les pourcentages du cycle de cinq heures et de la semaine avant et après chaque essai. Il précise pour chaque compteur s’il s’agit du pourcentage **utilisé** ou **restant**, ainsi que l’heure de relevé et l’heure ou le délai de réinitialisation affiché.

- Compteur utilisé : variation = après − avant.
- Compteur restant : variation = avant − après.
- Les variations sont exprimées en **points de pourcentage**, séparément pour les cinq heures et la semaine. Ne pas additionner les deux fenêtres.
- Une variation de zéro signifie qu’aucune différence n’est visible à la précision du compteur ; elle ne prouve pas une consommation nulle.

Ces mesures restent des variations globales du compte, avec l’arrondi et le délai de remontée de l’interface. Elles ne constituent pas un débit exact de tokens, de crédits ou une facture propre au modèle. Le pilotage, les autres chats et les tâches automatiques peuvent contribuer à la variation observée. Ne pas convertir ces points en euros ou en crédits.

## Déroulement d’un passage

1. Préparer le test et confirmer le modèle/effort enregistrés. Toutes les modifications de page ou de protocole précèdent le relevé initial.
2. L’utilisateur fournit les deux relevés AVANT, leur sens et la réinitialisation, puis valide explicitement le lancement du seul modèle prévu.
3. Lancer une fois dans le cloud. Éviter les autres activités IA sur le compte. Ne pas chevaucher une édition quotidienne ni une remise à zéro ; si la fenêtre restante est insuffisante, reporter le lancement avec un nouveau relevé et une nouvelle validation.
4. Dès que le résultat est disponible, demander les deux relevés APRÈS. Attendre la mise à jour du compteur si nécessaire, puis noter l’heure. Faire cela avant la préparation des pages et l’analyse détaillée afin de réduire la consommation de pilotage incluse dans la mesure.
5. Enregistrer les relevés bruts localement, calculer les deux variations, puis contrôler le JSON et produire la page indépendante. Afficher seulement les variations sur le tableau public, sans identifiant de compte ni état brut du quota.
6. Présenter le résultat et attendre l’accord de l’utilisateur pour préparer le modèle suivant. Recueillir ensuite des relevés AVANT frais. Ne jamais utiliser le relevé APRÈS du précédent comme relevé AVANT du suivant sans nouvelle confirmation.

Si une fenêtre est réinitialisée, si une valeur devient négative après normalisation ou si une activité concurrente importante intervient, marquer la mesure comme non comparable. Conserver le résultat de qualité mais ne pas fabriquer une consommation. Une éventuelle répétition nécessite un nouvel accord.

## Pages et tableau de suivi

Après réalisation : [page Astra](https://lhermyne.github.io/Le-Phare/comparatif-astra.html), [page Sol](https://lhermyne.github.io/Le-Phare/comparatif-sol.html), [page Luna](https://lhermyne.github.io/Le-Phare/comparatif-luna.html). Ces pages ne sont créées et leurs liens activés qu’une fois les fichiers réels contrôlés.

La [page de suivi](https://lhermyne.github.io/Le-Phare/comparatifs.html) présente l’état du passage, la durée, le nombre de sujets, la longueur, les limites de validation, les variations 5 h et hebdomadaire et le lien du résultat. Le journal quotidien reste indépendant.

## Lecture des résultats

Comparer aussi la couverture politique et des faits majeurs, les doublons, la hiérarchie, la précision des chiffres et dates, les sources consultées, le développement utile et la conformité du JSON. Les recherches web et les caches peuvent varier malgré un compact figé : conserver les liens et l’ordre d’exécution. Un seul passage par modèle reste exploratoire, surtout si les variations sont proches de l’arrondi des compteurs.

L’[ancien essai Astra de 46 sujets](https://lhermyne.github.io/Le-Phare/essai-astra.html) reste une référence de style. Ses consignes et sa mesure ne suivent pas cette série ; il est exclu du classement de consommation.
