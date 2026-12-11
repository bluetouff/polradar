# Édition anglaise du corpus documentaire

Le parcours commence dans `/en/search/`. La recherche envoie une question au service documentaire existant avec `language: "en"`. Une sélection partagée utilise le fragment de l’URL. Le service reçoit la question dans le corps du POST et renvoie la révision du site. Une révision figée différente de celle du service produit un HTTP 409.

Le moteur reconnaît des formulations comme « pension reform », « retirement reforms in France » et « France’s pension reform » en mode réponse et dans le catalogue. Le lexique renvoie à la notion française correspondante, sans modifier les noms, identifiants et passages cités entre guillemets. Dans les réponses du catalogue, les traductions suivent l’identifiant public et la version de la fiche.

## Versions et traductions

Les passages, auteurs, statuts, dates, identifiants et versions du résultat canonique restent accessibles dans `donnees.resultats`. Le service REST et `polradar_answer` renvoient le même objet `donnees.presentation` en anglais. Le premier niveau donne le titre, le contexte et les choix de périmètre. Chaque élément de `presentation.items` correspond au couple `id` et `versionId` d’un résultat ou d’une pièce complémentaire. Le dossier du droit en vigueur est identifié par son `id` et la révision du corpus. Les applications peuvent afficher une traduction marquée `editorial` ou `machine`, puis le dossier français lorsque la version demandée n’a pas de traduction.

Les résumés existants utilisent une empreinte de la version, de la portée, du titre, du texte et des renvois aux sources. Une modification de ces données invalide la traduction correspondante. Le même registre alimente les fiches anglaises et l’export `/api/presentations-en.json`. Le serveur charge cet export une fois par édition, vérifie l’empreinte de publication et recoupe les identifiants avant utilisation. Le catalogue des exports et l’archive versionnée du corpus publient le fichier.

Le tableau `policies` contient les versions courantes puis les versions antérieures relues. Plusieurs lignes peuvent partager un même `id`. Pour retrouver un titre ou un résumé, joindre la traduction sur `id` et `versionId`. Les fiches anglaises affichent les textes historiques à l’ancre de la version citée. `historyFields` fournit les champs structurés utiles à la comparaison, avec leur langue. Les citations, pages de référence et chiffres proviennent de l’instantané correspondant. La traduction courante n’est réutilisée que lorsque le titre et le résumé français sont identiques.

Le journal de suivi anglais utilise le même calendrier, les mêmes identifiants et les mêmes choix locaux que le journal français. Le fichier `/en/watchlist/changes/{jour}.json` porte la révision du site. Une page déjà ouverte refuse les entrées d’une autre édition. Le journal des propositions joint chaque état à sa version. Les références et les citations donnent accès à la pièce d’origine.

Les filtres de `/en/search/` reprennent les identifiants du catalogue et les contraintes de `/api/v1/reponse`. Sans terme de recherche, le navigateur filtre le catalogue de l’édition et peut exporter les documents sélectionnés. Les termes et filtres d’un lien partagé figurent dans son fragment. Les questions du comparateur utilisent les versions citées par chaque dossier. Le mode thématique peut inclure les archives de 2022 et l’export JSON identifie l’édition ainsi que les versions comparées.

Depuis une réponse anglaise, reprenez l’identifiant de la fiche et sa version dans `polradar_measure` avec `language: "en"` ou dans `GET /api/v1/mesures/{id}?language=en`. Les deux acceptent aussi l’identifiant préfixé par `mesure-` que donne le catalogue. Passez `expectedRevision` pour poursuivre dans la même édition. Le champ `donnees.presentation` donne le titre, le résumé, l’identifiant de version, l’état de relecture et, lorsqu’il existe, le lien anglais. Pour une lecture groupée avec `ids`, le champ se trouve dans chaque `fiches[].fiche`. Les sources et le texte de la fiche restent accessibles dans leur langue d’origine. Si la version lue n’a pas de traduction, la réponse fournit la fiche dans sa langue d’origine.

Certaines propositions disposent d’une fiche détaillée sous `/en/records/{id}/`. Leur carte dans le dossier du candidat et leurs réponses dans les questions de programme ouvrent la fiche anglaise. Les deux versions de la page se relient par le sélecteur de langue. Le titre et le résumé proviennent du même registre que les exports, REST et MCP. La version, les nombres, l’auteur, les dates et les liens de preuve sont tirés de la fiche source. Les libellés, les champs de détail et les repères de citation sont liés par empreinte aux données françaises. Un changement de version ou de contenu retire le lien détaillé jusqu’à la relecture.

