# Banc documentaire MCP

Le jeu annoté du 24 novembre 2026 contient 200 questions en français dans 26 familles et 197 appels distincts. Il couvre les onze outils de consultation. Chaque cas associe une question, l’appel structuré correspondant, des identifiants, des références, les champs attendus et la réponse à donner quand une donnée manque. Les assertions portent sur des identités, des dates, des quantités, des unités, des passages ou des valeurs nulles.

Les cas de programme s’appuient sur des versions de fiches identifiées. Les cas statistiques contrôlent l’unité, la fréquence et le code de série. Les archives de sondages vérifient aussi les seuils inférieurs à 1 %, les bases de calcul et le statut de la première diffusion. Les cas parlementaires contrôlent les voix individuelles, les mandats, les totaux, la pagination et le filtre Numérique dans les trois institutions. Les cas du Sénat et du Parlement européen distinguent le mandat en vigueur, une séance examinée sans mention et une période extérieure au relevé. [Questions et références versionnées](../mcp/testdata/questions-documentaires.json)

Chaque question est exécutée par le transport MCP local avec les paramètres d’outil fournis. Le score mesure la conformité de la réponse structurée aux assertions et à la révision attendue. En mode verbeux, le rapport indique aussi les cas qui vérifient une adresse de source exacte, les réponses vides et les erreurs attendues. Les percentiles p50 et p95 mesurent le temps de traitement par appel, y compris le chargement du jeu de données au premier usage. L’interprétation libre de la question et la qualité d’une réponse rédigée demandent une évaluation distincte.

Depuis le dossier `mcp/`, sur une édition construite dans `dist/` :

```sh
POLRADAR_TEST_SITE="$(cd ../dist && pwd)" go test -count=1 -run '^TestPublishedBancDocumentaire$' -v .
```

