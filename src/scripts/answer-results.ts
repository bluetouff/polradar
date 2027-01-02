import { isPublicSourceUrl } from '../lib/source-url.mjs';
import { focusResults } from './pager';
import { answerChartFilter } from './search-charts';
import { answerInsights } from './search-insight';
import { anchor, date, el, number } from './ui';

const site = 'https://polradar.fr';
const statusTitles: Record<string, string> = {
  documente: 'Documents retrouvés',
  partiel: 'Réponse partielle',
  'sans-resultat': 'Aucune pièce retrouvée dans le périmètre consulté',
  ambigu: 'Question à préciser',
  'hors-perimetre': 'Question hors du corpus',
};
const detailTitles: Record<string, string> = {
  document_examine: 'Position non relevée dans les documents examinés',
  position_non_documentee: 'Position non documentée dans le dossier',
  complements_seuls: 'Éléments de contexte',
};

interface LookupOptions {
  mode?: 'recherche';
  offset?: number;
  expectedRevision?: string;
  constraints?: {
    candidates?: string[];
    theme?: string;
    type?: string;
    year?: string;
    catalogueYear?: string;
    archives?: boolean;
  };
  labels?: string[];
  onResult?: (value: unknown, offset: number, passages: boolean) => void;
}
const scopeNames: Record<string, string> = {
  campagne: 'Proposition de campagne',
  parti: 'Proposition de parti',
  orientation: 'Orientation',
  archive: 'Archive',
  'droit-en-vigueur': 'Droit en vigueur',
};
const dateNames: Record<string, string> = {
  consultation: 'Consulté le',
  publication: 'Publié le',
  scrutin: 'Scrutin du',
  observation: 'Observé le',
};
const relationNames: Record<string, string> = {
  reponse: 'Réponse à la question',
  complement: 'Complément de contexte',
};
const comparisonStates: Record<string, string> = {
  'non-documente': 'Position non documentée',
  'complement-seul': 'Complément de contexte uniquement',
};
const factProofStates: Record<string, string> = {
  source_non_attribuee: 'Source précise non attribuée',
  repere_ambigu: 'Repère dans la source ambigu',
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function rows(value: unknown) {
  return Array.isArray(value) ? value.map(record) : [];
}
function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}
function labelFor(labels: Record<string, string>, value: unknown) {
  const key = text(value);
  return Object.hasOwn(labels, key) ? labels[key] : '';
}
function dayText(value: unknown) {
  const label = text(value);
  const time = Date.parse(label);
  return /^\d{4}-\d{2}-\d{2}$/.test(label) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === label
    ? date(label)
    : label;
}

function documentLink(label: string, value: unknown, official = false) {
  const raw = text(value);
  const localPath =
    raw.startsWith('/') &&
    !raw.startsWith('//') &&
    raw.length <= 1500 &&
    /^[^\u0000-\u0020\u007f\\]+$/.test(raw);
  if (!localPath && !isPublicSourceUrl(raw)) return null;
  const url = new URL(raw, site);
  if (url.origin === site) {
    if (url.pathname.startsWith('//')) return null;
    return anchor(label, url.pathname + url.search + url.hash);
  }
  if (!official) return null;
  const link = anchor(label + ' ↗', url.href);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function renderSource(source: Record<string, unknown>, id: string) {
  const proof = el('div', undefined, 'answer-source');
  proof.id = id;
  proof.tabIndex = -1;
  const title = text(source.document) || 'Document source';
  const passage = text(source.passage);
  const link = documentLink(title, source.url, true);
  proof.append(link ?? el('strong', title));
  if (passage) proof.append(el('p', passage));
  const published = dayText(source.publication);
  const year = text(source.anneePublication);
  const checked = dayText(source.consultation);
  const dates = [
    published
      ? 'Publié le ' + published
      : /^\d{4}$/.test(year) && 'Publié en ' + year,
    checked && 'Consulté le ' + checked,
  ].filter(Boolean);
  if (dates.length) proof.append(el('p', dates.join(' · '), 'answer-meta'));
  if (link && navigator.clipboard) {
    const copy = el('button', 'Copier la référence', 'answer-proof-action');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copier la référence de ' + title);
    const status = el('span', undefined, 'answer-meta answer-copy-status');
    status.setAttribute('role', 'status');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(
          [title, passage, link.href].filter(Boolean).join('\n'),
        );
        status.textContent = 'Référence copiée.';
      } catch {
        status.textContent =
          'Sélectionnez le repère et l’adresse du document pour les copier.';
      }
    });
    proof.append(copy, status);
  }
  return proof;
}

