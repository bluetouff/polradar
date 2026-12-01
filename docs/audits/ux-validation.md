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

## Itération du 1er décembre 2026

La référence publique du relevé est le site `d28fc86` avec le service `d08a2bd`. La recette locale part de `9a51527` et ajoute les changements d’interface et de corpus décrits ci-dessous. Le relevé concurrentiel du jour reprend un même cas de consultation pour cinq services. [Comparaison des services](next-level-competition.md)

| Chantier du plan                   | Priorité | État de la recette | Situation observée et contrôle                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | -------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §5 et §8 · Accueil et recherche    | P0       | Testé              | Le formulaire perdait la requête si le stockage de session était refusé. Le repli charge les résultats locaux et retire immédiatement le fragment temporaire. Sans JavaScript, l’accueil donne un lien utilisable vers le catalogue. Le test vérifie l’absence d’envoi de la question au serveur dans le repli. |
| §7, §8 et §25 · Filtres et clavier | P0       | Testé              | Les filtres appliqués restent visibles après fermeture du panneau. Un filtre ou l’ensemble peuvent être retirés en conservant la requête. À 320 px, les tests exercent la sortie d’un résultat vide et le lien d’évitement sans effacer la recherche.                                                           |
| §10, §11 et §14 · Parcours publics | P0       | Testé              | « Qui est Riner ? » renvoyait trois propositions dans l’édition de référence. Les fiches, le catalogue, REST et MCP lisent les mêmes notices. Chaque passage biographique conserve son document et son repère. Le statut électoral garde sa propre source.                                                      |
| §16 et §22 · Reprise du suivi      | P1 et P0 | Testé              | Le journal personnel ouvre la période depuis la dernière visite réussie, sur sept jours au maximum. Une lecture publique, un lien partagé ou un chargement en échec ne déplacent pas le point de reprise. Les changements du jour sans heure précise s’affichent avec leur limite de précision.                 |

Le corpus contient une notice courte pour chacune des 50 candidatures suivies ou archivées, avec 70 passages référencés. Pour Nicolas Marchal, seul le document public de campagne établit un élément de parcours dans cette édition. La notice ne déduit ni métier ni mandat. Les biographies déclaratives attribuent leurs éléments à leur auteur ou à la structure qui les publie.

Les données sont dans `src/data/candidates.json` et `src/data/sources.json`. Le schéma commun vérifie les références. La fiche de candidature et le catalogue réutilisent ces données. `mcp/answer_candidate.go` les rend accessibles dans le résultat structuré existant, avec au plus trois passages. Les anciens corpus sans notice portent un résultat partiel lorsque la question demande un parcours.

Les trois jeux agentiques existants contiennent 324 libellés de questions distincts au relevé, dont 208 contrôles structurés, 100 demandes libres indépendantes et 16 demandes libres de régression. La recette de parité biographique est distincte du score d’un assistant libre. [Jeux et barèmes](../banc-documentaire-mcp.md)

Le moteur local a passé les 208 contrôles structurés sur l’archive partitionnée de cette recette. Les 50 questions de parcours ont été vérifiées en REST et en MCP. Pour chacune, les tests comparent la fiche, le texte de chaque passage et l’adresse de sa pièce. Les contrôles incluent le dossier d’une candidature retirée et la réponse partielle lorsque la preuve du statut manque. [Tests des parcours](../../mcp/answer_candidate_test.go) · [Test du banc structuré](../../mcp/questions_documentaires_test.go)

### Avant et après

Sur « suppression de la CSG », filtré sur Gabriel Attal et Données locales, les deux éditions rendent le même état vide et retrouvent deux résultats en retirant le type. À 390 px, la version publique exige de défiler jusqu’à la commande de type. Le bouton local est visible directement. Il garde la saisie et le candidat, puis remet le focus au champ. Le lien d’évitement conserve la sélection lorsqu’elle provient d’un lien partagé. [Avant à 390 px](captures/recherche-filtres-avant-2026-12-01.png) · [Après à 390 px](captures/recherche-filtres-apres-2026-12-01.png) · [Parcours sourcé à 390 px](captures/riner-parcours-2026-12-01.png)

Chromium 159.0.8154.6 sur macOS arm64 a chargé l’accueil, la recherche, le suivi et la fiche Riner aux neuf largeurs de 320 à 1 920 px prévues par le plan, ainsi qu’en paysage à 844 × 390. Aucun des 40 cas locaux ni des 40 cas publics n’a présenté de débordement horizontal ou d’erreur JavaScript observée. Le lien d’évitement a déplacé le focus sur le contenu dans les 80 cas.

La première recherche filtre l’index complet. Le serveur public a transféré 10 470 549 octets pour cet index, sans encodage. La prévisualisation a transféré 1 616 607 octets gzip pour sa version de l’index. L’écart d’encodage entre serveurs ne mesure pas un gain apporté par le code. L’entrée sans recherche n’a chargé aucun index dans les deux essais. Le banc catalogue donne 98/100 dans les deux éditions. « Référendum constituant » arrive au rang 13 et « Âge légal de départ à la retraite » au rang 6 dans les deux cas. Les 16 cas communs de recherche passent côté Web dans la recette locale.

### Contrôles de livraison

