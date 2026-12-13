# Repères des engagements et évolutions documentées

## Périmètre de la première édition

La revue du 9 décembre 2026 porte sur deux mesures de campagne sur les conditions de départ à la retraite et quatre dossiers de comparaison de textes. Les sources sont celles du corpus. Les annotations de relecture se trouvent dans `src/data/indicateurs-documentaires.json`. Les extractions automatiques n’ajoutent aucun résultat à cette sélection.

| Repère du dépôt                                                                             | Surface réutilisée                                              |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `src/lib/questions.ts`, `divergence-data.ts`, `comparison-readings.ts`                      | Question française, grille comparative par version et positions |
| `versions.json`, `passages-sources/`, `proposal-evolution.json`, `documentary-relations.ts` | Fiche, passages, états datés et liens historiques               |
| `src/scripts/search.ts`, `answer-results.ts`, `mcp/answer_documents.go`                     | Recherche locale et réponse documentaire POST                   |
| `src/pages/evolution.astro`, `src/pages/radar/index.astro`, `saved-views.ts`                | Chronologie, accès depuis le Radar et suivi volontaire local    |
| `src/lib/studio.ts`, `public-exports.mjs`, `mcp/datasets.go`                                | Provenance, export ouvert, lecture REST et MCP                  |

## Ce que l’engagement précise · méthode 1

La grille fixe cinq critères atomiques pour les règles de départ. Le mécanisme retenu pour l’âge, le seuil de durée de cotisation, un critère d’accès ou une dérogation, la règle d’ajustement de la pension et l’échéance sont relus séparément. Le chiffrage d’une réforme ou son financement global relèvent d’autres engagements. Les fiches qui détaillent une partie de la même proposition peuvent apporter une preuve à un repère existant.

| État | Condition de qualification                                                          |
| ---- | ----------------------------------------------------------------------------------- |
| D    | Une information explicite avec un passage de la bonne version et du bon auteur      |
| M    | La ou les pièces indiquées ont été examinées et ne donnent pas l’information exigée |
| R    | La qualification reste à relire                                                     |
| C    | Des preuves incompatibles portent sur le même objet, auteur et état temporel        |
| N    | Le repère est sans objet selon le type de mesure, avec une justification            |
| U    | L’applicabilité du repère reste à établir                                           |

A = D + M + R + C. La « part des repères documentés » vaut 100 × D / A lorsque A > 0, R = 0 et U = 0. Le calcul est indisponible dans les autres cas et donne un motif. Les lignes N restent consultables. C reste dans A et les pièces restent distinctes. Les copies d’une source ne changent aucun compte.

L’exemple synthétique du test donne D = 3, M = 1, R = 1, N = 1. Le taux reste indisponible. Après relecture de R en M, il vaut 60 %. Les résultats réels décrivent la présence d’informations dans les textes désignés. Les effets et la faisabilité nécessitent une autre analyse.

Les trois relations historiques sur les retraites restent lisibles avec leur identifiant `question-proposition:retraites-conditions-depart:<id>-v1`. Les nouvelles relations s’appuient sur les v2. La version d’Attal précise la suppression de l’âge légal, la décote et la surcote à partir de la fiche de campagne. La version de Marine Le Pen sur le début de carrière ajoute la présentation écrite à la conférence. Le plancher de liquidation de 160 trimestres et la décote de la même présentation sont désormais structurés. Les trois rapports de version relèvent de l’enrichissement documentaire.

## Ce qui a changé · méthode 1

La cohorte est la liste publiée dans l’objet `evolutions-revues-2022-2026`. La fenêtre va du 1er janvier 2022 inclus au 10 décembre 2026 exclu. La date utilisée est celle de l’état postérieur, avec sa nature et sa précision. La date de consultation ne situe pas l’événement. Une date imprécise qui chevauche une borne demeure incertaine.

N compte les engagements de la cohorte. Q compte ceux pour lesquels une comparaison politique est qualifiée et attribuable à la fenêtre. K compte les engagements avec au moins une évolution substantielle ou un retrait explicite dans cette fenêtre. E compte ces événements par identifiant stable. Une reprise, une correction de fiche ou un retrait de candidature ne crée aucun événement de ce type. Q = 0 rend la valeur agrégée indisponible. Q > 0 et K = 0 signifient qu’aucune évolution n’est établie dans les transitions examinées.

