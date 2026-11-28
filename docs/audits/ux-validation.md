# Recette UX de la recherche et des preuves

Relevé du 28 novembre 2026. La recette combine des captures Chromium, des actions clavier et des appels au véritable service Go sur boucle locale. La base publique et la branche de recette sont identifiées dans le relevé. Le thème du site est clair, y compris lorsque le navigateur préfère le sombre. [État de référence](next-level-baseline.md)

## Parcours

| Parcours                     | Vérification                                                                                                                                                                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Démarrer depuis l’accueil    | Le champ conserve son libellé et l’exemple tient dans la largeur testée. La validation arrive sur Recherche avec la saisie reprise. La requête de réponse part en POST de même origine, avec une seule transmission.                                                 |
| Lancer une question proposée | Entrée sur un bouton lance la réponse, conserve la question dans le champ et place le focus sur le résultat. Sans JavaScript, le libellé mène à un dossier de consultation.                                                                                          |
| Choisir une preuve           | Sur le cas de Lille, la réponse affiche chaque date lisible dans un élément `time`. Entrée sur « Voir la source » ouvre le passage rattaché à cette date, déplace le focus sur la preuve et conserve l’adresse et la saisie. La cible mesure 44 px de haut à 390 px. |
| Naviguer entre les résultats | « Modifier la question » remet le focus au champ. « Voir les résultats du catalogue » rejoint la liste, avec la recherche déjà filtrée.                                                                                                                              |
| Lire une comparaison         | Les deux réponses CSG sont côte à côte à 1 440 px et sur une colonne à 360 px. Le statut partiel reste visible lors de l’arrivée au résultat. Les positions sont liées à la version citée et à sa source.                                                            |
| Consulter en mode dégradé    | Le catalogue reste accessible quand le service de réponse rend 503 ou que la question ne retrouve aucun document. Les liens et la pagination statique fonctionnent sans JavaScript.                                                                                  |

La demande de Lille commence par une phrase de contexte suivie d’une consigne. Le premier essai avec le service réel a trouvé un défaut de routage Web, puis la détection a été élargie au début de chaque phrase et aux questions suivies d’une précision. La régression Playwright rejoue la formulation originale en entier. Le passage de la saisie à la réponse reste volontaire.

## Formats et captures

Six routes ont été mesurées avant et pendant la recette, accueil, recherche, comparateur, candidatures, fiche versionnée, documentation MCP. Formats utilisés, 360 × 800, 390 × 844, 768 × 1024, 1 280 × 800, 1 440 × 900 et 1 920 × 1 080. Deux préférences de couleur ont donné **72 captures pour chaque édition**. Aucun débordement horizontal de page n’a été détecté sur ces chargements. La suite d’interface exerce aussi des écrans à 320 px.

- [Recherche en production à 390 px](captures/recherche-production-390.png)
- [Recherche en recette à 390 px](captures/recherche-recette-390.png)
- [Dates de Lille et leurs preuves, à 390 px](captures/recherche-reponse-lille-390.png)
- [Comparaison CSG à 1 440 px](captures/recherche-comparaison-1440.png)

## Contrôles d’accessibilité et charge

La suite Playwright complète a validé 256 scénarios sur la révision `6671a76`, avec le routage Web de Lille. Les 15 scénarios ciblés de finition passent sur `5eb1a86` dans Recherche, Demander, l’accueil et le guide des API.

Les tests couvrent l’activation clavier, le focus dans le résultat, la reprise de la saisie, le déplacement vers la liste, l’ouverture d’un détail et le fonctionnement sans JavaScript. Les éléments modifiés reprennent les couleurs de lecture. Le contraste calculé du texte principal sur fond de fiche est de **14,12:1**, celui des textes de contexte dans les faits de **5,63:1**, et celui de l’action de preuve sur ce fond de **6,23:1**. [Pratiques de vérification des formulaires au clavier](https://web.dev/learn/forms/cross-platform-testing) · [Annonces et focus](https://web.dev/learn/accessibility/javascript)

Le résultat de Lille s’est affiché en **529 ms** entre l’appui sur Entrée et la visibilité de la date dans un essai Chromium avec le serveur Go sur boucle locale. La page de recherche garde le chargement de l’index au premier usage. Cet index dépasse 6 Mo décompressés sur les éditions mesurées. La page et les scripts d’entrée ne chargent aucun nouveau service tiers. Les durées de laboratoire dépendent de la machine, du navigateur et de la charge de recette.

La recette ne mesure pas les Core Web Vitals au 75e percentile, ni les usages sur réseau contraint. Les essais avec lecteurs d’écran, zoom navigateur sur appareils physiques et mesures de terrain sont des validations distinctes. Les valeurs de contraste documentent les éléments inspectés.

## Reproduction navigateur

Une fois l’édition construite avec `npm run build`, exécuter le scénario ciblé à partir de la racine de la branche.

```sh
npm run test:e2e -- --workers=2 tests/browser/answer.spec.ts tests/browser/recherche.spec.ts tests/browser/home-navigation.spec.ts tests/browser/api-docs.spec.ts
```

La suite utilise des réponses contrôlées pour les pannes et les états précis. Le parcours de Lille dans les captures a interrogé le serveur Go avec l’archive partitionnée de la branche. [Tests de parcours](../../tests/browser/answer.spec.ts) · [Bilan du lot](next-level-results.md)
