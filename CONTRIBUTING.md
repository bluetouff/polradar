# Contribuer

Proposer les changements par pull request, avec un périmètre précis. Ne pas mélanger modification éditoriale, dépendance et déploiement sans nécessité.

Les contributions au code original relèvent de l’AGPL-3.0-only et les contributions à la base originale de l’ODbL-1.0. Les articles, illustrations et graphiques originaux sont sous CC BY 4.0 et le SDK et les exemples d’intégration externes sous MIT. Le nom, le logo et l’identité Polradar sont réservés. Pour toute pièce d’un tiers, documenter son auteur, sa provenance et les droits de reprise. Les règles sont publiées dans les [conditions de réutilisation](public/licenses/REUTILISATION.txt).

Pour une source, renseigner son URL HTTPS publique, son auteur dans le titre, son type, sa date de publication lorsqu’elle est connue et la date de consultation effective. Ne pas déduire une heure de publication du chemin d’une URL.

La rubrique Débats reprend les passages rattachés aux fiches par leurs références précises. Pour les regrouper sous un événement passé, renseigner `intervention.passages` avec les identifiants des sources de cet événement dont le format d’origine est qualifié. Indiquer `eventDate` si le jour de l’intervention est connu et distinct du jour de publication. Réserver `intervention.replay` à la source qui donne accès à l’enregistrement intégral. Les passages minutés du même enregistrement peuvent être reliés à ce replay par `publicationReference`.

Une nouvelle source française se publie avec son titre original. Si aucune traduction du titre n’existe, les pages de référence conservent le texte français et l’attribut `lang="fr"`. Le contrôle d’historique vérifie que les libellés déjà disponibles restent accessibles. Les règles propres aux passages, versions, éditions et événements restent inchangées.

Pour une fiche, conserver l’attribution, le millésime, les unités et le calendrier. Distinguer une proposition de campagne, un projet de parti, une orientation et une archive. Lors d’une modification substantielle, ajouter une entrée à l’historique. Ne pas réécrire une ancienne version pour masquer un changement.

Une mesure dans `measures.json` correspond à une proposition ou orientation distincte. Plusieurs mesures du même candidat sur un même thème sont permises. Renseigner les bénéficiaires, calendrier et financement uniquement après lecture de la source ; garder `null` lorsque la fiche ne les documente pas. Les paramètres et montants ont chacun leur unité et leur source. Les montants conservent période et base brut/net.

À chaque changement, ajouter dans `versions.json` un snapshot complet, avec un numéro consécutif, la date d’observation et l’heure effective d’enregistrement. Choisir `enrichissement` pour une précision de fiche, `correction` pour corriger une erreur, `programme` seulement pour une évolution politique documentée. `import` est réservé à la première version. Ne pas attribuer d’heure rétrospective aux fiches initiales. Mettre la mesure courante et son numéro de révision en accord avec le dernier snapshot. Exécuter `node scripts/check-history.mjs` ; les versions antérieures sont immuables.

Pour les trajectoires documentaires, `reviewHash` contrôle les états et les sources. `qualificationHash` lie cette empreinte à la méthode versionnée, aux catégories, à la date de revue, à la fenêtre, à la cohorte ordonnée et aux transitions annotées. L’API conserve `review.status` et précise `review.evidenceStatus` et `review.qualification.status`. Un écart appelle une relecture. Ne renouveler l’empreinte qu’après revue motivée. Ces contrôles ne vérifient ni le bien-fondé du jugement ni l’état actuel des pages distantes.

Pour un sondage, conserver la notice et sa page, le terrain, la publication, la population, les échantillons global/inscrit/utile, le tour, les candidatures, les résultats et les marges indiquées. Un changement de questionnaire, institut, méthode, tour ou composition doit produire une série distincte. Documenter toute incohérence de la notice. Les pourcentages sans intention exprimée sont distincts des résultats par candidat.

Les articles utilisent les champs `title`, `description`, `category`, `published`, `updated`, `sources`, `themes`, `featured` et `draft`. Les identifiants de sources et de thèmes doivent déjà exister. Aucune donnée indisponible ne doit être remplacée par un chiffre plausible.

La recherche indexe les champs des fiches et les passages des pages publiées. Pour un nouveau composant, placer `data-search-body` sur la partie documentaire du HTML. Relier les notes de tableau avec `aria-describedby` et conserver les unités dans la légende ou les en-têtes.

Un document externe enregistré dans les sources reste consultable par sa notice. Pour rendre son texte interrogeable, ajouter les passages relus dans `src/data/passages-sources/<identifiant de la source>.json`. Le champ `couverture` vaut `extraits` et chaque entrée de `passages` comporte `texte`, `repere` et `fragment`. Reproduire les réserves indispensables dans le même passage. Pour une transcription complète dont la republication est autorisée, indiquer `texte-integral`, le lien `licence` et l’empreinte `sha256Original` du document transcrit.

Exécuter `npm run validate`, `npm run test:e2e` et `npm run security:audit` avant une fusion. Une contribution n’autorise pas à modifier les secrets, l’infrastructure ou les données de production.

## Brèves illustrées

Pour préparer localement les annonces de rendez-vous et les scrutins dont le dossier contient des preuves structurées, lancer `node scripts/publish-editorial.mjs --draft-briefs` sur un relevé de veille, avec ses identifiants de passage `GITHUB_RUN_ID` et `GITHUB_RUN_ATTEMPT`. Le résultat dans `artifacts/editorial/brouillons.json` associe le texte Markdown à la preuve originale et indique les annonces à relire ou reportées. Reprendre le Markdown dans la procédure ci-dessous une fois la preuve relue et le sujet du dessin vérifié.

1. Rédiger la brève dans `src/content/breves/<id>.md` avec `draft: true`, ou reprendre une annonce vérifiée dans `breves-a-illustrer.json`, fourni par l’artefact GitHub `editorial-pending-illustrations`. Utiliser l’identifiant public de la brève et lire la source originale avant de choisir le sujet du dessin.
2. Créer avec ImageGen un croquis de reportage en paysage. Partir d’une situation, d’un portrait vérifiable ou d’un objet précis de la brève. Prendre le [dessin ferroviaire](public/illustrations/breves/polony-cahier-doleances-ferroviaire.png) comme référence pour le trait à la plume fine, les hachures manuelles et les zones laissées vides. Demander un PNG dont les traits sont de la seule couleur `#173746` et dont le fond est entièrement transparent. Réserver le dessin à l’illustration du sujet. Le titre et le logo sont composés séparément par le site.
3. Relire le dessin, en particulier le sujet représenté, puis saisir un texte alternatif bref en français. Préparer l’image à afficher et son texte alternatif avec la commande ci-dessous.
4. Passer le Markdown à `draft: false` quand le texte et l’image sont prêts. Pour publier la brève d’une annonce de veille, renseigner `publicationBrief` dans son entrée de `src/data/events.json` avec la date de parution à Paris. Conserver la date du document d’origine et la date de proposition `briefProposedOn`.
5. Exécuter `npm run build`, puis contrôler la brève dans `dist/breves/<id>/` et la carte PNG dans `dist/partage/breves/<id>.png`. La carte mesure 1 200 × 630 et réunit le dessin, le titre intégral de la page et le petit logo Polradar. Une correction du titre est répercutée au prochain build. Inclure le PNG du dessin, le texte alternatif et le contenu publié dans la même contribution.

```sh
npm run brief:illustration -- id-de-la-breve "/chemin/vers/le-dessin.png" "Description du sujet représenté."
```
