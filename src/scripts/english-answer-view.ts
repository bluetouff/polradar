import {
  englishSimulators,
  englishSimulatorForQuery,
} from '../lib/english-simulators.mjs';
import { isPublicSourceUrl } from '../lib/source-url.mjs';
import { anchor, el } from './ui';
import { answerInsights } from './search-insight';

const canonical = 'https://polradar.fr';
export const record = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export const rows = (value: unknown) =>
  Array.isArray(value) ? value.map(record) : [];
export const text = (value: unknown) =>
  typeof value === 'string' ? value : '';
const integer = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
const day = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

export function answerDate(value: unknown) {
  const raw = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw))
    ? day.format(new Date(raw))
    : '';
}

function copyFor(labels: Record<string, string>, value: unknown) {
  const key = text(value);
  return Object.hasOwn(labels, key) ? labels[key] : '';
}

const states = {
  documente: 'Documented',
  partiel: 'Partial evidence',
  'sans-resultat': 'No matching evidence',
  ambigu: 'Clarification needed',
  'hors-perimetre': 'Outside the covered scope',
};
const scopes = {
  campagne: 'Campaign proposal',
  parti: 'Party position',
  orientation: 'Stated position',
  archive: 'Historical record',
  'droit-en-vigueur': 'Current law',
};
const statuses = {
  Déclarée: 'Declared candidacy',
  'Investi par son parti': 'Nominated by party',
  'Investie par son parti': 'Nominated by party',
  'Désigné par une primaire': 'Selected in a primary',
  'Candidature envisagée': 'Considering a run',
  'Candidate en attente du vote des adhérents': 'Awaiting a membership vote',
  'Candidature retirée': 'Candidacy withdrawn',
};
const dateTypes = {
  publication: 'Published',
  consultation: 'Accessed',
  annonce: 'Announced',
  depot: 'Filed',
  observation: 'Observed',
  'mise-a-jour': 'Updated',
};
const generalLinks: Record<string, [string, string]> = {
  '/candidats/': ['Candidate directory', '/en/candidates/'],
  '/comparaisons/': ['Compare candidates', '/en/compare/'],
  '/radar/': ['Polling Radar', '/en/radar/'],
  '/sondages/': ['Polling Radar', '/en/radar/'],
  '/methode/': ['Evidence method', '/en/method/'],
  '/donnees/': ['Open data and MCP', '/en/data/'],
};

function simulatorForResult(entry: Record<string, unknown>) {
  if (entry.statut !== 'simulateur') return undefined;
  return englishSimulators.find(
    ({ id, originalUrl }) =>
      entry.id === id &&
      (entry.url === originalUrl || entry.url === canonical + originalUrl),
  );
}

export function safeAnswerLink(label: string, value: unknown, source = false) {
  const raw = text(value);
  const local =
    /^\/(?!\/)[^\u0000-\u0020\u007f\\]*$/.test(raw) && raw.length <= 1800;
  if ((!local && !isPublicSourceUrl(raw)) || !label) return null;
  const url = new URL(raw, canonical);
  if (url.origin === canonical && !url.pathname.startsWith('//')) {
    return anchor(label, url.pathname + url.search + url.hash);
  }
  return source ? anchor(label, url.href) : null;
}

function sourceList(values: ReturnType<typeof rows>) {
  const list = el('ul', undefined, 'en-sources');
  for (const source of values) {
    const link = safeAnswerLink(
      text(source.document || source.title) || 'Original source (French)',
      source.url,
      true,
    );
    if (!link) continue;
    const li = el('li');
    if (source.document || source.title) link.lang = 'fr';
    li.append(link);
    if (source.passage) {
      const excerpt = el('span', text(source.passage), 'en-source-locator');
      excerpt.lang = 'fr';
      li.append(excerpt);
    }
    const version = text(source.version);
    if (version) li.append(el('small', version, 'en-note'));
    list.append(li);
  }
  return list;
}

