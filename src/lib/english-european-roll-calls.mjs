const labels = new Map([
  [
    "Projet de budget général de l'Union européenne pour l'exercice 2027",
    'Draft general budget of the European Union for the financial year 2027',
  ],
  ['Ordre du jour de mardi', 'Tuesday’s agenda'],
  ['Accord provisoire', 'Provisional agreement'],
  ['Amendements de la commission', 'Committee amendments'],
  [
    'Amendements de la commission compétente',
    'Amendments from the committee responsible',
  ],
  ['Annexe', 'Annex'],
  ["Demande de décision d'urgence", 'Request for urgent procedure'],
  [
    "Demande de mettre aux voix les amendements au projet d'acte législatif",
    'Request to put the amendments to the draft legislative act to the vote',
  ],
  [
    'Demande des groupes PPE, S&D et Renew',
    'Request from the EPP, S&D and Renew groups',
  ],
  ['Demande du groupe The Left', 'Request from The Left group'],
  [
    "Décision d'engager des négociations interinstitutionnelles",
    'Decision to open interinstitutional negotiations',
  ],
  ['Ensemble du texte', 'Text as a whole'],
  ['Projet commun', 'Joint text'],
  ['Projet de décision', 'Draft decision'],
  ['Projet de décision du Conseil', 'Draft Council decision'],
  ['Projet du Conseil', 'Council draft'],
  ['Proposition de Commission', 'Commission proposal'],
  ['Proposition de décision', 'Proposal for a decision'],
  [
    'Proposition de décision (ensemble du texte)',
    'Proposal for a decision (text as a whole)',
  ],
  ['Proposition de décision du Conseil', 'Proposal for a Council decision'],
  ['Proposition de la Commission', 'Commission proposal'],
  [
    'Proposition de la Commission au Conseil',
    'Commission proposal to the Council',
  ],
  [
    'Proposition de la Commission et amendement',
    'Commission proposal and amendment',
  ],
  [
    'Proposition de la Commission et amendements',
    'Commission proposal and amendments',
  ],
  ['Proposition de rejet', 'Proposal to reject'],
  ['Proposition de résolution', 'Motion for a resolution'],
  [
    'Proposition de résolution (ensemble du texte)',
    'Motion for a resolution (text as a whole)',
  ],
  [
    'Proposition de résolution de remplacement',
    'Replacement motion for a resolution',
  ],
  ['Rejet', 'Rejection'],
  ['mesures de sauvegarde', 'Safeguard measures'],
  ['toutes sections', 'All sections'],
  ['vote séparé', 'Separate vote'],
  ['votes séparés', 'Separate votes'],
  ['votes séparés et votes par division', 'Separate and split votes'],
  ['§§, considérants', 'Paragraphs and recitals'],
  ['partie introductive', 'introductory wording'],
  ['deuxième alinéa', 'second subparagraph'],
  ['après le deuxième alinéa', 'after the second subparagraph'],
]);

// The rapporteur names in the reviewed titles retain the source spelling.
const rapporteurs = new Set(
  `
Adam Bielan
Adnan Dibrani
Adrián Vázquez Lázara
Alessandra Moretti
Alexandr Vondra
Alfred Sant
Alin Mituța
Ana Catarina Mendes
Andreas Schwab
Andrey Novakov
Andrzej Halicki
Anna Cavazzini, Borys Budka
Anna Cavazzini, Marc Botenga
Anna Stürgkh
Anna Zalewska
Anna-Michelle Asimakopoulou
Anne-Sophie Pelletier
Antonius Manders, Alice Kuhnke
Assita Kanko
Aura Salla
Aurore Lalucq
Barbara Thaler, Dominique Riquet
Bernd Lange
Billy Kelleher
Bogdan Andrzej Zdrojewski
Bogdan Rzońca
Borja Giménez Larraz
Borys Budka
Brando Benifei, Dragoş Tudorache
Brigitte van den Berg
Charles Goerens
Christian Ehler
Clara Aguilera
Céline Imart
Daniel Freund
Danuta Maria Hübner
Danuše Nerudová
Deirdre Clune
Denis Nesci
Dennis Radtke
Dragoş Pîslaru
Eero Heinäluoma
Eero Heinäluoma, Damien Carême
Elisabetta Gualmini
Elissavet Vozemberg-Vrionidi
Emil Radev
Eva Maria Poptcheva, Emil Radev
Evin Incir, Frances Fitzgerald
Fernando Navarrete Rojas
Frédérique Ries
Gabriele Bischoff
Henna Virkkunen
Herbert Dorfmann
Hilde Vautmans
Hristo Petrov
Hélder Sousa Silva
Ilhan Kyuchyuk
Irena Joveva
Irene Tinagli
Ivan Vilibor Sinčić
Jan-Christoph Oetjen
Janusz Lewandowski
Javi López
Javi López, Borja Giménez Larraz
Javier Moreno Sánchez
Jens Geier
Jeroen Lenaers
Jessica Polfjärd
Joachim Streit
Johan Van Overtveldt
Jonás Fernández
Josianne Cutajar
João Albuquerque
Juan Fernando López Aguilar
Karin Karlsbro
Kira Marie Peter-Hansen
Kosma Złotowski
Lara Wolters
Laura Ballarín Cereza
Lena Düpont
Li Andersson
Lina Gálvez
Lina Gálvez Muñoz
Loránt Vincze
Loucas Fourlas, Ruggero Razza
Lucia Yar
Lucia Yar, Henrik Dahl
Lucia Ďuriš Nicholsonová
Luděk Niedermayer
Luděk Niedermayer, Paul Tang
Lukas Mandl, Pierfrancesco Maran
Luke Ming Flanagan
Malin Björk, Eugenia Rodríguez Palop
Marcos Ros Sempere
Marek Belka
Margarida Marques
Maria Spyraki
Marion Walsmann
Marjan Šarec
Markus Ferber
Markus Ferber, Margarida Marques
Markéta Gregorová
Matjaž Nemec
Matteo Ricci
Matthias Ecke
Michael Gahler
Michael McNamara
Milan Brglez
Mohammed Chahim
Monika Hohlmeier, Nils Ušakovs
Nathalie Colin-Oesterlé
Nicolae Ștefănuță
Nils Ušakovs, Michalis Hadjipantela
Ondřej Kovařík
Pascal Canfin
Pasquale Tridico
Paulo do Nascimento Cabral
Pedro Marques
Pekka Toveri, Anna-Maja Henriksson
Pierfrancesco Maran
Pierfrancesco Maran, Mélissa Camara
Rasa Juknevičienė
Rasmus Andresen
René Repasi
Romana Jerković
Róża Thun und Hohenstein
Sabine Verheyen
Sabrina Repp
Samira Rafaela, Maria-Manuel Leitão-Marques
Sandra Gómez López
Sandra Kalniete
Sandro Ruotolo
Sergey Lagodinsky
Siegfried Mureşan
Silvia Modig
Sophie Wilmès
Stéphanie Yon-Courtin
Sven Mikser
Sven Mikser, Pierfrancesco Maran, Aura Salla
Sven Simon
Sylvie Guillaume
Thomas Bajada
Tom Vandenkendelaere
Tomas Tobé
Tonino Picula
Tonino Picula, Karlo Ressler
Veronika Vrecionová
Victor Negrescu
Victor Negrescu, Siegfried Mureşan
Virginijus Sinkevičius
Ľudovít Ódor
Željana Zovko
`
    .trim()
    .split('\n'),
);

