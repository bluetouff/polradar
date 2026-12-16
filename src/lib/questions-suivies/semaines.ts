import premiere from '../../data/semaines-presse/2026-12-15.json';
import { lireSemaine } from './semaine.mjs';

// Le catalogue ne contient que les éditions relues, avec titre et résumé.
// L'horloge du build ne peut publier ni remplacer une semaine.
const catalogue = [
  {
    edition: premiere,
    empreinte:
      'b5907d1ae51c2facd469dc4230a1788396499c7954d23811c9d18a2b34953e65',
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
