# Publication sur Debian / Apache

## Principe

`push main` → contrôles GitHub Actions → version statique publique → détection par le serveur chaque minute → vérification → activation → test HTTPS local.

Le [relevé de capacité](../docs/capacite-publication.md) donne les mesures de l’archive publiée, le coût de la croissance documentaire et les contrôles du transport partitionné.

Aucun secret de serveur n’est stocké dans GitHub. Aucun runner GitHub n’entre sur le serveur. Le compte système récupère les artefacts d’une version publique, contrôle les empreintes, le commit de `main`, le workflow `Site` réussi et le manifeste `build.json`. Les téléchargements et redirections des artefacts restent limités à des domaines GitHub précis.

Le site ne reçoit ni dépôt Git, ni `node_modules`, ni outil de déploiement. Les archives n’acceptent que des fichiers statiques ordinaires, avec des limites de taille et de nombre. Le déploiement s’interrompt si un contrôle échoue.

Le résumé du job de publication indique la marge sur le gzip, le TAR, le nombre de membres et le plus grand membre. Les alertes de capacité utilisent les seuils de 70 %, 85 % et 95 %. Le paquet est bloqué au plafond. Les limites globales sont celles du déployeur installé.

## Détection et contrôle

La tâche cron lance le déployeur avec `--scheduled` chaque minute. Toutes les cinq minutes, il interroge directement l’API GitHub, même si la détection rapide est indisponible. Entre ces passages, il envoie une requête HTTPS HEAD au [lien de la dernière release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). Seule une redirection 302 vers le tag exact du même dépôt peut déclencher une vérification anticipée. Le déployeur ne suit jamais cette redirection. Il vérifie la release depuis l’API habituelle et conserve les mêmes conditions d’activation. Les tentatives anticipées pour une même révision sont dédupliquées sous le verrou du déployeur.

Une exécution manuelle sans `--scheduled` interroge directement l’API. L’option `--update-only` de l’installateur conserve la cadence existante. Pour adopter la cadence à la minute, sauvegarder la crontab et le déployeur puis lancer l’installateur sans cette option, après vérification des éventuels réglages locaux. Après une activation réussie, le journal distingue la validation des métadonnées, la préparation des fichiers, les contrôles avant bascule et la bascule avec ses tests HTTPS.

## Installation initiale

L’opérateur vérifie la configuration Apache, le propriétaire des répertoires et les deux scripts avant installation. Le serveur doit disposer de Python 3.10+, curl 7.63 ou version ultérieure, cron et d’un certificat HTTPS valide pour `polradar.fr`.

Les chemins d’installation sont définis par le profil privé de l’opérateur. Le fichier `layout.json` doit rester hors du dépôt et de la racine publique, en mode 0600. Seule son empreinte est incluse dans les outils. Une modification du profil impose une nouvelle revue et la mise à jour des empreintes de contrôle avant la publication des paquets. Les publications ordinaires du site utilisent le déployeur déjà installé.

Le répertoire parent de la racine Apache et le dossier initial lui-même doivent être inscriptibles par le compte de déploiement, sans être ouverts aux autres comptes. Si ce dossier appartient à root, l’opérateur doit d’abord en transférer la propriété au compte du site, sans modification récursive. La sauvegarde et la racine doivent se trouver sur le même système de fichiers. Apache doit déjà autoriser le suivi des liens symboliques dans cette arborescence. L’installation ne modifie ni Apache, ni TLS, ni les permissions d’autres sites.

Réunir le profil privé, `layout.py`, `pull-release.py` et `install-user.py` dans un répertoire privé temporaire du compte de déploiement. Après vérification, exécuter les deux commandes suivantes.

```sh
python3 install-user.py
python3 "$HOME/.local/share/polradar/pull-release.py"
```

L’installateur préserve les lignes existantes de la crontab. Au format historique, le déployeur accepte un TAR de 256 Mio décompressés, en-têtes et bourrage compris. L’archive gzip est limitée à 36 Mio, le nombre de fichiers à 10 000 et chaque fichier à 10 Mio. La décompression se fait par blocs dans un fichier temporaire privé. Pour mettre à jour le déployeur, exécuter `python3 -I install-user.py --update-only` depuis la copie privée des scripts vérifiés et du profil. Cette opération est indépendante des publications du site et se vérifie avec les tests `tests/deploy/`.

