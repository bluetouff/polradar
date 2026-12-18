export const publication = {
  '@type': 'NewsMediaOrganization',
  '@id': 'https://polradar.fr/#publisher',
  name: 'Polradar',
  url: 'https://polradar.fr/',
  logo: 'https://polradar.fr/marque/polradar-192.png',
};

export const website = {
  '@type': 'WebSite',
  '@id': 'https://polradar.fr/#website',
  name: publication.name,
  url: publication.url,
  inLanguage: ['fr', 'en'],
  publisher: { '@id': publication['@id'] },
};

export const editorialByline = 'Rédaction Polradar';
