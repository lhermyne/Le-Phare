# Le Phare

[Lire le site](https://lhermyne.github.io/Le-Phare/) · [Fil à lire](data/a-lire.txt) · [Vérifier les interruptions](data/gaps.json) · [Suivre les publications](../../actions)

| Dossier | À quoi il sert |
| --- | --- |
| [site](site/) | Page publique. Le soir, le site lit brief.json. Le matin, update.json complète cette édition. |
| [data](data/) | Publications brutes, fil de rédaction (`a-lire.txt`), sources de publication (`sources.json`) et relevés du crawler. |
| [collecte](collecte/) | Programme qui récupère les posts de la liste X et les envoie sur GitHub. |
| [redaction](redaction/) | Brouillon du journal, consignes et sources de vérification. |
| [scripts/journal](scripts/journal/) | Programmes techniques de validation et de publication, exécutés sans IA. |
| [.github/workflows](.github/workflows/) | Opérations automatiques de GitHub, dont la mise en ligne sur Pages. |

Le bilan du soir couvre les 24 heures précédant 20 h à Paris. Le complément du matin reprend les nouveautés depuis 20 h la veille. Le nombre de sujets et de points essentiels dépend des faits vérifiés. Les horaires de collecte incomplets apparaissent au-dessus du journal.

Le fichier courant conserve 24 heures de messages. Les anciennes versions restent accessibles dans l’historique public Git.

Le crawler local publie le fil. À 8 h et 20 h, Luna lit `data/a-lire.txt`, vérifie les faits et écrit le brouillon dans le cloud. GitHub vérifie les références dans `data/sources.json` et déploie le journal.

Pour régler l’IA : [ChatGPT web → Planifié → Le Phare](https://chatgpt.com/scheduled?automationId=Automation_b5b611d57ef88191a9f8da2e7736b493&automationSource=cloud) → Modifier la tâche → Avancé. Modèle enregistré : GPT-6 Luna ; effort : Élevé. Une seule tâche couvre 8 h et 20 h à Paris, dans le cloud.