- `npm run validate` a validé les types, les 259 tests JavaScript, les 185 tests Python et le rendu de 17 124 pages avec les liens internes et la CSP.
- La suite Chromium a passé 252 scénarios au premier passage. Parmi les 24 scénarios rejoués en série, 23 ont réussi. Le dernier a révélé que le parcours biographique repoussait les propositions sous le premier écran mobile. Après déplacement du parcours, les 21 tests de lecture et de candidatures rejoués ont réussi, y compris ce scénario. Un test de la suite initiale était explicitement ignoré.
- Huit scénarios ciblés ont réussi sur WebKit après ce déplacement. La recette couvre notamment le clavier, la reprise privée du suivi, le repli sans JavaScript et les preuves biographiques.

### Suite de la validation

- **P0.** Mesurer le transport et la latence de l’index à froid sur une configuration commune. Établir la parité et le coût de publication du mode compact. Rejouer les demandes libres sur le service final et vérifier leur citation des passages. Les mesures de terrain, les lecteurs d’écran et les essais avec des utilisateurs restent à réaliser.
- **P1.** Continuer les recettes des parcours juridiques, des simulations, des déclarations et des dossiers existants. Examiner le stockage hors ligne et les intégrations sur ces parcours avant de les étendre.

## Recette des parcours documentaires et des intégrations

| Chantier du plan                      | Priorité | État de la recette                                                          |
| ------------------------------------- | -------- | --------------------------------------------------------------------------- |
| §15 · Droit en vigueur                | P0       | Navigation entre la version de la proposition, le dossier et le texte.      |
| §16 · Journal des modifications       | P0       | Filtres par nature et candidature, datation et preuve de chaque changement. |
| §17 et §18 · Économie et déclarations | P0 et P1 | Comparaison A/B sur comptes communs et distinction des périmètres.          |
| §19 · Dossiers                        | P1       | Enregistrement et réouverture d’un graphique précis en local.               |
| §20 et §22 · Lecture hors connexion   | P1 et P0 | Continuité entre deux éditions dans Chromium et WebKit mobiles.             |
| §27 · Graphiques intégrables          | P1       | Crédits, licence et données vérifiés depuis une autre origine locale.       |

### Droit en vigueur et journal des modifications

Le parcours juridique rend visibles 69 rapprochements sur 65 fiches. Chaque rapprochement indique la version de la proposition, les références du dossier de droit et leur date de vérification. La fiche réserve une place aux modalités d’application lorsqu’elles sont annoncées. Le lien inverse ramène à la version et au rapprochement exacts. La recette passe à 320 px et sans JavaScript. [Tests du parcours](../../tests/browser/digital-law.spec.ts)

Le journal des fiches filtre par nature de modification et dossier de candidature. Il conserve les libellés de changement de programme, de précision et de correction éditoriale. Il affiche la date du document lorsqu’elle est établie, celle de l’observation et celle de l’intégration. Chaque notice garde un lien vers sa version, sa source et, si elle existe, la comparaison avec la version précédente. La suite de 16 parcours sur `160870b` couvre aussi les dates historiques, leur archive et l’accès sans JavaScript. [Tests du journal](../../tests/browser/history-dates.spec.ts)

### Économie, déclarations et dossiers d’enquête

Deux scénarios budgétaires se calculent indépendamment sur les comptes de 2025 de l’ensemble des administrations publiques. Le formulaire donne les soldes en % du PIB et leur écart en points. Il retire le résultat et l’export dès que la saisie change. Le JSON d’un scénario seul garde sa structure. Les annonces de campagne sont consultables à côté du formulaire. [Comptes publics de référence](https://www.insee.fr/fr/statistiques/2381414) · [Calcul et tests](../../tests/national-budget.test.mjs)

Le vérificateur de déclarations place la condition décisive avant les deux chiffres. Les sept cas dont le périmètre reste à préciser présentent la valeur institutionnelle comme un repère. Les cas comparables conservent leur écart et les 16 preuves exportées restent identiques. Dans le Studio, l’ajout au dossier enregistre le graphique choisi avec son lien, sa date affichée et la révision du site. La recette enregistre deux graphiques distincts, puis rouvre l’un d’eux. Le téléchargement de l’édition conserve son propre parcours. [Déclarations](../../tests/browser/economy.spec.ts) · [Studio et dossiers](../../tests/browser/studio.spec.ts)

### Lecture hors connexion et publication de graphiques

Sur deux éditions réellement construites (`99e3eda` et `a3db7c2`), Chromium et WebKit mobiles ont renouvelé le lecteur après un premier chargement interrompu. La copie et l’ancien lecteur restaient accessibles pendant cet échec. La construction donne au lecteur et au service worker une génération commune fondée sur l’empreinte de leurs ressources. Après activation, le cache ne contient que les trois ressources publiques du lecteur. L’effacement retire la copie et le cache tout en préservant les préférences Mon suivi. Les deux parcours ont émis zéro requête hors origine. L’installation sur l’écran d’accueil d’un téléphone physique reste à contrôler. [Test hors connexion](../../tests/browser/offline-measure.spec.ts) · [Test de mise à jour](../../tests/offline-reader.test.mjs)

Les codes d’intégration de sondage, de série économique et d’exemple de CSG indiquent les crédits, la licence et le lien vers les données. Une vague figée renvoie à ses résultats et à sa notice. Pour une figure issue d’une série actualisée, le libellé identifie cette série. La recette hors origine utilise deux serveurs locaux distincts. Elle confirme une seule requête SVG pour l’image actualisée et aucune requête Polradar à l’affichage d’une image incorporée. Les liens JSON s’ouvrent sur action explicite et sans référent. Le catalogue et les jeux de données gardent leurs octets. [Recette des intégrations](../../tests/browser/data-embeds.spec.ts)
