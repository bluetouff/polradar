import exceptions from '../data/english-roll-call-exceptions.json' with { type: 'json' };
import {
  englishBillTitle,
  englishBudgetMission,
} from './english-roll-call-bills.mjs';
import { europeanRollCallTitle } from './english-european-roll-calls.mjs';

const readings = new Map([
  ['première lecture', 'first reading'],
  ['premiere lecture', 'first reading'],
  ['1ère lecture', 'first reading'],
  ['deuxième lecture', 'second reading'],
  ['troisième lecture', 'third reading'],
  ['nouvelle lecture', 'further reading'],
  ['lecture définitive', 'final reading'],
  ['texte de la commission mixte paritaire', 'joint committee text'],
  ['texte de la commission paritaire', 'joint committee text'],
  ['texte de la commisison mixte paritaire', 'joint committee text'],
  ['procédure accélérée', 'expedited procedure'],
  ['urgence déclarée', 'urgent procedure'],
  [
    "article 58 du Règlement de l'Assemblée nationale",
    'Rule 58 of the National Assembly',
  ],
  ['seconde délibération', 'second deliberation'],
  ['deuxième délibération', 'second deliberation'],
  ['art. 34-1 de la Constitution', 'Article 34-1 of the Constitution'],
  ['article 34-1 de la Constitution', 'Article 34-1 of the Constitution'],
]);

const sponsors = new Map([
  ['Gouvernement', 'the Government'],
  ['commission', 'the committee'],
  ['commission saisie au fond', 'the committee responsible'],
  ['commission des finances', 'the Finance Committee'],
  [
    "commission des finances, de l'économie générale et du contrôle budgétaire",
    'the Finance, General Economy and Budgetary Control Committee',
  ],
  ['commission des affaires sociales', 'the Social Affairs Committee'],
  ['commission des lois', 'the Law Committee'],
  [
    "commission des lois constitutionnelles, de la législation et de l'administration générale de la République",
    'the Committee on Constitutional Laws, Legislation and General Administration of the Republic',
  ],
  [
    "commission des affaires culturelles et de l'éducation",
    'the Cultural Affairs and Education Committee',
  ],
  ['commission des affaires économiques', 'the Economic Affairs Committee'],
  [
    'commission du développement durable',
    'the Sustainable Development Committee',
  ],
  ['commission spéciale', 'the special committee'],
  ['rapporteur', 'the rapporteur'],
  ['rapporteure', 'the rapporteur'],
]);

const namedList = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const firstLower = (text) => text[0].toLowerCase() + text.slice(1);
const name = String.raw`(?:(?:de la|de|du|des|van|von) )?[\p{Lu}][\p{L}.'-]*(?: (?:[\p{Lu}][\p{L}.'-]*|de|du|des|d'|la|le|van|von|del))*`;
const namedSponsor = new RegExp(
  String.raw`^(?:M\.|Mme|Mmes|MM\.) (${name})(?: (et plusieurs de ses collègues|et [0-9]+ (?:députés|de ses collègues)))?$`,
  'u',
);

function sponsor(text) {
  const clean = text.replace(/^(?:de |du |des |la |le )+/u, '');
  if (clean === 'M. ruffin') return 'Ruffin';
  const known = sponsors.get(clean);
  if (known) return known;
  const joint = /^(?:MM\.|Mmes) (.+)$/u.exec(clean);
  if (joint) {
    const people = splitSponsors(joint[1]);
    if (people && people.length > 1) return namedList.format(people);
  }
  if (clean === 'Mme Mathilde panot' || clean === 'Mme mathilde Panot')
    return 'Mathilde Panot';
  const person = namedSponsor.exec(clean.replace(/^M\.? ?(?=\p{Lu})/u, 'M. '));
  if (!person) return;
  const [, fullName, colleagues] = person;
  if (!colleagues) return fullName;
  if (colleagues === 'et plusieurs de ses collègues')
    return fullName + ' and several colleagues';
  return fullName + ' and ' + colleagues.split(' ')[1] + ' other MPs';
}

function splitSponsors(text) {
  const people = text
    .split(/, (?:et )?| et /u)
    .map((part) =>
      sponsor(/^(?:M\.|Mme|Mmes|MM\.) /u.test(part) ? part : 'M. ' + part),
    );
  if (people.every(Boolean)) return people;
}

