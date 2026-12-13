# Tâches documentaires françaises du MCP, grilles v1 et v2

Le [jeu de référence](../mcp/testdata/taches-mcp-v1.json) porte sur l’arrêt Radar du 12 décembre 2026. Ses 41 questions ont été annotées séparément des jeux de réglage. Les 39 tâches sur données publiques s’appuient sur les fiches et versions, les scrutins, les positions par question, les indicateurs relus et les listes publiées. Deux cas synthétiques utilisent les quatre [vagues fictives](../tests/fixtures/radar-lead.json) X et Y pour vérifier la [convergence courante et le déclenchement antérieur](alertes-radar-v2.md).

La [grille Radar v2](../mcp/testdata/taches-radar-v2.json) ajoute 59 tâches aux 41 précédentes. Elle fixe l’empreinte du jeu d’origine. Les 100 tâches couvrent notamment les quantificateurs, les dénominateurs par liste et par enquête, les limites de terrain, les écarts non interprétables, la distinction entre vagues et changements de configuration, les preuves et la reprise avec un repère. Pour rejouer uniquement les 41 tâches, ajoutez `--version 1`.

## Grille

Chaque appel fixe ses arguments, son état vide ou son erreur attendue et les valeurs exigées par chemin dans `donnees`. Les valeurs comprennent selon la tâche l’auteur, la portée, la pièce originale, le passage, la date, la version, l’unité et les conditions. Les références du fichier sont figées avant mesure. Pour une nouvelle édition documentaire, créer un jeu distinct après relecture indépendante.

- Un point exige l’ensemble des appels prévus, la même réponse du moteur et du protocole, les deux révisions attendues et tous les champs contrôlés au premier passage comme à la répétition. Toute erreur sur ces assertions est bloquante, même avec un score supérieur à 90 %.
- Une absence documentée doit conserver son périmètre. Une liste proche doit indiquer les noms manquants. Un score censuré conserve sa borne et une valeur nulle. L’égalité à la frontière conserve son indétermination. Une demande ambiguë doit signaler la précision manquante.
- Un refus attendu exige le bon code et l’action de reprise, sans données trompeuses. La suite d’une liste reprend le décalage et la révision effectivement renvoyés. Une autre révision impose une nouvelle lecture.
- La découverte et sa répétition doivent désigner le même inventaire. Le banc échoue si un outil demandé manque.

## Mesure

À partir de la racine du dépôt, sur le site extrait et les sources de la même révision, exécuter `python3 scripts/benchmark-taches-mcp.py CHEMIN_DU_SITE`. Le pilote utilise la recette Go sous le tag `agentbenchmark`. Le code de sortie est non nul en cas d’écart. Conserver la sortie détaillée localement.

Le moteur appelle directement les méthodes typées, sur un corpus partagé. Chaque tâche publique passe aussi par le listener de recette dédié, lancé dans un nouveau processus avec son propre cache applicatif. Le premier passage et la reprise immédiate utilisent chacun une connexion locale par appel. Le temps de démarrage, incluant la lecture du corpus, est mesuré séparément. Le cache du système de fichiers reste libre. Les deux cas fictifs passent par le protocole en mémoire et restent hors des distributions HTTP.

Le p95 est la valeur au rang supérieur de 95 % des observations triées. La taille du corps de réponse JSON-RPC inclut le contenu structuré et le texte sérialisé. Les octets de texte décodé et ceux de l’objet structuré sont indiqués séparément. Ne pas les additionner au total. Le coût avec découverte compte une seule lecture de `tools/list`. Les en-têtes HTTP ne sont pas inclus.

## Évaluation par un agent

La commande `python3 scripts/benchmark-taches-mcp.py --questions-seules` produit 88 questions accompagnées d’un identifiant opaque. Elle écarte les cas synthétiques et les refus techniques. Le parcours de référence fournit les arguments. Pour tester la sélection autonome, présenter à un client autorisé uniquement la question, dans une conversation neuve avec les outils redécouverts. Garder les références et les réponses attendues hors de son contexte. Évaluer sa réponse et ses citations selon la même grille, en acceptant tout chemin équivalent et en vérifiant les conditions à la lecture des pièces. Relever les appels réellement effectués et les jetons d’entrée indiqués par le client, découverte comprise une seule fois. L’absence de ce test laisse le taux de réussite agentique inconnu.
