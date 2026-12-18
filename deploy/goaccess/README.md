# GoAccess privé pour Polradar

Le moteur GoAccess 1.12 agrège les journaux côté serveur. Le tableau d’audience lit son JSON qualifié. Son lien « Rapport GoAccess » ouvre l’export HTML natif de GoAccess, avec ses graphiques, ses tableaux et ses options.

Le paquet crée un journal HTTPS dédié, sans paramètres d’URL dans la ligne de requête. La collecte commence à son activation. Les anciennes requêtes non attribuables ne sont pas réaffectées à Polradar.

## Paquet et activation par l’opérateur

La version GitHub `site-<commit complet>` contient `polradar-goaccess.tar.gz` et son SHA-256. Le manifeste embarqué référence ce commit et les empreintes des onze fichiers du paquet. Télécharger le paquet de la version vérifiée, comparer son SHA-256, l’extraire dans un répertoire temporaire neuf, puis examiner `install.py`, `generate.py` et les unités. Placer le profil privé `layout.json` en mode 0600 à côté des scripts vérifiés dans un dossier privé. Ce profil est également nécessaire pour les mises à jour. L’opérateur lance la commande suivante.

```sh
sudo python3 -I ./install.py
```

Sans option, première installation seulement : les fichiers, l’identité et les dossiers préexistants provoquent un arrêt. L’installateur vérifie le vhost, GoAccess, l’authentification et les modules Apache avant modification. Il garde la configuration et une commande de retour arrière dans un dossier de sauvegarde privé. Il ajoute un seul `Include` au vhost HTTPS Polradar, teste Apache, génère le rapport, recharge Apache et active le timer. Un échec de configuration ou de lancement restaure le vhost d’origine. Les autres sites restent inchangés.

## Mise à jour d’une installation existante

Après téléchargement du paquet publié et vérification de son SHA-256, l’opérateur exécute :

```sh
sudo python3 -I ./install.py --update
```

Cette option met à jour le lecteur et le collecteur. Elle ajoute au besoin les quatre routes du rapport GoAccess natif derrière la protection Apache existante. Elle vérifie les propriétaires, permissions, unités et empreintes, sauvegarde les fichiers et le rapport dans un répertoire privé, puis relance la génération. Le timer est suspendu pendant l’opération et retrouve son état actif ou inactif. En cas d’échec, les fichiers précédents et le rapport sont restaurés. Si la restauration échoue, le timer reste arrêté et le dossier de sauvegarde est signalé. Les journaux, les identifiants, la CSP, les unités et la rotation restent inchangés. Apache est rechargé seulement lors de l’ajout des routes protégées. Le déploiement du site Astro publie le paquet ; il n’exécute jamais cette opération privilégiée.

Avec un timer actif, une première génération qui a mis en cache quelques
journées peut reprendre au cycle suivant. La sortie de l’installateur indique
alors `reportReady: false` et le nombre de journées déjà traitées. Le dernier
rapport publié reste disponible jusqu’à la fin du calcul.

L’opération peut partir d’un collecteur en échec si un dernier rapport valide est disponible. L’installateur attend la fin de toute génération en cours et sauvegarde le dernier rapport avant de lancer le nouveau collecteur.

## Indicateurs et référents

Le suivi d’audience présente 365 jours civils glissants en heure de Paris, journée courante comprise. Le graphique quotidien permet de choisir entre uniques et requêtes. GoAccess déduplique par IP, agent utilisateur et date. Un total sur plusieurs jours cumule les uniques journaliers. Les sources sont réconciliées avec `general.unique_visitors` et `general.valid_requests`. Une date sans observation reste indisponible.

Le détail par chemin, référent, heure, navigateur et code HTTP porte sur la période des journaux disponibles. Le tableau des sites référents affiche les domaines externes, avec les requêtes et les uniques journaliers propres à chaque site. Les liens de navigation interne et les référents non retenus sont regroupés dans un détail séparé. Toutes les lignes disponibles dans le relevé sont consultables par tranches de vingt. Un accès sans référent transmis ne permet pas de nommer un site d’origine.

Le collecteur convertit les horodatages Apache en date et heure de Paris à
partir du décalage inscrit dans le journal. Il indexe les journaux par date et
réutilise l’index des fichiers intacts. GoAccess calcule les deux vues des
journées dont les entrées ont changé. Le collecteur additionne les compteurs
journaliers pour composer le rapport des journaux disponibles. Le classement
retient jusqu’à 10 000 entrées par panneau. Les ex æquo sont départagés par
libellé et empreinte.

