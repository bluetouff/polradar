import { candidates } from '../data';
import { englishPollCopy } from '../english-poll-labels';
import { pollCommissioner } from '../poll-commissioner';
import { evidenceFor, observations } from './data';
import type { Explorer } from './explorer-data';
import { scenarioDisplayTitle } from './presentation.mjs';
import { reading } from './graphics.mjs';
import { pollValue } from '../english-polls';

export type Language = 'fr' | 'en';
export type Row = Explorer['rows'][number];
export type Score = {
  id: string;
  rank?: number | null;
  topTwo?: boolean | null;
  value: number | null;
  below: number | null;
};

const polls = new Map(observations.map((p) => [p.id, p]));
const portraits = new Map(candidates.map((p) => [p.id, p]));

export function frontCopy(language: Language, people: Explorer['people']) {
  const en = language === 'en';
  const t = (fr: string, english: string) => (en ? english : fr);
  const number = new Intl.NumberFormat(t('fr-FR', 'en-GB'));
  const date = new Intl.DateTimeFormat(t('fr-FR', 'en-GB'), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const names = new Map(people.map(({ id, name }) => [id, name]));
  function name(id: string) {
    const label = names.get(id);
    if (!label) throw Error('Candidature inconnue dans le Radar');
    return label;
  }
  function surname(id: string) {
    const full = name(id);
    return portraits.has(id) && full.includes(' ')
      ? full.slice(full.indexOf(' ') + 1)
      : full;
  }
  function percent(result?: Score) {
    if (!result) return t('Hors liste', 'Not listed');
    return en
      ? pollValue({ ...result, tested: true })
      : reading(result.value, 'non-publie', result.below);
  }
  function gap(n: number) {
    return (
      number.format(n) +
      t(n >= 2 ? ' points' : ' point', n === 1 ? ' point' : ' points')
    );
  }
  function info(row: Row) {
    const poll = polls.get(row.id)!;
    const source = evidenceFor(row.id);
    const note = poll.noIntentionNote;
    const base = poll.question.base;
    return {
      row,
      page: source.result.page,
      title: scenarioDisplayTitle(row.title, row.results.length).replace(
        /^(Premier tour|First round) · /u,
        '',
      ),
      dates: date.formatRange(new Date(row.start), new Date(row.end)),
      credit:
        row.institute +
        t(' pour ', ' for ') +
        pollCommissioner(poll.commissioner, language),
      noChoice:
        poll.noIntention == null
          ? null
          : number.format(poll.noIntention) + t(' %', '%'),
      note: note
        ? en
          ? englishPollCopy(note, 'noIntentionNotes')
          : { text: note, language: 'fr' }
        : null,
      base: en
        ? englishPollCopy(base, 'bases')
        : { text: base, language: 'fr' },
      count:
        row.sample == null
          ? t(
              'Effectif exprimé non précisé',
              'Number expressing a choice not reported',
            )
          : number.format(row.sample) +
            t(' choix exprimés', ' expressed preferences'),
    };
  }
  return { t, name, surname, percent, gap, info, portraits };
}
export type Copy = ReturnType<typeof frontCopy>;