function resultDetails(label: string, contents: HTMLElement) {
  const child = el('details');
  child.append(el('summary', label), contents);
  return child;
}

function lookupKey(row: Record<string, unknown>) {
  return text(row.id) + '/' + text(row.versionId);
}

function translatedLinks(values: unknown) {
  const links = el('div', undefined, 'en-evidence-actions');
  for (const link of rows(values)) {
    const node = safeAnswerLink(text(link.label), link.url);
    if (node) {
      node.className = 'en-action';
      links.append(node);
    }
  }
  return links;
}

export function evidenceCard(
  entry: Record<string, unknown>,
  translations: Map<string, Record<string, unknown>>,
  supplementary = false,
  fieldLanguage: 'fr' | 'en' = 'fr',
  insight?: HTMLAnchorElement,
) {
  const article = el(
    'article',
    undefined,
    supplementary
      ? 'en-compare-extra en-stack'
      : 'en-panel en-stack en-answer-document',
  );
  const calculator = simulatorForResult(entry);
  const translated = translations.get(lookupKey(entry));
  const copy = calculator ?? translated;
  const tags = el('p', undefined, 'en-chips');
  const scope = calculator ? 'Calculator' : copyFor(scopes, entry.statut);
  if (scope) tags.append(el('span', scope, 'en-chip'));
  if (!copy && fieldLanguage === 'fr')
    tags.append(el('span', 'French original', 'en-note'));
  if (!calculator && translated?.review === 'machine')
    tags.append(el('span', 'Machine translation', 'en-note'));
  if (tags.childElementCount) article.append(tags);
  const h3 = el(
    supplementary ? 'h4' : 'h3',
    text(copy?.title || entry.titre) || 'Document',
  );
  if (!copy && entry.titre) h3.lang = 'fr';
  article.append(h3);

  const status =
    text(entry.statutCandidatureActuel) || text(entry.statutCandidature);
  const statusLabel = copyFor(statuses, status);
  const withdrawn = answerDate(entry.dateRetrait);
  const identity = el('div', undefined, 'en-stack en-answer-identity');
  if (entry.auteur)
    identity.append(el('p', text(entry.auteur), 'en-answer-byline'));
  if (status) {
    const p = el(
      'p',
      statusLabel || status,
      status === 'Candidature retirée' ? 'en-evidence-status' : 'en-note',
    );
    if (!statusLabel) p.lang = 'fr';
    if (withdrawn) p.append(' · ', withdrawn);
    const link = safeAnswerLink(
      'Withdrawal source (French)',
      entry.sourceStatut,
      true,
    );
    if (link && withdrawn) p.append(' · ', link);
    identity.append(p);
  }
  if (identity.childElementCount) article.append(identity);

  const summary = text(copy?.summary || entry.resume);
  if (summary) {
    const p = el('p', summary);
    if (!copy) p.lang = fieldLanguage;
    article.append(p);
  }
  if (insight) article.append(insight);
  const exact = record(entry.passageIndexe);
  const excerpt = text(exact.texte);
  if (excerpt) {
    const quote = el('blockquote', excerpt, 'en-exact-quote');
    quote.lang = 'fr';
    article.append(resultDetails('Indexed passage (French original)', quote));
  }
  const facts = el('dl', undefined, 'en-answer-facts');
  for (const fact of rows(entry.chiffres)) {
    const value = text(fact.valeurCitable) || text(fact.valeur);
    if (!value) continue;
    const dt = el('dt', text(fact.libelle));
    dt.lang = fieldLanguage;
    const dd = el('dd', value);
    dd.lang = fieldLanguage;
    if (fact.condition)
      dd.append(el('span', text(fact.condition), 'en-source-locator'));
    const link = safeAnswerLink('Source passage', fact.urlSource, true);
    if (link) {
      link.lang = 'en';
      dd.append(' · ', link);
    }
    facts.append(dt, dd);
  }
  if (facts.childElementCount)
    article.append(
      resultDetails(
        fieldLanguage === 'en'
          ? 'Figures and conditions'
          : 'Figures and conditions (French original)',
        facts,
      ),
    );
  const sources = sourceList(
    entry.source ? [record(entry.source)] : rows(entry.sources),
  );
  if (sources.childElementCount)
    article.append(resultDetails('Original sources and passages', sources));

  const date = answerDate(entry.date);
  const dateType = copyFor(dateTypes, entry.typeDate);
  const edition = text(entry.versionId);
  const receipt = el('p', undefined, 'en-note');
  if (date && dateType) receipt.append(dateType + ' ' + date + ' · ');
  const document = safeAnswerLink(
    edition ? 'Cited version (French)' : 'Open record (French)',
    entry.url,
  );
  const englishLabel = calculator
    ? 'Open the English calculator'
    : edition
      ? 'Open the English proposal'
      : entry.statut === 'droit-en-vigueur'
        ? 'Open the English reference table'
        : text(copy?.url).startsWith(canonical + '/en/briefs/')
          ? 'Open the English brief'
          : 'Open the English policy dossier';
  const exactEnglishRecord =
    !calculator && edition && translated?.review === 'editorial'
      ? safeAnswerLink(englishLabel, translated.detailUrl)
      : null;
  const englishDocument =
    exactEnglishRecord ?? safeAnswerLink(englishLabel, copy?.url);
  if (englishDocument) receipt.append(englishDocument, ' · ');
  if (document) receipt.append(document);
  if (edition) receipt.append(' · ', edition);
  if (receipt.childNodes.length) article.append(receipt);
  const relation = record(entry.relation);
  if (
    relation.versionCourante &&
    relation.versionCourante !== relation.versionCitee
  ) {
    article.append(
      el(
        'p',
        'The cited passage belongs to an earlier version of this record. Current version: ' +
          text(relation.versionCourante) +
          '.',
        'en-note',
      ),
    );
  }

  const comparison = record(entry.comparaison);
  const supplements = rows(comparison.supplementaires);
  if (!supplementary && supplements.length) {
    const stack = el('div', undefined, 'en-stack');
    for (const extra of supplements)
      stack.append(evidenceCard(extra, translations, true));
    article.append(resultDetails('Additional positions and passages', stack));
  }
  return article;
}

