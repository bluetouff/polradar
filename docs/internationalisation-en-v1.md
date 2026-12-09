# Édition anglaise du corpus documentaire

Le parcours commence dans `/en/search/`. La recherche envoie une question au service documentaire existant avec `language: "en"`. Une sélection partagée utilise le fragment de l’URL. Le service reçoit la question dans le corps du POST et renvoie la révision du site. Une révision figée différente de celle du service produit un HTTP 409.

Le moteur reconnaît des formulations comme « pension reform », « retirement reforms in France » et « France’s pension reform » en mode réponse et dans le catalogue. Le lexique renvoie à la notion française correspondante, sans modifier les noms, identifiants et passages cités entre guillemets. Dans les réponses du catalogue, les traductions suivent l’identifiant public et la version de la fiche.

## Versions et traductions

Les passages, auteurs, statuts, dates, identifiants et versions du résultat canonique restent accessibles dans `donnees.resultats`. Le service REST et `polradar_answer` renvoient le même objet `donnees.presentation` en anglais. Le premier niveau donne le titre, le contexte et les choix de périmètre. Chaque élément de `presentation.items` correspond au couple `id` et `versionId` d’un résultat ou d’une pièce complémentaire. Le dossier du droit en vigueur est identifié par son `id` et la révision du corpus. Les applications peuvent afficher une traduction marquée `editorial` ou `machine`, puis le dossier français lorsque la version demandée n’a pas de traduction.

Les résumés existants utilisent une empreinte de la version, de la portée, du titre, du texte et des renvois aux sources. Une modification de ces données invalide la traduction correspondante. Le même registre alimente les fiches anglaises et l’export `/api/presentations-en.json`. Le serveur charge cet export une fois par édition, vérifie l’empreinte de publication et recoupe les identifiants avant utilisation. Le catalogue des exports et l’archive versionnée du corpus publient le fichier.

## Retraites et évolutions

Les textes éditoriaux anglais dans `src/data/documentary-english.json` sont liés par empreinte aux critères relus en français ou aux deux états d’une transition. La compilation réclame une nouvelle relecture si ces entrées changent. La page `/en/method/` reprend la méthode des [indicateurs documentaires v1](indicateurs-documentaires-v1.md).

Le comparatif retraite rend les cinq critères, les deux comptages et les renvois de preuve jusqu’à la version. `presentation.indicators` expose les mêmes critères lorsque la réponse cite ces deux propositions. Le tableau anglais du droit en vigueur utilise les mêmes générations, dates d’effet et références que le dossier juridique du régime général. Les quatre transitions de la cohorte relue sont disponibles sur `/en/evolution/`. Les dates de consultation sans date politique établie figurent à part. Les deux pages proposent des CSV datés et le fichier JSON de l’édition.

Les dossiers français complets restent accessibles depuis les résultats anglais. Le champ `hreflang` relie les pages de recherche et les autres paires d’équivalents éditoriaux. Les éditions anglaises plus ciblées lient leur dossier de référence par le sélecteur de langue.

## Vérification

Les tests navigateur couvrent le parcours clavier de recherche, les choix de périmètre, la présentation d’un écart d’édition, les points de rupture et les liens vers les passages. Les tests Go sur le paquet de sortie comparent la preuve canonique FR et EN ainsi que les enveloppes REST et MCP. Les images capturées pendant la recette montrent l’état de l’interface aux largeurs testées.