function renderPassage(passage: Record<string, unknown>) {
  const source = record(passage.source);
  const excerpt = text(passage.texte);
  const citation = documentLink(text(source.document), source.url, true);
  if (!excerpt || !citation) return null;
  const section = el('div', undefined, 'answer-passage');
  section.append(
    el(
      'strong',
      labelFor(
        {
          'citation-originale': 'Extrait du document',
          'texte-editorial': 'Texte de Polradar',
          'repere-documentaire': 'Repère dans le document',
          'donnee-documentee': 'Donnée sourcée',
        },
        passage.nature,
      ),
    ),
    el(passage.nature === 'citation-originale' ? 'blockquote' : 'p', excerpt),
  );
  const reference = el('p', undefined, 'answer-meta');
  reference.append(citation);
  if (text(source.passage)) reference.append(' · ', text(source.passage));
  section.append(reference);
  for (const ref of rows(passage.references)) {
    const link = documentLink(text(ref.libelle), ref.url, true);
    if (link) {
      const line = el('p');
      line.append(link);
      section.append(line);
    }
  }
  return section;
}

function renderRelation(entry: Record<string, unknown>, row: HTMLElement) {
  const relation = record(entry.relation);
  const qualification = labelFor(relationNames, relation.qualification);
  if (!qualification) return;
  const note = el('p', undefined, 'answer-relation');
  note.append(el('strong', qualification));
  if (relation.statut === 'version-depassee') {
    const id = text(entry.id);
    const current = text(relation.versionCourante);
    const prefix = id + '-v';
    const citedDay = dayText(relation.dateVersionCitee);
    const currentDay = dayText(relation.dateVersionCourante);
    note.append(
      citedDay
        ? ' · Version citée observée le ' + citedDay
        : ' · Version citée antérieure',
    );
    if (
      /^[a-z\d]+(?:-[a-z\d]+)*$/.test(id) &&
      current.startsWith(prefix) &&
      /^[1-9]\d*$/.test(current.slice(prefix.length))
    ) {
      note.append(
        ' · ',
        anchor(
          'Lire la version actuelle',
          `/mesures/${id}/#version-${current.slice(prefix.length)}`,
        ),
        currentDay ? ' (observée le ' + currentDay + ')' : '',
      );
    }
  }
  row.append(note);
  if (text(relation.justification))
    row.append(el('p', text(relation.justification), 'answer-meta'));
}