Le répertoire `/en/simulators/` donne accès aux 14 outils du quotidien, au simulateur des finances publiques et aux trois scénarios sur la dette, l’indexation de l’impôt sur le revenu et les baisses de CSG. Les recherches comme « inheritance tax », « minimum wage », « rent increase » « electricity taxes » et « tax bracket freeze » affichent le lien pertinent. Le catalogue partagé par REST et MCP indexe les formulations anglaises sur la même fiche de simulateur. L’interface recoupe l’identifiant et l’URL originale avant d’afficher son équivalent anglais. L’export `/api/presentations-en.json` publie ces paires sous `simulators`. REST et MCP citent le résultat canonique du catalogue et ses passages originaux.

Les calculateurs utilisent les mêmes barèmes, profils et règles d’arrondi que les pages françaises. Les formulaires acceptent les conventions numériques anglaises et exécutent les calculs dans le navigateur. Les exemples et les sources sont présents dans le HTML initial.

Le lot 8 reprend 800 résumés automatiques dans 22 dossiers. La sélection donne la priorité aux successions, puis aux dossiers principaux en privilégiant la fiscalité, les retraites, le logement, la santé et le travail. La relecture part du titre et du résumé français associés à chaque version. Elle conserve les montants, les échéances, le périmètre et les limites indiquées. Le registre lie la traduction relue à l’empreinte des données françaises afin que les révisions suivantes conservent le même contrôle.

Le lot 9 relit 1 000 titres et résumés signalés comme automatiques dans l’édition de départ, dont 223 fiches liées aux outils du quotidien. Les autres couvrent en priorité les dossiers principaux et les thèmes de la fiscalité, des retraites, du logement, de la santé et du travail. Une fiche reçoit le statut `editorial` lorsque son titre et son résumé anglais ont été repris à partir de la version française correspondante, avec ses chiffres, ses conditions, ses échéances et son statut documentaire. Les fiches en attente restent signalées `machine`.

## Questions de programme

L’index anglais `/en/issues/` reprend les quatorze thèmes du répertoire des questions. Les intitulés de `src/data/english-questions.json` sont liés au thème et au titre français par une empreinte SHA-256. Une question ajoutée ou modifiée reste disponible dans le répertoire français pendant sa traduction.

Le numérateur compte les profils actifs qui ont au moins une réponse directe liée au dossier. Le dénominateur est le nombre de profils actifs suivis. Les compléments et les documents examinés sans réponse figurent à part. Chaque position garde son auteur, la version citée et les sources de la relation. Les anciennes versions citées dans ces dossiers, le journal et les votes peuvent recevoir une traduction liée à l’empreinte de leur titre, de leur résumé et de leurs repères. Si le texte est identique à celui de la version courante, il réutilise la même traduction. Le lien de preuve ouvre toujours la version citée.

L’export versionné `/api/presentations-en.json` ajoute `questions`. Chaque objet donne le titre, le thème, les deux adresses et les nombres de profils documentés et suivis. Les résumés des propositions reliés à une page anglaise exposent un lien `url` vers l’ancre de la version. Les résultats canoniques conservent leurs liens de preuve. Le mode catalogue résout les intitulés anglais du répertoire vers la question d’origine. Lorsque la réponse couvre un dossier de programme, `presentation.dossier` indique l’équivalent anglais. Les anciens exports chargés par le service peuvent omettre ces nouveaux champs.

## Retraites et évolutions

Les textes éditoriaux anglais dans `src/data/documentary-english.json` sont liés par empreinte aux critères relus en français ou aux deux états d’une transition. La compilation réclame une nouvelle relecture si ces entrées changent. La page `/en/method/` reprend la méthode des [indicateurs documentaires v1](indicateurs-documentaires-v1.md).

Le comparatif retraite rend les cinq critères, les deux comptages et les renvois de preuve jusqu’à la version. `presentation.indicators` expose les mêmes critères lorsque la réponse cite ces deux propositions. Le tableau anglais du droit en vigueur utilise les mêmes générations, dates d’effet et références que le dossier juridique du régime général. Les quatre transitions de la cohorte relue sont disponibles sur `/en/evolution/`. Les dates de consultation sans date politique établie figurent à part. Les deux pages proposent des CSV datés et le fichier JSON de l’édition.

Les dossiers français complets restent accessibles depuis les résultats anglais. Le champ `hreflang` relie les pages de recherche et les autres paires d’équivalents éditoriaux. Les éditions anglaises plus ciblées lient leur dossier de référence par le sélecteur de langue.

## Chronologies de programme et brèves

`/en/evolution/programme/` donne accès aux chronologies de programme. Les dates, leur nature, la portée du document, les citations et les adresses des sources viennent du registre des évolutions. Le titre et la note traduits dépendent du dossier et de ses états ordonnés. La traduction de l’énoncé dépend de l’empreinte de l’état. Le CSV et `programmeEvolution` dans le JSON reprennent les mêmes énoncés. La revue des changements et ses indicateurs conservent leur fenêtre et leur périmètre.

