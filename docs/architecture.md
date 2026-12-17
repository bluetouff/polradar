# Architecture et maintenance de Polradar

| Origine                                                             | Données validées                                                               | Surfaces dérivées                                                   | Contrôle                                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Documents et annonces publiques                                     | `src/data/sources.json`, candidatures, mesures, versions, événements et brèves | Fiches Astro, recherche, questions, comparateur, corpus et flux RSS | `validate-content.mjs`, `check-history.mjs` et tests navigateur                |
| Publications des instituts et notices de la Commission des sondages | Registre des notices, terrains et scénarios dans `src/data/`                   | Sondages, graphiques et exports                                     | Validateurs de population, période, question et scénario, recettes de collecte |
| Comptes publics, scrutins et relevés institutionnels                | Séries, scrutins et métadonnées des documents                                  | Indicateurs, votes, exports et collections MCP                      | Tests de schéma, attributions, unités et périodes                              |
| Édition validée                                                     | `dist/build.json`, corpus, index et relations de preuve                        | Site statique et lecteur Go pour REST et MCP                        | Empreintes, attestation, compatibilité des lecteurs et contrôle HTTPS          |

Astro lit les données validées par `src/lib/schema.mjs`. `src/lib/public-exports.mjs`
déclare les jeux publics et `src/lib/api-reference.mjs` décrit le contrat REST.
Le service Go recharge l’édition publiée et utilise les mêmes identifiants. Le
corpus, le site statique et le binaire du service ont des cycles de publication
distincts. La preuve d’activation est la révision effectivement lue.

## Flux RSS

Les abonnements généraux conservent les adresses `/rss.xml` et `/en/rss.xml`.
Chaque page contient au plus 512 Kio de XML encodé en UTF-8. Les liens Atom
`next` et `previous` permettent de parcourir les entrées plus anciennes et de
revenir vers les plus récentes. Les numéros de page peuvent changer à chaque
édition. Utiliser le GUID pour identifier une entrée. Les flux par candidature,
par thème et par type de publication restent indépendants.

## Modifier les données

- Pour une candidature, vérifier le statut à sa source et garder les mêmes identifiants dans les fiches et les liens.
- Pour une source, relever sa publication et sa date de consultation, puis rattacher son identifiant au passage utilisé. Ajouter une origine de veille à `scripts/editorial-origins.json` uniquement si son accès et sa cadence sont établis.
- Pour une correction, conserver les versions publiées et ajouter la nouvelle version. Relier la preuve au millésime documenté. Voir [qualité et fraîcheur des données](../DATA_QUALITY.md).
- Pour une rubrique ou un contrat, vérifier les routes, les usages existants, les champs des exports et les clients avant d’ajouter ou de retirer un accès. Un lien historique nécessite un test de migration. Mettre à jour la documentation et les fixtures avec les sorties attendues.

## Compilation incrémentale

Lors de `npm run build`, les fiches de mesures sont réutilisées par paire
français et anglais. Une modification de portrait, de brève ou de ses
illustrations laisse les fiches indépendantes disponibles. Une modification de
mesure, de version ou de sa traduction invalide la paire correspondante. Le
gabarit, les ressources communes et la réécriture d’une source existante
peuvent imposer un rendu complet. Une fiche témoin par langue permet de mettre
à jour les dates. La révision, les liens, les cartes et la sécurité de toutes les
pages restent contrôlés à chaque édition.

Après génération des cartes avec `npm run og:render`, la commande
`node scripts/build-pages.mjs --full` force le rendu de toutes les fiches.
Le service conserve ses index par édition avec un budget partagé de 6 Mio de
données JSON. Si ce budget est épuisé, la lecture se poursuit sans index en
conservant les limites propres à chaque outil.

## Choisir une recette

