# Contre-audit Polradar du 2 décembre 2026

## Éditions contrôlées

Le [registre public du corpus](https://polradar.fr/api/v1/corpus) servait le site `b7277b5b3570561429418cde1a4636e8b500bd87` et le MCP `fd233c8106fcfc7db2cda33cfe6c7add308bb7d7` au moment des mesures. Les corrections sont dans le worktree `codex/contre-audit-2-decembre`. Les essais locaux comparent, selon le contrôle, le corpus public attesté à contenu constant ou le site reconstruit avec les modifications éditoriales. La recette ne change pas l’édition publique.

## Recherche publique et recherche corrigée

| Épreuve                                 | Production observée                                                                                            | Recette locale                                                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Exportations électriques                | 0 réponse correcte sur 4 formulations inédites                                                                 | 5 formulations positives et 4 exclusions sur l’année, la valeur, l’unité ou l’attribution                                             |
| Mélenchon et Lisnard sur le chiffrement | 1 bon dossier sur 4, 2 réponses ambiguës, 1 dossier sur l’usage alors que la question porte sur la réquisition | 4 formulations documentées selon leur périmètre et une question mêlant les deux périmètres explicitement renvoyée à une clarification |
| Parité de la réponse agentique          | 8 enveloppes identiques entre formulaire Web, REST et MCP                                                      | 8 enveloppes identiques entre formulaire Web, REST et MCP                                                                             |

Le bilan de RTE confirme un **solde exportateur net de 92,3 TWh en 2025**. Le comparatif sépare l’usage d’outils chiffrés de l’accès aux messages ou de leur réquisition. Le registre ne documente pas de position de David Lisnard sur l’accès aux échanges chiffrés. [RTE, bilan électrique 2025](https://analysesetdonnees.rte-france.com/bilan-electrique-2025/echanges) · [Usage des outils chiffrés](https://polradar.fr/questions/numerique-outils-chiffres/) · [Accès aux communications](https://polradar.fr/questions/numerique-acces-communications/)

## Transport et poids de l’index

Le même GET public de `/api/recherche.json` a transféré **10 538 337 octets** pour chacun des encodages demandés, `identity`, `gzip` et `br`. Les trois corps avaient la même empreinte SHA-256. Les réponses observées n’annonçaient ni `Content-Encoding` ni `Vary`. Avec le fragment livré, Apache a transféré **1 635 363 octets** en gzip sur le même fichier, soit −84,5 %. Le corps décompressé avait l’empreinte publique et le fichier JSON témoin n’a pas été compressé. Le fragment doit être chargé dans le vhost public pour produire ce résultat en production. [Contrat de compression Apache](https://httpd.apache.org/docs/2.4/mod/mod_deflate.html)

Sur les **14 950 entrées** du même corpus, la compression de l’index initial passe de **1 424 648 à 1 385 271 octets** (−2,8 %) et sa représentation développée de **7 201 446 à 6 219 776 octets** (−13,6 %). Les entrées reconstituées sont identiques et le classement est identique sur les 208 requêtes de référence et 10 essais de charge. La lecture accepte encore l’ancien format.

L’index effectivement produit par le build final pèse 1 385 869 octets pour 14 951 entrées. Le banc vérifie aussi ses lignes et ses 218 classements contre le catalogue JSON de ce build.

Le fractionnement par type donne **1 392 996 octets** au total, 0,6 % de plus que l’index compact global. Aucun écart sur les **3 924** essais lorsque le type est connu. Une recherche centrale sans filtre doit toujours accéder à tous les types pour préserver le classement. Le format compact global est conservé.

À 50 000 entrées simulées, l’index pèse 5,59 Mo compressé et 33,32 Mo après décompression. Sur la machine de recette, chargement, décodage et construction ont pris 3,20 s et le p95 à chaud est de 18 ms. Il s’agit d’une mesure sous Node sur un corpus dupliqué, hors transfert réseau et rendu. À cette taille, le coût au premier chargement reste le principal écart avec les objectifs de capacité. [Objectifs et profil de capacité](./search-capacity.md)

## Preuves et enrichissements éditoriaux

- La récupération de passages regroupe les preuves compatibles d’une fiche et déduplique les références. Les différences de période ou de population restent distinctes. Les chiffres incompatibles dans un même périmètre ressortent comme contradictions avec leurs références. Sur la même suite de six tests, l’ancienne implémentation en réussit un et la correction les réussit tous.
- La révision 5 de la fiche Retailleau indique le maintien des règles actuelles en 2027, les plafonds d’écart de pension de **3 %, 6 % et 12 %** en 2028, 2029 et 2030, à la baisse comme à la hausse, et la pleine application prévue en 2031. Le **gain d’environ 9 Md€ à l’horizon 2032** est une estimation de la campagne pour la réforme des âges. La source ne précise pas si le montant est annuel ou cumulé. [Programme de Bruno Retailleau, mesure 108](https://www.avecretailleau.fr/projet/mesure/d)
- La fiche, les cartes de comparaison et les réponses agentiques permettent d’afficher une condition à côté de la quantité à laquelle elle s’applique. Le taux plein à **65 ans** annule la décote liée à l’âge et laisse s’appliquer la proratisation du montant selon la durée cotisée.
- Le contrôle documentaire écrit des propositions à valider et des lectures à arbitrer. Il s’appuie sur les faits structurés et accepte des passages relus rattachés à une version de fiche et à une source déjà citée. Sur 11 355 fiches, il a lu trois faits structurés et cinq extraits relus. Il a produit six propositions sans changer les fiches. Le lot couvre les cinq champs demandés. Le contrôle examine les champs structurés et peut donc faire remonter une précision déjà présente en prose. Le registre de segments conserve des repères et le contrôle de l’intégralité de ces documents demanderait leur texte. [Extraits relus](./extraits-champs-2026-12-02.json)

```bash
node scripts/check-documentary-fields.mjs --extraits docs/audits/extraits-champs-2026-12-02.json
```

## Éditions graphiques

En production, l’édition du 19 novembre de la cohorte 1969 et après renvoyait à la révision 4 de la fiche Retailleau, enregistrée le 29 novembre. La recette reconstitue les huit graphiques depuis le corpus du 19 novembre (`018c9a0`) et renvoie à la révision 2 de Retailleau, enregistrée le 17 novembre. Chaque SVG figé contient ses valeurs, ses références, ses versions et ses dates. Son empreinte couvre l’ensemble. Le test modifie ensuite le corpus actif et vérifie que le SVG figé conserve ses octets et ses références. Les anciennes URL d’images restent résolubles.

Les exports autonomes du Studio contiennent leur table et leurs preuves. Pour les sondages, les séries économiques et la CSG, l’intégration figée, le téléchargement et le lien fourni par l’API désignent les mêmes octets. L’export transporte aussi les valeurs sous un seuil, avec la borne, le libellé et une valeur numérique absente. Hors retraites, les URL figées calculées au build restent tributaires du contenu courant pour leur disponibilité entre deux éditions. Un SVG autonome téléchargé garde son contenu après la mise à jour.

## Parcours mobile

La rubrique Mon quotidien conserve ses 14 outils et les regroupe par intention. La recherche centrale expose l’accès direct aux outils pertinents. Les calculs personnels restent dans le navigateur. Les vérifications mobiles portent sur le nombre d’activations jusqu’au bon outil, le délai de réponse, l’absence de débordement horizontal et l’accès à une preuve depuis la réponse.

| Parcours sur Chromium à 360 px           | Production                                  | Recette                                           |
| ---------------------------------------- | ------------------------------------------- | ------------------------------------------------- |
| CSG depuis la recherche                  | Résultat générique, deux activations        | Lien direct, une activation et focus sur le titre |
| Âge de départ selon l’année de naissance | Aucun lien vers l’outil parmi les résultats | Lien direct, une activation et focus sur le titre |
| Inventaire de Mon quotidien              | 14 outils distincts, 3 groupes              | 14 outils distincts, 4 intentions                 |

Sur un rejeu mobile de huit questions, le délai médian entre la validation et la réponse est de 58 ms en production et de 50,5 ms en local. Ces mesures proviennent d’environnements réseau différents. Les deux parcours ont également été vérifiés au clavier et les captures à 360 px ne présentent aucun débordement horizontal.

À 390 px en recette, une activation clavier de « Voir la source · Valeur publiée » ouvre la référence RTE en 35 ms dans l’essai, avec déplacement du focus et sans débordement. Le contrôle de confidentialité vérifie qu’une saisie de salaire ne déclenche pas d’appel réseau.

## Comparaison des moteurs

Le banc indépendant compte 100 questions. Les deux moteurs lisent l’archive attestée du même site. Le client et le modèle sont identiques, de même que les fichiers du barème et des questions. Les résultats portent sur le parcours agentique complet et combinent récupération, interprétation et citation par le client. Les durées de ces tours en recette couvrent les appels au modèle.

| Indicateur                               | Service public reconstitué | Service candidat |
| ---------------------------------------- | -------------------------: | ---------------: |
| Questions indépendantes réussies         |                     70/100 |           66/100 |
| Faits conformes, questions indépendantes |                     96/124 |           93/124 |
| Faits corrects avec citation conforme    |                     91/124 |           86/124 |
| Précision des citations                  |                     89,7 % |           83,1 % |
| Temps médian du tour indépendant         |                    15,58 s |          14,57 s |
| Questions de généralisation réussies     |                       6/10 |             5/10 |

Le banc indépendant compte cinq réussites supplémentaires et neuf reculs appariés. Dans le petit jeu inédit, la question sur le seuil dans la pétition RIC est le seul changement de verdict. Les deux moteurs ont rendu l’absence dans le bon statut et avec la source attendue. La formulation du fait par le client candidat est en dehors des valeurs acceptées par le barème.

Un second contrôle a comparé séparément les sorties des moteurs avant le modèle, sur les 110 textes exacts. La recherche ordinaire et la recherche avec passages renvoient les mêmes données sur les 110 textes. La réponse documentaire varie sur six questions. Parmi les neuf reculs du banc, une seule question a une réponse directe différente, celle d’Horizon Europe. Le candidat y fournit le facteur deux et son passage sourcé, tandis que le moteur de production ne donne aucun résultat direct. Ce contrôle isole l’entrée exacte et ne couvre pas toutes les reformulations ni les combinaisons d’appels du client. Une exécution par moteur ne permet pas de confirmer la cause du recul du score global.

Le jeu de généralisation contient dix formulations réservées. Plusieurs réutilisent des faits déjà connus, avec une formulation, une sélection de preuve ou un croisement différents. Ce petit échantillon indique comment le moteur réagit aux formulations inédites. Un score global de fiabilité demanderait un corpus de questions inédites plus large.

Le seul écart ajouté après la compilation du binaire de recette déclenche une clarification lorsque deux faits ont la même valeur et des conditions différentes. Le corpus attesté de la comparaison contient trois faits structurés, sur des sujets distincts. Ce cas complémentaire est vérifié séparément par les tests de consolidation.

## Validation du lot local

Le build final vérifie les liens, la CSP et les ressources de 17 402 pages. Astro ne signale aucun diagnostic. Les 271 tests Node, les 186 tests Python et les 37 scénarios Chromium ciblés passent. Le contrat MCP passe sous détecteur de courses sur une archive locale segmentée, dont le corpus est identique octet pour octet à celui du paquet final. Les tests MCP vérifient notamment les deux recherches, la fiche Retailleau v5 et ses conditions, les relations de preuve et les deux versions du protocole.
