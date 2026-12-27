# Comparatif du Phare — modèles et efforts

**Statut : première série terminée. Deuxième série au niveau Faible : Sol terminé, Astra en pause avant validation. Le journal officiel reste sur Luna 6/Moyen.**

## Décision sur Astra

Astra 6.3/Moyen a été exclu à la demande de l’utilisateur, qui juge sa consommation trop élevée. La variation observée était de 19 points sur le compteur cinq heures et de 3 points sur le compteur hebdomadaire. Les deux essais Astra ont été supprimés des fichiers courants et du site. Le modèle au niveau Moyen est retiré des candidats ; un essai distinct au niveau Faible a ensuite été autorisé à préparer.

## Résultats conservés

| Modèle | Sujets | Mots des résumés et détails | Variation 5 h | Variation semaine |
| --- | ---: | ---: | ---: | ---: |
| [Sol 6.2/Moyen](https://lhermyne.github.io/Le-Phare/comparatif-sol.html) | 24 | 3 895 | 16 points | 2 points |
| [Luna 6/Moyen](https://lhermyne.github.io/Le-Phare/comparatif-luna.html) | 25 | 3 526 | 4–5 points | 0–1 point |

Les relevés manuels et la contre-vérification Luna diffèrent d’un point. Les mesures sont des variations globales du compte, avec arrondi, délai de remontée et activité de pilotage éventuelle ; elles ne sont pas un débit exact attribué au modèle.

## Conditions de la série réalisée

- Même compact figé : révision b93f7e11a9e5035395c026c375d5a69e67b5f95a, 884 publications avant filtrage.
- Même fenêtre du 26/12/2026 à 02:18 au 27/12/2026 à 02:18, heure de Paris, début inclus et fin exclue.
- Mêmes [instructions communes archivées](INSTRUCTIONS.md), même effort Moyen, recherche Exa et connexion GitHub lhermyne.
- Au maximum 25 sujets, développement comparable et même présentation Georgia.

Les instructions et leur empreinte dans [serie.json](serie.json) restent archivées telles qu’elles ont été appliquées pour préserver la comparaison des résultats. Les positions de passage de Sol et Luna dans les métadonnées sont celles de la série initiale.

## Deuxième série — effort Faible

Même compact, bouclage et instructions que la première série ; seul l’effort change. Les optimisations du format et du contexte ne sont pas appliquées dans cette série.

| Modèle | État | Sujets | Mots | Variation 5 h | Variation semaine |
| --- | --- | ---: | ---: | ---: | ---: |
| [Sol 6.2/Faible](https://lhermyne.github.io/Le-Phare/comparatif-sol-faible.html) | Terminé | 25 | 3 745 | 13 points | 2 points |
| Astra 6.3/Faible | En pause, nouvelle validation requise | — | — | — | — |

Sol Faible a pris 6 min 37 s. Les relevés manuels et la contre-vérification concordent ; les dates de remise à zéro sont inchangées. Le gain observé face à Sol Moyen est de 3 points sur cinq heures, soit environ 19 %, et de zéro point sur le compteur hebdomadaire. Aucun coût exact propre au modèle n’est déduit de cette mesure globale. Métadonnées : [serie-faible.json](serie-faible.json).

Sol Faible contient trois sujets sans détails : glucksmann, alpine et rer. La validation du journal échoue pour ce motif ; les autres contrôles de structure et des extraits passent. La page de comparaison est un aperçu du résultat brut, sans ajout rédactionnel ni modification du JSON source.

## Toute comparaison ultérieure

Un seul passage à la fois dans le cloud, avec validation explicite et relevés frais avant et après chaque modèle. Préciser si les compteurs indiquent le pourcentage utilisé ou restant. La variation est après moins avant pour un compteur utilisé, et avant moins après pour un compteur restant, séparément pour les cinq heures et la semaine.

Une remise à zéro ou une activité concurrente importante rend la mesure non comparable. Une variation arrondie de zéro ne prouve pas une consommation nulle. Les relevés bruts restent locaux ; seules les variations peuvent être publiées, conformément à l’autorisation de l’utilisateur. Aucune nouvelle tentative automatique.

Comparer la couverture des faits majeurs, la politique française, les doublons, la hiérarchie, les dates et chiffres, les sources et le développement utile, en plus de la consommation. Les liens et les caches de recherche peuvent varier ; un seul passage par modèle ne suffit pas à établir un classement stable.

[Ouvrir la page de suivi](https://lhermyne.github.io/Le-Phare/comparatifs.html).

## Sol 6.2 Moyen optimisé

Essai distinct sur les 884 lignes historiques dans le même ordre chronologique. [Index](optimise/index.json). Même fenêtre, nouvelles consignes et références numériques. Comparer la chaîne complète à Sol Moyen initial. Sortie réservée à comparatifs/resultats/sol-optimise.json. Lancement manuel après accord.
