# Capacité de recherche, publication et MCP

Relevé du 28 novembre 2026. Les requêtes publiques ont observé le site `830c631` et le service MCP `b526d49`. Le profil de publication et les simulations de recherche utilisent la recette `5eb1a86`, avec 9 560 entrées et le même SHA-256 pour l’index de recherche que le site public observé. [Révisions servies](https://polradar.fr/api/v1/corpus) · [État de référence](next-level-baseline.md)

## Le coût de recherche se voit déjà au premier usage

Le formulaire charge l’index général au premier filtrage qui le nécessite. Il vérifie le SHA-256 annoncé dans le HTML avant de décoder le JSON. Les filtres et les frappes suivantes utilisent ce même index. Le traitement s’effectue sur le fil principal du navigateur. La première recherche non vide calcule les jetons des fiches traversées et les garde dans une `WeakMap`. Les suivantes repartent des entrées, filtrent, évaluent les correspondances et trient les résultats avant d’en afficher 12. Une question validée peut aussi appeler la réponse documentaire Go. [Formulaire](../../src/scripts/search.ts) · [Catalogue](../../src/scripts/catalogue.ts) · [Recherche lexicale](../../src/lib/features.mjs) · [Vérification des données](../../src/scripts/ui.ts)

En Chromium à 390 × 844, une session neuve n’a émis aucun appel API au chargement. La saisie de « retraites » a déclenché un seul GET de l’index. Son corps pesait **6 524 664 octets** avant et après décodage. La requête annonçait la prise en charge de la compression. La réponse observée donnait cette longueur et aucun `Content-Encoding`. Sur les mêmes octets, gzip au niveau 6 produit **1 004 760 octets** localement. Le rapport de taille montre la marge de transport. La lecture et le calcul des jetons gardent leur coût même avec un transport compressé. [Index public](https://polradar.fr/api/recherche.json)

|         Entrées | Index brut | Décodage JSON médian | Premier filtrage médian | Filtrage à chaud p50 / p95 |
| --------------: | ---------: | -------------------: | ----------------------: | -------------------------: |
|   9 560 réelles |    6,52 Mo |               9,7 ms |                  320 ms |               10,6 / 28 ms |
| 20 000 simulées |   13,81 Mo |              28,2 ms |                  618 ms |             16,6 / 63,3 ms |
| 50 000 simulées |   34,79 Mo |              52,5 ms |                1 377 ms |              45,1 / 123 ms |

Mesure sur macOS arm64, Node 26.11.1 et le vrai `filterEntries`. Les volumes simulés répètent les lignes dans l’ordre et distinguent les identifiants et URL des copies. Leurs titres, textes et facettes restent identiques. Quatre décodages recréent les objets pour les mesures à froid sur « retraites ». Les 42 mesures chaudes alternent sept requêtes courtes, naturelles, absentes et à préfixe. Les percentiles utilisent le rang supérieur. Le test isole le coût CPU du filtrage et le décodage JSON. Le réseau, le hachage, le rendu et les performances sur téléphone réel restent à mesurer. La duplication donne un ordre de grandeur du coût à volume croissant, avec la distribution de vocabulaire de l’édition connue.

## Le TAR devance les plafonds d’indexation

| Ressource de la recette                 |             Taille |            Plafond | Occupation |
| --------------------------------------- | -----------------: | -----------------: | ---------: |
| TAR décompressé                         | 443 760 640 octets | 536 870 912 octets |     82,7 % |
| Archive gzip                            |  52 037 692 octets |  67 108 864 octets |     77,5 % |
| Fichiers                                |             12 589 |             20 000 |     62,9 % |
| Plus grand membre, `api/recherche.json` |   6 524 664 octets |  10 485 760 octets |     62,2 % |
| Corpus MCP reconstitué                  |  15 375 488 octets |  67 108 864 octets |     22,9 % |

Le premier plafond d’archive à préparer est le TAR. Les 6 963 pages directes observées sous `mesures/` occupent en moyenne 24 431 octets TAR par page, en incluant l’en-tête et l’arrondi. En gardant cette moyenne et les autres surfaces constantes, environ **515 pages supplémentaires** atteignent le seuil d’action existant de 85 %. Environ **3 811 pages** consomment la marge jusqu’au plafond. Leur ajout réel entraîne aussi des mises à jour de listes, d’index et d’exports. Pour l’index JSON seul, son poids moyen actuel l’amène au plafond de 10 Mio vers **15 360 entrées**. [Budgets et contrôles de publication](../capacite-publication.md) · [Limites du déployeur](../../deploy/pull-release.py)

Le bloc `mesures/` représente 184,9 Mo de contenu. Les 794 pages et fichiers sous `recherche/` en représentent 31,9 Mo. Le lot suivant doit comparer le coût d’un repli statique plus compact avec celui de paquets de groupes immuables reliés par un manifeste signé ou attesté. Il faut conserver les URL existantes, les liens HTML, la vérification intégrale et la bascule atomique. Un suivi CI des octets TAR par famille permettra de vérifier les gains. [Production de l’archive](../../scripts/package-release.py)

## MCP et relations à grande échelle

Le cœur Go charge un instantané par édition et précalcule un index lexical par fiche. Une requête filtrée parcourt toujours les mesures, trie les correspondances et applique la pagination. Les sorties sont bornées à 25 fiches en recherche standard et 5 en mode preuves. Le chargement des relations crée une table de correspondance pour leur identifiant. Une recherche par identifiant de fiche, question ou version parcourt encore les arêtes. Le graphe de recette occupe 2,45 Mo sur son plafond de 8 Mio. L’index parlementaire occupe 4,15 Mo sur 6 Mio et son lecteur borne aussi le nombre d’actes à 18 000. [Recherche Go](../../mcp/corpus.go) · [Graphe de preuve](../../mcp/proof_relations.go) · [Index parlementaire](../../mcp/parlement_recherche.go)

Le test `TestLocalSnapshotFootprint` a réussi en partant de deux archives réelles extraites, `2684877` et `5eb1a86`, avec `GOMEMLIMIT=136MiB`. Sur macOS, 64 recherches avec huit lecteurs ont donné **98 448 Kio RSS**, puis **152 656 Kio** avec les deux éditions en mémoire au changement de révision. Ce dernier relevé représente environ 149 Mio. L’unité Zen fixe `MemoryMax=192M`. Le relevé local appelle une recette à deux éditions sous le même cgroup Linux dès que la croissance consomme cette marge. [Test de bascule](../../mcp/footprint_test.go) · [Unité systemd](../../mcp/deploy/polradar-mcp.service)

Conserver les fiches, documents, versions et preuves comme objets d’identifiant stable. Un index inverse Go peut distribuer les candidats par terme, thème et auteur et des listes d’adjacence peuvent retrouver directement les relations incidentes à une fiche, une question ou une version. Le classement final et les citations restent déterministes et épinglés à l’édition de la requête. Le besoin d’un moteur sémantique se mesure ensuite sur les échecs résiduels du banc indépendant.

## Signaux SEO

La recette contient **10 275 URL distinctes** dans son sitemap général de **1 221 150 octets**. Le build rend les pages et liens en HTML, met les canoniques et remplit `lastmod` quand une date éditoriale est disponible. Les listes interactives de recherche sont hors sitemap, marquées `noindex,follow`, et `robots.txt` exclut `/recherche/`. La règle robots empêche Googlebot de lire la balise sur ces URL. Les fiches canoniques doivent rester découvrables dans les chemins HTML de thèmes, candidatures et documents, ainsi que dans le sitemap. [Sitemap public](https://polradar.fr/sitemap.xml) · [Règles publiques](https://polradar.fr/robots.txt) · [Limites des sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [Lecture de noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

À cette taille, Google recommande de surveiller le crawl si de nombreuses pages changent rapidement et de se concentrer sur les URL uniques. Les signaux publics établissent les possibilités de découverte et les règles déclarées. La couverture réelle se contrôle via Indexation des pages, Statistiques d’exploration et un échantillon d’URL inspectées dans Search Console. [Budget d’exploration selon Google](https://developers.google.com/crawling/docs/crawl-budget)

## Décision pour le prochain palier

1. **À l’approche de 85 % du TAR**. Mettre une recette de croissance en CI qui multiplie ensemble pages, index et relations. Suivre les groupes qui grossissent. Comparer les gains du repli statique et des groupes de publication sur le même inventaire d’URL.
2. **Recherche Web**. Générer un index inversé versionné à la construction. Le manifeste épingle l’édition et les empreintes, les blocs de termes et facettes sélectionnent des identifiants, un Worker classe la sélection et les notices utiles viennent par blocs compacts. Les mots restent saisis et évalués dans le navigateur. Les documents et preuves détaillées gardent leurs URL stables. Avant généralisation, comparer au moteur actuel sur l’intégralité du banc lexical et un jeu indépendant. À 50 000 entrées, viser un p95 CPU d’au plus 50 ms à chaud sur le profil de recette, moins de 500 Kio compressés pour une recherche simple sur un cache vide, et aucun blocage du fil principal supérieur à 50 ms imputable au filtrage.
3. **MCP et relations**. Publier les mesures p95 et de mémoire avec huit lecteurs, une rotation entre deux éditions et des graphes plus denses. Employer les index de candidats ou d’adjacence dès qu’un test de croissance montre une hausse régulière des temps de requête. Pour décider d’une montée de capacité, exiger une bascule validée sous 85 % du plafond mémoire Linux et avec la parité des faits et des références.

La garde du lot évite de filtrer les anciennes frappes à réception de l’index. Un essai Chromium instrumenté retarde le chargement et déclenche douze saisies. Le catalogue appelait le filtre douze fois auparavant et l’appelle une fois sur la saisie finale avec le correctif. La migration pourra avancer par famille et garder le chemin existant comme repli jusqu’à la parité. L’index par termes donne au navigateur un moyen de charger peu de données pour une recherche transverse. Partitionner le seul JSON par thème multiplierait les lectures dès qu’une requête traverse les thèmes.

## Prototype Web en recette

`POLRADAR_RECHERCHE_COMPACTE=1 npm run build` produit un index inversé compressé et inscrit son empreinte SHA-256 dans chaque page de recherche. Un Worker local vérifie l’empreinte, décompresse l’index et calcule le classement, la taille des facettes et la page visible. Les listes associent les mots aux numéros de lignes avec un bit pour les correspondances dans les titres. Les expressions, les accents, le tri, les archives, les recherches littérales et les corrections restent soumis aux mêmes règles que le catalogue. Le rendu reçoit uniquement les lignes visibles. Les exports complets et la recherche en cas d’échec du Worker continuent d’utiliser le catalogue vérifié.

Le navigateur charge une adresse fixe au premier filtrage. Aucun bloc n’est choisi en fonction du texte tapé. L’envoi d’une question documentaire reste déclenché par la validation du formulaire. Les résultats, le focus clavier et le catalogue HTML utilisent les mêmes composants. [Web Workers et réactivité](https://web.dev/articles/off-main-thread)

`node scripts/benchmark-recherche-compacte.mjs dist` compare l’ordre de tous les résultats sur les 192 requêtes éditoriales et les 16 requêtes communes. Le profil mesure le poids gzip de l’artefact seul et le calcul sous Node, hors réseau, transfert des résultats au navigateur et rendu. Les échantillons à 10 000, 20 000 et 50 000 repartent de l’édition réelle. Quand le palier dépasse l’original, les copies portent des identifiants et liens distincts et un marqueur de simulation dans le texte.

La comparaison sur l’archive publique `d230a4b` retrouve **208 classements identiques sur 208**. Le relevé suivant a été effectué sous Node 26.11.1, sur un Mac M3 après la fin du rendu Astro et de la recette de croissance. Le profil à 10 000 est un sous-échantillon de l’édition réelle.

| Entrées         | JSON public brut | Prototype gzip | Filtrage à chaud p95, prototype | Filtrage à chaud p95, catalogue |
| --------------- | ---------------: | -------------: | ------------------------------: | ------------------------------: |
| 10 115 réelles  |          6,94 Mo |        1,43 Mo |                         2,94 ms |                        28,07 ms |
| 10 000          |          6,89 Mo |        1,42 Mo |                         5,05 ms |                        40,83 ms |
| 20 000 simulées |         14,42 Mo |        2,70 Mo |                        10,60 ms |                        81,02 ms |
| 50 000 simulées |         37,00 Mo |        6,36 Mo |                        16,43 ms |                       227,51 ms |

À 50 000 entrées, une mesure concurrente du rendu Astro et de la recette de croissance donnait 96,18 ms de p95 pour le prototype et 1 024,75 ms pour le catalogue. Le résultat à faible concurrence reste une mesure CPU locale.

Le format conserve le texte en entier pour garantir les recherches littérales et la continuité des extraits. Les 500 Kio à froid restent un objectif de recette. Sur l’édition réelle à 10 115 entrées, encoder les écarts de ligne en entiers binaires fait gagner environ 40 Ko. Supprimer également les identifiants et dates des lignes ne ramène l’artefact qu’à 1,30 Mo. Pour un prochain essai, il faut mesurer la perte de rappel si le premier chargement se limite aux champs utiles à une recherche courante et réserver le chargement de notices complètes à une action explicite du lecteur. À cette étape, le mode restait limité aux builds de recette.

## Recherche compacte par défaut, recette du 1er décembre 2026

L’édition publique observée `c9f7f48` a transféré **10 466 894 octets** pour le catalogue JSON, sur un GET qui annonçait gzip et Brotli. La réponse Apache ne contenait aucun `Content-Encoding`. Le lot construit à partir de `aa78144` charge à la première recherche un index fixe de **2 133 086 octets**, pour 14 713 entrées. La baisse mesurée sur les fichiers de cette même recette est de **79,4 %** par rapport au catalogue brut. La taille concerne l’index seul. [Catalogue public observé](https://polradar.fr/api/recherche.json) · [Chargement et intégrité](../../src/scripts/search-worker.ts)

| Mesure locale                         | Index compact | Catalogue de repli |
| ------------------------------------- | ------------: | -----------------: |
| Octets du fichier servi               |     2 133 086 |         10 336 506 |
| Octets après décompression de l’index |    11 930 624 |         10 336 506 |
| Filtrage chaud p95                    |       3,23 ms |           33,71 ms |

Le p95 isole le classement sous Node 26.11.1 sur Mac M3, hors réseau et rendu. À titre de comparaison, gzip au niveau 9 ramène le catalogue de repli à **1 587 122 octets**. L’avantage de l’index compact sur le transfert concerne donc le catalogue servi brut. Le Worker garde le classement hors du fil principal et le but de **500 Kio** à froid reste à atteindre. [Banc de comparaison](../../scripts/benchmark-recherche-compacte.mjs)

Sur la recette versionnée `e7a6980`, les p95 à chaud sont de 3,30 ms et 31,10 ms. À 50 000 entrées simulées, ils sont de 17,86 ms et 175,05 ms. L’index simulé atteint 6 659 190 octets compressés et 43 258 133 octets décodés. Les dix classements de contrôle restent identiques à cette échelle. Cette simulation concerne la recherche et ne mesure pas la capacité d’une archive de publication complète.

Le banc en mode `--real-only` vérifie le SHA-256 de l’artefact construit, l’égalité de ses lignes avec le catalogue et l’ordre de **218 requêtes**, dont 208 de référence. Les trois parcours Chromium ciblés ont réussi. À 320 px, l’index est chargé une fois depuis la même adresse, sans texte de recherche dans l’URL, et le focus reste accessible. Une réponse compacte d’une autre édition déclenche le catalogue dont l’empreinte est épinglée. Les cartes rendues sont alors identiques. [Banc navigateur](../../tests/browser/recherche.spec.ts)

La construction conserve le fichier compact s’il tient dans **10 Mio compressés** et **64 Mio décodés** et réduit le transfert par rapport au catalogue brut. Le catalogue et les pages HTML restent accessibles si le Worker ou l’index est indisponible. `POLRADAR_RECHERCHE_COMPACTE=0` permet de construire une édition qui utilise directement le catalogue intégral. Les exports complets gardent leur accès au catalogue. Le champ `url` de 2 214 sources conserve l’adresse. Retirer la répétition de cette adresse dans `text` fait gagner **168 142 octets** dans le fichier brut. Le moteur tient toujours compte de l’adresse dans le classement et la recherche littérale. La marge de ce fichier est de **149 254 octets** sous le plafond de 10 Mio du transport partitionné. [Garde de construction](../../scripts/postbuild.mjs) · [Recherche lexicale](../../src/lib/features.mjs) · [Budgets](../capacite-publication.md)

Les deux profils ont empaqueté puis réextrait le même répertoire de recette. Le profil partitionné utilise **82 345 675 octets gzip**, **718 387 200 octets de TAR** et **18 618 fichiers**. Les marges correspondantes sont de **18 317 621 octets**, **86 919 168 octets** et **1 382 fichiers**. Le plus grand membre reste `api/dossiers.json` à 15 118 506 octets sur 16 777 216. Le profil segmenté valide les mêmes données réparties en **72 segments**, pour **82 462 194 octets gzip** et **718 807 040 octets de TAR** cumulés. Dans les deux profils, l’index compact extrait garde les mêmes octets et la même empreinte. [Empaquetage et vérification](../../scripts/package-release.py)

## Catalogue compact et trajet mobile vers une source

Le format 2 transmet les lignes du catalogue sous gzip. Pour les fiches canoniques, l’identifiant et l’URL se déduisent du même slug et le résumé est stocké une fois lorsqu’il figure aussi dans le texte intégral. Le Worker restaure les champs avant de construire les listes de mots. Les règles de recherche et le repli HTML restent identiques. Une saisie non validée déclenche un seul GET anonyme, à l’adresse fixe de l’index, avec vérification SHA-256. [Format et classement](../../src/lib/search-inverted.mjs) · [Chargement et intégrité](../../src/scripts/search-worker.ts)

| Recette sur les mêmes 14 732 entrées       | Index précalculé (`969e5cb`) | Catalogue compact |
| ------------------------------------------ | ---------------------------: | ----------------: |
| Index gzip                                 |             2 137 904 octets |  1 403 255 octets |
| Index décompressé                          |            11 947 253 octets |  7 070 452 octets |
| Transfert cumulé jusqu’au premier résultat |             2 257 075 octets |  1 522 693 octets |
| Saisie → premier résultat visible          |                      11,57 s |            8,03 s |
| Saisie → référence visible sur la fiche    |                      12,13 s |            8,44 s |

Trois sessions neuves par build dans Chromium, viewport 390 × 844, CPU du contexte page ralenti ×4. Le serveur local impose 60 ms de latence et cadence chaque réponse à 1,6 Mbit/s, y compris le GET du Worker. Les octets sont ceux des corps HTTP servis avec gzip pour les ressources textuelles. Les médianes portent sur la recherche du SMIC à 1 700 euros puis l’ouverture au clavier de la fiche et de ses références. Les tests à 320 px couvrent aussi le focus, le refus d’une empreinte incohérente et la navigation HTML sans JavaScript. Le chapitre officiel contient le passage « Augmenter les salaires ». [Banc navigateur](../../tests/browser/recherche.spec.ts) · [Fiche et référence](https://polradar.fr/mesures/melenchon-travail-1/#sources) · [Chapitre du programme](https://melenchon2027.fr/programme/livre/une-economie-au-service-des-besoins/chapitre2)

La recette vérifie l’égalité de toutes les lignes et retrouve le même ordre de résultats pour les 218 requêtes du banc. Le transfert baisse de 34,4 % sur l’index. Le seuil de 500 Kio reste à atteindre avec la couverture intégrale et l’adresse fixe. Les temps proviennent d’une simulation Chromium sur Mac et les mesures de débit portent sur une réponse à la fois. [Banc de parité](../../scripts/benchmark-recherche-compacte.mjs)

## Reproduction des mesures locales

Depuis le worktree, construire l’édition souhaitée avec `npm run build`. Les mesures ci-dessus utilisent les fichiers de la recette `5eb1a86`. Le test de filtrage n’écrit aucun fichier et conserve les volumes simulés en mémoire.

```sh
node --expose-gc --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { filterEntries } from './src/lib/features.mjs';

const raw = readFileSync('dist/api/recherche.json', 'utf8');
const base = JSON.parse(raw);
const queries = [
  'retraites', 'logement', 'Référendum constituant',
  'Qui propose de supprimer la CSG sur les salaires ?',
  'effectifs par classe', 'privacy termes absents du corpus xyzvvx', 'écolog',
];
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
console.log({ raw: Buffer.byteLength(raw), gzip: gzipSync(raw).length });
for (const size of [base.length, 20000, 50000]) {
  const index = size === base.length ? raw : JSON.stringify(Array.from({ length: size }, (_, i) => {
    const row = base[i % base.length];
    const copy = Math.floor(i / base.length);
    return copy ? { ...row, id: row.id + ':bench:' + copy, url: row.url + '#bench-' + copy } : row;
  }));
  const parse = [], cold = [], warm = [];
  let rows;
  for (let i = 0; i < 4; i++) {
    rows = undefined;
    globalThis.gc();
    let start = performance.now();
    rows = JSON.parse(index);
    parse.push(performance.now() - start);
    start = performance.now();
    filterEntries(rows, { q: 'retraites' });
    cold.push(performance.now() - start);
  }
  for (const q of queries) filterEntries(rows, { q });
  for (let i = 0; i < 6; i++) for (const q of queries) {
    const start = performance.now();
    filterEntries(rows, { q });
    warm.push(performance.now() - start);
  }
  console.log({
    size, bytes: Buffer.byteLength(index), parseP50: percentile(parse, .5),
    coldP50: percentile(cold, .5), warmP50: percentile(warm, .5), warmP95: percentile(warm, .95),
  });
}
JS
```

Après extraction contrôlée de deux archives et définition de `POLRADAR_PREVIOUS_SITE` et `POLRADAR_TEST_SITE` vers leurs répertoires, `GOMEMLIMIT=136MiB go -C mcp test -run '^TestLocalSnapshotFootprint$' -count=1 -v` mesure les phases de chargement, huit lecteurs et la rotation. Le plafond mémoire est à vérifier séparément sur Linux avec le cgroup du service. [Recette de croissance des archives](../capacite-publication.md#recette-isolée)
