import { csvValue } from '../features.mjs';

export const site = 'https://polradar.fr';
export function adresse(url) {
  if (typeof url !== 'string' || !url) return null;
  try {
    const link = new URL(url, site);
    return link.protocol === 'https:' && !link.username && !link.password
      ? link.href
      : null;
  } catch {
    return null;
  }
}

export function constituerDossier({
  titre,
  conclusion,
  methode,
  edition,
  date,
  debut,
  url,
  observations,
  limites,
  analyse,
  outil,
}) {
  const page = new URL(url, site);
  if (
    page.origin !== site ||
    !page.pathname.startsWith('/radar/') ||
    page.username ||
    page.password ||
    page.search ||
    !/^[a-f0-9]{40}$/.test(edition)
  )
    throw Error('Référence de publication non valide');
  const params = new URLSearchParams(page.hash.slice(1));
  params.set('edition', edition);
  page.hash = params.toString();
  const citation =
    'Polradar, « ' +
    titre +
    ' », ' +
    conclusion +
    ' Données arrêtées au ' +
    date.split('-').reverse().join('/') +
    '. Méthode ' +
    methode +
    '. ' +
    page.href;
  return {
    version: 1,
    titre,
    conclusion,
    methode,
    edition,
    debut,
    date,
    url: page.href,
    citation,
    limites: [...new Set(limites.filter(Boolean))],
    mcp: {
      name: 'radar_watch',
      arguments: { ...outil, expectedRevision: edition },
    },
    analyse,
    observations: observations.map((p) => ({
      ...p,
      source: adresse(p.source),
      notice: adresse(p.notice),
      url: adresse(p.url),
    })),
  };
}

export async function scellerDossier(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return {
    empreinte: Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join(
      '',
    ),
    donnees: data,
  };
}

export function tableauDossier({ empreinte, donnees: d }) {
  const keys = [
    'id',
    'enquete',
    'institut',
    'debut',
    'fin',
    'publication',
    'valeur',
    'etat',
    'question',
    'base',
    'population',
    'recueil',
    'source',
    'notice',
    'url',
  ];
  const header = [
    'Titre',
    'Conclusion',
    'Du',
    'Au',
    'Méthode',
    'Édition',
    'Empreinte du dossier',
    'Lien de lecture',
    'Limites',
    'Identifiant',
    'Enquête',
    'Institut',
    'Terrain du',
    'Terrain au',
    'Publication',
    'Observation',
    'État',
    'Question',
    'Base',
    'Population',
    'Recueil',
    'Source',
    'Notice',
    'Fiche',
    'Candidatures',
  ];
  const rows = d.observations.map((p) => [
    d.titre,
    d.conclusion,
    d.debut,
    d.date,
    d.methode,
    d.edition,
    empreinte,
    d.url,
    d.limites.join(' '),
    ...keys.map((k) => p[k]),
    p.liste?.join(' / '),
  ]);
  return (
    '\uFEFF' +
    [header, ...rows].map((row) => row.map(csvValue).join(';')).join('\r\n') +
    '\r\n'
  );
}