La proposition de loi n° 1473 du 4 juillet 2023 et l’amendement II-CF681 du 16 octobre 2026 documentent l’élargissement du champ des soins proposé par des députés du groupe RN. L’amendement a été rejeté en commission. Les deux états de la retraite d’Édouard Philippe confirment 65 ans et 45 années de cotisation. La cible de SMIC des deux campagnes de Jean-Luc Mélenchon évolue de 1 400 à 1 700 euros nets mensuels nominaux. La date du second texte reste indéterminée. La base et le public de la garantie d’autonomie demandent une relecture complémentaire. Aucun écart numérique n’y est calculé. Le programme collectif du NFP de 2024 est exclu de la trajectoire personnelle.

## Publication et reprise

`src/lib/documentary-indicator-method.mjs` applique les règles. `src/lib/documentary-indicators.ts` rattache les passages aux versions, calcule les objets et conserve les dates d’arrêt, de calcul, de relecture, de collecte et de publication disponibles. Les données de Studio ajoutent la licence et le crédit Polradar à l’objet. Les fichiers sources et les droits des producteurs conservent leurs références d’origine.

La collection statique se lit dans `/api/indicateurs-documentaires.json`. Pour une lecture à l’identifiant, utilisez `/api/v1/donnees/indicateurs-documentaires/{id}` ou `polradar_donnees` avec `collection` et `id`. L’objet apparaît dans `donnees.publication`. La réponse courte sur les retraites extrait les repères d’âge et de cotisation et signale leurs versions. Un client poursuit avec `expectedRevision`. Une incompatibilité demande de reprendre la première lecture avec l’édition disponible.

Les liens personnels portent leurs critères dans le fragment. Le lien du comparateur peut suivre le corpus courant ou viser un SHA précis. Une ancienne édition absente se signale avant chargement des résultats. L’export JSON et le SVG autonome permettent de garder l’objet dans son édition. Le fragment reste lisible par le navigateur et les destinataires du lien.

Pour vérifier les calculs, exécuter `node --test tests/documentary-indicators.test.mjs`. Pour le contrat, construire l’édition, précompiler l’index et empaqueter comme dans le workflow Site. `scripts/test-mcp-release.py` vérifie alors les fichiers délivrés et les résultats REST et MCP.

Le numéro 1 est l’édition initiale des deux méthodes. Une révision des critères, de l’applicabilité ou d’une règle d’agrégation reçoit une nouvelle version. Une édition déjà exportée conserve les critères et les sources qu’elle utilisait.

## Retour arrière

Le code et la qualification se livrent ensemble. Pour revenir au comportement précédent, réutiliser une révision complète du site et de son service ou rétablir les changements sur une branche puis reconstruire l’édition. Le nouveau service accepte les éditions antérieures pour leurs collections disponibles. Les lectures qui demandent un SHA différent appliquent la reprise prévue par le contrat. La procédure d’activation et de retour arrière reste celle du dépôt. [Procédure d’exploitation](../deploy/README.md#retour-arrière)

## Contrôle des pièces, version 1

La clé d’un passage comprend la version, l’identifiant du document, l’URL complète et le localisateur. Pour citer une autre fiche, le lien `complement` doit nommer les deux versions, le critère, la source et le passage. Le contrôle conserve l’identité de l’auteur et la portée de l’engagement. Ainsi, le plancher de 160 trimestres éclaire la durée et la décote. Son articulation avec le taux plein automatique à 67 ans reste à préciser, même avec cinq repères documentés.

Le champ `review` complète les méthodes de comptage v1 sans en changer les résultats. Les empreintes de contrôle SHA-256 sont établies sur les pièces disponibles dans l’édition de référence du 13 décembre 2026 pour les annotations du 9 décembre, en JSON avec clés triées et listes ordonnées. Pour les retraites, les entrées sont les versions liées triées par identifiant, les sources triées par identifiant puis les annotations des critères. Pour les évolutions, les entrées sont les états de chaque dossier et leurs sources, dans l’ordre du dossier. Une nouvelle version principale ou complémentaire ou un changement des données relues déclenche `a-relire`. Le résultat historique reste daté. Un changement de fichier ne qualifie jamais à lui seul une évolution politique.

Une empreinte vérifie les pièces enregistrées. Elle ne surveille pas la page distante. Vérifier les passages et leurs liens avant de renouveler une empreinte et la date de revue. Les éditions antérieures sans contrôle gardent leur méthode et leurs dates propres.