function indicatorView(item: Record<string, unknown>) {
  const section = el('article', undefined, 'en-panel en-stack');
  section.append(
    el('h3', text(item.author)),
    el('p', text(item.summary), 'en-note'),
  );
  for (const condition of rows(item.conditions)) {
    const heading = el('h4', text(condition.label));
    const badge = el(
      'span',
      text(condition.stateLabel),
      'en-evidence-status' + (condition.state === 'D' ? ' is-evidenced' : ''),
    );
    section.append(heading, badge, el('p', text(condition.text)));
    const sources = sourceList(rows(condition.sources));
    if (sources.childElementCount)
      section.append(resultDetails('Source passages', sources));
  }
  const link = safeAnswerLink('Open the criteria and method', item.url);
  if (link) section.append(link);
  return section;
}

export function renderEnglishAnswer(payload: unknown, question: string) {
  const envelope = record(payload);
  const result = record(envelope.donnees);
  const presentation = record(result.presentation);
  if (presentation.language !== 'en' || !Array.isArray(result.resultats))
    throw new Error('Invalid English answer');
  const revision = text(envelope.revisionDuSite);
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid edition');
  const heading = el('h2', text(presentation.title) || 'Documentary answer');
  heading.tabIndex = -1;
  const top = el('div', undefined, 'en-panel en-stack en-answer-head');
  const covered = record(result.couverture);
  const fieldLanguage = presentation.fieldLanguage === 'en' ? 'en' : 'fr';
  const hits = rows(result.resultats);
  top.append(
    el(
      'p',
      copyFor(states, result.etat),
      'en-evidence-status' +
        (result.etat === 'documente' ? ' is-evidenced' : ''),
    ),
  );
  top.append(
    heading,
    el('p', question, 'en-note'),
    el('p', text(presentation.guidance)),
  );
  const calculator =
    englishSimulatorForQuery(question) ??
    hits.map(simulatorForResult).find(Boolean);
  if (calculator) {
    const title =
      calculator.id === 'outil-economie-simulateurs-successions'
        ? 'Use the inheritance tax calculator'
        : calculator.title;
    const link = anchor(title, calculator.url);
    link.className = 'en-action';
    const area = el('div', undefined, 'en-evidence-actions');
    area.append(link);
    top.append(area);
  }
  const total = integer(covered.total);
  const checked = answerDate(envelope.corpusVerifieLe);
  if (total !== undefined || checked) {
    const scope = [
      total === undefined
        ? ''
        : `Showing ${hits.length} of ${total} ${total === 1 ? 'result' : 'results'} in the records searched`,
      checked && 'Corpus checked ' + checked,
    ];
    top.append(el('p', scope.filter(Boolean).join(' · '), 'en-note'));
  }
  const missing = covered.candidaturesSansResultatAttribue;
  if (Array.isArray(missing) && missing.length) {
    top.append(
      el(
        'p',
        'No attributed result for ' +
          missing.map(text).filter(Boolean).join(', ') +
          '.',
        'en-note',
      ),
    );
  }
  for (const values of [
    presentation.clarifications,
    presentation.comparison,
    [presentation.dossier],
  ]) {
    const area = translatedLinks(values);
    if (area.childElementCount) top.append(area);
  }
  const details = el('div', undefined, 'en-stack');
  if (result.explication) {
    const explanation = el('p', text(result.explication));
    explanation.lang = fieldLanguage;
    details.append(explanation);
  }
  if (covered.perimetre) {
    const scope = el('p', text(covered.perimetre));
    scope.lang = fieldLanguage;
    details.append(scope);
  }
  for (const item of [...rows(result.clarifications), ...rows(result.liens)]) {
    const link = safeAnswerLink(text(item.libelle), item.url);
    if (!link) continue;
    const simulator =
      !link.search &&
      englishSimulators.find(
        ({ originalUrl }) => originalUrl === link.pathname + link.hash,
      );
    const translated = generalLinks[link.pathname];
    if (simulator) {
      link.textContent = simulator.title;
      link.href = simulator.url;
    } else if (translated && !link.hash && !link.search) {
      link.textContent = translated[0];
      link.href = translated[1];
    } else link.lang = fieldLanguage;
    details.append(link);
  }
  const leads = rows(result.pistes);
  if (leads.length) {
    details.append(el('p', 'Further reading'));
    for (const item of leads) {
      const link = safeAnswerLink(text(item.libelle), item.url, true);
      if (link) {
        link.lang = 'fr';
        details.append(link);
      }
    }
  }
  if (details.childElementCount)
    top.append(resultDetails('Full scope and related records', details));
  const content = document.createDocumentFragment();
  content.append(top);
  const indicators = rows(presentation.indicators);
  if (indicators.length) {
    const section = el('section', undefined, 'en-stack');
    section.append(el('h2', 'Pension conditions in the cited documents'));
    const pair = el('div', undefined, 'en-columns');
    for (const item of indicators) pair.append(indicatorView(item));
    section.append(pair);
    content.append(section);
  }
  const translations = new Map(
    rows(presentation.items).map((item) => [lookupKey(item), item]),
  );
  const insight = answerInsights(revision);
  for (const entry of hits)
    content.append(
      evidenceCard(entry, translations, false, fieldLanguage, insight(entry)),
    );

  return {
    content,
    heading,
    revision,
    next: text(covered.curseurSuivant),
  };
}
