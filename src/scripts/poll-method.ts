import { pollNoticeLabel } from '../lib/features.mjs';
import { pollMethodFacts, pollUncertainty } from '../lib/poll-method';
import type { DocumentedPoll } from '../lib/data';
import { anchor, date as frenchDate, el } from './ui';
import { english, t } from './browser-copy';
import { englishPollCopy } from '../lib/english-poll-labels';

const locale = english ? 'en' : 'fr';
const formatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const date = english
  ? (value: string) => formatter.format(new Date(value + 'T12:00:00Z'))
  : frenchDate;

export function renderPollMethod(
  frame: HTMLElement,
  poll: DocumentedPoll,
  sources: { id: string; url: string }[],
) {
  const notice = frame.querySelector<HTMLAnchorElement>('[data-poll-notice]')!;
  const sourceUrl = (id: string) =>
    sources.find((source) => source.id === id)!.url;
  notice.href = sourceUrl(poll.noticeSource) + '#page=' + poll.noticePage;
  notice.querySelector('span')!.textContent =
    `${t(pollNoticeLabel(poll), 'Official source')}, page ${poll.noticePage} ↗`;

  const question = poll.question?.status === 'verifiee' ? poll.question : null;
  const verified = frame.querySelector<HTMLElement>('[data-poll-question]')!;
  verified.hidden = !question;
  frame.querySelector<HTMLElement>('[data-poll-unverified]')!.hidden =
    Boolean(question);
  if (question) {
    const blockquote = verified.querySelector('blockquote')!;
    const copy = english
      ? englishPollCopy(question.wording, 'questions')
      : { text: question.wording, language: 'fr' };
    blockquote.textContent = copy.text;
    blockquote.lang = copy.language;
    const base = verified.querySelector<HTMLElement>('[data-poll-base]')!;
    const respondents = english
      ? englishPollCopy(question.base, 'bases')
      : { text: question.base, language: 'fr' };
    base.textContent = respondents.text;
    base.lang = respondents.language;
    const link = verified.querySelector<HTMLAnchorElement>(
      '[data-poll-question-link]',
    )!;
    link.href = sourceUrl(question.sourceId) + '#page=' + question.page;
    link.textContent = `Questionnaire, p. ${question.page}`;
    verified.querySelector('[data-poll-checked]')!.textContent = t(
      `Vérifié le ${date(question.checked)}.`,
      `Verified on ${date(question.checked)}.`,
    );
    const equivalence = verified.querySelector<HTMLElement>(
      '[data-poll-equivalence]',
    )!;
    equivalence.hidden = !question.equivalence;
    equivalence.textContent = question.equivalence?.reason ?? '';
  }

  const facts = pollMethodFacts(poll, date, locale).map(
    ({ label, value, link, wide, lang }) => {
      const row = el('div', undefined, wide ? 'poll-fact-wide' : undefined);
      const detail = el('dd');
      const copy = el('span', value);
      if (lang) copy.lang = lang;
      detail.append(copy);
      if (link) {
        const reference = anchor(link.label, link.href);
        reference.rel = 'noreferrer';
        detail.append(' ', reference);
      }
      row.append(el('dt', label), detail);
      return row;
    },
  );
  frame.querySelector('.poll-method-grid')!.replaceChildren(...facts);
  frame.querySelector('[data-poll-uncertainty]')!.textContent = pollUncertainty(
    poll,
    locale,
  );
  const original = frame.querySelector('[data-poll-original]');
  if (original) original.textContent = poll.uncertainty;

  const publications = frame.querySelector<HTMLElement>(
    '[data-poll-documents]',
  )!;
  const documents = poll.publicationDocuments ?? [];
  publications.hidden = !documents.length;
  const rows = documents.map((doc) => {
    const row = el('li');
    const copy = english
      ? englishPollCopy(doc.label, 'publications')
      : { text: doc.label, language: 'fr' };
    const link = anchor(`${copy.text} · ${doc.publisher}`, doc.url);
    link.lang = copy.language;
    link.rel = 'noreferrer';
    const stamp = el('span');
    if (doc.date) {
      const time = el('time', date(doc.date));
      time.dateTime = doc.date;
      stamp.append(time);
    }
    if (doc.localTime) stamp.append(t(' à ', ' at ') + doc.localTime);
    if (doc.page) stamp.append((doc.date ? ' · ' : '') + 'p. ' + doc.page);
    row.append(link, stamp);
    return row;
  });
  publications.querySelector('ul')!.replaceChildren(...rows);
  const report = frame.querySelector<HTMLAnchorElement>('[data-poll-report]')!;
  report.hidden = !poll.resultSource;
  if (poll.resultSource) {
    report.href = sourceUrl(poll.resultSource) + '#page=' + poll.resultPage;
    report.textContent = t(
      `Résultats de l’institut, page ${poll.resultPage} ↗`,
      `Pollster’s results, page ${poll.resultPage} ↗`,
    );
  } else {
    report.removeAttribute('href');
  }
  frame.querySelector<HTMLElement>('.poll-file-sources')!.hidden =
    publications.hidden && report.hidden;
  return poll.resultSource ? report.href : notice.href;
}
