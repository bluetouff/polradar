import type { DocumentedPoll } from './data';
import { pollCommissioner } from './poll-commissioner';
import { englishPollCopy, englishPollMargin } from './english-poll-labels';

type Fact = {
  label: string;
  value: string;
  link?: { label: string; href: string };
  wide?: boolean;
  lang?: string;
};

export function pollMethodFacts(
  poll: DocumentedPoll,
  date: (value: string) => string,
  language: 'en' | 'fr' = 'fr',
): Fact[] {
  const en = language === 'en';
  const t = (fr: string, enText: string) => (en ? enText : fr);
  const locale = t('fr-FR', 'en-GB');
  const publication = poll.firstPublication;
  const first = publication?.status === 'verifiee' ? publication : null;
  const method = englishPollCopy(poll.method, 'methods');
  const population = englishPollCopy(poll.population, 'populations');
  return [
    {
      label: t('Institut / commanditaire', 'Pollster / commissioner'),
      value: `${poll.institute} / ${pollCommissioner(poll.commissioner, language)}`,
    },
    {
      label: t('Terrain', 'Fieldwork'),
      value: t(
        `Du ${date(poll.fieldworkStart)} au ${date(poll.fieldworkEnd)}`,
        poll.fieldworkStart === poll.fieldworkEnd
          ? date(poll.fieldworkEnd)
          : `${date(poll.fieldworkStart)} to ${date(poll.fieldworkEnd)}`,
      ),
    },
    {
      label: t('Date de référence de l’enquête', 'Publication date'),
      value: poll.published
        ? date(poll.published)
        : t('Publication non datée', 'Date not recorded'),
    },
    {
      label: t('Première diffusion', 'First publication'),
      value: first
        ? `${first.media} · ${date(first.date)}${first.localTime ? t(' à ', ' at ') + first.localTime : ''}`
        : t('Média et date non établis.', 'Outlet and date unverified.'),
      link: first
        ? { label: `Notice, p. ${first.page}`, href: first.sourceUrl }
        : undefined,
    },
    {
      label: t('Échantillon global', 'Overall sample'),
      value: t(
        `${poll.sampleSize.toLocaleString(locale)} personnes, dont ${poll.registeredSample.toLocaleString(locale)} inscrits`,
        `${poll.sampleSize.toLocaleString(locale)} respondents, including ${poll.registeredSample.toLocaleString(locale)} registered voters`,
      ),
    },
    {
      label: t('Effectif utile exprimé', 'Respondents used for this result'),
      value:
        poll.usefulSample?.toLocaleString(locale) ??
        t('Non précisé pour cette question', 'Not disclosed for this question'),
    },
    {
      label: t('Collecte et population', 'Method and population'),
      value: en
        ? `${method.text} ${population.text}`
        : `${poll.method} ${poll.population}`,
      lang:
        en && (method.language === 'fr' || population.language === 'fr')
          ? 'fr'
          : undefined,
      wide: true,
    },
  ];
}

export function pollUncertainty(
  poll: DocumentedPoll,
  language: 'en' | 'fr' = 'fr',
) {
  const confidence = poll.margin.confidence;
  if (language === 'en') {
    const { min, max } = poll.margin;
    const range =
      min != null && max != null
        ? `Reported margin of error: ${englishPollMargin(min, max)}. `
        : '';
    const note = englishPollCopy(poll.uncertainty, 'uncertainties');
    return [
      note.language === 'en' ? note.text : '',
      range.trim(),
      confidence === null
        ? 'Confidence level not stated.'
        : `Reported confidence level: ${confidence}%.`,
    ]
      .filter(Boolean)
      .join(' ');
  }
  return [
    poll.uncertainty,
    confidence === null
      ? 'Niveau de confiance non précisé.'
      : `Niveau de confiance indiqué : ${confidence} %.`,
  ].join(' ');
}
