const translations: Record<string, string> = {
  'Candidate en attente du vote des adhérents':
    'Awaiting a vote by party members',
  'Candidature envisagée': 'Considering a run',
  'Candidature retirée': 'Candidacy withdrawn',
  Déclarée: 'Declared',
  'Désigné par une primaire': 'Selected in a primary',
  'Investi par son parti': 'Nominated by their party',
  'Investie par son parti': 'Nominated by their party',
  'Présentation de la version enrichie du plan climat Empreintes2050':
    'Presentation of the expanded Empreintes2050 climate plan',
  'Meeting de campagne': 'Campaign rally',
  'Meeting de campagne à Avion': 'Campaign rally in Avion',
  'Meeting de Jean-Luc Mélenchon au Robert (Martinique)':
    'Jean-Luc Mélenchon’s rally in Le Robert, Martinique',
  'Rencontre de campagne': 'Campaign meeting',
  'Réunion publique': 'Public meeting',
  'Réunion publique de Selma Labib et Gaël Quirante':
    'Public meeting with Selma Labib and Gaël Quirante',
  'Réunion publique de Nathalie Arthaud':
    'Public meeting with Nathalie Arthaud',
  'Réunion publique à Chambéry': 'Public meeting in Chambéry',
  'Croissance du PIB': 'GDP growth',
  'Inflation harmonisée': 'Harmonised inflation',
  'Taux de chômage': 'Unemployment rate',
  'Parmi les domaines suivants, lesquels devraient être, selon vous, les priorités d’action du prochain président de la République et de son gouvernement ?':
    'Which of the following areas do you think the next French president and government should prioritise?',
  'Ensemble des 1\u202f002 personnes interrogées.': 'All 1,002 respondents.',
  'Pouvoir d’achat': 'Purchasing power',
  Santé: 'Health',
  Sécurité: 'Public safety',
  'Dette publique': 'Public debt',
  Immigration: 'Immigration',
  Éducation: 'Education',
  'Inégalités et injustices sociales': 'Inequality and social injustice',
  Emploi: 'Employment',
  'Lutte et adaptation au dérèglement climatique':
    'Tackling and adapting to climate change',
  Retraites: 'Pensions',
  Fiscalité: 'Taxation',
  Logement: 'Housing',
  'Conflits internationaux': 'International conflicts',
  'Menace terroriste': 'Terrorist threats',
  'Sans réponse': 'No answer',
};

export function archiveText(value: string, language: 'en' | 'fr') {
  if (language === 'en' && Object.hasOwn(translations, value)) {
    return { text: translations[value], language: 'en' };
  }
  return { text: value, language: 'fr' };
}
