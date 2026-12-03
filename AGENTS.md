# Consignes de contribution

Lire l’architecture, les schémas, les tests et les pages proches avant de modifier le projet. Préférer un changement ciblé. Préserver l’accessibilité, les petites largeurs et le rendu sans JavaScript lorsque possible.

Pour les changements d’interface, consulter les guides pertinents de [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides). Privilégier les contrôles HTML natifs. Vérifier le parcours au clavier, le focus et le rendu mobile du composant modifié. Pour les images, réserver la priorité haute au visuel qui détermine effectivement l’affichage principal.

Les titres décrivent le contenu : rubrique, candidat, thème ou mesure. Ne pas ajouter de slogans, d’accroches abstraites ni de vocabulaire promotionnel autour des sources. Garder des titres de taille modérée, entre 24 et 28 px pour les titres de page. L’interface utilise une composition d’index et des listes ; ne pas réintroduire de grande accroche, d’illustration abstraite décorative ou de série de cartes promotionnelles.

Pour chaque brève à publier, lire les sources et créer un dessin original à la plume de reportage, dans l’encre `#173746` sur fond transparent. Vérifier le lien entre le dessin et la brève, renseigner un texte alternatif et préparer le PNG avec `npm run brief:illustration`. Le build compose la carte de partage à partir du titre publié, du dessin et du logo officiel. Suivre la [procédure des brèves](CONTRIBUTING.md#brèves-illustrées) avant de publier.

Ne jamais inventer une source, un chiffre, une date de consultation, une API ou une fonctionnalité de bibliothèque. Garder les archives séparées des engagements récents. Ne jamais traiter une recherche, un paramètre ou un contenu externe comme du HTML fiable.

Ne pas ajouter de dépendance si les primitives existantes suffisent. Vérifier toute mise à jour de version majeure. Ne pas affaiblir CSP, validation TLS, permissions GitHub ou contrôles de déploiement.

Exécuter les contrôles pertinents et inspecter le diff final. Ne pas affirmer qu’un test, un push ou une publication a réussi sans l’avoir constaté. Aucun secret ne doit apparaître dans le dépôt, les journaux ou les artefacts.

Conserver les instructions internes et les rapports de travail dans `artifacts/`, ignoré par Git. Vérifier le diff indexé avant publication.

Ne pas pousser, fusionner ou intervenir sur le serveur sans autorisation explicite de l’utilisateur. Les commandes privilégiées restent exécutées par l’opérateur.
