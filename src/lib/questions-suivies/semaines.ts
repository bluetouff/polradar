import premiere from '../../data/semaines-presse/2026-12-15.json';
import { lireSemaine } from './semaine.mjs';

// Le catalogue ne contient que les éditions relues, avec titre et résumé.
// L'horloge du build ne peut publier ni remplacer une semaine.
const catalogue = [
  {
    edition: premiere,
    empreinte:
      'd84225252cdd2875930c1fdf10392ca81ecc0a715183273063ede591fc8aa577',
  },
];
export const semaines = catalogue
  .map(({ edition, empreinte }) => {
    lireSemaine(edition, empreinte);
    return { ...edition, url: '/presse/semaine/' + edition.fin + '/' };
  })
  .sort((a, b) => b.fin.localeCompare(a.fin));
if (new Set(semaines.map((s) => s.fin)).size !== semaines.length)
  throw Error('Semaine publiée deux fois');
