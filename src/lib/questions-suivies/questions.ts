// Questions préparées sur des versions précises. Aucun rapprochement par nom ou mot-clé.
export const selection = [
  {
    id: 'philippe-retraites',
    version: 'philippe-retraites-1-v3',
    proof: '7a4c003c1e7894ae711da94c4bde66a241a6062be48bdc392d91b9d4e26d9a40',
    question: 'Édouard Philippe propose-t-il 65 ans pour tout le monde ?',
    answer:
      '65 ans est la cible générale, avec 45 annuités. La transition annoncée dure moins de dix ans. Des exceptions sont prévues pour la santé et les carrières longues.',
    missing:
      'Le calendrier par génération et les conditions précises de départ anticipé restent à vérifier.',
    criterion:
      'Relever l’âge légal, la durée de cotisation et les dérogations pour chaque génération dans les textes applicables.',
    effect:
      'Comparer les âges de départ constatés par génération et par motif de départ anticipé.',
    speech: 'philippe-retraites-2-v5',
  },
  {
    id: 'roussel-retraites',
    version: 'roussel-retraites-1-v2',
    proof: 'd03fe466da1fe695fa1277998754ce61ec4db28d9b77492691d86fe820c082f2',
    question:
      'Fabien Roussel a-t-il voté sur un départ à 60 ans en mars 2023 ?',
    answer:
      'Le scrutin retenu porte sur une motion de censure. Les 60 ans figurent dans sa profession de foi et dans le discours publié par le PCF.',
    missing: 'Le passage du discours ne précise pas la durée de cotisation.',
    criterion:
      'Vérifier l’âge d’ouverture des droits et les conditions de taux plein dans le barème de chaque génération.',
    effect:
      'Compter les départs effectifs à 60 ans et distinguer ceux à taux plein.',
  },
  {
    id: 'melenchon-retraite',
    version: 'melenchon-retraites-1-v2',
    proof: 'e316cffe8ee49425242619422283e4923d0aabafbb4ba43ebd1cd39adb682d27',
    question:
      'À quelles conditions Jean-Luc Mélenchon propose-t-il le taux plein à 60 ans ?',
    answer:
      'Les deux programmes associent le taux plein à 60 ans à quarante annuités. Le texte le plus récent prévoit un retour progressif.',
    missing:
      'Un calendrier d’application par génération permettrait de dater le passage au nouveau régime.',
    criterion:
      'Contrôler ensemble les deux seuils et le calendrier. Une abrogation isolée ne suffit pas à les établir.',
    effect:
      'Identifier les générations qui obtiennent effectivement le taux plein à 60 ans après quarante annuités.',
  },
  {
    id: 'lepen-tva-energie',
    version: 'lepen-climat-tva-energie-v2',
    proof: '28ef644514971f915b0b189e4ad4a23add322340379f30b5e6b336f9eed22217',
    question: 'Sur quelle baisse de TVA Marine Le Pen a-t-elle voté ?',
    answer:
      'Le scrutin de 2025 porte sur son amendement à 5,5 % pour les énergies. Le dépôt de 2026 est un autre amendement.',
    missing:
      'Pour établir le taux applicable, il faut retrouver le texte en vigueur, produit par produit.',
    criterion:
      'Vérifier le taux de TVA et sa date d’application pour l’électricité, le gaz, le fioul et les carburants.',
    effect: 'Distinguer le taux facturé des variations du prix hors taxe.',
  },
  {
    id: 'groupe-rn-aide-medicale',
    version: 'groupe-rn-ame-aide-urgence-v1',
    proof: '01fbfca129d6c850d37ee38fc5263244b0c835e23a21749144831ceb399f1b3f',
    question:
      'Quels soins le groupe RN inclut-il dans l’aide médicale d’urgence ?',
    answer:
      'Le dépôt de 2026 mentionne les soins vitaux, la détresse immédiate, la maternité et la prévention des maladies contagieuses. Cet amendement a été rejeté en commission.',
    missing:
      'La signature collective de 2026 ne permet pas de déduire un vote individuel de Marine Le Pen.',
    criterion:
      'Rechercher dans les textes applicables la liste des soins couverts, les bénéficiaires et les conditions de prise en charge.',
    effect:
      'Comparer les prises en charge par type de soin à population comparable.',
  },
  {
    id: 'roussel-logements',
    version: 'roussel-logement-construction-v1',
    proof: '0e86a0149a87ff57d6a3f010480a9e6b9953eae3d401aeced3946fa1ebdaf27f',
    question: 'Les 200 000 logements de Fabien Roussel sont-ils tous sociaux ?',
    answer:
      'Le terme « sociaux » figure en 2022. Le passage du discours de Marseille chiffre les constructions sans reprendre ce qualificatif.',
    missing:
      'Il faudrait une ventilation de l’objectif annuel par catégorie de logement.',
    criterion:
      'Obtenir la définition de la construction retenue, l’année de référence et la part de logements sociaux.',
    effect:
      'Séparer permis, mises en chantier et livraisons. Compter la part sociale à chaque étape.',
  },
  {
    id: 'ruffin-logements',
    version: 'ruffin-logement-construction-publique-v1',
    proof: '01c90ee808d737b1c8ce45e113f5159f57cc958299272d68870c32261ecc6de9',
    question:
      'Quels logements François Ruffin compte-t-il dans son objectif annuel ?',
    answer:
      'Son cahier logement vise 200 000 logements publics abordables par an. Le scrutin sur la loi ELAN ne portait pas sur cet objectif.',
    missing:
      'Un seuil de loyer et une définition de la production permettraient de compter les logements concernés.',
    criterion:
      'Identifier les catégories de logements publics retenues et les plafonds de loyer avant le premier décompte.',
    effect:
      'Compter les logements livrés chaque année dans ces catégories et vérifier les loyers appliqués.',
  },
  {
    id: 'melenchon-smic',
    version: 'melenchon-travail-1-v2',
    proof: 'd992b658a40215ae9218f3439cf36da960ed6074cdcd5c7da77e1e533208ce8f',
    question:
      'Comment la cible de SMIC de Jean-Luc Mélenchon a-t-elle évolué ?',
    answer:
      'De 1 400 à 1 700 euros nets par mois entre les deux campagnes. Les 1 600 euros de 2024 relèvent du programme collectif du Nouveau Front populaire.',
    missing:
      'Les montants sont nominaux. Ils ne mesurent pas le gain de pouvoir d’achat.',
    criterion:
      'Retrouver le barème publié et les cotisations applicables. Reconstituer le net mensuel pour une même durée de travail.',
    effect:
      'Comparer le montant net effectivement versé et la cible, à durée de travail identique.',
  },
  {
    id: 'melenchon-autonomie',
    version: 'melenchon-social-garantie-autonomie-v1',
    proof: 'f8be6291023d6ad34d054ceadbaf263970cbb9d6d71a26181065e90fc6e5dfb0',
    question:
      'Les deux montants de la garantie d’autonomie sont-ils comparables ?',
    answer:
      'Le texte de 2022 indique une plage d’âge. Le chapitre actuel chiffre le seuil pour une personne seule. La différence de montant ne suffit pas à établir une hausse à conditions égales.',
    missing:
      'Il manque une définition commune des bénéficiaires et des ressources prises en compte.',
    criterion:
      'Identifier la population, la composition du foyer, les ressources déduites et la date du seuil de pauvreté retenu.',
    effect:
      'Comparer le revenu après versement au seuil retenu pour chaque type de foyer.',
  },
];