Le format partitionné accepte 96 Mio compressés et 768 Mio de TAR. Dans ce format, le fichier `api/dossiers.json` dispose de son propre plafond de 16 Mio. Pour un dossier qui dépasse la limite des anciennes versions du MCP (8 Mio), la bascule exige la capacité annoncée par le service actif dans `donnees.limiteDossiersOctets`.

Au premier déploiement, le dossier d’origine est conservé dans le répertoire privé, puis remplacé par un lien vers la version validée. Aux suivants, le remplacement du lien est atomique. Le test local utilise HTTPS, le nom de domaine attendu et la vérification normale du certificat. Un échec restaure le dossier ou le lien précédent.

## Vérifier la publication

```sh
curl --fail https://polradar.fr/build.json
curl --fail --head https://polradar.fr/
```

Comparer `sourceCommit` avec `main` et avec la version GitHub. Vérifier aussi une page de candidature, une fiche et le comparateur dans le navigateur. Une exécution Actions réussie peut précéder la récupération par cron.

Le contrôle GitHub « Édition publique » vérifie le manifeste avant les surfaces
publiques et le contrat du service. Son journal indique l’heure UTC, le SHA
attendu, le SHA effectivement servi lorsqu’il est connu, le numéro de l’essai
et le résultat. Un échec DNS, TLS ou HTTP, un manifeste invalide et une édition
plus ancienne donnent des diagnostics distincts. La révision du binaire MCP
peut différer de celle du site. La recette vérifie quelle édition il lit.

```sh
python3 scripts/etat-production.py --revision COMMIT_COMPLET --attendre-edition
```

## Activer le transport partitionné

Le paquet garde son format historique par défaut. La recette locale utilise `python3 scripts/package-release.py --format partitioned` après la construction. Le document public `/api/corpus.json` garde ses octets et sa structure. Le manifeste additionnel `/api/corpus-parts.json` décrit les plages de l’export.

L’opérateur met à jour le déployeur avec `install-user.py --update-only` et suit la procédure de publication du service compatible. La réponse publique à `GET /api/v1/corpus` doit annoncer `donnees.versionTransportCorpus` à `1`. L’activation du format passe ensuite par la variable GitHub Actions `POLRADAR_SITE_TRANSPORT`, avec la valeur `partitioned`. Une nouvelle publication produit l’archive du format choisi à la révision validée.

Le nouveau paquet partitionné ouvre une enveloppe de 64 Mio gzip, 512 Mio TAR et 20 000 membres. Le manifeste de transport en tête du TAR est contrôlé avant de retenir ce profil. Les anciens paquets, y compris les archives partitionnées sans manifeste en tête, passent avec leur enveloppe historique. Chaque membre reste limité à 10 Mio et le corpus reconstitué à 64 Mio. Dès que ce corpus dépasse 10 Mio, le déployeur exige un service compatible lisant l’édition courante avant la bascule.

Après la bascule, le contrôle HTTPS attend jusqu’à 16 secondes la réponse du service pour tenir compte du chargement à froid du corpus. Il exige que le service lise la nouvelle révision. Le contrôle avant la bascule et les vérifications des fichiers statiques disposent de 10 secondes chacun. Un échec, y compris une expiration, rétablit le lien précédent.

Le TAR temporaire et la nouvelle édition sont préparés sur le système de fichiers de publication. La décompression utilise au maximum la moitié de l’espace disponible initialement. Puis l’inventaire permet d’estimer les blocs nécessaires à la nouvelle édition, dont le corpus reconstitué. L’espace disponible tient déjà compte des éditions conservées pour retour arrière. Une archive proche du plafond peut nécessiter environ 1 Gio encore libre pendant la préparation. [Mesures de capacité](../docs/capacite-publication.md)

## Transport par segments