Deux exécutions successives sur l’archive vérifiée de la révision `55212be` ont obtenu **200 réponses conformes sur 200**. Parmi ces questions, 116 vérifient une adresse de source exacte, 14 attendent une réponse vide et 7 attendent une erreur. Le p50 hors réseau était de 277 à 287 µs et le p95 de 1,599 à 1,717 ms. Le lot complet prenait 152 à 162 ms sur le poste de recette. [Archive de référence du 24 novembre 2026](https://github.com/bluetouff/polradar/releases/tag/site-55212bec2404042b87b7ec1f827e8cf2785866bb)

La recette de chaque archive parcourt aussi les identifiants annoncés par la pagination. La matrice de compatibilité utilise l’archive vérifiée de l’édition précédente et exécute chaque version du service sur l’autre version du site. [Test du corpus publié](../mcp/published_test.go) · [Matrice de compatibilité](../scripts/test-mcp-compatibility.py)

## Questions libres à un assistant

Le client Codex découvre les outils du serveur testé et choisit ses appels et leurs paramètres. Il reçoit la question en français et une consigne générale. Les outils attendus, faits de référence et adresses autorisées restent dans le banc. Les seize questions portent notamment sur des attributions, des unités, des périodes, des votes et des dates hors couverture. [Cas du benchmark](../mcp/testdata/questions-assistant.json)

Le score vérifie l’outil et les paramètres qui ont permis de récupérer le bon relevé, les révisions déclarées par celui-ci, les valeurs citées dans la réponse et la reconnaissance des données absentes. Une citation doit correspondre à une adresse de référence et être étayée par le relevé obtenu. Les pages ajoutées à un PDF sont contrôlées lorsqu’elles figurent dans les références. Les valeurs supplémentaires, les liens sans appui et une réponse affirmative sur une donnée manquante font échouer le cas. Le barème utilise des équivalences explicites pour les valeurs courtes. Les formulations qui dépassent le barème appellent une relecture sémantique.

La commande utilise une session ChatGPT déjà ouverte dans Codex CLI. Chaque question ouvre un tour éphémère avec Polradar comme seul MCP et le shell désactivé. Les deux révisions à tester sont fournies sur la ligne de commande. Le rapport affiche le score de chaque cas, les outils appelés, les volumes de jetons et les durées, sans conserver les transcriptions. Pour reproduire le test sur l’édition observée le 24 novembre 2026, lorsque ces révisions sont servies, exécuter la commande ci-dessous depuis la racine du dépôt.

```sh
python3 scripts/test-assistant-codex.py \
  --revision 01afe20748aac995eeb4766f77a0bcfa1dd65305 \
  --revision-service e7ff2abc67b6f6d6f394aa67119a63b9764280a8
```

L’option `--cas` limite l’exécution à une question annotée. Les tests unitaires du barème s’exécutent sans session Codex. [Tests du barème](../tests/deploy/test_assistant_codex.py)

### Mesure du 24 novembre 2026

Les deux passages ont utilisé Codex CLI 0.169.1 et `gpt-6.2-sol` avec le site `01afe20` et le service `e7ff2ab`. L’assistant a trouvé le bon relevé dans les quatre cas à chaque passage. Le premier, avec une consigne de format plus courte, a obtenu 0 cas entièrement conformes sur 4 et une médiane de 16,567 s. Il a reconnu l’absence de donnée. Le deuxième utilise la consigne de valeurs courtes documentée ci-dessus.

| Question                    | Faits conformes et cités | Appels MCP |    Durée |
| --------------------------- | -----------------------: | ---------: | -------: |
| Vote sur la cybersécurité   |                      2/2 |          3 | 13,732 s |
| Attribution de Fret SNCF    |                      2/2 |          3 | 11,458 s |
| Seuil du sondage OpinionWay |                      2/2 |         18 | 20,220 s |
| Séance hors du registre     |                      0/1 |          3 | 13,615 s |

Le deuxième passage a obtenu **3 cas conformes sur 4**, six faits corrects et cités sur sept et une médiane de 13,674 s. Toutes les adresses données étaient étayées. Pour la séance hors registre, le statut d’indisponibilité a été reconnu. La valeur donnée pour le motif est restée hors du barème. Le code de sortie de cette exécution est 1. Les durées comprennent le lancement du client, l’inférence et les appels au service. [Documentation du MCP public](https://polradar.fr/mcp/documentation/)

### Première recette de la version 1.5

Sur le lot du 26 novembre construit localement à partir de `3222083`, le banc structuré compte **204 cas conformes sur 204**, 201 appels distincts et 29 familles. Parmi ces cas, 119 exigent une adresse exacte, 15 une réponse vide et 7 une erreur. La réponse JSON-RPC médiane mesure 4 156 octets, le 95e percentile 9 555 octets. Le service répond localement en 645 µs au p50 et 5,742 ms au p95 pour cette exécution. Les nouvelles questions vérifient les preuves dans la réponse de recherche et la localisation des données par série, date de terrain et page de notice.

Codex CLI 0.169.1 et `gpt-6.2-sol` ont reçu cinq questions sans nom d’outil ni paramètres. Le binaire local testait le même corpus de travail. Les appels passaient par le transport HTTP du service, sans clé API.

| Question                             | Faits conformes et cités | Appels MCP |    Durée | Jetons d’entrée, dont cache |
| ------------------------------------ | -----------------------: | ---------: | -------: | --------------------------: |
| Vote sur la cybersécurité            |                      2/2 |          5 | 17,373 s |             70 610 (50 304) |
| Attribution de Fret SNCF             |                      2/2 |          2 | 15,581 s |             75 613 (54 144) |
| Seuil du sondage OpinionWay          |                      2/2 |          2 | 15,400 s |             73 003 (51 584) |
| Séance hors du registre              |                      0/1 |          3 | 13,124 s |             53 942 (31 488) |
| Priorités pour la taille des classes |                      2/2 |          1 | 15,884 s |             55 259 (43 904) |

Le barème valide **4 réponses sur 5**, avec **2 appels médians** et aucune adresse hors référence. Le client reconnaît la séance non couverte et cite le registre. Son libellé « Séance du 18 mars 2024 hors couverture » sort des valeurs attendues. Le seuil OpinionWay passe de 18 à 2 appels entre les deux passages observés. Un premier essai local avait donné deux tours indisponibles et une étiquette de révision absente dans le binaire de test. Le tableau utilise l’exécution après correction de cette étiquette. Il décrit cinq questions et un client. Le SDK Go a aussi exercé les deux versions du protocole. [Questions libres](../mcp/testdata/questions-assistant.json)

### Contre-audit du 26 novembre 2026

Les deux passages utilisent Codex CLI 0.169.1 et `gpt-6.2-sol`, sur le corpus `867cd06`. Le barème reconnaît les différentes formulations d’une séance hors du registre et contrôle toute date donnée dans le motif. Les chemins annotés permettent aussi d’exiger un poste précis d’un tableau.

| Passage                               | Questions conformes | Faits corrects et cités | Appels médians | Résultats MCP médians, octets | Durée médiane |
| ------------------------------------- | ------------------: | ----------------------: | -------------: | ----------------------------: | ------------: |
| 1.5 publique, cinq questions communes |                 5/5 |                     9/9 |              2 |                        10 652 |      15,436 s |
| 1.6 locale, mêmes questions           |                 5/5 |                     9/9 |              2 |                         8 673 |      15,149 s |
| 1.6 locale, banc étendu               |               10/16 |                   17/25 |              2 |                       9 605,5 |      19,162 s |

Le cas OpinionWay passe de deux appels à un. Les six échecs du banc étendu contiennent dix citations hors référence et deux faits supplémentaires. Les onze annotations ajoutées ont chacune été rapprochées du relevé attendu sur le service public 1.5 par appel structuré. Les durées incluent l’inférence, le lancement du client et des transports différents entre les deux passages. Le volume représente les résultats sérialisés MCP. Le banc structuré sur archive du lot atteint 208/208. [Cas annotés et références](../mcp/testdata/questions-documentaires.json)

### Parité de la recherche

Sur les mêmes données `867cd06`, seize cas communs vérifient les concepts, les auteurs et le premier résultat attendu. Le Web passe de 13/16 à 16/16 et le MCP de 12/16 à 16/16. Les quinze requêtes positives retrouvent le résultat attendu en tête des deux surfaces. Le jeu Web tenu à l’écart de ce réglage reste à 28/30. [Cas communs](../mcp/testdata/recherche-commune.json) · [Lexique partagé](../mcp/lexique-recherche.json)

```sh
node scripts/benchmark-recherche.mjs dist --commun
(cd mcp && POLRADAR_TEST_SITE="$(cd ../dist && pwd)" go test -run '^TestPublishedRechercheCommune$' -count=1 -v .)
```

### Comparaison du 26 au 27 novembre

La même série de 16 questions et le même barème ont été utilisés avec Codex CLI 0.169.1 et `gpt-6.2-sol`. Le site et le service publics étaient à `85ffdf8`. La première recette du 27 utilise l’archive et le service de travail construits sur cette base avant l’ajout du dossier législatif sur l’aide à mourir. Le transport de recette passe par HTTP local et le même gestionnaire Go.

| Exécution                    | Questions entièrement conformes | Durée médiane |
| ---------------------------- | ------------------------------: | ------------: |
| Production MCP 1.6.2         |                           10/16 |      14,249 s |
| Version locale intermédiaire |                           11/16 |      14,454 s |
| Second essai local           |                            9/16 |      14,184 s |

Le premier essai local donne 23 faits exacts sur 25, dont 18 correctement cités. Le second en donne 22, dont 15 correctement cités. Les cinq écarts communs concernent le libellé de l’absence d’un vote le 18 mars 2024, les dates Élabé, la réunion de Lille, la citation d’une version de retraite et la périodicité d’un chiffrage Lisnard. Le second relevé ajoute le repère juridique sur le chiffrement et les citations d’un amendement européen. Le vote du Sénat sur les retraites est conforme sur les deux essais locaux. Il demande respectivement 20 et 29 appels.

Le moteur traitait la date de diffusion d’un sondage comme une date de terrain quand la question mentionnait les deux. Le test ajouté exige que la question sur la diffusion du 29 août restitue le début et la fin du terrain, du 26 au 28 août, avec la notice. Les deux scores libres ci-dessus précèdent cette correction. [Notice de la Commission des sondages](https://www.commission-des-sondages.fr/notices/files/notices/2026/aout/10245-pres-iv-elabe-29-aout.pdf#page=1)

Après correction, la réponse documentaire passe ce test. Lors du nouvel essai libre ciblé, le client a interrogé la collection des sondages. Il a donné les deux dates attendues. Le cas échoue encore sur le relevé choisi, les citations et un fait supplémentaire.

Le banc structuré sur l’archive locale vérifie 208 cas sur 208. Le catalogue Web obtient 100 cas conformes sur 100 sur ses requêtes annotées. Les 16 cas de recherche communs au Web et au MCP passent également. [Annotations du banc libre de régression](../mcp/testdata/questions-assistant.json)

Pour réexécuter le banc public, fournir les deux révisions servies à `scripts/test-assistant-codex.py`. L’option `--url` accepte aussi un endpoint de recette `/api/mcp` sur `127.0.0.1`. Ce dernier doit être installé avec les paramètres de transport de l’environnement testé.

### Jeu indépendant du 27 novembre 2026

Les 100 questions demandent 124 faits dans quatorze familles. Les annotations indiquent la pièce, le passage, l’édition, la difficulté et les formulations acceptées. Les faits sont rapprochés des programmes, des notices, des textes réglementaires, des comptes publics et des relevés de l’Assemblée nationale. Une question qui porte sur les limites du registre se vérifie dans son index de couverture. [Questions et annotations](../mcp/testdata/questions-assistant-independant.json)

Le client reçoit la question et le format de réponse. Il choisit ses outils et leurs paramètres. Le contrôle rapproche chaque fait de ses propres pièces et des adresses effectivement fournies au cours du tour. Lorsqu’une référence vise un document entier, un passage de ce document transmis par l’outil est accepté. Une page PDF explicitement annotée reste un repère distinct. Les tours interrompus et les réponses exploitables ont des compteurs distincts.

L’option `--jeu independant` sélectionne ce corpus de questions. La sortie enregistre son empreinte SHA-256, le client, le modèle et les deux révisions. `--parallele 2` permet deux tours simultanés sur le serveur de recette local. La recette publique procède une question à la fois.

Le 27 novembre, Codex CLI 0.169.1 et `gpt-6.2-sol` ont interrogé le MCP de recette sur l’archive et le service `51a2ffd`. Empreinte du jeu `9a983d0aa81a691806dc68e33e5fb6496a39f997c037afe53f323b06c50b52f7`. Une première passe a laissé 48 tours sans réponse exploitable. La reprise de ces 48 tours à deux de front a fourni une réponse pour chacun. Les résultats ci-dessous conservent les premières réponses exploitables des 100 cas.

| Famille            | Questions | Conformes | Faits corrects et cités |
| ------------------ | --------: | --------: | ----------------------: |
| Programmes         |        31 |         6 |                   10/40 |
| Budgets            |         2 |         1 |                     1/3 |
| Attributions       |         3 |         0 |                     0/3 |
| Votes              |        21 |        13 |                   21/30 |
| Sondages           |        12 |         8 |                   11/15 |
| Candidatures       |         1 |         0 |                     0/1 |
| Droit              |        12 |         2 |                    2/12 |
| Économie           |         6 |         3 |                     3/6 |
| Agenda             |         2 |         0 |                     0/2 |
| Débats             |         2 |         1 |                     1/3 |
| Territoires        |         2 |         0 |                     0/2 |
| Comparaisons       |         1 |         0 |                     1/2 |
| Financements       |         1 |         1 |                     1/1 |
| Données manquantes |         4 |         0 |                     0/4 |
| **Total**          |   **100** |    **35** |              **51/124** |

Le client a vu une pièce attendue dans 67 cas, a donné 58 valeurs conformes et a produit 45 citations hors des références autorisées. Il a reconnu les quatre absences attendues. Les formulations ou citations de ces quatre abstentions restent en échec. La durée médiane est de 16,004 secondes pour quatre appels MCP médians. Les durées incluent le lancement du client et le traitement par le modèle. Le barème rapproche les valeurs de leurs pièces et les compare comme un ensemble. La mesure couvre ce client, ce modèle et cette édition.

La recette de régression de la même édition donne 11 réponses entièrement conformes sur 16. Dans le lot local suivant, la réponse sur les dates de terrain regroupe les scénarios d’une même enquête. La réponse sur un scrutin de l’Assemblée ajoute les totaux demandés et l’issue d’après le relevé officiel. Le test de transport vérifie la compatibilité et les tests documentaires sur archive contrôlent ces deux parcours. Le score du jeu indépendant correspond à la version antérieure à ces changements.

### Rejeu public après activation de `9745e0d`

Le 27 novembre 2026, les 16 questions de régression ont été posées une à une au MCP public. Le site et le service signalaient tous deux `9745e0da86ef6d91fef1649c1b1999d0418a5f43`. Codex CLI 0.169.1 et `gpt-6.2-sol` ont obtenu **12 réponses conformes sur 16**, 20 faits corrects et cités sur 25, trois appels MCP médians et une durée médiane de 17,704 s. [Questions et références](../mcp/testdata/questions-assistant.json)

| Cas                    | Écart observé                                                                                                                                                                                                        | Correction                                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Terrain Élabé          | Le banc imposait le scénario Philippe et comptait la réponse « non » comme un fait supplémentaire. Le scénario Attal de la même enquête fournissait les deux dates et la notice attendues.                           | L’identifiant d’enquête, la date de diffusion, les dates de terrain et la notice doivent concorder. La réponse à la question fermée est évaluée séparément. |
| Réunion de Lille       | L’export plaçait le 23 novembre dans le champ réservé à la date de la réunion. Le banc rejetait la page Polradar pour la date de publication de la brève.                                                            | La date annoncée est le 11 décembre. La brève reste publiée le 24 novembre. Chaque date a sa propre preuve.                                                 |
| Retraites, version 1   | La citation pointait vers l’ancre de la version 1 fournie par l’outil. Cette adresse manquait dans les références autorisées.                                                                                        | Accepte l’ancre exacte de la première version. La fiche rend le texte historique et garde le lien vers le programme.                                        |
| Affectation de Lisnard | Le client a donné le caractère annuel à terme et mentionné la montée en charge, avec la source présentée dans le relevé. Le barème ne reconnaissait que des formulations plus courtes et le document de répartition. | Accepte les formulations qui conservent la périodicité et les pièces déjà rattachées au relevé qui documentent la trajectoire.                              |

La nouvelle évaluation des quatre sorties publiques conservées confirme trois réponses supplémentaires. Le cas de Lille reste en échec sur les données publiées au moment du passage. La brève corrigée, ses références et le relevé distinguent la date documentaire enregistrée, la date de l’événement et celle de publication sur Polradar. Dans la collection `breves`, `evenement` vaut `null` quand la date de l’événement n’est pas établie. `dateDocumentaire` se lit avec `typeDateDocumentaire`. Les annonces de Carros et de l’espace Charenton ont aussi été vérifiées sur leurs sources et datées du 28 novembre. [Annonce de Lille](https://npa-revolutionnaires.org/articles/reunion-publique-a-lille-avec-selma-labib-et-gael-quirante) · [Annonce de Carros](https://upr.fr/actualites/reunion-publique-de-francois-asselineau-a-carros-06-le-28-11-2026) · [Annonce de l’espace Charenton](https://npa-revolutionnaires.org/articles/samedi-28-novembre-conference-de-presse-et-meeting-du-npa-r-de-lancement-de-campagne-selma-labib-une-candidate-ouvriere-et-revolutionnaire-pour-en-finir-avec-le-capitalisme) · [Trajectoire budgétaire](https://www.unenouvelleenergie.fr/david-lisnard-au-crayon-letat-providence-est-mort-il-faut-inventer-un-nouveau-modele/) · [Périodicité](https://www.unenouvelleenergie.fr/questions/quel-candidat-veut-reduire-les-depenses-publiques/)

La première recette locale a obtenu 15 réponses conformes sur 16. Le client est passé par le catalogue général des budgets pour la question sur l’affectation de Lisnard. `polradar_answer` consulte désormais les fiches d’affectation pour les questions sur l’horizon des économies annoncées. Il fournit la période telle qu’elle figure dans la fiche, avec ses sources. La reprise ciblée a obtenu la bonne pièce et une réponse citée en deux appels.

Un deuxième passage local a révélé un défaut de recherche du vote nominatif de Bruno Retailleau au Sénat. Le moteur rapproche désormais « budget rectificatif de la Sécurité sociale » de l’intitulé du scrutin sur l’article. Il vérifie l’institution, la date et le numéro de l’article. Les motions et amendements ont leur propre intitulé. Le barème accepte aussi la formulation « 18 mars 2024 hors couverture du registre » quand le relevé du Parlement européen confirme cette absence. [Scrutin du Sénat du 8 mars 2023](https://www.senat.fr/scrutin-public/2022/scr2022-233.html)

Le rejeu final sur l’archive et le service de travail, construits sur `9745e0d` avec ces correctifs locaux, donne **16 réponses conformes sur 16** et **26 faits corrects et cités sur 26**. Les deux tours simultanés en recette donnent deux appels MCP médians et une durée médiane de 15,383 s. Le banc structuré valide les 208 cas de l’archive de travail et les 204 cas applicables à l’archive de compatibilité `abc3846`.

### Relecture des deux passages publics après activation de e73efa5

Le 27 novembre 2026, deux exécutions ont utilisé Codex CLI 0.169.1 et le modèle `gpt-6.2-sol`, avec le site `79c9487e2725aebf6672440f1d06f4127ad13b41` et le service `e73efa5b6aa36e72ec59f6e29558ee9768713757`. Les questions ont été posées une à une.

| Passage | Barème au lancement | Après relecture des mêmes sorties | Faits exacts et cités après relecture | Tours indisponibles | Appels MCP médians | Durée médiane |
| ------- | ------------------: | --------------------------------: | ------------------------------------: | ------------------: | -----------------: | ------------: |
| 1       |               14/16 |                             15/16 |                                 25/26 |                   1 |                  2 |      14,042 s |
| 2       |               15/16 |                             16/16 |                                 26/26 |                   0 |                  3 |      16,398 s |

Le premier passage décrit l’IPCH comme un pourcentage de variation sur douze mois, publié chaque mois. Le barème accepte cette précision lorsque la série porte le filtre de variation annuelle `RCH_A`. Le second passage cite la page 1 de la notice Élabé, qui porte les dates de terrain et de diffusion. Le cas autorise désormais ce repère exact. Une autre page, une période de variation erronée ou une adresse sans preuve font encore échouer le cas. [Métadonnées IPCH d’Eurostat](https://ec.europa.eu/eurostat/cache/metadata/en/prc_hicp_esms.htm) · [Notice Élabé, page 1](https://www.commission-des-sondages.fr/notices/files/notices/2026/aout/10245-pres-iv-elabe-29-aout.pdf#page=1)

La réévaluation utilise les réponses et preuves conservées pour les deux écarts de barème. Le tour indisponible du premier passage reste en échec et sa cause précise est inconnue. Les deux scores d’origine figurent dans le tableau.

### Comparer un passage public à une recette

| Jeu               | Questions | Familles | Assertions ou faits                    | Usage                                                                   |
| ----------------- | --------: | -------: | -------------------------------------- | ----------------------------------------------------------------------- |
| Documentaire      |       208 |       30 | Champs et références annotés par appel | Vérifier la réponse du moteur à paramètres fixes                        |
| Régression libre  |        16 |       15 | 26 faits, dont 1 motif d’absence       | Mesurer la sélection d’outils, les valeurs et les preuves               |
| Indépendant libre |       100 |       14 | 124 faits, dont 4 motifs d’absence     | Estimer la généralisation à des questions tenues à l’écart des réglages |

Le jeu indépendant consacre 52 questions aux programmes et aux votes. Son résultat global décrit ce mélange. Les familles à un ou deux cas appellent une lecture par cas. Pour comparer deux services à périmètre constant, rejouer avec la même archive de données, les mêmes cas, le même barème, le même client et le même modèle. Utiliser un seul tour à la fois dans les deux environnements. Si les archives diffèrent, le résultat combine l’effet des données et celui du service.

Les commandes suivantes s’exécutent depuis la racine du dépôt. Préciser l’endpoint `/api/mcp` du serveur de recette déjà accessible sur la boucle locale dans `POLRADAR_RECETTE_URL`.

```sh
prod=$(curl -fsS --max-time 10 https://polradar.fr/api/v1/corpus) &&
python3 scripts/test-assistant-codex.py \
  --jeu regression \
  --revision "$(printf '%s' "$prod" | jq -er '.revisionDuSite')" \
  --revision-service "$(printf '%s' "$prod" | jq -er '.revisionDuService')" \
  > banc-production.jsonl

recette=$(curl -fsS --max-time 10 "${POLRADAR_RECETTE_URL%/api/mcp}/api/v1/corpus") &&
python3 scripts/test-assistant-codex.py \
  --jeu regression \
  --url "$POLRADAR_RECETTE_URL" \
  --revision "$(printf '%s' "$recette" | jq -er '.revisionDuSite')" \
  --revision-service "$(printf '%s' "$recette" | jq -er '.revisionDuService')" \
  > banc-recette.jsonl
```

L’en-tête JSONL consigne l’heure UTC, les révisions, la surface, le client, le modèle, le délai de 55 s par tour et les empreintes du jeu, du barème et de sa référence documentaire pour la régression. Le bilan compte tous les cas et faits attendus, y compris ceux des tours indisponibles. Les médianes utilisent les tours exploitables. La précision des citations est la proportion d’adresses admises parmi les adresses fournies. Le nombre de faits exacts et cités mesure aussi l’exhaustivité des réponses.

Le banc compare la paire de révisions annoncée par le MCP avant et après le passage, puis dans chaque enveloppe. Le client transmet la révision attendue aux outils compatibles. Une bascule ou l’impossibilité de confirmer l’édition produit un bilan `passage_valide: false` et le code de sortie 2. Reprendre les deux révisions servies avant de rejouer le jeu entier.

Les motifs d’exécution séparent le délai dépassé, un échec de lancement ou de sortie du client, une trace incomplète ou illisible, une action hors recette et une réponse illisible. Ils décrivent où le contrôle s’est interrompu. Le JSONL contient les codes et les mesures. Les réponses, traces et sorties d’erreur du client restent éphémères.

### Mesure appariée du 28 novembre 2026

Les deux passages ont utilisé l’édition de données `26848777017f19b253392e0c5a93ab049c5cfd18`, Codex CLI 0.171.0-alpha.13.2, le modèle `gpt-6.2-sol` et un seul tour à la fois. Le service de production était `b526d49`, celui de recette `acff58a`. Le jeu de recette ajoute deux chemins de preuve par `polradar_answer` pour l’inflation et le chômage. Les questions, valeurs, documents de référence et chemins historiques sont identiques. Les seize réponses publiques sont conformes selon les chemins déjà en place.

| Surface    | Cas conformes | Faits exacts | Faits exacts et cités | Citations admises | Tours indisponibles | Appels MCP médians | Durée médiane |
| ---------- | ------------: | -----------: | --------------------: | ----------------: | ------------------: | -----------------: | ------------: |
| Production |         16/16 |        26/26 |                 26/26 |             27/27 |                   0 |                2,5 |      15,301 s |
| Recette    |         15/16 |        26/26 |                 24/26 |             26/28 |                   0 |                  2 |      14,671 s |

En recette, le tour sur les effectifs par classe donne les deux priorités exactes. Il cite le bon programme mais s’arrête sur la recherche sans le mode de preuves ni l’appel à la fiche. Un appel direct à la réponse documentaire pour cette question renvoie `sans-resultat` dans les deux versions. Le score conserve l’échec de récupération des preuves. [Fiche sur les effectifs par classe](https://polradar.fr/mesures/melenchon-education-2/#version-3)

Dans ces deux passages, la question Farandou passe de six appels à deux et celle de Lille de trois à deux. La question sur l’unité et la fréquence de l’IPCH prend deux appels dans les deux passages. Les appels et durées mesurent un parcours de client par cas. L’agent choisit ses outils à chaque tour.

### Sous-échantillon du jeu indépendant

Avant le passage, cinq familles ont été retenues pour couvrir agenda, attributions, données manquantes, sondages et votes. Le premier identifiant lexical de chaque famille donne `agenda-premier-tour`, `pp-cir-recentrage`, `lacune-autorisation-fin-de-vie`, `poll-cluster-deux-bases` et `an-6319`. Les mêmes cas et le même barème ont été utilisés sur les deux surfaces.

Le site public a servi `830c631` au dernier tour, `lacune-autorisation-fin-de-vie`. Le garde de révision a invalidé ce tour pour l’édition attendue. Les scores bruts sont 1/5 en production et 2/5 en recette. Sur les quatre paires à édition identique, la production obtient **1/4 et 2 faits exacts et cités sur 6**. La recette obtient **2/4 et 4 faits exacts et cités sur 6**. Chacune valide le scrutin. La recette valide aussi les deux effectifs Cluster17 et leurs références. Les deux passages échouent à ramener le passage attendu sur le crédit d’impôt recherche et la date du premier tour. [Cas du jeu indépendant](../mcp/testdata/questions-assistant-independant.json)

Le passage compare quatre questions hors réglage. L’estimation de généralisation demande un passage complet sur le jeu indépendant à révision constante.

### Preuve versionnée des bénéficiaires

Le cas des effectifs par classe accepte aussi une réponse directe de `polradar_answer`. Ce parcours exige la version 3 de la fiche attribuée à Jean-Luc Mélenchon, le champ « Bénéficiaires » dans son intégralité, son lien de preuve vers la fiche versionnée et le repère exact du passage sur les effectifs. Les deux parcours existants restent utilisables avec `polradar_search` en mode preuves ou `polradar_measure`. Le test vérifie que les bonnes valeurs citées restent insuffisantes lorsque la version, le passage ou la preuve liée au champ manque. [Fiche versionnée](https://polradar.fr/mesures/melenchon-education-2/#version-3) · [Passage du programme](https://melenchon2027.fr/programme/livre/le-gout-du-futur-aux-nouvelles-frontieres-de-l-humanite/chapitre2#:~:text=R%C3%A9duire%20partout%20les%20effectifs%20par%20classe)

## Scrutins numérotés et dates annoncées du scrutin présidentiel

Sur l’archive vérifiée `363dee5`, le service `aa78144` conserve les 208 réponses conformes du banc structuré. La recette REST et MCP vérifie aussi le résultat et les chiffres tirés du relevé officiel pour treize numéros de scrutins. Un numéro réutilisé demande une date ou une législature. Les tests exercent les incompatibilités de sujet, de date et d’institution. [Recette des scrutins numérotés](../mcp/answer_numbered_votes_test.go)

Le cas indépendant `an-8419` associe le numéro à une stratégie contre l’antisémitisme. Le compte rendu de l’Assemblée donne pour objet une stratégie de lutte contre les maladies cardio-neuro-vasculaires, avec 462 voix pour, zéro contre et zéro abstention. Le jeu reste versionné avec sa formulation d’origine. La recette de transport vérifie la réponse vide quand le sujet est incompatible et les chiffres du scrutin lorsque son objet est correct. [Scrutin officiel n° 8419](https://www.assemblee-nationale.fr/dyn/17/scrutins/8419)

Le service `e7a6980` lit les dates annoncées dans l’export de l’agenda, à partir des mêmes entrées que la page du calendrier. Chaque fait indique la date du tour, le passage du compte rendu et la date de publication du document. La recette couvre les deux tours, une autre année, une date d’annonce incompatible, une date impossible, le vote anticipé dans certains territoires et la compatibilité avec une archive antérieure. [Calendrier et démarches](https://polradar.fr/reperes/#dates-scrutin) · [Annonce du Conseil des ministres](https://www.elysee.fr/emmanuel-macron/2026/07/01/compte-rendu-du-conseil-des-ministres-du-mercredi-1er-juillet-2026) · [Recette des dates](../mcp/answer_election_dates_test.go)

Le service `294b55d` rattache certaines formulations sur un vote envisagé à la proposition qui le décrit. Il retrouve aussi les mécanismes de financement décrits dans un programme quand la demande porte sur leur fonctionnement. Cinq formulations nouvelles retrouvent leur fiche et leur preuve, contre zéro avant ce lot, sur la même archive `363dee5`. Les contrôles conservent le parcours parlementaire et les demandes de montants. Ils vérifient aussi l’attribution d’une proposition collective à Nouvelle Énergie. Une question plus longue sur le financement des écoles après la suppression de la carte scolaire reste sans réponse précise. [Recette des engagements](../mcp/answer_commitment_test.go)

Le service `43f0803` retrouve aussi le statut et sa source à partir des questions sur le maintien ou le retrait d’une candidature. La recette vérifie ces deux formulations sur l’archive `e7a6980` et contrôle la présence de la date de retrait uniquement lorsqu’elle figure dans le registre. [Recette du statut](../mcp/answer_candidate_test.go)

## Jeu indépendant du 1er décembre 2026

Le client Codex CLI 0.171.0-alpha.13.2 avec `gpt-6.2-sol` a exécuté les 100 questions en français, à un tour simultané. Le site `363dee5` a été extrait et vérifié avant le passage. Le service `aa78144` et les deux révisions sont restés fixes. Le client a découvert les outils et choisi ses appels. L’empreinte du jeu est `9a983d0aa81a691806dc68e33e5fb6496a39f997c037afe53f323b06c50b52f7` et celle du barème `cafc18102573aa4c65fcf3a0be63ca33c7c487a924233d7fe3b04fce3eba9b98`. [Jeu indépendant](../mcp/testdata/questions-assistant-independant.json)

| Mesure                                     | Résultat |
| ------------------------------------------ | -------: |
| Cas entièrement conformes                  |   51/100 |
| Cas conformes hors annotation erronée 8419 |    51/99 |
| Cas avec une pièce attendue retrouvée      |   86/100 |
| Faits conformes                            |   79/124 |
| Faits exacts et cités                      |   71/124 |
| Citations admises                          |   99/128 |
| Tours exploitables                         |   99/100 |
| Durée médiane des tours exploitables       | 17,808 s |
| Appels MCP médians                         |        4 |

Les questions de programmes atteignent 15/31, les votes 16/21, les sondages 7/12, le droit 4/12 et les dates du scrutin 0/2. Le client reconnaît les quatre absences de données. Le barème invalide leurs citations. Un tour dépasse le délai du client de 55 s. Les chiffres mesurent cette combinaison de corpus, de service et de client. Les lots ultérieurs sur le calendrier, les engagements et le statut des candidatures ont leurs propres recettes sur archive.

Pour reproduire le passage, utiliser la même archive, le même service en recette locale et le jeu de tests à la révision indiquée.

```sh
python3 scripts/test-assistant-codex.py \
  --jeu independant \
  --url "$POLRADAR_RECETTE_URL" \
  --revision 363dee5e8ad19613cfbd76a3a6dca308720e411a \
  --revision-service aa781444d09297c9f9ce7c37ab61053c6d337123
```

### Second passage du jeu indépendant

Le site et le service `99e3eda` ont été testés sur une archive reconstruite, extraite et vérifiée. Le client, son modèle, le jeu, le barème et le délai de 55 secondes sont identiques au premier passage. La révision du corpus diffère, notamment sur les références juridiques et l’agenda. Les écarts mesurent les deux configurations observées.

| Mesure                                     | Premier passage | Second passage |
| ------------------------------------------ | --------------: | -------------: |
| Cas entièrement conformes                  |          51/100 |         55/100 |
| Cas conformes hors annotation erronée 8419 |           51/99 |          55/99 |
| Cas avec une pièce attendue retrouvée      |          86/100 |         88/100 |
| Faits conformes                            |          79/124 |         85/124 |
| Faits exacts et cités                      |          71/124 |         74/124 |
| Citations admises                          |          99/128 |        103/130 |
| Tours exploitables                         |          99/100 |        100/100 |
| Durée médiane des tours exploitables       |        17,808 s |       16,657 s |
| Appels MCP médians                         |               4 |              3 |

Treize questions deviennent conformes et neuf cessent de l’être. Le droit passe de 4 à 9 sur 12, l’agenda de 0 à 1 sur 2 et l’économie de 2 à 3 sur 6. Les programmes passent de 15 à 13 sur 31 et les financements de 1 à 0 sur 1. Les votes restent à 16 sur 21, les sondages à 7 sur 12. Dans 33 des 45 échecs du second passage, le client avait retrouvé au moins une des pièces attendues. Les quatre absences sont reconnues. Aucune ne passe la vérification conjointe de la formulation et de la citation.

```sh
python3 scripts/test-assistant-codex.py \
  --jeu independant \
  --url "$POLRADAR_RECETTE_URL" \
  --revision 99e3edacefda2ddc4ae4297c6d831fc579150163 \
  --revision-service 99e3edacefda2ddc4ae4297c6d831fc579150163
```

### Recettes ciblées sur les mêmes pièces

Le service `99e3eda` retrouve les huit fiches attendues sur huit formulations naturelles supplémentaires à partir de l’archive `363dee5`, contre zéro avec `409f7af`. Neuf contrôles sur neuf passent, contre cinq, en particulier sur l’auteur, la portée et les précisions insuffisantes. Le jeu distinct de seize questions conserve son score de 10/16 à ce stade. [Recette des formulations](../mcp/answer_programme_language_test.go)

Le service `4080237` consulte le registre des signatures dans l’export du corpus quand une question vise un parti ou un groupe parlementaire. Il exige un passage associé à une signature documentée. Il demande une précision pour « RN » seul. Sur l’archive `363dee5`, les six cas positifs et les huit contrôles passent en REST et MCP. Le jeu distinct de seize questions passe de 10/16 à 13/16, avec trois questions encore non résolues. Le test collectif passe aussi avec le détecteur de courses de données. [Recette des signatures](../mcp/answer_collective_programme_test.go)

Le service `8bfa619` retrouve le mécanisme de financement après une réforme lorsque la même fiche documente les deux éléments. Il conserve les contraintes de lieu, de date et de bénéficiaires. Il distingue le mécanisme décrit d’une demande de montant ou de barème. Sur `363dee5`, quatre formulations passent en REST et MCP, contre zéro, et les sept contrôles restent conformes. Après les deux corrections d’attribution et de financement, le jeu de régression atteint 14/16. [Recette des mécanismes de financement](../mcp/answer_funding_reform_test.go)