Les mesures réutilisables résident dans une base SQLite privée distincte de
l’historique. Elle conserve les libellés sous la même forme filtrée que le
rapport. Les chemins regroupés par GoAccess selon leur méthode et leur
protocole restent distincts. En présence d’un horodatage inhabituel ou d’un
panneau journalier incomplet, GoAccess relit l’instantané d’origine avec sa
conversion Paris. Voir le [manuel officiel GoAccess](https://goaccess.io/man).

## Accès, confidentialité et périmètre

`https://polradar.fr/stats/` et tous ses fichiers exigent les identifiants propres à Polradar, stockés dans un fichier dédié (root:www-data, 0640), hors de toute racine web. L’opérateur crée ce fichier avant la première installation avec `htpasswd`, en mode interactif et avec bcrypt ; l’option de création `-c` ne s’utilise que si le fichier n’existe pas. Les changements suivants mettent à jour le compte sans recréer le fichier. Les mots de passe des autres sites restent dans leurs propres fichiers. Le HTML, le JSON et les assets sont privés, non indexables et sans cache. Aucun mot de passe n’entre dans le dépôt ou le paquet.

L’installateur applique explicitement les permissions des dossiers et du journal après leur création, y compris avec un `umask 077`.

Le service `polradar-stats.service`, avec une identité sans connexion, lit les seuls journaux dédiés. Il écrit le rapport dans son dossier privé. Le timer recalcule les agrégats toutes les 15 minutes. La rotation quotidienne garde 14 archives de journaux.

La génération couvre jusqu’à 1 Gio de journaux décompressés. Le collecteur
prépare le journal temporaire d’une seule journée à la fois, dans un fichier
sans nom du répertoire d’état privé. Les sorties intermédiaires de GoAccess
résident dans le répertoire temporaire du service. Le collecteur désactive les
panneaux absents du rapport et analyse les lignes par lots de 256.
L’indexation et les passages GoAccess partagent un budget de 280 secondes
dans le délai global de 300 secondes.
Le journal du service signale un dépassement du volume par
`AccessLogLimitExceeded`.

La base privée conserve une observation par jour, avec les requêtes, les uniques et les octets pour chaque filtre. Les lectures qui se recouvrent actualisent la même journée lorsque davantage de requêtes sont observées. Lorsqu’une journée sort de la fenêtre glissante, ses agrégats passent dans la table d’archives dans la même transaction. Ils restent consultables dans le tableau privé. La base elle-même reste hors des routes Apache.

La première génération reprend les jours encore disponibles dans les journaux dédiés. L’historique s’allonge au fil de la collecte. Un échec conserve le dernier rapport, dont l’ancienneté est signalée après 35 minutes.

Les IP, agents utilisateurs bruts, référents complets et paramètres d’URL sont exclus du JSON servi. Le filtre hors robots reconnus utilise un second passage du moteur GoAccess. Il ne mesure pas des personnes : les robots inconnus restent présents, et un même client peut produire plusieurs profils quotidiens.

L’export HTML natif se trouve sur `/stats/GoAccess.html`. Il couvre la période des journaux disponibles et inclut le trafic automatisé. Le collecteur l’actualise au plus une fois par heure, après le relevé JSON. Si l’export échoue, le dernier rapport natif reste disponible. L’installateur signale la disponibilité du rapport dans `nativeReady`.

Les quatre ressources HTML, JavaScript, CSS et WOFF sont derrière la même authentification, sans cache et hors indexation. La mise en page et les interactions sont celles de GoAccess. Ses gabarits Hogan précompilés et ses assets locaux permettent leur exécution avec la CSP existante. Les panneaux susceptibles d’exposer des identifiants sont désactivés et les libellés de requêtes et de référents suivent les mêmes règles que dans le JSON privé.

Pour mettre à jour les gabarits après une évolution du moteur, produire un export de test avec `--external-assets`, puis lancer `node scripts/precompile-goaccess.mjs RAPPORT_TEST.html SOURCES_GOACCESS/resources/js/hogan.min.js`. Vérifier la sortie avant de remplacer `native-templates.json`.

## Vérifications après activation

Vérifier `apache2ctl configtest`, les deux unités, un 401 sans identifiants sur `/stats/`, `/stats/GoAccess.html` et `/stats/report.json`, puis ouvrir le rapport authentifié. Confirmer les graphiques et l’absence de violation CSP dans le navigateur. Vérifier les vrais agrégats produits par le moteur, l’horodatage et la première date. Un succès CI ou un écran de connexion ne vaut pas vérification du rendu privé.