`/en/briefs/` reprend les titres et résumés des brèves publiées lorsque les libellés français et la date correspondent à leur empreinte. Pour les brèves rédigées, le Markdown anglais est lié par SHA-256 au corps de texte français et à ses repères dans leur ordre d’origine. Une modification de l’un de ces éléments ramène la couverture à `summary` jusqu’à la relecture. Les brèves issues de la veille reprennent la date du document et, le cas échéant, la date annoncée de l’événement. Leur traduction couvre la page entière dès que le texte alternatif anglais de l’illustration est disponible.

Chaque traduction réutilise le dessin et les sources de la brève française. Le sélecteur de langue relie les pages correspondantes. Le champ `briefs` de l’export versionné indique la couverture `summary` ou `full`, ainsi que les repères et les dates affichés lorsqu’ils sont présents.

## Vérification

Les tests navigateur couvrent le parcours clavier de recherche, les choix de périmètre, la présentation d’un écart d’édition, les points de rupture et les liens vers les passages. Les tests Go sur le paquet de sortie comparent la preuve canonique FR et EN ainsi que les enveloppes REST et MCP. Les images capturées pendant la recette montrent l’état de l’interface aux largeurs testées.

## Accueil et décryptages

L’accueil anglais réemploie la composition de l’édition française, son illustration de l’Élysée, le calendrier, le journal de campagne et les liens vers le Radar. La recherche utilise le fragment `q-local` pour ouvrir `/en/search/`. Les actions anglaises envoient la question au service HTTPS par POST. Le formulaire le signale et le dossier reste navigable sans script.

Les décryptages anglais vivent dans `src/content/articles-en/` et reprennent l’identifiant du Markdown français de `src/content/articles/`. Chaque texte, titre, description, graphique et légende est relu à partir de la version française et de ses sources. Les dates, thèmes et pièces citées sont lus dans le dossier français. Les liens vers un outil ou un dossier utilisent son adresse anglaise quand elle existe et indiquent la langue des ressources en français.

Le champ `from` contient le SHA-256 du tableau JSON produit par `explainerVersion` dans `src/lib/english-article-version.mjs`. L’empreinte porte sur l’identifiant, le titre, la description, la catégorie, les dates de publication et de mise à jour, les identifiants de sources et thèmes dans leur ordre d’origine, puis le corps Markdown sans espaces de bord. Mettez à jour le texte, les figures et l’empreinte ensemble après relecture. Le build retire une traduction devenue obsolète du répertoire, des alternates et de l’export. L’adresse anglaise continue de donner accès à la dernière version française, avec une balise `noindex` pendant la relecture.

L’export `/api/presentations-en.json` publie le tableau additif `explainers` à partir du même registre que les pages. Chaque entrée donne `id`, `url`, `originalUrl`, `originalVersion`, le titre et la description en anglais, les dates et les identifiants et URL des sources. Le tableau est inclus dans l’archive versionnée du corpus. Les fiches de propositions et leurs outils de lecture REST et MCP continuent de s’appuyer sur les identifiants et versions du corpus.

Les nombres de profils avec une réponse sourcée restent issus des liens de preuve du dossier français. Les réponses complémentaires et les textes collectifs restent lisibles avec leur attribution. Les compteurs du répertoire de questions et ceux des sections de programme relues décrivent leur périmètre à côté du chiffre.

## Répertoire et relecture des propositions

Les répertoires de candidats partagent les portraits, les cartes, la légende de couverture et les commandes de filtre et de pagination. Le répertoire des questions utilise les mêmes rubriques et les mêmes compteurs que l’édition française. Le comparateur, la recherche, le Radar, le Studio et le répertoire des simulateurs reprennent leurs feuilles de style françaises. Le plan du site et le pied de page sont servis par les composants communs. Les dossiers, les liens vers les questions et les téléchargements de graphiques restent accessibles sans JavaScript.

La relecture s’effectue sur la fiche française de la même version. Le titre et le résumé anglais doivent conserver l’auteur de la proposition, son statut documentaire, les chiffres et les unités, les conditions, l’échéance et les incertitudes de la pièce. Les abréviations propres à une institution ou à un dispositif français sont explicitées quand elles sont nécessaires à la compréhension. Une déclaration, un texte de parti et un engagement de campagne gardent leur portée respective. Le gain budgétaire ou l’économie annoncée sont attribués à leur auteur.

Après cette reprise, le registre anglais ajoute `reviewed` à la ligne correspondant à l’empreinte française. L’export, la fiche et les réponses REST et MCP partagent le statut `editorial` de cette traduction. Les résumés dont la reprise est en attente gardent le statut `machine`. L’empreinte et les renvois conservent le lien avec la version française qu’un lecteur peut consulter.

## Registres historiques

