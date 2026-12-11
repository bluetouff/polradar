import { englishTopics } from './english';
import { measures } from './data';

const descriptions = {
  retraites: [
    'Retirement age, contributions and funding',
    'Compare the stated retirement age alongside qualifying years, exceptions and funding arrangements.',
  ],
  travail: [
    'Pay and working hours',
    'Records preserve amounts as quoted, whether gross or net. Compare like with like.',
  ],
  fiscalite: [
    'Taxes and public finances',
    'Forecast revenue and expected savings are assumptions made in campaign documents.',
  ],
  climat: [
    'Transition and adaptation',
    'The records distinguish broad policy positions from targets with a stated timetable.',
  ],
  immigration: [
    'Reception, residence and citizenship',
    'Read what candidates propose. Adoption and compatibility with existing law depend on the legislative process.',
  ],
  securite: [
    'Policing and criminal justice',
    'Read proposed changes alongside the law currently in force.',
  ],
  sante: [
    'Care and how services are organised',
    'The records identify which proposals come from party documents.',
  ],
  education: [
    'Schools, higher education and training',
    'The records distinguish campaign targets from observed outcomes.',
  ],
  institutions: [
    'Democracy and the balance of powers',
    'Referendums, constitutional amendments and ordinary laws follow different procedures.',
  ],
  europe: [
    'Sovereignty and diplomacy',
    'Positions on the European Union, the European Convention on Human Rights and NATO cover different institutions and obligations.',
  ],
  logement: [
    'Construction, renting and renovation',
    'Read proposals to renovate homes alongside the parties’ climate plans.',
  ],
  social: [
    'Families and social protection',
    'A payment per person or household gives only part of the information needed to estimate the full cost.',
  ],
} as const;

export const currentProgrammeRecords = measures.filter(
  ({ scope }) => scope !== 'archive',
);
const byTopic = Map.groupBy(currentProgrammeRecords, ({ theme }) => theme);

export const englishTopicDirectories = englishTopics.map((topic) => {
  const [short, note] = descriptions[topic.id as keyof typeof descriptions];
  return { ...topic, short, note, records: byTopic.get(topic.id) ?? [] };
});