Le profil `segmented` de `POLRADAR_SITE_TRANSPORT` s’utilise après qualification du déployeur mis à jour et de GitHub CLI, accessible au chemin `/usr/bin/gh`. Le paquet public contient le manifeste `site-segments.json`, son attestation `site-segments.sigstore.json` et les segments déclarés. Le déployeur vérifie l’attestation avec le bundle public et la lie au workflow `site.yml`, à `refs/heads/main`, au commit attendu et aux runners GitHub. [Vérification des attestations avec GitHub CLI](https://cli.github.com/manual/gh_attestation_verify)

Le déployeur peut lire jusqu’à trois segments en parallèle après vérification du manifeste signé. Leur taille compressée cumulée reste limitée à 33 Mio. Il vérifie le SHA-256 de chaque segment et décompresse en mémoire un seul TAR à la fois, dans l’ordre du manifeste, avec un plafond de 32 Mio. Il vérifie le flux gzip jusqu’à sa fin et contrôle la taille exacte du TAR avant d’en extraire les fichiers. Les formats historiques conservent leur fichier temporaire sur disque.

La racine de préparation reste privée pendant l’extraction. Le déployeur fixe les permissions de chaque répertoire dès sa création et celles de chaque fichier sur son descripteur ouvert. Il conserve les contrôles d’espace disque et des empreintes des surfaces publiques. Le cache local facultatif réutilise uniquement les gzip déclarés par l’édition en préparation et recalcule leur empreinte à chaque lecture.

Une page de mesure embarque la révision de son édition pour sa copie hors ligne. Un changement de révision renouvelle donc ses segments HTML, même si le texte de la fiche est identique. Les groupes d’octets stables, comme les images inchangées, bénéficient de la réutilisation.

Le déployeur reconstitue le corpus et vérifie les surfaces publiques avant de relire le commit de `main`. La publication conserve la bascule atomique, le contrôle HTTPS et le retour arrière. Il faut prévoir l’espace pour l’édition complète en préparation, un TAR temporaire d’au plus 32 Mio et, selon les segments, les fragments du corpus pendant sa reconstitution. Les segments de l’édition en cache occupent au plus 320 Mio dans le répertoire privé du déployeur. [Plafonds et recette locale](../docs/capacite-publication.md#transport-par-segments)

Mettre à jour le déployeur installé avec `install-user.py --update-only` avant de recevoir une édition de plus de 256 Mio gzip. Ce relèvement concerne l’archive Web.

Installer le déployeur et activer le lecteur MCP compatible pendant que les fichiers respectent encore les anciens plafonds. Le déployeur compare la taille réelle de chaque export à la capacité annoncée dans `/api/v1/corpus` avant et après la bascule. Ce contrôle s’applique au-delà de 8 Mio pour les dossiers (`limiteDossiersOctets`) et de 10 Mio pour les relations (`limiteRelationsOctets`) et les présentations anglaises (`limitePresentationsEnOctets`). Une capacité requise absente ou insuffisante bloque l’activation ou déclenche le retour arrière.

Au-delà de 10 Mio de corpus reconstitué, le MCP compatible doit déjà lire l’édition active avant la bascule. Qualifier aussi la commande de vérification d’un bundle réel sous le compte du déployeur périodique, avec son environnement et son accès aux racines Sigstore. [Ordre d’activation du lecteur](#activer-le-transport-partitionné)

## Reprendre après un échec du contrôle HTTPS

Une ligne JSON `deployment-https-check` identifie le contrôle en échec. Elle contient uniquement l’URL publique de la ressource vérifiée, le motif et, lorsque disponibles, le statut HTTP, le délai ou le code de sortie de curl. Les corps de réponse et les diagnostics bruts de curl restent hors du journal.

Si la commande de contrôle HTTPS échoue ou expire après la bascule et que le lien de l’édition précédente a été rétabli, le déployeur conserve la copie refusée dans un dossier privé et autorise un seul nouvel essai du même commit au prochain passage normal. Il revérifie la release GitHub, son intégrité et la provenance requise, puis refait les contrôles avant et après bascule. Un second échec maintient l’édition précédente et conserve la nouvelle copie refusée pour examen. Une copie préexistante et un échec d’un contrôle d’intégrité restent soumis à une revue opérateur.

## Retour arrière

Pour une correction ordinaire, restaurer le contenu souhaité dans Git puis publier un nouveau commit de `main`. Cette méthode conserve l’historique et utilise les contrôles habituels.

En incident, désactiver la seule ligne `# polradar-public-deploy` dans `crontab -e` avant une restauration manuelle. L’opérateur peut rétablir par remplacement atomique le lien vers l’une des versions conservées pour retour arrière. Le dossier initial reste disponible dans la sauvegarde privée. Ne pas copier aveuglément une archive dans la racine active.

1. Relever les révisions servies par [le manifeste du site](https://polradar.fr/build.json) et [l’API du corpus](https://polradar.fr/api/v1/corpus). Identifier l’édition validée à restaurer.
2. Après la bascule, exécuter `python3 scripts/etat-production.py --revision COMMIT_COMPLET --mcp-complet` depuis le dépôt. Contrôler le manifeste, les pages et la révision du corpus lue par le service.
3. Réactiver le cron de publication après validation du correctif qui doit prendre la suite. Exécuter de nouveau le contrôle pour cette révision.

## Exploitation et réglages Apache

L’opérateur peut inclure `apache-search-compression.conf` dans le seul vhost HTTPS de Polradar. Le fragment requiert `mod_filter` et `mod_deflate` et cible l’export JSON statique de la recherche. Après `apache2ctl configtest` et rechargement, comparer les GET avec et sans `Accept-Encoding: gzip`. Vérifier `Content-Encoding: gzip`, `Vary: Accept-Encoding` et l’égalité des empreintes après décompression. [Documentation Apache](https://httpd.apache.org/docs/2.4/mod/mod_deflate.html)

Les quatre anciens chemins `/icons/partage-*.svg` passent par l’alias `/icons/` d’Apache. Pour rediriger ces liens vers `/pictos-polradar/`, l’opérateur peut inclure `apache-legacy-share-icons.conf` dans le seul vhost HTTPS de Polradar, vérifier `apache2ctl configtest`, puis recharger Apache. Un GET sur `/icons/partage-x.svg` renvoie un `302` vers `/pictos-polradar/partage-x.svg`. [Ordre des redirections et des alias](https://httpd.apache.org/docs/2.4/mod/mod_alias.html#order)

Après une bascule validée par les contrôles HTTPS, le déployeur conserve la version active et les deux dernières versions locales déployées avec succès. Sous le même verrou, il examine les copies plus anciennes. Il supprime une copie seulement si le tag GitHub pointe sur son commit et si les empreintes SHA-256 publiées par GitHub concordent avec celles du manifeste attesté ou, pour un paquet en un seul TAR, avec celles de `site.sha256`. Les copies non vérifiables sont conservées. Si deux versions de retour arrière sont indisponibles, la purge est reportée au prochain déploiement réussi. Les décisions figurent dans `deploy.log`.

La configuration actuelle utilise `AllowOverride None`. Le site n’essaie pas de contourner ce réglage avec un `.htaccess`. La CSP est construite dans chaque document HTML. Les en-têtes Apache existants (HSTS, `nosniff`, protection de l’intégration en frame et restrictions de permissions) doivent être préservés.

Pour afficher la page « Page introuvable » de la version servie, l’opérateur peut inclure `apache-error-document.conf` dans le seul vhost HTTPS de Polradar. Vérifier `apache2ctl configtest` avant le rechargement. Un GET vers une adresse inexistante doit renvoyer le statut 404 avec la page Polradar et ses liens de navigation.

L’opérateur peut aussi appliquer dans le vhost, après revue, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` et `Content-Security-Policy: frame-ancestors 'none'`. Cette dernière politique d’en-tête complète la CSP du document. Les ressources `_astro` identifiées par leur contenu peuvent recevoir un cache immuable, tandis que HTML, JSON et XML doivent être revalidés.

Ces réglages privilégiés ne sont pas appliqués par le déployeur. Ils ne sont pas nécessaires à la récupération des nouvelles versions.

### Vérifier la confidentialité de la journalisation

Sur un environnement isolé, envoyer une question témoin inventée via POST,
puis utiliser une autre chaîne témoin comme paramètre d’une recherche REST.
Vérifier en privé les journaux d’accès, d’erreur et d’audit du vhost, le journal
systemd du service, les archives de rotation et les destinations de collecte
configurées. Rechercher une correspondance littérale et ne relever que le
nombre d’occurrences, le journal et l’intervalle contrôlé. La configuration
distribuée exclut les requêtes API et MCP de GoAccess. Un module d’audit ou
un proxy indépendant requiert son propre contrôle. Vérifier avec l’opérateur
les accès et durées de conservation des journaux, y compris les sauvegardes.

## Archives antérieures à la migration

Les identifiants historiques des éditions restent dans les liens du Radar et des exports de données. Le code associé à ces éditions a été expurgé des paramètres locaux. L’identifiant d’une archive antérieure à la migration désigne donc la publication d’origine. Pour tout nouveau déploiement, utiliser exclusivement une publication signée dont le tag, la révision, le manifeste et les attestations concordent. Les anciens paquets d’exploitation ont été retirés.