function renderResult(
  entry: Record<string, unknown>,
  index: number,
  titleInHeader: boolean,
  insight?: HTMLAnchorElement,
) {
  const row = el('li', undefined, 'answer-result');
  row.id = `answer-result-${index}`;
  row.tabIndex = -1;
  if (titleInHeader) {
    const link = documentLink('Lire la fiche', entry.url);
    if (link) {
      link.classList.add('answer-result-link');
      row.append(link);
    }
  } else {
    const title = text(entry.titre);
    const h3 = el('h3');
    h3.append(documentLink(title, entry.url) ?? title);
    row.append(h3);
  }
  const recorded = dayText(entry.date);
  const ballotDate = entry.typeDate === 'scrutin' && recorded;
  const dateLabel =
    entry.typeDate === 'consultation' &&
    text(entry.versionId) &&
    text(entry.url).startsWith(site + '/mesures/')
      ? 'Fiche vérifiée le'
      : labelFor(dateNames, entry.typeDate);
  const meta = [
    text(entry.auteur),
    !(ballotDate && entry.statut === 'scrutin') &&
      (labelFor(scopeNames, entry.statut) || text(entry.statut)),
    recorded && [dateLabel, recorded].filter(Boolean).join(' '),
  ].filter(Boolean);
  if (meta.length) row.append(el('p', meta.join(' · '), 'answer-meta'));
  const withdrawal = dayText(entry.dateRetrait);
  const status =
    text(entry.statutCandidatureActuel) || text(entry.statutCandidature);
  if (withdrawal && status) {
    const note = el('p', undefined, 'answer-meta');
    const day = el('time', withdrawal);
    day.dateTime = text(entry.dateRetrait);
    note.append(el('strong', status), ' le ', day);
    const proof = documentLink('Source du retrait', entry.sourceStatut, true);
    if (proof) note.append(' · ', proof);
    row.append(note);
  }
  renderRelation(entry, row);
  const passage = record(entry.passageIndexe);
  const primaryPassage = renderPassage(passage);
  if (primaryPassage) row.append(primaryPassage);
  else if (entry.contenuDisponible === 'notice-seule') {
    row.append(
      el(
        'p',
        'Notice seule. Le texte original se consulte sur le site source.',
      ),
    );
  }
  const excerpt = primaryPassage ? text(passage.texte) : '';
  const summary = text(entry.resume);
  const rest =
    excerpt && summary.startsWith(excerpt + ' ')
      ? summary.slice(excerpt.length + 1)
      : summary;
  if (rest && summary !== excerpt) row.append(el('p', rest));
  const otherPassages = rows(entry.passagesComplementaires)
    .map(renderPassage)
    .filter((passage) => passage !== null);
  if (otherPassages.length) {
    const details = el('details', undefined, 'answer-proof-list');
    details.append(el('summary', 'Passages complémentaires'), ...otherPassages);
    row.append(details);
  }
  for (const fact of rows(entry.biographie)) {
    const source = record(fact.source);
    const sentence = text(fact.texte);
    const link = documentLink(text(source.document), source.url, true);
    if (!sentence || !text(source.document) || !link) continue;
    const paragraph = el('div', undefined, 'answer-biography');
    const proof = el('p', undefined, 'answer-meta');
    proof.append(link);
    if (text(source.passage)) proof.append(' · ', text(source.passage));
    paragraph.append(el('p', sentence), proof);
    row.append(paragraph);
  }
  const comparison = record(entry.comparaison);
  const comparisonState = labelFor(comparisonStates, comparison.etat);
  if (comparisonState) {
    row.append(el('p', comparisonState, 'answer-meta'));
  }
  const proofs = rows(entry.sources).map((source, position) => ({
    id: text(source.id),
    url: text(source.url),
    passage: text(source.passage),
    element: renderSource(source, `answer-source-${index}-${position}`),
  }));
  const figures = rows(entry.chiffres);
  if (figures.length) {
    const list = el('dl', undefined, 'answer-numbers');
    for (const figure of figures) {
      const fact = el('div', undefined, 'answer-fact');
      const unit = text(figure.unite);
      const raw = text(figure.valeur);
      const day = unit ? raw : dayText(raw);
      const reading = el('dd');
      const value = el('strong', undefined, 'answer-fact-value');
      if (day !== raw) {
        const dateValue = el('time', day);
        dateValue.dateTime = raw;
        value.append(dateValue);
      } else
        value.textContent =
          text(figure.valeurCitable) || [raw, unit].filter(Boolean).join(' ');
      reading.append(value);
      const context = [
        !(ballotDate && figure.periode === entry.date) && text(figure.periode),
        text(figure.base),
        text(figure.condition),
      ]
        .filter(Boolean)
        .join(' · ');
      if (context) reading.append(el('span', context, 'answer-fact-context'));
      const sourceID = text(figure.sourceId);
      const sourceURL = text(figure.urlSource);
      const sourcePassage = text(figure.repereSource);
      const proofState = text(figure.etatPreuve);
      const references =
        sourceID && !proofState
          ? proofs.filter(
              ({ id, url, passage }) =>
                id === sourceID &&
                (!sourceURL || url === sourceURL) &&
                (!sourcePassage || passage === sourcePassage),
            )
          : [];
      if (references.length === 1) {
        const proof = references[0].element;
        const sourceButton = el(
          'button',
          'Voir la source',
          'answer-fact-source',
        );
        sourceButton.type = 'button';
        sourceButton.setAttribute('aria-controls', proof.id);
        sourceButton.setAttribute(
          'aria-label',
          'Voir la source : ' + text(figure.libelle),
        );
        sourceButton.addEventListener('click', () => {
          const details = proof.closest<HTMLDetailsElement>('details');
          if (details) details.open = true;
          focusResults(proof);
        });
        reading.append(sourceButton);
      }
      const proofLabel = labelFor(factProofStates, proofState);
      if (proofLabel)
        reading.append(el('span', proofLabel, 'answer-fact-context'));
      fact.append(el('dt', text(figure.libelle)), reading);
      list.append(fact);
    }
    row.append(list);
  }
  if (insight) row.append(insight);
  const [main, ...others] = proofs;
  if (main) row.append(main.element);
  if (others.length) {
    const remaining = el('details', undefined, 'answer-proof-list');
    remaining.append(
      el('summary', others.length === 1 ? 'Autre source' : 'Autres sources'),
    );
    remaining.append(...others.map(({ element }) => element));
    row.append(remaining);
  }
  const additional = rows(comparison.supplementaires).filter((item) =>
    text(item.titre),
  );
  if (additional.length) {
    const detail = el('details', undefined, 'answer-proof-list');
    const list = el('ul');
    detail.append(
      el('summary', 'Autres passages pour cette candidature'),
      list,
    );
    for (const [position, item] of additional.entries()) {
      const summary = el('li');
      const label = text(item.titre);
      summary.append(documentLink(label, item.url) ?? label);
      const context = [
        text(item.auteur),
        labelFor(scopeNames, item.statut),
      ].filter(Boolean);
      if (context.length)
        summary.append(el('p', context.join(' · '), 'answer-meta'));
      renderRelation(item, summary);
      if (text(item.resume)) summary.append(el('p', text(item.resume)));
      const proof = record(item.source);
      if (text(proof.document))
        summary.append(
          renderSource(proof, `answer-position-${index}-${position}`),
        );
      list.append(summary);
    }
    row.append(detail);
  }
  if (
    typeof comparison.resultatsTronques === 'number' &&
    comparison.resultatsTronques > 0
  ) {
    const more = documentLink(
      'Voir tous les passages de ce dossier',
      comparison.url,
    );
    if (more) row.append(more);
  }
  return row;
}