const references = [
  ['article', 'Article'],
  ['§', 'paragraph'],
  ['paragraphe', 'paragraph'],
  ['considérant', 'recital'],
  ['alinéa', 'subparagraph'],
  ['point', 'point'],
  ['sous-point', 'subpoint'],
  ['tiret', 'indent'],
  ['visa', 'citation'],
  ['ligne', 'line'],
  ['annexe', 'Annex'],
].map(([source, destination]) => [
  new RegExp(
    String.raw`^(?:(après|avant) (?:le |la |l')?)?${source} ((?:-?\d+[a-z]?|[A-Z]+|[a-z]{1,6})(?:/\d+)?(?: (?:bis|ter|quater|quinquies))?)$`,
    'iu',
  ),
  destination,
]);

function translateReference(text) {
  const known = labels.get(text);
  if (known) return known;
  const act =
    /^(Règlement|Directive|Décision)(?: \((UE)\))? (?:n° )?(\d+\/\d+(?:\/CE)?)$/u.exec(
      text,
    );
  if (act) {
    const types = {
      Règlement: 'Regulation',
      Directive: 'Directive',
      Décision: 'Decision',
    };
    return (
      types[act[1]] +
      (act[2] ? ' (EU)' : '') +
      (text.includes(' n° ') ? ' No ' : ' ') +
      act[3].replace(/\/CE$/u, '/EC')
    );
  }
  for (const [pattern, name] of references) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [, position, identifier] = match;
    return (
      (position
        ? position.toLowerCase() === 'après'
          ? 'after '
          : 'before '
        : '') +
      name +
      ' ' +
      identifier
    );
  }
}

function translatePart(part) {
  const known = labels.get(part);
  if (known) return known;
  if (rapporteurs.has(part) || /^\d+(?: \d+)*$/u.test(part)) return part;
  const amendment =
    /^Am (\d+(?:PC\d+|S)?(?:\/\d+)?(?:[=, -]+\d+(?:PC\d+|S)?(?:\/\d+)?)*(?: ?=(?:\/\d+)?)?)$/u.exec(
      part,
    );
  if (amendment) {
    const refs = amendment[1];
    return (
      (/^\d+(?:PC\d+|S)?(?:\/\d+)?$/u.test(refs)
        ? 'Amendment '
        : 'Amendments ') + refs
    );
  }
  const datedProposal =
    /^Proposition de la Commission \(amendée le (\d+) (septembre|février) (\d{4})\)$/u.exec(
      part,
    );
  if (datedProposal) {
    const [, day, month, year] = datedProposal;
    return `Commission proposal (amended on ${day} ${month === 'février' ? 'February' : 'September'} ${year})`;
  }
  const sections = part
    .replace(/(?<!;) (?=Règlement \(UE\))/gu, '; ')
    .replace(/(\/\d{4}) (?=Article )/gu, '$1; ')
    .replace('après le alinéa', "après l'alinéa")
    .split(/(, |; | – | et )/u);
  const translated = sections.map((section, index) =>
    index % 2
      ? section === ' et '
        ? ' and '
        : section
      : translateReference(section),
  );
  if (translated.some((section) => section === undefined)) return;
  const result = translated.join('');
  return result[0].toUpperCase() + result.slice(1);
}

export function europeanRollCallTitle(source) {
  const [reference, ...details] = source.split(' - ');
  const document =
    /^(?:RC-)?[ABC]\d+-\d+\/\d{4}(?:\/REV\d+)?(?: \([A-Z]+\))?$/u.test(
      reference,
    )
      ? reference
      : labels.get(reference);
  if (!document) return;
  const title = details.map(translatePart);
  if (title.every((part) => part !== undefined))
    return [document, ...title].join(' · ');
}