Les pages anglaises des votes partagent les mêmes enregistrements et les mêmes
limites de pagination que le registre de l’Assemblée, les archives du Sénat et
du Parlement européen, et les textes déposés au Sénat. Les traductions des
titres des documents du Sénat sont rattachées à l’identifiant du document et
au libellé officiel exact. Si celui-ci évolue, la page affiche le titre
d’origine jusqu’à relecture de la nouvelle version. Chaque titre traduit donne
accès au texte français et au document de référence. Les intitulés de scrutins
affichés dans la langue de la source portent l’attribut de langue correspondant.

La recherche parlementaire anglaise accepte les identifiants, les mots du
document et les titres anglais relus. Elle rapproche certains termes usuels
du vocabulaire des relevés officiels, par exemple « pension reform » et
« réforme des retraites ». Elle applique ensuite les mêmes filtres par
institution, mandat, mention et date que le registre français.

Les pages anglaises des archives du Radar présentent les données et le
périmètre propres à chaque révision. Elles conservent le même fichier JSON,
la même empreinte SHA-256, la même méthode et les mêmes dates d’arrêt et de
vérification que la page française. L’historique des instituts et les
comparaisons par enquête utilisent les observations déjà documentées pour
le Radar. Les libellés relus des notices restent associés au texte de la
vérification d’origine et au numéro de notice.

Les pages des catalogues de sources, des notices et des brèves relient chaque
page à son équivalent par `hreflang`. Les éditions quotidiennes reprennent
les brèves, propositions et sondages de leur date, avec les liens vers les
sources de l’édition.

## Pages de méthode et intitulés des scrutins

Les cohortes de retraite, les deux pages de couverture et d’échantillon
documentaires, le guide de recherche, les comptes publics, les pages de
comparaison et de rapprochement des sondages, les autres enquêtes et le
catalogue graphique ont un équivalent anglais relié à la page française.
Les deux éditions utilisent les mêmes données, repères, barèmes et liens
vers les pièces. Un extrait de source ou un graphique consultable dans
sa langue d’origine est signalé comme tel.

Les notes de vérification des notices de sondages et la présentation des
enquêtes ponctuelles utilisent le texte français exact comme clé de
validation. Les questionnaires, leurs bases et les précisions de méthode
sont disponibles en anglais. Le libellé original de chaque question peut
être ouvert sous sa traduction. Le numéro de notice, les dates de terrain
et les chiffres proviennent de la notice et des tableaux d’origine.

Les intitulés de scrutins reprennent les noms propres et les références
officielles des amendements, articles et textes. Les éléments récurrents
utilisent les libellés relus dans les modules anglais des scrutins. Les
cas particuliers relient la traduction au libellé intégral du relevé
dans le registre des exceptions. Un intitulé est publié en anglais
lorsque tous ses éléments sont couverts.
Le titre français reste consultable avec le lien vers le relevé officiel.
Les exports détaillés ajoutent le champ facultatif `objetEn` aux relevés
traduits. L’index de recherche expose le même texte dans `titreEn`. L’API
et le MCP lisent ces champs dans le corpus de l’édition installée.

## Interface et suivi local

Les deux éditions partagent le suivi, le journal des changements et les
dossiers d’enquête. Les choix, les notes et les références restent dans le
stockage du navigateur. Les références conservent la langue et la révision
de la page enregistrée. Les libellés de l’interface et des exports de
dossiers suivent la langue de la page. Les citations gardent la langue de
la pièce d’origine. Les pages anglaises proposent leur propre flux RSS.
Le lecteur hors ligne anglais utilise son propre cache et les fichiers
de la même édition que les fiches enregistrées.

Le comparateur anglais accepte de deux à six candidatures. Les deux éditions partagent le filtre par mot-clé des questions et la recherche par nom des candidatures. L’ordre choisi dans le formulaire se retrouve dans le lien et dans l’export. Les liens créés depuis le comparateur portent la sélection dans le fragment. Les anciens liens avec paramètres restent lisibles. Le suivi peut retrouver la comparaison ou la recherche enregistrée dans sa langue d’origine.

## Radar et graphiques réutilisables

Les deux éditions du Radar appliquent la même échelle à toutes les comparaisons de premier tour. Les écarts proviennent des deux observations sources et s’expriment en points de pourcentage. Les priorités mesurées par enquête et les propositions documentées gardent chacune leur dénominateur, leur période et leurs références. Le CSV anglais des propositions reprend leurs identifiants et dates de la même édition.

Le Studio applique des libellés et des formats anglais aux mêmes données que les graphiques français. Les SVG et CSV de chaque outil suivent la version courante. L’intégration figée conserve le SVG, son identifiant de révision, le tableau associé et les adresses des sources. Les copies PNG et HTML sont exportables depuis la fiche du graphique. Les termes des producteurs et les références aux documents originaux figurent dans les métadonnées.
