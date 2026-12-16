// Sans second argument, seul un brouillon est produit, sur la sortie standard.
// Après relecture, passer aussi le fichier complété d’un titre et d’un résumé
// pour contrôler le contenu avant de reporter son empreinte dans le catalogue.
import { readFileSync } from 'node:fs';
import {
  lireSemaine,
  preparerSemaine,
} from '../src/lib/questions-suivies/semaine.mjs';
import { digest } from '../src/lib/radar/polls.mjs';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const semaine = preparerSemaine(
  read(process.argv[2] ?? 'dist/api/changements.json'),
);
if (process.argv[3]) {
  const edition = read(process.argv[3]);
  const { titre, resume, ...contenu } = edition;
  if (digest(contenu) !== digest(semaine))
    throw Error('Le registre ou le contenu de la revue a changé');
  const pin = digest(edition);
  lireSemaine(edition, pin);
  console.log(edition.fin, pin);
} else {
  console.log(JSON.stringify(semaine, null, 2));
}
