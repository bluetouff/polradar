import budgets from '../data/english-programme-budgets.json';
import { englishDate } from './english';
import { englishEconomy } from './english-economy';
import { englishProgrammeTracks } from './english-programme-evolution';
import { englishBallotRegister, englishChambers } from './english-votes';
import { candidateById } from './data';
import { budgetById } from './visual-data';
import {
  retirementBirthLabel,
  englishRetirementCohortUrl,
} from './english-retirement-comparison';
import { languagePair } from './english-routes';
import type { studioItems } from './studio';

type Item = (typeof studioItems)[number];

const economy = new Map(englishEconomy.map((item) => [item.id, item]));
const ballots = new Map(
  englishBallotRegister.map((record) => [record.ballot.id, record]),
);
const tracks = new Map(
  englishProgrammeTracks.map((track) => [track.id, track]),
);
const budgetCopy: Record<string, string> = budgets;
const individual: Record<string, string> = {
  'fiscalite-csg': 'CSG social levy on three gross salaries',
  'logement-deficit-sru': 'Municipalities below their social housing target',
  'soins-generalistes': 'Access to general practitioners',
  'elections-participation-2022-tour-1':
    'Turnout in the first round of the 2022 election',
  'elections-participation-2022-tour-2':
    'Turnout in the second round of the 2022 election',
};

export function englishChartLabel(item: Item): {
  label: string;
  language: 'en' | 'fr';
  page: string;
} {
  const [, ...parts] = item.id.split('-');
  const id = parts.join('-');
  const [path, fragment] = item.graphic.page.split('#');
  const alternate = languagePair(path)?.en;
  let page = alternate
    ? alternate + (fragment ? '#' + fragment : '')
    : item.graphic.page;
  let translated = Object.hasOwn(individual, item.id)
    ? individual[item.id]
    : undefined;
  if (item.family === 'economie') {
    const row = economy.get(id.replace(/-periode-recente$/u, ''));
    if (row) {
      const window =
        row.frequency === 'M'
          ? 'Past 12 months'
          : row.frequency === 'Q'
            ? 'Past four quarters'
            : 'Past five years';
      translated =
        row.title +
        ' · ' +
        (id.endsWith('-periode-recente') ? window : 'Full series');
      page = '/en/economy/' + row.id + '/';
    }
  } else if (item.family === 'scrutins') {
    const row = ballots.get(id);
    if (row?.copy.language === 'en') {
      translated =
        englishDate(row.ballot.date) +
        ' · ' +
        englishChambers[row.ballot.chamber] +
        ' · ' +
        row.copy.title;
      page = '/en/votes/#' + id;
    }
  } else if (item.family === 'budgets') {
    const row = budgetById.get(id);
    if (row && Object.hasOwn(budgetCopy, row.label)) {
      translated =
        candidateById(row.dossier).name + ' · ' + budgetCopy[row.label];
      page = '/en/programme-budgets/#' + id;
    }
  } else if (item.family === 'evolution') {
    const row = tracks.get(id);
    if (row?.language === 'en') {
      translated = row.name + ' · ' + row.title;
      page = row.url;
    }
  } else if (item.family === 'retraites') {
    const cohort = /^\/graphiques\/retraites\/([a-z0-9-]+)\.svg$/u.exec(
      item.live,
    )?.[1];
    if (cohort) {
      translated = 'Date of birth · ' + retirementBirthLabel(cohort);
      page = englishRetirementCohortUrl(cohort);
    }
  } else if (item.family === 'arcom') {
    const month = /^(\d{4}-\d{2})-/u.exec(id)?.[1];
    if (month) {
      const date = new Intl.DateTimeFormat('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(month + '-01'));
      translated = item.label.split(' · ')[0] + ' · ' + date;
      page = '/en/media-airtime/';
    }
  } else if (
    item.family === 'marches' &&
    /^([^·]+) · ([^·]+)$/u.test(item.label)
  ) {
    translated = item.label;
    page = '/en/prediction-markets/';
  }
  return {
    label: translated ?? item.label,
    language: translated ? 'en' : 'fr',
    page,
  };
}
