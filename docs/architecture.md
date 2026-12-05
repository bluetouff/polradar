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

## Modifier les données

- Pour une candidature, vérifier le statut à sa source et garder les mêmes identifiants dans les fiches et les liens.
- Pour une source, relever sa publication et sa date de consultation, puis rattacher son identifiant au passage utilisé. Ajouter une origine de veille à `scripts/editorial-origins.json` uniquement si son accès et sa cadence sont établis.
- Pour une correction, conserver les versions publiées et ajouter la nouvelle version. Relier la preuve au millésime documenté. Voir [qualité et fraîcheur des données](../DATA_QUALITY.md).
- Pour une rubrique ou un contrat, vérifier les routes, les usages existants, les champs des exports et les clients avant d’ajouter ou de retirer un accès. Un lien historique nécessite un test de migration. Mettre à jour la documentation et les fixtures avec les sorties attendues.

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
sans exécuter de modèle. `scripts/test-assistant-codex.py` attend cette URL,
`--revision`, `--revision-service` et `--jeu independant`. Utiliser une instance
locale distincte par mesure si les exécutions sont simultanées.

- `--sonde-seule` mesure les faits littéraux et les sources rendus par le service.
- `--client-base` mesure le choix d’outil et la réponse du modèle avec la session Codex existante.
- Le mode par défaut mesure le client spécialisé, avec ses lectures déterministes, son premier appel et sa normalisation.
- `--traces-brutes artifacts/recette-mcp` conserve les sorties du jeu annoté dans un nouveau dossier ignoré par Git.

Comparer deux versions avec le même jeu, le même barème, le même modèle et le même
mode. Les preuves du service et les réponses du modèle ont des scores distincts.

En incident, conserver la dernière version validée et suivre le [retour arrière](../deploy/README.md#retour-arrière).
Le manifeste, les contrôles d’empreintes et l’attestation accompagnent la
restauration. Les secrets d’exploitation relèvent des comptes et environnements
décrits dans la [procédure de publication](../deploy/README.md).