export function documentaryAnswer() {
  const notice = document.querySelector<HTMLElement>('#answer-progress')!;
  const panel = document.querySelector<HTMLElement>('#answer-panel')!;
  const heading = document.querySelector<HTMLElement>('#answer-title')!;
  const statusLabel = document.querySelector<HTMLElement>('#answer-status')!;
  const question = document.getElementById(panel.dataset.queryId ?? '');
  const catalogue = document.getElementById(panel.dataset.catalogueId ?? '');
  document.querySelector('#answer-refine')?.addEventListener('click', () => {
    question?.focus();
  });
  document.querySelector('#answer-catalogue')?.addEventListener('click', () => {
    if (catalogue && !catalogue.hidden) focusResults(catalogue);
  });
  const explanation = document.querySelector<HTMLElement>(
    '#answer-explanation',
  )!;
  const results = document.querySelector<HTMLOListElement>('#answer-results')!;
  const paths = document.querySelector<HTMLElement>('#answer-paths')!;
  const choices = document.querySelector<HTMLElement>('#answer-choices')!;
  const previewCoverage = document.querySelector<HTMLElement>(
    '#answer-preview-coverage',
  )!;
  const comparisonSummary = document.querySelector<HTMLElement>(
    '#answer-comparison-summary',
  )!;
  const related = document.querySelector<HTMLElement>('#answer-related')!;
  const relatedLinks = document.querySelector<HTMLUListElement>(
    '#answer-related-links',
  )!;
  const cancel = document.querySelector<HTMLButtonElement>('#answer-cancel')!;
  const parts = document.querySelector<HTMLElement>('#answer-parts')!;
  const partList =
    document.querySelector<HTMLOListElement>('#answer-part-list')!;
  const coverage =
    document.querySelector<HTMLDetailsElement>('#answer-coverage')!;
  const scope = document.querySelector<HTMLElement>('#answer-scope')!;
  const correction =
    document.querySelector<HTMLAnchorElement>('#answer-correction')!;
  const retry = document.querySelector<HTMLButtonElement>('#answer-retry')!;
  const next = document.querySelector<HTMLButtonElement>('#answer-next')!;
  const filters = document.querySelector<HTMLElement>('#answer-filters')!;
  const saved = document.querySelector<HTMLElement>('#answer-saved')!;
  const refresh = document.querySelector<HTMLButtonElement>('#answer-refresh')!;
  let continuation: LookupOptions | undefined;
  let active: AbortController | undefined;
  let last: { question: string; options: LookupOptions } | undefined;
  let focus = true;
  let displayed: unknown;

  function present(title: string, detail: string, state: string) {
    heading.textContent = title;
    explanation.textContent = detail;
    statusLabel.textContent = statusTitles.partiel;
    statusLabel.hidden = state !== 'partiel' || title === statusTitles.partiel;
    panel.dataset.state = state;
    panel.hidden = false;
    if (focus) {
      heading.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'start' });
    }
    retry.hidden = state !== 'indisponible';
  }

  function render(value: unknown) {
    const envelope = record(value);
    const answer = record(envelope.donnees);
    // Older services returned lexical neighbours as an alleged partial answer.
    const legacyNeighbours =
      answer.etat === 'partiel' &&
      answer.motif === 'pieces_connexes' &&
      last?.options.mode !== 'recherche';
    const state = legacyNeighbours ? 'sans-resultat' : text(answer.etat);
    const status = labelFor(statusTitles, state);
    if (!status || !Array.isArray(answer.resultats))
      throw Error('Structure inconnue');
    const retrieved = rows(answer.resultats).filter((entry) =>
      text(entry.titre),
    );
    if (retrieved.length !== answer.resultats.length)
      throw Error('Structure inconnue');
    const items = legacyNeighbours ? [] : retrieved;
    const { suivant } = record(answer.couverture);
    const revision = text(envelope.revisionDuSite);
    if (
      typeof suivant === 'number' &&
      Number.isSafeInteger(suivant) &&
      suivant > (last?.options.offset ?? 0) &&
      /^[a-f0-9]{40}$/.test(revision)
    ) {
      continuation = {
        ...last?.options,
        mode: 'recherche',
        offset: suivant,
        expectedRevision: revision,
      };
      next.hidden = false;
    }
    const absence = record(answer.absence);
    const missingDocumentField =
      state === 'sans-resultat' && absence.portee === 'document';
    const missingRegistryEntry =
      state === 'hors-perimetre' && absence.portee === 'registre';
    const absenceProof =
      text(absence.valeur) && (missingDocumentField || missingRegistryEntry)
        ? documentLink(
            missingDocumentField
              ? 'Lire le document examiné'
              : 'Voir la couverture du registre',
            absence.urlSource,
            true,
          )
        : null;
    const title =
      ((state === 'documente' || (state === 'partiel' && items.length > 0)) &&
        text(answer.titre)) ||
      (absenceProof &&
        (missingDocumentField
          ? 'Précision absente du document'
          : 'Donnée hors du registre')) ||
      labelFor(detailTitles, answer.motif) ||
      status;
    panel.dataset.layout =
      answer.intention === 'comparaison' && items.length === 2
        ? 'comparison'
        : 'list';
    const insight = answerInsights(revision);
    results.replaceChildren(
      ...items.map((entry, index) =>
        renderResult(
          entry,
          index,
          items.length === 1 && entry.titre === title,
          insight(entry),
        ),
      ),
    );
    const filter = answerChartFilter(
      [...results.querySelectorAll<HTMLElement>(':scope > .answer-result')],
      results.id,
    );
    if (filter) results.before(filter.label);
    results.start = 1 + (last?.options.offset ?? 0);
    correction.hidden = !items.length;
    if (absenceProof) paths.append(absenceProof);
    for (const target of rows(answer.liens)) {
      const label = text(target.libelle);
      const link = label && documentLink(label, target.url);
      if (!link || link.href === absenceProof?.href) continue;
      if (
        answer.intention === 'scrutin' &&
        answer.motif === 'liste_bornee' &&
        target.url === record(answer.couverture).url
      ) {
        previewCoverage.replaceChildren(link);
        previewCoverage.hidden = false;
      } else paths.append(link);
    }
    paths.hidden = !paths.childElementCount;
    for (const target of rows(answer.clarifications)) {
      const link = documentLink(text(target.libelle), target.url);
      if (link) {
        link.classList.add('button', 'small');
        choices.append(link);
      }
    }
    choices.hidden = !choices.childElementCount;
    const total = record(answer.couverture).total;
    if (!choices.hidden && typeof total === 'number' && total > items.length) {
      previewCoverage.textContent =
        number(items.length) + ' résultats affichés sur ' + number(total) + '.';
      previewCoverage.hidden = false;
    }
    const conditions = el('div', undefined, 'documentary-conditions');
    for (const indicator of rows(answer.indicateurs)) {
      const column = documentaryConditionPanel(
        text(indicator.auteur),
        rows(indicator.conditions).map((facet) => ({
          label: text(facet.label),
          text: text(facet.text),
          sources: rows(facet.sources).map((source) => ({
            url: text(source.url),
            passage: text(source.passage),
          })),
        })),
        (label, href) => documentLink(label, href, true),
      );
      const details = documentLink(
        'Lire les repères et les conditions',
        indicator.url,
      );
      const limits = text(indicator.limites);
      if (limits) column.append(el('p', limits, 'documentary-note'));
      if (details) column.append(details);
      conditions.append(column);
    }
    if (conditions.childElementCount) {
      comparisonSummary.append(el('h3', 'Âge de départ et cotisation'));
      comparisonSummary.append(conditions);
      comparisonSummary.hidden = false;
    }
    for (const target of legacyNeighbours
      ? retrieved.map(({ titre, url }) => ({ libelle: titre, url }))
      : rows(answer.pistes)) {
      const label = text(target.libelle);
      const link = label && documentLink(label, target.url, true);
      if (link) {
        const item = el('li');
        item.append(link);
        relatedLinks.append(item);
      }
    }
    related.hidden = !relatedLinks.childElementCount;
    for (const part of rows(answer.volets)) {
      const stateLabel = labelFor(statusTitles, part.etat);
      if (!stateLabel) continue;
      const entry = el('li');
      entry.append(el('strong', stateLabel));
      const note = text(part.explication);
      if (note) entry.append(el('p', note));
      const links = el('ul');
      if (Array.isArray(part.indicesResultats)) {
        for (const index of part.indicesResultats) {
          if (!Number.isInteger(index) || index < 0 || !items[index]) continue;
          const item = el('li');
          const id = `answer-result-${index}`;
          const link = anchor(text(items[index].titre), '#' + id);
          link.addEventListener('click', (event) => {
            const target = document.getElementById(id);
            if (target) {
              event.preventDefault();
              focusResults(target);
            }
          });
          item.append(link);
          links.append(item);
        }
      }
      for (const target of rows(part.pistes)) {
        const label = text(target.libelle);
        const link =
          label && documentLink('Piste · ' + label, target.url, true);
        if (link) {
          const item = el('li');
          item.append(link);
          links.append(item);
        }
      }
      if (links.childElementCount) entry.append(links);
      partList.append(entry);
    }
    parts.hidden = !partList.childElementCount;

    const extent = record(answer.couverture);
    if (text(extent.perimetre)) scope.append(el('p', text(extent.perimetre)));
    if (
      typeof extent.total === 'number' &&
      Number.isSafeInteger(extent.total) &&
      extent.total > items.length
    ) {
      const matched =
        items.length === 1 ? 'résultat affiché' : 'résultats affichés';
      scope.append(
        el(
          'p',
          `${number(items.length)} ${matched} sur ${number(extent.total)}.`,
        ),
      );
    }
    if (text(envelope.corpusVerifieLe)) {
      scope.append(
        el('p', 'Corpus vérifié le ' + dayText(envelope.corpusVerifieLe) + '.'),
      );
    }
    if (/^[a-f\d]{40}$/.test(revision)) {
      const edition = el('p', 'Révision du corpus ');
      const code = el('code', revision.slice(0, 12));
      code.title = revision;
      edition.append(code);
      scope.append(edition);
    }
    const index = documentLink('Consulter le périmètre', extent.url);
    if (index && index.href !== absenceProof?.href) scope.append(index);
    coverage.hidden = !scope.childElementCount;
    const boundedProposals =
      answer.intention === 'proposition' &&
      answer.motif === 'liste_bornee' &&
      typeof extent.total === 'number' &&
      Number.isSafeInteger(extent.total) &&
      extent.total > items.length &&
      items.length > 0 &&
      Object.keys(record(answer.contraintes)).length > 0;
    const detail = boundedProposals
      ? `${extent.total} propositions correspondent aux filtres. ${items.length === 1 ? 'La première est affichée.' : 'Les ' + items.length + ' premières sont affichées.'}`
      : legacyNeighbours
        ? 'Je n’ai trouvé aucun élément qui établit cette demande dans le corpus.'
        : text(answer.explication);
    present(
      state === 'sans-resultat' &&
        !absenceProof &&
        relatedLinks.childElementCount
        ? 'Des pistes à consulter, sans réponse établie'
        : title,
      detail,
      state,
    );
    displayed = value;
  }

  function clear() {
    active?.abort();
    active = undefined;
    last = undefined;
    displayed = undefined;
    continuation = undefined;
    next.hidden = true;
    panel.hidden = true;
    delete panel.dataset.layout;
    retry.hidden = true;
    cancel.hidden = true;
    notice.textContent = '';
    panel.querySelector('#answer-chart-filter')?.remove();
    results.replaceChildren();
    paths.replaceChildren();
    paths.hidden = true;
    choices.replaceChildren();
    choices.hidden = true;
    previewCoverage.replaceChildren();
    previewCoverage.hidden = true;
    comparisonSummary.replaceChildren();
    comparisonSummary.hidden = true;
    relatedLinks.replaceChildren();
    related.hidden = true;
    partList.replaceChildren();
    parts.hidden = true;
    correction.hidden = true;
    scope.replaceChildren();
    coverage.hidden = true;
    coverage.open = false;
    filters.hidden = true;
    saved.hidden = true;
    refresh.hidden = true;
  }

  function showFilters(labels?: string[]) {
    filters.textContent = labels?.length
      ? 'Filtres demandés · ' + labels.join(' · ')
      : '';
    filters.hidden = !labels?.length;
  }

  function restore(
    value: unknown,
    opened: number[],
    question: string,
    options: LookupOptions,
    update: () => void,
  ) {
    clear();
    focus = false;
    last = { question, options };
    try {
      render(value);
    } catch {
      clear();
      return;
    }
    showFilters(options.labels);
    panel.querySelectorAll('details').forEach((detail, index) => {
      detail.open = opened.includes(index);
    });
    const revision = text(record(value).revisionDuSite);
    const verified = text(record(value).corpusVerifieLe);
    function showEdition(current: string) {
      if (displayed !== value) return;
      saved.textContent =
        current && revision !== current
          ? 'Réponse conservée d’une édition antérieure. Actualisez-la pour consulter le corpus actuel.'
          : 'Réponse conservée dans cet onglet' +
            (verified ? ' · Corpus vérifié le ' + dayText(verified) : '') +
            '.';
      saved.hidden = false;
      if (current && revision !== current) {
        continuation = undefined;
        next.hidden = true;
      }
    }
    showEdition(panel.dataset.revision ?? '');
    refresh.hidden = false;
    refresh.onclick = update;
    // This fixed URL verifies the edition without retransmitting the question.
    void fetch('/build.json', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(3500),
    })
      .then(async (response) => {
        if (!response.ok) return;
        const current = text(record(await response.json()).sourceCommit);
        if (/^[a-f\d]{40}$/.test(current)) showEdition(current);
      })
      .catch(() => undefined);
  }

  async function lookup(question: string, options: LookupOptions = {}) {
    clear();
    if (!question.trim()) return;
    last = { question, options };
    focus = true;
    const current = new AbortController();
    active = current;
    notice.textContent = 'Recherche documentaire en cours.';
    cancel.hidden = false;
    try {
      const response = await fetch('/api/v1/reponse', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]),
        body: JSON.stringify({
          question,
          constraints: options.constraints,
          mode: options.mode,
          offset: options.offset,
          expectedRevision:
            options.expectedRevision ??
            (options.constraints || options.mode
              ? panel.dataset.revision || undefined
              : undefined),
        }),
      });
      if (active !== current) return;
      if (response.status === 429) {
        present(
          'Trop de demandes',
          'Réessayez dans un instant ou consultez les résultats de recherche.',
          'indisponible',
        );
        return;
      }
      if (options.constraints && response.status === 400) {
        present(
          'Filtres documentaires indisponibles',
          'Le service ne peut pas appliquer ces filtres. Vous pouvez les modifier ou consulter les résultats du catalogue.',
          'filtres-indisponibles',
        );
        showFilters(options.labels);
        return;
      }
      if (response.status === 409) {
        present(
          'Nouvelle édition disponible',
          'Rechargez la page, puis validez votre question pour utiliser la nouvelle édition.',
          'edition-differente',
        );
        showFilters(options.labels);
        return;
      }
      if (!response.ok) throw Error('Réponse indisponible');
      const payload: unknown = await response.json();
      if (active !== current) return;
      if (options.constraints) {
        const applied = record(record(record(payload).donnees).contraintes);
        const confirmed = Object.entries(options.constraints).every(
          ([key, value]) =>
            JSON.stringify(applied[key]) === JSON.stringify(value),
        );
        if (!confirmed) {
          present(
            'Filtres documentaires indisponibles',
            'Le service ne confirme pas l’application de ces filtres. Vous pouvez consulter les résultats du catalogue.',
            'filtres-indisponibles',
          );
          showFilters(options.labels);
          return;
        }
      }
      render(payload);
      showFilters(options.labels);
      options.onResult?.(
        payload,
        options.offset ?? 0,
        options.mode === 'recherche',
      );
    } catch {
      if (active === current) {
        present(
          'Réponse documentaire indisponible',
          'Réessayez ou poursuivez dans la recherche locale avec votre question.',
          'indisponible',
        );
      }
    } finally {
      if (active === current) {
        active = undefined;
        notice.textContent = '';
        cancel.hidden = true;
      }
    }
  }
  next.addEventListener('click', () => {
    if (last && continuation) void lookup(last.question, continuation);
  });
  retry.addEventListener('click', () => {
    if (last) void lookup(last.question, last.options);
  });
  cancel.addEventListener('click', () => {
    clear();
    notice.textContent = 'Demande annulée.';
    question?.focus();
  });
  return {
    clear,
    lookup,
    restore,
    opened() {
      return [...panel.querySelectorAll('details')].flatMap((detail, index) =>
        detail.open ? [index] : [],
      );
    },
  };
}
import { documentaryConditionPanel } from './documentary-conditions';
