# Consommation de la rédaction

## Ce qui est fait sans IA

GitHub Actions prépare [dossier.json](dossier.json) après les collectes et avant les bouclages. Ce programme sélectionne les bonnes heures à Paris, retrouve la période dans Git, retire les relais strictement identiques de l'index, prépare les références de publications et décrit les interruptions. La page et la photo sont assemblées par les programmes existants, sans génération d'image ni IA.

Le dossier contient un index de tous les textes distincts, au plus 64 ko. Les aperçus sont volontairement abrégés : les textes complets restent dans `lectures/`. La tâche lit uniquement les lectures utiles. Aucun sujet ne doit être publié sur la seule foi d'un aperçu.

Dans le brouillon, `p: ["p12", "p58"]` remplace les copies du compte, de l'heure et de l'extrait. GitHub retrouve les publications exactes dans la révision du dossier puis applique les mêmes contrôles qu'auparavant. Les références ne sont valables que pour cette révision et ce créneau. L'ancien format reste compatible.

Le matin, le dossier fournit seulement les titres, résumés et identifiants de la veille. Il n'envoie pas à nouveau tous les développements et toutes les sources. Si la veille manque, si le dossier dépasse le budget d'entrée ou si les données sont absentes, la tâche s'arrête et conserve l'édition en ligne.

## Limites de la tâche cloud

Les consignes limitent les lectures, les recherches et les tentatives. Ces limites de consigne ne sont pas un compteur de crédits imposé par la plateforme. Le connecteur de gestion des tâches disponible ici ne permet ni de sélectionner le modèle/raisonnement, ni de fixer un plafond de crédits par exécution. Aucun coût fixe et aucune réduction précise des crédits ne sont garantis.

Pour le choix manuel du modèle, commencer par GPT-6 Luna, effort faible, vitesse normale, si disponible sur cette tâche. Comparer une édition à la référence avant d'adopter ce réglage. La documentation OpenAI le recommande pour les tâches fréquentes et bornées : https://developers.openai.com/api/docs/guides/model-selection . Une montée de modèle doit être volontaire, pas une relance automatique.

L'alternative pour une maîtrise technique des appels est une intégration API avec un modèle économique, des budgets d'entrée/sortie et un suivi du coût. La facturation API est distincte de l'abonnement ChatGPT. Aucune clé API, dépense ou intégration payante supplémentaire n'a été ajoutée par cette optimisation.

## Vérifier le résultat

`dossier.json` expose le nombre de publications, la taille d'index, la taille des lectures et le créneau. Les workflows « Préparer le dossier de rédaction » et « Rédaction et publication du Brief » montrent la préparation et la publication. Les crédits réellement utilisés doivent être contrôlés dans l'historique d'usage de ChatGPT/Codex. La taille du contexte économisé ne représente pas directement le même pourcentage de crédits.