- En cours de modification, exécuter `npm run check`, les tests pertinents sous `tests/` et `go test ./...` dans `mcp/` si le service change.
- Avant publication, exécuter `npm run format:check`, `npm run security:audit`, `npm run validate` et `npm run test:e2e`. Le workflow Site vérifie aussi l’historique, l’archive et la parité avec le service.
- Pour une modification de capacité, exécuter `python3 scripts/test-site-growth.py dist --verify-size 20000 --mcp`. Les entrées simulées sont réservées à la recette. Les modes d’extraction et de retour arrière sont testés par `python3 -m unittest discover -s tests/deploy -p test_release.py`.

### Mesurer le service et les clients MCP

Depuis `mcp/`, utiliser une édition extraite et vérifiée avec son `build.json` et
la révision du service construit. Le serveur de recette utilise un port temporaire
sur `127.0.0.1`, un socket Unix et les quotas du service.

```sh
POLRADAR_TEST_SITE=/chemin/edition-extraite go test -tags agentbenchmark \
  -ldflags "-X github.com/bluetouff/polradar/mcp.serviceCommit=$(git rev-parse HEAD)" \
  -run '^TestAgentBenchmarkListener$' -v -timeout 30m
```

La ligne `MCP_READY` indique l’URL et les deux révisions. Depuis la racine,
`scripts/test-client-codex.py --url …` vérifie la découverte et la pagination
sans exécuter de modèle. Le test d’argument invalide utilise une connexion
directe à `127.0.0.1`, avec refus des redirections.
`scripts/test-assistant-codex.py` attend cette URL, `--revision`,
`--revision-service` et `--jeu independant`. Utiliser une instance locale
distincte par mesure si les exécutions sont simultanées.

- `--sonde-seule` mesure les faits littéraux et les sources rendus par le service.
- `--client-base` mesure le choix d’outil et la réponse du modèle avec la session Codex existante.
- Le mode par défaut mesure le client spécialisé, avec ses lectures déterministes, son premier appel et sa normalisation.
- `--traces-brutes artifacts/recette-mcp` conserve les sorties du jeu annoté dans un nouveau dossier ignoré par Git.

Comparer deux versions avec le même jeu, le même barème, le même modèle et le même
mode. Les preuves du service et les réponses du modèle ont des scores distincts.

### Exploiter les collectes

La veille lance le relevé des temps de parole de l’Arcom chaque dimanche à
20 h, heure de Paris. Le passage `arcom` permet aussi une exécution ciblée
depuis Actions. La date de contrôle figure dans le journal des mises à jour.
La page des temps de parole affiche le dernier mois présent dans les fichiers
intégrés. Un contrôle peut réussir sans que l’Arcom ait publié un mois de plus.
La série électorale est accessible séparément depuis cette page.

Le relevé complet vérifie un lot borné d’URL officielles. La file alterne
premiers contrôles et réexamens. Le journal permet de mesurer la part du
catalogue déjà contrôlée. `node scripts/collection-summary.mjs --actionable`
liste les retards, modifications à relire, liens en incident et budgets
signalés lorsque les relevés correspondants sont disponibles localement.
Les modifications d’interprétation et d’attribution restent éditoriales.

### Vérifier les parcours publics

`node scripts/measure-browser-budget.mjs http://127.0.0.1:44321 3 --check`
mesure les pages stratégiques sur une prévisualisation à ce port. Le workflow
Site vérifie les budgets
de transfert et de stabilité visuelle. Les mesures d’affichage et
d’interaction servent de référence pour une même configuration de Chromium.

La couverture documentaire expose les années de publication connues et la
nature des sources. Les repères de suivi des questions distinguent les
propositions, les décisions promulguées, les recommandations
institutionnelles et les applications constatées. Une observation doit
citer une source datée et se rattacher à la décision concernée.

En incident, conserver la dernière version validée et suivre le [retour arrière](../deploy/README.md#retour-arrière).
Le manifeste, les contrôles d’empreintes et l’attestation accompagnent la
restauration. Les secrets d’exploitation relèvent des comptes et environnements
décrits dans la [procédure de publication](../deploy/README.md).