const articleReference = String.raw`(?:(?:\d+(?:er)?|premier|deux)(?: (?:[A-Z]{1,3}|bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies|undecies|duodecies|terdecies|quaterdecies|quindecies|sexdecies|septdecies|septdedies|octodecies|novodecies|vicies|unvicies|duovicies))?(?: [A-Z]{1,3})?|unique|liminaire)(?!\p{L})`;
function article(identifier) {
  if (identifier === 'deux') return 'Article 2';
  if (identifier === 'unique') return 'the sole article';
  if (identifier === 'liminaire') return 'the introductory article';
  return 'Article ' + identifier.replace(/^(?:premier|1er)(?= |$)/u, '1');
}

const identical = new Map([
  [
    " et l'amendement identique suivant",
    ' and the following identical amendment',
  ],
  [
    " et à l'amendement identique suivant",
    ' and the following identical amendment',
  ],
  [
    ' et aux amendements identiques suivants',
    ' and the following identical amendments',
  ],
  [" et l'amendement suivant", ' and the following amendment'],
  [" et l'amendement identique", ' and the identical amendment'],
  [
    " et l'amendements identique suivant",
    ' and the following identical amendment',
  ],
  [
    ' et les amendement identiques suivants',
    ' and the following identical amendments',
  ],
  [' et les amendements identiques', ' and the identical amendments'],
  [
    ' et les amendements identiques suivants',
    ' and the following identical amendments',
  ],
  [
    ' et le sous-amendement identique suivant',
    ' and the following identical subamendment',
  ],
  [
    ' et les sous-amendements identiques suivants',
    ' and the following identical subamendments',
  ],
]);
const amendmentNumber = String.raw`(?:[A-Z]-?|[IVX]+-)?\d+(?: \((?:(\d+)(?:er|e|ème) )?rect\.?\)| rect\.| rectifié(?: (?:bis|ter|quater|quinquies|sexies))?)?`;
const amendmentHeading = new RegExp(
  String.raw`^(l'amendement|le sous-amendement)( de suppression| de supression| de rétablissement| de rédaction| de rédaction globale)? (?:n?° ?)?(${amendmentNumber})( de rédaction globale)? (.+)$`,
  'u',
);
const amendmentTarget = new RegExp(
  String.raw` (à|après|avant|sur|de suppression de|de rétablissement de) l'article (${articleReference})(.*)$`,
  'u',
);
const articleTail = new Map([
  ['', ''],
  [' (supprimé)', ' (deleted)'],
  [' (supprimé) (précédemment réservé)', ' (deleted and previously set aside)'],
  [
    ' et annexe (précédemment réservé)',
    ' and its annex (previously set aside)',
  ],
  [' (précédemment réservé)', ' (previously set aside)'],
  [' (réservé)', ' (set aside)'],
  [' et État B', ' and Schedule B'],
  [' et Etat B', ' and Schedule B'],
  [' et état B', ' and Schedule B'],
  [' et état B de la seconde partie', ' and Schedule B of Part Two'],
  [' et État A', ' and Schedule A'],
  [' et Etat A', ' and Schedule A'],
  [' et État D', ' and Schedule D'],
  [' et Etat D', ' and Schedule D'],
  [' et État B de la seconde partie', ' and Schedule B of Part Two'],
  [' et Etat B de la seconde partie', ' and Schedule B of Part Two'],
  [' de la seconde partie', ' of Part Two'],
  [' de la première partie', ' of Part One'],
  [' et rapport annexé', ' and the accompanying report'],
  [' et au rapport annexé', ' and the accompanying report'],
]);

