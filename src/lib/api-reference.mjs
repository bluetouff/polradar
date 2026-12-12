const str = { type: 'string' };
const date = { type: 'string', format: 'date' };
const url = { type: 'string', format: 'uri' };
const count = { type: 'integer', minimum: 0 };
const scope = {
  type: 'string',
  enum: ['campagne', 'parti', 'orientation', 'archive'],
};
const array = (items) => ({ type: 'array', items });
const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
});
const filter = (name, schema, description) => ({
  name,
  in: 'query',
  schema,
  description,
});
const segment = (name, schema, description) => ({
  name,
  in: 'path',
  required: true,
  schema,
  description,
});
const id = segment(
  'id',
  { ...str, minLength: 1, maxLength: 160 },
  'Identifiant exact obtenu dans la liste.',
);
const collections = [
  'sondages',
  'comparaisons-sondages',
  'radar',
  'relations',
  'debats',
  'consultations',
  'simulation-budgetaire',
  'economie',
  'agenda',
  'budgets',
  'marches',
  'parlement',
  'senat',
  'parlement-europeen',
  'sources',
  'droit',
  'verifications',
  'breves',
  'financements',
  'arcom',
  'graphiques',
  'indicateurs-documentaires',
];
const collection = segment(
  'collection',
  { ...str, enum: collections },
  'Jeu de données publié.',
);
const offset = filter(
  'offset',
  { ...count, maximum: 100000, default: 0 },
  'Position du premier résultat, à partir de zéro.',
);
const paging = { total: count, offset: count };
const maybeText = { type: ['string', 'null'] };
const revisionFilter = filter(
  'expectedRevision',
  { ...str, pattern: '^[0-9a-f]{40}$' },
  'Révision rendue au premier appel. Une révision différente renvoie HTTP 409.',
);
const fiche = {
  id: str,
  titre: str,
  auteur: str,
  candidatureAssociee: str,
  statutCandidature: str,
  dateRetrait: maybeText,
  sourceStatut: maybeText,
  theme: str,
  statut: scope,
  edition: str,
  verifieLe: date,
  url,
};
const evidence = {
  description: str,
  chiffres: { type: ['array', 'null'], items: { type: 'object' } },
  montants: { type: ['array', 'null'], items: { type: 'object' } },
  beneficiaires: maybeText,
  echeance: maybeText,
  financement: maybeText,
  sources: array(ref('Source')),
};
const nextOffset = { type: ['integer', 'null'], minimum: 0 };
const answerLink = object({ libelle: str, url });
const answerFilterId = {
  ...str,
  maxLength: 96,
  pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
};
const answerQuestion = {
  ...str,
  minLength: 1,
  maxLength: 300,
  description: 'Question autonome sur le corpus documentaire.',
};
const answerMode = {
  type: 'string',
  enum: ['recherche'],
  description:
    'Recherche de pièces par mots ou identifiant du catalogue public.',
};
const answerPartId = { ...answerFilterId, maxLength: 40 };
const answerLanguage = { ...str, enum: ['fr', 'en'] };
const schemas = {
  MethodeComparativeSondages: object({
    fenetreJours: { ...count, minimum: 1, maximum: 366 },
    ponderation: str,
    export: url,
  }),
  QuestionDocumentaire: {
    ...object(
      {
        question: answerQuestion,
        mode: answerMode,
        format: { type: 'string', enum: ['court', 'dossier'] },
        offset: {
          type: 'integer',
          minimum: 0,
          maximum: 100000,
          description:
            'Suite de la recherche dans la révision indiquée par expectedRevision.',
        },
        expectedRevision: revisionFilter.schema,
        constraints: ref('ContraintesDocumentaires'),
        language: answerLanguage,
        include: {
          ...array({ ...str, enum: ['funding', 'currentLaw'] }),
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          description:
            'Ajoute le financement ou les textes reliés à la question. À utiliser sans pagination ni requests.',
        },
        cursor: {
          ...str,
          pattern: '^(?:debut|[A-Za-z0-9_-]{48})$',
          description:
            'En mode recherche, debut demande un curseur. Continuez avec couverture.curseurSuivant et les mêmes paramètres, sans offset.',
        },
        requests: {
          ...array(ref('QuestionVoletDocumentaire')),
          minItems: 2,
          maxItems: 4,
          description:
            'Questions indépendantes. Renseignez mode et contraintes par volet. Les identifiants doivent être distincts.',
        },
      },
      [],
    ),
    oneOf: [{ required: ['question'] }, { required: ['requests'] }],
    if: { required: ['requests'] },
    then: {
      not: {
        anyOf: ['mode', 'offset', 'constraints', 'cursor', 'include'].map(
          (key) => ({
            required: [key],
          }),
        ),
      },
    },
    additionalProperties: false,
  },
  QuestionVoletDocumentaire: {
    ...object(
      {
        id: answerPartId,
        question: answerQuestion,
        mode: answerMode,
        constraints: ref('ContraintesDocumentaires'),
        language: answerLanguage,
      },
      ['id', 'question'],
    ),
    additionalProperties: false,
  },
  ContraintesDocumentaires: {
    ...object(
      {
        candidates: {
          ...array(answerFilterId),
          maxItems: 6,
          uniqueItems: true,
        },
        party: {
          ...str,
          maxLength: 120,
          description: 'Nom exact de la formation qui signe la proposition.',
        },
        author: {
          ...str,
          maxLength: 120,
          description: 'Nom exact de l’auteur documentaire.',
        },
        theme: answerFilterId,
        type: {
          ...str,
          enum: [
            'agenda',
            'breve',
            'candidat',
            'consultation',
            'dossier',
            'droit',
            'evenement',
            'evolution',
            'indicateur',
            'mesure',
            'question',
            'repere',
            'simulateur',
            'sondage',
            'source',
            'territoire',
            'theme',
            'verification',
            'vote',
          ],
        },
        catalogueYear: {
          ...str,
          pattern: '^[1-9][0-9]{3}$',
          description: 'Année de la fiche dans le catalogue Web.',
        },
        year: { ...str, pattern: '^[1-9][0-9]{3}$' },
        from: date,
        to: date,
        scope: {
          ...str,
          enum: ['campagne', 'parti', 'orientation', 'archive'],
        },
        archives: {
          type: 'boolean',
          description: 'Inclure les fiches documentaires archivées.',
        },
        version: { ...count, minimum: 1, maximum: 100000 },
        edition: {
          ...date,
          description: 'Date de l’édition du corpus servie.',
        },
      },
      [],
    ),
    additionalProperties: false,
  },
  PreuveDocumentaire: object(
    {
      id: str,
      document: str,
      url,
      passage: str,
      publication: date,
      anneePublication: str,
      justificatifPublication: str,
      consultation: date,
    },
    ['id', 'document', 'url', 'passage'],
  ),
  ChiffreDocumentaire: object(
    {
      libelle: str,
      valeur: str,
      valeurCitable: {
        ...str,
        description:
          'Valeur courte déjà formulée, avec son unité si nécessaire. Le libellé, la période, la base et la condition précisent son périmètre.',
      },
      unite: str,
      periode: str,
      base: str,
      condition: str,
      sourceId: str,
      urlSource: url,
      repereSource: str,
      etatPreuve: {
        ...str,
        enum: ['source_non_attribuee', 'repere_ambigu'],
      },
      affirmationId: str,
    },
    ['libelle', 'valeur'],
  ),
  PassageDocumentaire: object(
    {
      id: str,
      nature: {
        ...str,
        enum: [
          'texte-editorial',
          'citation-originale',
          'repere-documentaire',
          'donnee-documentee',
        ],
      },
      texte: str,
      source: ref('PreuveDocumentaire'),
      references: array(answerLink),
      affirmationsAuMemeRepere: array(str),
    },
    ['nature', 'texte', 'source'],
  ),
  EtatDocumentaire: {
    ...str,
    enum: ['documente', 'partiel', 'sans-resultat', 'ambigu', 'hors-perimetre'],
  },
  LienPresentationAnglaise: object({ label: str, url }),
  DocumentPresentationAnglaise: object(
    {
      id: str,
      versionId: str,
      title: str,
      summary: str,
      review: { ...str, enum: ['editorial', 'machine'] },
      url,
    },
    ['id', 'title', 'summary', 'review'],
  ),
  ReperePresentationAnglaise: object({
    id: str,
    label: str,
    criterion: str,
    state: str,
    stateLabel: str,
    text: str,
    sources: array(
      object({ id: str, url, passage: str, qualification: str, version: str }),
    ),
  }),
  IndicateurPresentationAnglaise: object({
    id: str,
    versionId: str,
    author: str,
    url,
    summary: str,
    limits: str,
    numerator: count,
    denominator: nextOffset,
    method: object({ id: str, version: count, url }),
    conditions: array(ref('ReperePresentationAnglaise')),
  }),
  PresentationDocumentaire: object(
    {
      language: { const: 'en' },
      title: str,
      guidance: str,
      items: array(ref('DocumentPresentationAnglaise')),
      indicators: array(ref('IndicateurPresentationAnglaise')),
      clarifications: array(ref('LienPresentationAnglaise')),
      comparison: array(ref('LienPresentationAnglaise')),
      dossier: ref('LienPresentationAnglaise'),
    },
    ['language', 'title', 'guidance'],
  ),
  AbsenceDocumentaire: object({
    portee: { ...str, enum: ['document', 'registre', 'série'] },
    valeur: str,
    urlSource: url,
  }),
  RelationQuestionDocumentaire: object(
    {
      id: str,
      qualification: { ...str, enum: ['reponse', 'complement'] },
      justification: str,
      statut: { ...str, enum: ['version-courante', 'version-depassee'] },
      versionCitee: str,
      versionCourante: str,
      regleVersion: { const: 'version-citee' },
      dateVersionCitee: date,
      dateVersionCourante: date,
    },
    [
      'id',
      'qualification',
      'justification',
      'statut',
      'versionCitee',
      'versionCourante',
      'regleVersion',
    ],
  ),
  CouvertureComparaisonDocumentaire: object({
    candidaturesDemandees: { type: ['integer', 'null'], minimum: 0 },
    candidaturesIdentifiees: count,
    candidaturesTraitees: count,
    avecPosition: count,
    sansPosition: count,
    complementsSeuls: count,
    resultatsTronques: count,
  }),
  ComplementComparaisonDocumentaire: object(
    {
      id: str,
      versionId: str,
      titre: str,
      url,
      auteur: str,
      statut: str,
      resume: str,
      source: ref('PreuveDocumentaire'),
      relation: ref('RelationQuestionDocumentaire'),
    },
    ['id', 'versionId', 'titre', 'url', 'auteur', 'statut', 'resume'],
  ),
  DossierComparaisonDocumentaire: object({
    etat: { ...str, enum: ['position', 'complement-seul', 'non-documente'] },
    nombrePositions: count,
    nombreComplements: count,
    resultatsTronques: count,
    url,
    supplementaires: {
      ...array(ref('ComplementComparaisonDocumentaire')),
      maxItems: 3,
    },
  }),
  VersionHistoriqueDocumentaire: object({
    versionId: str,
    urlVersion: url,
    observeLe: date,
    enregistreLe: {
      anyOf: [{ ...str, format: 'date-time' }, { const: '' }],
      description: 'Horodatage d’enregistrement, vide s’il est inconnu.',
    },
    nature: str,
    resume: str,
  }),
  ChangementHistoriqueDocumentaire: object(
    { champ: str, avant: str, apres: str },
    ['champ'],
  ),
  ComparaisonVersionsDocumentaire: object(
    {
      mesureId: str,
      avant: ref('VersionHistoriqueDocumentaire'),
      apres: ref('VersionHistoriqueDocumentaire'),
      champsModifies: array(ref('ChangementHistoriqueDocumentaire')),
      adresseSourcePartagee: { type: 'boolean' },
    },
    ['mesureId', 'avant', 'apres', 'champsModifies'],
  ),
  FicheHistoriqueDateDocumentaire: object(
    {
      mesureId: str,
      avant: {
        anyOf: [ref('VersionHistoriqueDocumentaire'), { type: 'null' }],
      },
      apres: ref('VersionHistoriqueDocumentaire'),
      champsModifies: array(ref('ChangementHistoriqueDocumentaire')),
      etapes: { ...array(ref('VersionHistoriqueDocumentaire')), maxItems: 5 },
      totalEtapesDatees: count,
      versionsNonDatees: count,
      adresseSourcePartagee: { type: 'boolean' },
      retraitDeCandidature: object({
        dateRetrait: date,
        source: ref('PreuveDocumentaire'),
      }),
    },
    [
      'mesureId',
      'avant',
      'champsModifies',
      'etapes',
      'totalEtapesDatees',
      'versionsNonDatees',
    ],
  ),
  ComparaisonDatesDocumentaire: object(
    {
      dateAvant: date,
      dateApres: date,
      baseDate: { const: 'enregistrement-polradar' },
      fuseau: { const: 'Europe/Paris' },
      fichesCorrespondantes: count,
      fichesSansVersionDateePourAuMoinsUneDate: count,
      fiches: { ...array(ref('FicheHistoriqueDateDocumentaire')), maxItems: 3 },
    },
    [
      'dateAvant',
      'baseDate',
      'fuseau',
      'fichesCorrespondantes',
      'fichesSansVersionDateePourAuMoinsUneDate',
      'fiches',
    ],
  ),
  CouvertureDocumentaire: object(
    {
      perimetre: str,
      total: nextOffset,
      limite: count,
      suivant: count,
      curseurSuivant: { ...str, pattern: '^[A-Za-z0-9_-]{48}$' },
      candidaturesSansResultatAttribue: array(str),
      url,
      comparaison: ref('CouvertureComparaisonDocumentaire'),
    },
    ['perimetre', 'total', 'limite', 'url'],
  ),
  VoletDocumentaire: object(
    {
      id: answerPartId,
      presentation: ref('PresentationDocumentaire'),
      volet: {
        ...str,
        enum: [
          'breve',
          'calendrier',
          'candidature',
          'comparaison',
          'dossier',
          'economie',
          'financement',
          'historique',
          'inconnue',
          'juridique',
          'proposition',
          'recherche',
          'scrutin',
          'simulation',
          'sondage',
          'source',
          'territoire',
          'verification',
        ],
      },
      etat: ref('EtatDocumentaire'),
      motif: str,
      explication: str,
      contraintes: ref('ContraintesDocumentaires'),
      historiqueVersions: ref('ComparaisonVersionsDocumentaire'),
      historiqueDate: ref('ComparaisonDatesDocumentaire'),
      couverture: ref('CouvertureDocumentaire'),
      absence: ref('AbsenceDocumentaire'),
      indicesResultats: { ...array({ ...count, maximum: 11 }), maxItems: 12 },
      pistes: array(answerLink),
      candidatures: {
        ...array(object({ id: str, nom: str, etat: str })),
        maxItems: 6,
      },
    },
    ['volet', 'etat', 'explication', 'couverture', 'indicesResultats'],
  ),
  ReponseDocumentaire: {
    ...object(
      {
        presentation: ref('PresentationDocumentaire'),
        etat: ref('EtatDocumentaire'),
        intention: {
          ...str,
          enum: [
            'breve',
            'calendrier',
            'candidature',
            'comparaison',
            'dossier',
            'economie',
            'financement',
            'historique',
            'inconnue',
            'recherche',
            'juridique',
            'proposition',
            'scrutin',
            'simulation',
            'sondage',
            'source',
            'territoire',
            'verification',
          ],
        },
        titre: str,
        explication: str,
        motif: str,
        historiqueDate: ref('ComparaisonDatesDocumentaire'),
        historiqueVersions: ref('ComparaisonVersionsDocumentaire'),
        contraintes: ref('ContraintesDocumentaires'),
        absence: ref('AbsenceDocumentaire'),
        couverture: ref('CouvertureDocumentaire'),
        resultats: {
          type: 'array',
          maxItems: 12,
          items: object(
            {
              id: str,
              versionId: str,
              candidatureAssociee: str,
              statutCandidature: str,
              statutCandidatureActuel: str,
              dateRetrait: date,
              sourceStatut: url,
              titre: str,
              resume: str,
              contenuDisponible: {
                ...str,
                enum: [
                  'extraits',
                  'texte-integral',
                  'reperes-documentaires',
                  'notice-seule',
                ],
              },
              passageIndexe: ref('PassageDocumentaire'),
              passagesComplementaires: {
                ...array(ref('PassageDocumentaire')),
                maxItems: 8,
              },
              passagesTronques: { type: 'boolean' },
              auteur: str,
              statut: str,
              date,
              typeDate: {
                ...str,
                enum: [
                  'consultation',
                  'publication',
                  'scrutin',
                  'observation',
                  'enregistrement',
                ],
              },
              url: { anyOf: [url, { const: '' }] },
              sources: { ...array(ref('PreuveDocumentaire')), maxItems: 6 },
              chiffres: { ...array(ref('ChiffreDocumentaire')), maxItems: 8 },
              relation: ref('RelationQuestionDocumentaire'),
              comparaison: ref('DossierComparaisonDocumentaire'),
            },
            ['id', 'titre', 'url', 'sources', 'chiffres'],
          ),
        },
        liens: array(answerLink),
        clarifications: { ...array(answerLink), maxItems: 2 },
        indicateurs: {
          ...array(
            object({
              id: str,
              auteur: str,
              url,
              resume: str,
              limites: str,
              methode: object({ id: str, version: count, url: str }),
              versionId: str,
              conditions: {
                ...array(
                  object({
                    id: str,
                    label: str,
                    text: str,
                    state: str,
                    sources: array(
                      object({
                        id: str,
                        url,
                        passage: str,
                        qualification: str,
                        version: str,
                      }),
                    ),
                  }),
                ),
                maxItems: 2,
              },
            }),
          ),
          maxItems: 6,
        },
        pistes: {
          ...array(answerLink),
          description:
            'Documents connexes proposés pour poursuivre la consultation. Ces liens n’étayent pas la réponse.',
        },
        volets: { ...array(ref('VoletDocumentaire')), maxItems: 4 },
      },
      [
        'etat',
        'intention',
        'titre',
        'explication',
        'couverture',
        'resultats',
        'liens',
      ],
    ),
    if: { properties: { intention: { const: 'dossier' } } },
    else: {
      if: {
        properties: { intention: { enum: ['comparaison', 'historique'] } },
      },
      then: { properties: { resultats: { maxItems: 6 } } },
      else: { properties: { resultats: { maxItems: 3 } } },
    },
  },
  ErreurDocumentaire: object({ code: str, erreur: str }),
  Source: object({
    document: str,
    url,
    passage: str,
    publication: { type: ['string', 'null'], format: 'date' },
    id: str,
    anneePublication: maybeText,
    justificatifPublication: maybeText,
    consultation: date,
  }),
  Mesure: object(
    {
      ...fiche,
      source: ref('Source'),
      resume: str,
      urlVersion: { ...maybeText, format: 'uri' },
      preuves: object(evidence),
    },
    [...Object.keys(fiche), 'source'],
  ),
  Fiche: object(
    {
      ...fiche,
      ...evidence,
      revision: count,
      urlVersion: { ...maybeText, format: 'uri' },
      versions: array({ type: 'object' }),
      liensDossier: { type: 'object' },
      liensDossierCourant: {
        type: 'object',
        description:
          'Rapprochements disponibles dans l’édition courante du corpus.',
      },
      statutCandidatureActuel: str,
      versionDemandee: maybeText,
      presentation: {
        allOf: [
          ref('DocumentPresentationAnglaise'),
          object({ language: { const: 'en' }, versionId: str }),
        ],
      },
    },
    [
      ...Object.keys(fiche),
      'description',
      'revision',
      'chiffres',
      'montants',
      'beneficiaires',
      'echeance',
      'financement',
      'versions',
      'liensDossier',
      'versionDemandee',
      'sources',
    ],
  ),
  Candidat: object(
    {
      id: str,
      nom: str,
      statut: str,
      organisation: str,
      url,
      retrait: date,
      sourceStatut: url,
    },
    ['id', 'nom', 'statut', 'organisation', 'url'],
  ),
  Index: object({
    version: { const: '1' },
    documentation: url,
    openapi: url,
    ressources: array(str),
  }),
  Corpus: object(
    {
      campagne: count,
      parti: count,
      orientations: count,
      archives: count,
      sources: count,
      themes: array(object({ id: str, label: str })),
      contratsCollections: {
        type: 'object',
        additionalProperties: object({
          version: count,
          compatible: { type: 'boolean' },
        }),
      },
      versionTransportCorpus: count,
      url,
    },
    [
      'campagne',
      'parti',
      'orientations',
      'archives',
      'sources',
      'themes',
      'url',
    ],
  ),
  Candidatures: object({ candidatures: array(ref('Candidat')) }),
  Mesures: object(
    { ...paging, resultats: array(ref('Mesure')), suivant: nextOffset },
    [...Object.keys(paging), 'resultats'],
  ),
  Publications: {
    oneOf: [
      object(
        {
          ...paging,
          suivant: nextOffset,
          collection: collection.schema,
          rubrique: url,
          methodeComparative: ref('MethodeComparativeSondages'),
          publications: array(
            object(
              {
                id: str,
                titre: str,
                date: str,
                institut: str,
                commanditaire: str,
                terrainDu: date,
                terrainAu: date,
                notice: url,
              },
              ['id', 'titre'],
            ),
          ),
        },
        [...Object.keys(paging), 'collection', 'rubrique', 'publications'],
      ),
      object({
        collection: { enum: ['senat', 'parlement-europeen'] },
        rubrique: url,
        couverture: { const: 'periode-non-couverte' },
        periodeDemandee: str,
        publication: { type: 'null' },
        periodes: array({ type: 'object' }),
        jeuVerifieLe: date,
        droitsSource: { type: 'object' },
        index: url,
      }),
    ],
  },
  Publication: object(
    {
      collection: collection.schema,
      rubrique: url,
      methodeComparative: ref('MethodeComparativeSondages'),
      publication: {
        type: 'object',
        description:
          'Enregistrement du jeu choisi avec ses champs d’origine, notamment dates, unités et références.',
      },
      source: { type: 'object' },
      lectureObservations: str,
      lecture: str,
    },
    ['collection', 'rubrique', 'publication'],
  ),
  Erreur: object({ erreur: str }),
};
export const apiRoutes = [
  {
    path: '/',
    key: 'index',
    title: 'Découvrir les ressources',
    titleEn: 'Discover available resources',
    returns: 'Index',
    params: [],
  },
  {
    path: '/reponse',
    key: 'reponse',
    method: 'post',
    title: 'Question documentaire avec preuves et périmètre',
    titleEn: 'Ask a question and retrieve its evidence and scope',
    returns: 'ReponseDocumentaire',
    params: [],
  },
  {
    path: '/corpus',
    key: 'corpus',
    title: 'Compter les fiches par statut et retrouver les thèmes',
    titleEn: 'Count records by status and discover topic identifiers',
    returns: 'Corpus',
    params: [],
  },
  {
    path: '/candidats',
    key: 'candidats',
    title: 'Lister les candidatures et leur statut',
    titleEn: 'List candidacies and their status',
    returns: 'Candidatures',
    params: [
      filter(
        'includeWithdrawn',
        { type: 'boolean', default: false },
        'Inclure les candidatures retirées.',
      ),
    ],
  },
  {
    path: '/mesures',
    key: 'mesures',
    title: 'Chercher des propositions',
    titleEn: 'Find proposals',
    returns: 'Mesures',
    params: [
      filter(
        'query',
        { ...str, minLength: 1, maxLength: 160 },
        'Mots du titre, du résumé, de l’auteur, de la candidature ou du thème.',
      ),
      filter(
        'candidate',
        { ...str, minLength: 1, maxLength: 96 },
        'Identifiant de la candidature associée.',
      ),
      filter(
        'theme',
        { ...str, minLength: 1, maxLength: 96 },
        'Identifiant du thème dans /corpus.',
      ),
      filter('scope', scope, 'Les archives sont exclues par défaut.'),
      filter(
        'candidateStatus',
        { ...str, enum: ['toutes', 'actives', 'retirees'], default: 'toutes' },
        'Statut de la candidature associée. Le texte de parti conserve son auteur.',
      ),
      filter(
        'sort',
        { ...str, enum: ['pertinence', 'alphabetique'] },
        'Ordre des résultats.',
      ),
      filter(
        'mode',
        { ...str, enum: ['preuves'] },
        'Service 1.5. Inclure les conditions, chiffres et tous les passages dans chaque résultat.',
      ),
      filter(
        'limit',
        { type: 'integer', minimum: 1, maximum: 25 },
        'Jusqu’à 25 fiches (10 par défaut). En mode preuves, jusqu’à 5 (3 par défaut).',
      ),
      offset,
    ],
  },
  {
    path: '/mesures/{id}',
    key: 'mesure',
    title: 'Lire une proposition et toutes ses sources',
    titleEn: 'Read a proposal and its original sources',
    returns: 'Fiche',
    params: [
      {
        ...id,
        description:
          'Identifiant exact de la fiche ou identifiant préfixé par mesure- dans le catalogue documentaire.',
      },
      filter(
        'version',
        { type: 'integer', minimum: 1 },
        'Version historique de la mesure.',
      ),
      filter(
        'language',
        answerLanguage,
        'Avec en, ajoute le titre et le résumé anglais si la version demandée est traduite.',
      ),
    ],
  },
  {
    path: '/donnees/{collection}',
    key: 'publications',
    title: 'Parcourir un jeu de données, 15 entrées par page',
    titleEn: 'Browse a dataset, 15 entries per page',
    returns: 'Publications',
    params: [
      collection,
      offset,
      filter(
        'periode',
        str,
        'Année de début de session pour senat ou date AAAA-MM-JJ pour parlement-europeen.',
      ),
      filter(
        'query',
        { ...str, maxLength: 160 },
        'Organisation, candidat, sujet ou changement pour consultations. Titre ou adresse pour sources, texte ou identifiant pour parlement. Institut, commanditaire, scénario, identifiant ou date AAAA-MM-JJ pour sondages. Titre, description ou code pour economie. Intitulé ou identifiant pour comparaisons-sondages et radar. Identifiant exact de question, mesure ou version pour relations.',
      ),
      filter(
        'recherche',
        { type: 'boolean' },
        'Avec parlement, inclut les trois institutions, les dépôts et les interventions.',
      ),
      filter(
        'candidat',
        str,
        'Identifiant du candidat dans la recherche parlementaire.',
      ),
      filter(
        'institution',
        { type: 'string', enum: ['assemblee', 'senat', 'parlement-europeen'] },
        'Institution du registre parlementaire.',
      ),
      filter('debut', date, 'Première date incluse.'),
      filter('fin', date, 'Dernière date incluse.'),
      filter(
        'nature',
        {
          type: 'string',
          enum: [
            'vote',
            'depot',
            'rapport',
            'intervention',
            'cosignature',
            'mise-au-point',
          ],
        },
        'Nature de l’acte ou du rôle documenté.',
      ),
      filter(
        'position',
        {
          type: 'string',
          enum: [
            'pour',
            'contre',
            'abstention',
            'non-votant',
            'non-votant-volontaire',
          ],
        },
        'Vote enregistré pour la personne filtrée.',
      ),
      filter('theme', str, 'Thème du registre parlementaire, dont numerique.'),
    ],
  },
  {
    path: '/donnees/{collection}/{id}',
    key: 'publication',
    title: 'Lire un relevé et ses références',
    titleEn: 'Read a record and its references',
    returns: 'Publication',
    params: [collection, { ...id, schema: { ...id.schema, maxLength: 300 } }],
  },
];
const errors = {
  400: 'Paramètres ou corps de requête invalides.',
  404: 'Identifiant ou ressource introuvable.',
  405: 'Méthode non autorisée.',
  409: 'La révision du site a changé ou le curseur documentaire ne correspond plus à la requête.',
  429: 'Quota atteint.',
  503: 'Service ou données temporairement indisponibles.',
};
const json = (schema) => ({ 'application/json': { schema } });
function responses(data, head, post = false) {
  const errorsByMethod = post
    ? {
        400: errors[400],
        403: 'Origine refusée.',
        405: errors[405],
        409: errors[409],
        413: 'Taille maximale de la requête ou de la réponse dépassée.',
        415: 'Le corps doit être en JSON UTF-8.',
        429: errors[429],
        503: errors[503],
      }
    : errors;
  const result = Object.fromEntries(
    Object.entries(errorsByMethod).map(([code, description]) => [
      code,
      head
        ? { description }
        : {
            description,
            content: json(ref(post ? 'ErreurDocumentaire' : 'Erreur')),
          },
    ]),
  );
  result['200'] = head
    ? { description: 'Ressource disponible, réponse sans corps.' }
    : {
        description: 'Réponse du corpus public.',
        content: json(
          object(
            {
              corpusVerifieLe: date,
              versionContrat: { type: 'integer', minimum: 1 },
              revisionDuSite: { ...str, pattern: '^[0-9a-f]{40}$' },
              revisionDuService: maybeText,
              sansResultat: { type: 'boolean' },
              donnees: ref(data),
            },
            [
              'corpusVerifieLe',
              'revisionDuSite',
              'revisionDuService',
              'sansResultat',
              'donnees',
            ],
          ),
        ),
      };
  return result;
}
export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'API publique de Polradar',
    version: '1.0.0',
    description:
      'Lecture du corpus de la présidentielle française. Les résultats conservent l’auteur, les sources et la révision publiée.',
  },
  servers: [{ url: 'https://polradar.fr/api/v1' }],
  externalDocs: {
    description: 'Guide de l’API',
    url: 'https://polradar.fr/api/',
  },
  security: [],
  paths: Object.fromEntries(
    apiRoutes.map(({ path, key, title, returns, params, method }) => [
      path,
      method === 'post'
        ? {
            post: {
              operationId: key,
              summary: title,
              description:
                'Transmettez la question dans le corps JSON. La présence de donnees.contraintes identifie la prise en charge du contrat de filtres. Un filtre non applicable aux preuves disponibles est signalé dans motif. Pour une requête avec Origin, utilisez https://polradar.fr.',
              requestBody: {
                required: true,
                content: json(ref('QuestionDocumentaire')),
              },
              responses: responses(returns, false, true),
            },
          }
        : {
            parameters: [...params, revisionFilter],
            get: {
              operationId: key,
              summary: title,
              responses: responses(returns, false),
            },
            head: {
              operationId: key + 'Head',
              summary: 'Vérifier la disponibilité de cette ressource',
              responses: responses(returns, true),
            },
          },
    ]),
  ),
  components: { schemas },
};