function amendmentNumberEnglish(number) {
  return number
    .replace(/ rect\.$/u, ' (as revised)')
    .replace(/ rectifié(?: (\w+))?$/u, (_, revision) =>
      senateRevision.get(revision ?? ''),
    )
    .replace(/ \((?:(\d+)(?:er|e|ème) )?rect\.?\)$/u, (_, version) => {
      if (!version) return ' (as revised)';
      const revisions = { 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth' };
      return revisions[version]
        ? ' (' + revisions[version] + ' revision)'
        : ' (revision ' + version + ')';
    });
}

function assemblyAmendment(prefix) {
  const match = amendmentHeading.exec(prefix);
  if (!match) return;
  const [, kind, wordingType, number, , trailingType, rest] = match;
  const deletes =
    wordingType === ' de suppression' || wordingType === ' de supression';
  const reinstates = wordingType === ' de rétablissement';
  const rewrites = (wordingType ?? trailingType) === ' de rédaction globale';
  const drafting = wordingType === ' de rédaction';
  const sub = rest.search(
    / (?=à l'amendement (?:n° ?\d|de (?:rétablissement|suppression|rédaction)))/u,
  );
  const target = amendmentTarget.exec(rest);
  const titleTarget = / au titre(?: \(examen prioritaire\))?$/u.exec(rest);
  const hasSub = sub >= 0;
  const targetStart = hasSub
    ? sub
    : (target?.index ?? titleTarget?.index ?? rest.length);
  let author = rest.slice(0, targetStart);
  let others = '';
  for (const [source, translation] of identical) {
    if (!author.endsWith(source)) continue;
    author = author.slice(0, -source.length);
    others = translation;
    break;
  }
  const by = author ? sponsor(author) : undefined;
  if (author && !by) return;
  const priority =
    target?.[3]?.endsWith(' (examen prioritaire)') ||
    titleTarget?.[0].includes('(examen prioritaire)');
  const subject =
    (kind === "l'amendement" ? 'Amendment' : 'Subamendment') +
    ' No. ' +
    amendmentNumberEnglish(number) +
    (by ? ' by ' + by : '') +
    others +
    (priority ? ' (given priority)' : '');
  if (hasSub) {
    const parent = assemblyAmendment(rest.slice(sub + ' à '.length));
    if (parent) return subject + ' to ' + firstLower(parent);
    return;
  }
  if (target) {
    const [, relation, identifier, wording] = target;
    const tail = wording.replace(/ \(examen prioritaire\)$/u, '');
    if (!articleTail.has(tail)) return;
    if (deletes || relation === 'de suppression de')
      return (
        subject +
        ' to delete ' +
        article(identifier) +
        articleTail.get(tail) +
        ' of'
      );
    if (reinstates || relation === 'de rétablissement de')
      return (
        subject +
        ' to reinstate ' +
        article(identifier) +
        articleTail.get(tail) +
        ' of'
      );
    if (rewrites || drafting)
      return (
        subject +
        (rewrites
          ? ' to replace the wording of '
          : ' to revise the wording of ') +
        article(identifier) +
        articleTail.get(tail) +
        ' of'
      );
    const prep = { à: 'to', après: 'after', avant: 'before', sur: 'on' };
    return (
      subject +
      ' ' +
      prep[relation] +
      ' ' +
      article(identifier) +
      articleTail.get(tail) +
      ' of'
    );
  }
  if (deletes || reinstates || rewrites || drafting) return;
  if (titleTarget) {
    return subject + ' to the title of';
  }
  return subject + ' to';
}

const parliamentaryArticle = new RegExp(
  String.raw`^l'article (${articleReference})(?: (constituant)(?: l'ensemble)?)?(?:( et [ÉéEe]tat [A-D])|( et l'annexe [A-Z]| et annexe| et rapport annexé| de la seconde partie))?(?: \((examen prioritaire|précédemment réservé)\))?$`,
  'u',
);
const parliamentaryParts = new Map([
  ["l'ensemble", 'Full text of'],
  ['la première partie', 'Part One of'],
  ["l'ensemble de la première partie", 'Full text of Part One of'],
  ['la seconde partie', 'Part Two of'],
  ['la deuxième partie', 'Part Two of'],
  ['la troisième partie', 'Part Three of'],
  ['la quatrième partie', 'Part Four of'],
  [
    "l'ensemble du texte élaboré par la commission mixte paritaire, modifié par les amendements présentés par le Gouvernement, sur",
    'Full text agreed by the joint committee, as amended by the Government, on',
  ],
  [
    'les conclusions négatives de la commission des affaires sociales sur',
    'Social Affairs Committee’s recommendation to reject',
  ],
  [
    "la demande de constitution d'une commission spéciale pour l'examen",
    'Request to set up a special committee to consider',
  ],
  [
    "la demande de constitution de commission spéciale pour l'examen",
    'Request to set up a special committee to consider',
  ],
  [
    "l'opposition à la demande de constitution de la commission spéciale pour l'examen",
    'Objection to the request to set up a special committee to consider',
  ],
  [
    "l'article 3, à l'exclusion de tout amendement,",
    'Article 3, excluding all amendments, of',
  ],
  [
    'les conclusions de rejet de la commission des lois',
    'Law Committee’s recommendation to reject',
  ],
  [
    "les articles 9 à 20 et sur l'ensemble du texte, en ne retenant que les amendements proposés ou acceptés par le Gouvernement en application de l'article 44, alinéa 3 de la Constitution",
    'Articles 9 to 20 and the text as a whole, with only amendments proposed or accepted by the Government under the third paragraph of Article 44 of the Constitution, of',
  ],
  ["l'ensemble de la troisième partie", 'Full text of Part Three of'],
  ["l'ensemble de la seconde partie", 'Full text of Part Two of'],
  ["l'ensemble de la deuxième partie", 'Full text of Part Two of'],
  [
    "l'ensemble du texte élaboré par la commission mixte paritaire sur",
    'Full text agreed by the joint committee on',
  ],
  [
    'les conclusions de la commission mixte paritaire sur',
    'Conclusions of the joint committee on',
  ],
]);

const motions = new Map([
  ['rejet préalable', 'Preliminary rejection motion'],
  ['renvoi en commission', 'Motion to refer back to committee'],
  ["exception d'irrecevabilité", 'Motion to declare inadmissible'],
  ['question préalable', 'Motion to decline to consider'],
  ['ajournement', 'Motion to adjourn consideration'],
]);

function commonPrefix(prefix) {
  if (parliamentaryParts.has(prefix)) return parliamentaryParts.get(prefix);
  const spending =
    /^les crédits de la mission (?:« (.+?) »|(.+?)) (?:(?:figurant à l'état B)|à l'article (\d+) et État B de la seconde partie)$/u.exec(
      prefix,
    );
  if (spending) {
    const mission = englishBudgetMission(spending[1] ?? spending[2]);
    if (mission)
      return (
        'Appropriations for the ' +
        mission +
        ' mission in ' +
        (spending[3]
          ? 'Article ' + spending[3] + ' and Schedule B of Part Two of'
          : 'Schedule B of')
      );
  }
  const section = parliamentaryArticle.exec(prefix);
  if (section) {
    const [, identifier, comprises, schedule, document, priority] = section;
    const supplemental = new Map([
      [' et annexe', ' and its annex'],
      [' et rapport annexé', ' and the accompanying report'],
      [' de la seconde partie', ' of Part Two'],
    ]);
    const annex = document?.startsWith(" et l'annexe ")
      ? ' and Annex ' + document.at(-1)
      : (supplemental.get(document) ?? '');
    return (
      article(identifier) +
      (schedule ? ' and Schedule ' + schedule.at(-1) : annex) +
      (priority
        ? ' (' +
          (priority === 'examen prioritaire'
            ? 'given priority'
            : 'previously set aside') +
          ')'
        : '') +
      (comprises ? ', comprising' : ' of')
    );
  }
  const motion =
    /^(?:la motion (?:de |d')(rejet préalable|renvoi en commission|question préalable|ajournement)|l'(exception d'irrecevabilité)), (?:déposée|deposee) par (.+?)(?:,)?(?: sur)?$/u.exec(
      prefix,
    );
  if (motion) {
    const by = sponsor(motion[3]);
    if (by)
      return motions.get(motion[1] ?? motion[2]) + ' tabled by ' + by + ' on';
  }
  const referendum = /^la motion référendaire, présentée par (.+?), sur$/u.exec(
    prefix,
  );
  if (referendum) {
    const by = sponsor(referendum[1]);
    if (by) return 'Motion by ' + by + ' to hold a referendum on';
  }
  const suspension = /^la demande de suspension de séance (.+) sur$/u.exec(
    prefix,
  );
  if (suspension) {
    const by = sponsor(suspension[1]);
    if (by)
      return (
        'Request by ' + by + ' to suspend the sitting during consideration of'
      );
  }
}

const governmentStatements = new Map([
  [
    'portant sur la lutte contre le narcotrafic et la criminalité organisée',
    'on tackling drug trafficking and organised crime',
  ],
  [
    'portant sur la stratégie de défense nationale',
    'on national defence strategy',
  ],
  [
    "portant sur les négociations en cours relatives à l'accord d'association entre l'Union européenne et le Mercosur",
    'on the ongoing negotiations on the EU–Mercosur association agreement',
  ],
  [
    "relative au débat sur l'accord de sécurité franco-ukrainien et la situation en Ukraine",
    'on the debate on the French–Ukrainian security agreement and the situation in Ukraine',
  ],
  ['relative à la programmation militaire', 'on military planning'],
  [
    "relative à l'organisation des prochaines élections départementales et régionales",
    'on organising the upcoming departmental and regional elections',
  ],
  [
    "sur l'évolution de la situation sanitaire et les mesures nécessaires pour y répondre",
    'on developments in the public health situation and the measures needed in response',
  ],
  [
    "relative aux innovations numériques dans la lutte contre l'épidémie de covid-19",
    'on digital innovation in the response to the COVID-19 epidemic',
  ],
  [
    "relative à la stratégie nationale du plan de déconfinement dans le cadre de la lutte contre l'épidémie de covid-19",
    'on the national strategy for lifting lockdown restrictions during the COVID-19 epidemic',
  ],
  [
    'sur le projet de programme de stabilité 2019-2023',
    'on the draft 2019–2023 stability programme',
  ],
  [
    "sur la fiscalité écologique et ses conséquences sur le pouvoir d'achat",
    'on environmental taxation and its impact on purchasing power',
  ],
  [
    'sur le projet de programme de stabilité pour 2018-2022',
    'on the draft stability programme for 2018–2022',
  ],
]);

function assemblyStandalone(source) {
  const declaration =
    /^la déclaration du Gouvernement (.+) \(application de l'article 50-1 de la Constitution\)$/u.exec(
      source,
    );
  if (declaration && governmentStatements.has(declaration[1]))
    return (
      'Government statement ' +
      governmentStatements.get(declaration[1]) +
      ' under Article 50-1 of the Constitution'
    );
  const policy =
    /^la d[ée]claration de politique g[ée]n[ée]rale du Gouvernement de M\. (François Bayrou|Jean Castex|Édouard Philippe|Edouard Philippe) \(application de l'article 49, alin[ée]a premier, de la Constitution\)$/u.exec(
      source,
    );
  if (policy)
    return (
      'General policy statement by ' +
      policy[1].replace('Edouard', 'Édouard') +
      '’s Government under the first paragraph of Article 49 of the Constitution'
    );
  const extension =
    /^la proposition du Gouvernement de prolonger la séance en cours au[ -]delà de (minuit|vingt heures) \((.+)\)$/u.exec(
      source,
    );
  if (extension) {
    const bill = englishBillTitle(extension[2]);
    if (bill)
      return (
        'Government proposal to continue the sitting past ' +
        (extension[1] === 'minuit' ? 'midnight' : '8pm') +
        ' during debate on the ' +
        firstLower(bill)
      );
  }
  const suspension =
    /^la demande de suspension de séance formulée par (.+) \((.+)\)$/u.exec(
      source,
    );
  if (suspension) {
    const by = sponsor(suspension[1]);
    const bill = englishBillTitle(suspension[2]);
    if (by && bill)
      return (
        'Request by ' +
        by +
        ' to suspend the sitting during debate on the ' +
        firstLower(bill)
      );
  }
  const censure =
    /^la motion de censure,? déposée en application de l'article 49, alinéa ([23]),? de la Constitution,? par (.+) et (\d+) (?:députés|membres de l'Assemblée|de (?:leurs|ses) collègues)( au moins)?$/u.exec(
      source,
    );
  if (censure) {
    const [, paragraph, names, number, minimum] = censure;
    const authors = splitSponsors(names);
    if (authors) {
      return (
        'Motion of no confidence tabled by ' +
        namedList.format(authors) +
        ' and ' +
        (minimum ? 'at least ' : '') +
        number +
        ' other MPs under the ' +
        (paragraph === '2' ? 'second' : 'third') +
        ' paragraph of Article 49 of the Constitution'
      );
    }
  }
  const suspend =
    /^la demande de suspension de séance présentée par (.+)$/u.exec(source);
  if (suspend) {
    const by = sponsor(suspend[1]);
    if (by) return 'Request by ' + by + ' to suspend the sitting';
  }
}

const groups = new Map(
  [
    [
      'communiste républicain citoyen et écologiste',
      'Communist, Republican, Citizen and Ecologist',
    ],
    ['communiste républicain et citoyen', 'Communist, Republican and Citizen'],
    ['communiste, républicain et citoyen', 'Communist, Republican and Citizen'],
    ['socialiste, apparentés et rattachés', 'Socialist and Affiliated Members'],
    [
      'Écologiste-Solidarité et Territoires',
      'Ecologist, Solidarity and Territories',
    ],
    [
      'Écologiste - Soldiarité et Territoires',
      'Ecologist, Solidarity and Territories',
    ],
    [
      'du Rassemblement Démocratique et Social Européen',
      'European Democratic and Social Rally',
    ],
    ['Union centriste-UDF', 'Centrist Union–UDF'],
    ['Union centriste - UDF', 'Centrist Union–UDF'],
    [
      'du Rassemblement Démocratique et Social Européen',
      'European Democratic and Social Rally',
    ],
    [
      'Rassemblement des Démocrates, Progressistes et Indépendants',
      'Rally of Democrats, Progressives and Independents',
    ],
    [
      'Écologiste - Solidarité et Territoires',
      'Ecologist, Solidarity and Territories',
    ],
    [
      'Écologiste - Solidarité, et Territoires',
      'Ecologist, Solidarity and Territories',
    ],
    [
      'Socialiste, Écologiste et Républicain',
      'Socialist, Ecologist and Republican',
    ],
    [
      'Communiste Républicain Citoyen et Écologiste - Kanaky',
      'Communist, Republican, Citizen and Ecologist – Kanaky',
    ],
    [
      'Rassemblement des démocrates, progressistes et indépendants',
      'Rally of Democrats, Progressives and Independents',
    ],
    ['Les Républicains', 'Les Républicains'],
    ['socialiste apparentés et rattachés', 'Socialist and Affiliated Members'],
    ['socialiste et apparentés', 'Socialist and Affiliated Members'],
    ['Union Centriste', 'Centrist Union'],
    [
      'Rassemblement Démocratique et Social Européen',
      'European Democratic and Social Rally',
    ],
    [
      'Les Indépendants - République et Territoires',
      'The Independents – Republic and Territories',
    ],
  ].map(([key, title]) => [groupKey(key), title]),
);

function groupKey(source) {
  return source.replaceAll(' – ', ' - ').toLowerCase();
}

function sponsorList(source) {
  const names = source
    .replace(/ et plusieurs de leurs collègues$/u, '')
    .replace(/,$/u, '');
  const colleagues = names !== source.replace(/,$/u, '');
  const individual = sponsor(names);
  const listed = individual ? [individual] : splitSponsors(names);
  if (listed)
    return (
      namedList.format(listed) + (colleagues ? ' and several colleagues' : '')
    );
}

function senateSponsor(source) {
  const by = sponsor(source);
  if (by) return by;
  const listed = /^(.+?)(?:,| et)? les membres du groupe (.+)$/u.exec(source);
  if (listed) {
    const person = sponsorList(listed[1]);
    const group = listed[2]
      .split(' et les membres du groupe ')
      .map((title) => groups.get(groupKey(title)));
    if (person && group.every(Boolean))
      return (
        person +
        ' and ' +
        namedList.format(
          group.map((title) => 'members of the ' + title + ' group'),
        )
      );
  }
  const named = /^(.+?)(?:,)? au nom de la (.+)$/iu.exec(source);
  if (named) {
    const names = named[1].replace(/,$/u, '');
    const person = sponsorList(names);
    const committee = sponsors.get(named[2].toLowerCase());
    if (person && committee) return person + ' on behalf of ' + committee;
  }
}

const senateTarget = new RegExp(
  String.raw`,? (à|après|avant|sur|tendant à supprimer|tendant à rétablir|de rédaction globale de|tendant à insérer un article additionnel après|tendant à insérer un article additionnel avant|tendant à insérer un article additionnel à) l'article (${articleReference})( constituant l'ensemble)?$`,
  'u',
);
const senateTargetWords = new Map([
  ['à', 'to'],
  ['après', 'after'],
  ['avant', 'before'],
  ['sur', 'on'],
  [
    'tendant à insérer un article additionnel à',
    'to insert an additional article at',
  ],
  ['tendant à supprimer', 'to delete'],
  ['tendant à rétablir', 'to reinstate'],
  ['de rédaction globale de', 'to replace the wording of'],
  [
    'tendant à insérer un article additionnel après',
    'to insert an additional article after',
  ],
  [
    'tendant à insérer un article additionnel avant',
    'to insert an additional article before',
  ],
]);
const senateAmendment =
  /^(l'amendement|le sous-amendement|les amendements identiques|les amendements) (?:n°s? ?)?(.+)$/u;
const senateSponsors =
  /(?:,? (?:et )?(?:sur )?l'amendement |,? et )?n° ?(?=(?:[IVX]+-)?\d+)/gu;
const senateSubmitted =
  /^((?:[IVX]+-)?\d+(?: rectifié(?: (?:bis|ter|quater|quinquies|sexies|septies|quindecies))?)?)(?:,)? (présenté|présentée|repris|reprise)(?: par)? (.+)$/u;
const senateRevision = new Map([
  ['', ' (as revised)'],
  ['bis', ' (second revision)'],
  ['ter', ' (third revision)'],
  ['quater', ' (fourth revision)'],
  ['quinquies', ' (fifth revision)'],
  ['sexies', ' (sixth revision)'],
  ['septies', ' (seventh revision)'],
  ['decies', ' (tenth revision)'],
  ['quindecies', ' (fifteenth revision)'],
]);

function senateAmendmentPart(prefix) {
  const match = senateAmendment.exec(prefix);
  if (!match) return;
  const [, kind, rest] = match;
  const sub = rest.indexOf(", à l'amendement ");
  if (kind === 'le sous-amendement' && sub >= 0) {
    const bySub = senateSubmitted.exec(rest.slice(0, sub));
    if (!bySub) return;
    const by = senateSponsor(bySub[3]);
    const parent = senateAmendmentPart(rest.slice(sub + ', à '.length));
    if (by && parent)
      return (
        'Subamendment No. ' +
        amendmentNumberEnglish(bySub[1]) +
        ' by ' +
        by +
        ' to ' +
        firstLower(parent)
      );
    return;
  }
  const target = senateTarget.exec(rest);
  const spending =
    / sur les crédits de la mission « (.+?) » figurant à l'état B$/u.exec(rest);
  const titleAmendment = /,? tendant à modifier l'intitulé$/u.exec(rest);
  const numbers = rest.slice(
    0,
    target?.index ?? spending?.index ?? titleAmendment?.index ?? rest.length,
  );
  const bare = numbers.split(/, ?| et /u).filter(Boolean);
  if (
    target &&
    kind.startsWith('les ') &&
    bare.length > 1 &&
    bare.every((value) =>
      /^(?:[IVX]+-)?\d+(?: rectifié(?: (?:bis|ter|quater|quinquies|sexies|septies))?)?$/u.test(
        value,
      ),
    )
  ) {
    return (
      (kind === 'les amendements identiques'
        ? 'Identical amendments'
        : 'Amendments') +
      ' Nos. ' +
      namedList.format(bare.map(amendmentNumberEnglish)) +
      ' ' +
      senateTargetWords.get(target[1]) +
      ' ' +
      article(target[2]) +
      ' of'
    );
  }
  const sponsors = numbers.split(senateSponsors).map((part) => {
    const entry = senateSubmitted.exec(part.trim().replace(/,$/u, ''));
    if (!entry) return;
    const by = senateSponsor(entry[3].replace(/,$/u, ''));
    if (!by) return;
    return (
      'No. ' +
      amendmentNumberEnglish(entry[1]) +
      (entry[2].startsWith('repris') ? ' taken up by ' : ' by ') +
      by
    );
  });
  if (sponsors.some((entry) => entry === undefined)) return;
  const plural = sponsors.length > 1;
  if (kind.startsWith('les ') && !plural) return;
  const subject =
    (kind === 'les amendements identiques'
      ? 'Identical amendments'
      : plural
        ? 'Amendments'
        : kind === 'le sous-amendement'
          ? 'Subamendment'
          : 'Amendment') +
    ' ' +
    namedList.format(sponsors);
  if (spending) {
    const mission = englishBudgetMission(spending[1]);
    if (mission)
      return (
        subject +
        ' on appropriations for the ' +
        mission +
        ' mission in Schedule B of'
      );
    return;
  }
  if (titleAmendment) return subject + ' to change the title of';
  if (!target) return subject + ' to';
  return (
    subject +
    ' ' +
    senateTargetWords.get(target[1]) +
    ' ' +
    article(target[2]) +
    (target[3] ? ', comprising' : ' of')
  );
}

function senatePrefix(prefix) {
  const amended = senateAmendmentPart(prefix);
  if (amended) return amended;
  const motion =
    /^la motion( préjudicielle)? n° ?((?:[IVX]+-)?\d+(?: rectifiée(?: (?:bis|ter|decies))?)?), présentée par (.+), tendant (?:à (.+)|au renvoi en commission)$/u.exec(
      prefix,
    );
  if (motion) {
    const by = senateSponsor(motion[3]);
    const actions = new Map([
      ['opposer la question préalable', 'to decline to consider'],
      ["opposer l'exception d'irrecevabilité", 'to declare inadmissible'],
      ['suspendre le débat sur', 'to suspend debate on'],
      ['renvoyer en commission', 'to refer back to committee'],
    ]);
    const action = actions.get(
      motion[4]?.replace(/ sur$/u, '') ?? 'renvoyer en commission',
    );
    if (by && action)
      return (
        (motion[1] ? 'Preliminary motion No. ' : 'Motion No. ') +
        amendmentNumberEnglish(motion[2].replace('rectifiée', 'rectifié')) +
        ' by ' +
        by +
        ' ' +
        action
      );
  }
  return commonPrefix(prefix);
}

const senateGovernment =
  "la demande d'approbation de la déclaration de politique générale du Gouvernement formulée par Monsieur le Premier ministre, en application de l'article 49, quatrième alinéa, de la Constitution";

function frenchRollCallTitle(source, senate) {
  let text = source
    .trim()
    .replaceAll('’', "'")
    .replaceAll('\u00a0', ' ')
    .replace(/\.$/u, '');
  if (senate) {
    if (!text.startsWith('sur ')) return;
    text = text.slice(4);
    if (text === senateGovernment)
      return 'Prime Minister’s request for approval of the Government’s general policy statement under the fourth paragraph of Article 49 of the Constitution';
  }
  const stages = [];
  let reading = / \(([^()]+)\)$/u.exec(text);
  while (reading && readings.has(reading[1])) {
    stages.unshift(' (' + readings.get(reading[1]) + ')');
    text = text.slice(0, reading.index);
    reading = / \(([^()]+)\)$/u.exec(text);
  }
  const suffix = stages.join('') + (senate ? '' : '.');
  const standalone = !senate && assemblyStandalone(text);
  if (standalone) return standalone + suffix;
  const law =
    /(?:^| )(?:(?:du |de la |à la |au |le |la |sur )?)(?=(?:projet|proposition) de (?:loi|résolution))/u.exec(
      text,
    );
  if (!law) return;
  const bill = englishBillTitle(text.slice(law.index + law[0].length).trim());
  if (!bill) return;
  const prefix = text
    .slice(0, law.index)
    .trim()
    .replace(/ +/gu, ' ')
    .replace(/^le sous-amendment /u, 'le sous-amendement ')
    .replace(/^le demande de suspension /u, 'la demande de suspension ')
    .replace(
      /^l'amendement de suppression° /u,
      "l'amendement de suppression n° ",
    )
    .replace(/ n\? /u, ' n° ')
    .replace(
      /^la motion de renvoi en commision /u,
      'la motion de renvoi en commission ',
    )
    .replace(
      / (après|avant|à|a) article /u,
      (_, place) => (place === 'a' ? ' à' : ' ' + place) + " l'article ",
    )
    .replace(/ a l'article /u, " à l'article ")
    .replace(/\b(MM?\.|Mmes?) ?(?=\p{Lu})/gu, '$1 ')
    .replace(/, et les membres /u, ' et les membres ');
  if (!prefix) return bill + suffix;
  const procedure = senate
    ? senatePrefix(prefix)
    : (commonPrefix(prefix) ?? assemblyAmendment(prefix));
  if (procedure) return procedure + ' the ' + firstLower(bill) + suffix;
}

export function englishRollCallTitle(institution, source) {
  if (Object.hasOwn(exceptions, source)) return exceptions[source];
  if (institution === 'parlement-europeen')
    return europeanRollCallTitle(source);
  if (institution === 'assemblee' || institution === 'senat')
    return frenchRollCallTitle(source, institution === 'senat');
}
