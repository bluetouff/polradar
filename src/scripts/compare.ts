import { initGallery } from './compare-gallery';
import {
  corpus,
  publicData,
  el,
  anchor,
  measureCard,
  renderMetricPlots,
  date,
  download,
} from './ui';
import { comparableMetricGroups } from '../lib/comparable-metrics.mjs';
import { shareLinks } from '../lib/sharing.mjs';
import {
  comparisonFragment,
  comparisonParameters,
  comparisonPath,
} from '../lib/selection-links.mjs';
import type { DocumentaryRepers } from '../lib/documentary-indicators';
import {
  documentaryConditionPanel,
  appendConditions,
} from './documentary-conditions';
import { saveView } from './saved-views';
import { initializeComparePicker } from './compare-picker';
import { bindComparisonTabs, revealComparisonTab } from './comparison-tabs';
import { attributionLabel } from '../lib/attribution.mjs';
import {
  coalitionProjectDossiers,
  coalitionProjectLabel,
  coalitionProjectStatus,
  isCoalitionProjectMeasure,
} from '../lib/coalition-project';
import {
  comparisonIds,
  comparisonSlots,
  matchesComparisonTheme as matchesTheme,
  maxComparisonCandidates,
} from '../lib/compare-selection';
import type { Corpus } from '../lib/data';

interface QuestionReading {
  indicators?: DocumentaryRepers[];
  versions: string[];
  candidates: number;
  coverage: Record<string, string>;
  alerts: Record<string, string>;
  complements: { versionId: string; justification: string }[];
  reviews: {
    candidate: string;
    sourceId: string;
    locator: string;
    checked: string;
  }[];
  scopeNotes?: Record<string, string>;
  context?: string;
  positions?: { label: string; versions: string[] }[];
  related?: { label: string; href: string };
}
const readingsByTheme = new Map<
  string,
  Promise<Record<string, QuestionReading>>
>();
async function subjectReading(option: HTMLOptionElement) {
  const digest = option.parentElement?.dataset.reading ?? '';
  if (!/^[a-f0-9]{64}$/.test(digest))
    throw Error('Édition des questions absente');
  let pending = readingsByTheme.get(digest);
  if (!pending) {
    pending = publicData<Record<string, QuestionReading>>(
      `/data/comparaisons/${digest}.json`,
      digest,
    ).catch((error) => {
      readingsByTheme.delete(digest);
      throw error;
    });
    readingsByTheme.set(digest, pending);
  }
  const rows = await pending;
  if (!Object.hasOwn(rows, option.value))
    throw Error('Question absente de cette édition');
  return rows[option.value];
}
const coverageLabels: Record<string, string> = {
  mesure: 'Proposition de campagne',
  declaration: 'Déclaration publique',
  orientation: 'Orientation documentée',
  parti: 'Texte de parti',
  revue: 'Document examiné',
};

const form = document.querySelector<HTMLFormElement>('#compare-form')!,
  themeSelect = document.querySelector<HTMLSelectElement>('#compare-theme')!,
  question = document.querySelector<HTMLSelectElement>('#compare-question')!,
  questionDetail = document.querySelector<HTMLAnchorElement>(
    '#compare-question-detail',
  )!,
  questionCoverage = document.querySelector<HTMLElement>(
    '#compare-question-coverage',
  )!,
  archives = document.querySelector<HTMLInputElement>('#compare-archives')!,
  advanced = document.querySelector<HTMLDetailsElement>('#compare-advanced')!,
  feedback = document.querySelector<HTMLElement>('#comparison-feedback')!,
  selectionNote = document.querySelector<HTMLElement>(
    '#comparison-selection-note',
  )!,
  third = document.querySelector<HTMLInputElement>('#compare-third')!,
  add = document.querySelector<HTMLButtonElement>('#compare-add')!,
  comparison = document.querySelector<HTMLElement>('#comparaison')!,
  heading = document.querySelector<HTMLElement>('#comparison-theme-title')!,
  positions = document.querySelector<HTMLElement>('#comparison-positions')!,
  jumps = document.querySelector<HTMLElement>('.comparison-jumps')!,
  tabs = document.querySelector<HTMLElement>('#comparison-tabs')!,
  container = document.querySelector<HTMLElement>('#comparison-cards')!,
  exportButton =
    document.querySelector<HTMLButtonElement>('#comparison-export')!,
  saveButton = document.querySelector<HTMLButtonElement>('#comparison-save')!,
  shareFallback = document.querySelector<HTMLLabelElement>(
    '#comparison-share-fallback',
  )!,
  shareFallbackInput = shareFallback.querySelector('input')!,
  selects = Array.from(
    form.querySelectorAll<HTMLSelectElement>('.compare-person select'),
  );
function start() {
  initializeComparePicker(question, selects);
  const shareUrl = new URL(
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href,
  );
  const socialLinks = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(
      '.page-share [data-share-platform]',
    ),
    (link) => ({ link, original: link.href }),
  );
  const pinned = document.querySelector<HTMLInputElement>('#comparison-pin')!;
  const editionMode = document.querySelector('#comparison-edition-mode')!;
  const editionWarning = document.querySelector<HTMLElement>(
    '#comparison-edition-warning',
  )!;
  const editionCurrent = document.querySelector<HTMLAnchorElement>(
    '#comparison-current-edition',
  )!;
  const brief = document.querySelector<HTMLElement>('#comparison-brief')!;
  const nativeShare = document.querySelector<HTMLButtonElement>(
    '#comparison-native-share',
  )!;
  const currentRevision = form.dataset.revision;
  pinned.disabled = !currentRevision;
  nativeShare.hidden = typeof navigator.share !== 'function';
  let fixedRevision: string | null = null;
  const valid = new Set(
    Array.from(selects[0].options, (option) => option.value).filter(Boolean),
  );
  const slots = selects.map((select) => ({
    wrapper: select.parentElement!,
    earlier: select.parentElement!.querySelector<HTMLButtonElement>(
      '[data-order=earlier]',
    )!,
    later:
      select.parentElement!.querySelector<HTMLButtonElement>(
        '[data-order=later]',
      )!,
    remove: select.parentElement!.querySelector<HTMLButtonElement>(
      '[data-order=remove]',
    )!,
  }));
  let count = 2;
  const gallery = initGallery(form, themeSelect, question, selects, (ids) => {
    count = Math.max(2, ids.length);
    selects.forEach((select, i) => (select.value = ids[i] ?? ''));
    selectionNote.hidden = true;
    void render(false, 'push');
  });
  const narrowScreen = matchMedia('screen and (max-width: 650px)');
  let activeCandidate = '';
  let resultPanels: {
    id: string;
    card: HTMLElement;
    jump: HTMLAnchorElement;
    tab: HTMLButtonElement;
  }[] = [];

  function updateResultLayout() {
    const showTabs = narrowScreen.matches && resultPanels.length >= 2;
    const focused = document.activeElement;
    const focusedPanel = resultPanels.find(
      ({ card, jump }) => card.contains(focused) || jump === focused,
    );
    if (showTabs && tabs.hidden && focusedPanel)
      activeCandidate = focusedPanel.id;
    const active =
      resultPanels.find(({ id }) => id === activeCandidate) ?? resultPanels[0];
    if (!active) return;
    activeCandidate = active.id;

    tabs.hidden = !showTabs;
    jumps.hidden = showTabs;
    tabs.toggleAttribute('data-overflow', resultPanels.length > 2);
    for (const { id, card, tab } of resultPanels) {
      const selected = id === activeCandidate;
      tab.tabIndex = showTabs && selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(showTabs && selected));
      card.toggleAttribute('data-inactive-candidate', showTabs && !selected);
      if (showTabs) {
        card.setAttribute('role', 'tabpanel');
        card.setAttribute('aria-labelledby', tab.id);
        card.tabIndex = selected ? 0 : -1;
      } else {
        card.removeAttribute('role');
        card.removeAttribute('aria-labelledby');
        card.tabIndex = -1;
      }
    }

    if (showTabs) {
      revealComparisonTab(tabs, active.tab);
      if (jumps.contains(focused)) active.tab.focus({ preventScroll: true });
    } else if (tabs.contains(focused) && active.jump.getClientRects().length) {
      active.jump.focus({ preventScroll: true });
      active.jump.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }

  narrowScreen.addEventListener('change', updateResultLayout);
  bindComparisonTabs(tabs, (tab) => {
    if (activeCandidate === tab.value) return;
    const tabsBox = tabs.getBoundingClientRect();
    const readingPanel = container.getBoundingClientRect().top < tabsBox.bottom;
    activeCandidate = tab.value;
    updateResultLayout();
    if (readingPanel) {
      window.scrollBy({
        top: container.getBoundingClientRect().top - tabsBox.height,
        behavior: 'instant',
      });
    }
  });

  const showAdvancedOrder = () =>
    form.toggleAttribute('data-show-order', advanced.open);
  advanced.addEventListener('toggle', showAdvancedOrder);

  function restore() {
    const { query: params, carried } = comparisonParameters(location);
    const openResults = carried && params.get('resultats') === '1';
    const revision = carried ? params.get('revision') : null;
    fixedRevision =
      revision === null || /^[a-f0-9]{40}$/.test(revision)
        ? revision
        : 'invalide';
    pinned.checked = fixedRevision === currentRevision;
    const raw = params.get('c');
    const ids = comparisonIds(raw, valid);
    const anchored = ids.find((id) => location.hash === '#comparaison-' + id);
    if (anchored) activeCandidate = anchored;
    const rejected = raw !== null && raw !== '' && raw !== ids.join(',');
    selectionNote.hidden = !rejected;
    selectionNote.textContent = rejected
      ? 'Le lien a été corrigé. Seuls les six premiers identifiants valides et distincts sont retenus.'
      : '';
    themeSelect.value = params.get('theme') ?? '';
    if (!themeSelect.value) themeSelect.selectedIndex = 0;
    question.value = params.get('question') ?? '';
    if (question.selectedIndex === -1) question.selectedIndex = 0;
    archives.checked = params.get('archives') === '1';
    count = comparisonSlots(params.get('count'), ids.length);
    if (
      count > 2 ||
      archives.checked ||
      (!question.value && themeSelect.selectedIndex > 0)
    ) {
      advanced.open = true;
      showAdvancedOrder();
    }
    selects.forEach((select, index) => {
      select.value = ids[index] ?? '';
    });
    void render(
      openResults && ids.length >= 2,
      carried ||
        ['c', 'theme', 'question', 'archives', 'count'].some((key) =>
          params.has(key),
        )
        ? 'replace'
        : undefined,
    );
  }
  let generation = 0;
  let exportData: string | undefined;
  let savedView: { parameters: URLSearchParams; title: string } | undefined;
  async function render(focus = false, save?: 'push' | 'replace') {
    const ticket = ++generation;
    const active = [
      ...new Set(
        selects
          .slice(0, count)
          .map((select) => select.value)
          .filter(Boolean),
      ),
    ];
    third.checked = count >= 3;
    third.parentElement!.hidden = count > 3;
    add.hidden = count < 3 || count === maxComparisonCandidates;
    slots.forEach(({ wrapper, earlier, later, remove }, index) => {
      const chosen = Boolean(selects[index].value);
      wrapper.hidden = index >= count;
      earlier.disabled = !chosen || index === 0 || !selects[index - 1]?.value;
      later.disabled =
        !chosen || index + 1 >= count || !selects[index + 1]?.value;
      remove.disabled = !chosen && count <= 2;
    });
    selects.forEach((select, index) =>
      Array.from(select.options).forEach((option) => {
        option.disabled =
          !!option.value &&
          index < count &&
          active.includes(option.value) &&
          select.value !== option.value;
      }),
    );
    const theme = themeSelect.selectedOptions[0];
    const subject = question.value ? question.selectedOptions[0] : null;
    let reading: QuestionReading | null = null;
    const questionPath = subject
      ? '/questions/' + subject.value + '/'
      : '/questions/';
    const subjectTheme = subject
      ? Array.from(themeSelect.options).find(
          (option) => option.value === subject.dataset.theme,
        )
      : undefined;
    themeSelect.disabled = Boolean(subject);
    themeSelect.parentElement!.hidden = Boolean(subject);
    archives.disabled = Boolean(subject);
    archives.parentElement!.hidden = Boolean(subject);
    const themeId = subject?.dataset.theme ?? theme.value;
    gallery.refresh(active, themeId);
    const includeArchives = !subject && archives.checked;
    heading.textContent = subject?.text ?? theme.text;
    document.querySelector('#comparison-note')!.textContent = subject
      ? ''
      : theme.dataset.note || '';
    container.dataset.count = String(active.length);
    resultPanels = [];
    container.replaceChildren();
    positions.replaceChildren();
    positions.hidden = true;
    jumps.replaceChildren();
    jumps.hidden = true;
    tabs.replaceChildren();
    tabs.hidden = true;
    comparison.hidden = active.length < 2;
    exportData = undefined;
    exportButton.disabled = true;
    savedView = undefined;
    saveButton.disabled = true;
    brief.hidden = true;
    brief.replaceChildren();
    const query = new URLSearchParams();
    if (theme.value !== themeSelect.options[0].value)
      query.set('theme', theme.value);
    if (active.length) query.set('c', active.join(','));
    if (count > 2 && active.length < count) query.set('count', String(count));
    if (archives.checked) query.set('archives', '1');
    const themeQuery = new URLSearchParams(query);
    if (subjectTheme) {
      themeQuery.set('theme', subjectTheme.value);
      themeQuery.delete('archives');
    }
    questionDetail.textContent = subject
      ? 'Voir toutes les réponses'
      : 'Parcourir les questions';
    questionCoverage.hidden = true;
    questionCoverage.textContent = '';
    if (subject) query.set('question', subject.value);
    const unavailable =
      fixedRevision !== null && fixedRevision !== currentRevision;
    editionWarning.hidden = !unavailable;
    if (unavailable) {
      editionCurrent.href = comparisonPath(query);
      comparison.hidden = true;
      for (const { link } of socialLinks) link.hidden = true;
      feedback.textContent = 'Édition de la sélection indisponible.';
      return;
    }
    if (fixedRevision) query.set('revision', fixedRevision);
    questionDetail.href = subject
      ? comparisonPath(query, questionPath)
      : questionPath;
    editionMode.textContent = fixedRevision
      ? 'Sélection liée à cette édition'
      : 'Sélection sur l’édition courante';
    const address = comparisonPath(query);
    shareUrl.hash = new URL(address, shareUrl).hash;
    shareFallback.hidden = true;
    const targets = shareUrl.hash
      ? shareLinks(heading.textContent, shareUrl, true)
      : [];
    for (const { link, original } of socialLinks) {
      const target = targets.find(
        ({ id }) => id === link.dataset.sharePlatform,
      );
      link.hidden = Boolean(shareUrl.hash && !target);
      link.href = target?.href ?? original;
    }
    if (save === 'replace') history.replaceState(null, '', address);
    if (
      save === 'push' &&
      address !== location.pathname + location.search + location.hash
    )
      history.pushState(null, '', address);
    if (subject) {
      feedback.textContent = 'Chargement des réponses à cette question…';
      document.querySelector('#comparison-metrics')!.replaceChildren();
      try {
        reading = await subjectReading(subject);
      } catch {
        if (ticket === generation)
          feedback.textContent =
            'Les données de comparaison sont indisponibles. Le lien « Voir toutes les réponses » ouvre la question et ses sources.';
        return;
      }
      if (ticket !== generation) return;
      document.querySelector('#comparison-note')!.textContent =
        reading.context ?? '';
    }
    questionCoverage.hidden = !reading;
    questionCoverage.textContent = reading
      ? reading.candidates === 0
        ? 'Aucune position reliée à cette question.'
        : `${reading.candidates} dossier${reading.candidates > 1 ? 's' : ''} avec une réponse sourcée`
      : '';
    if (active.length < 2) {
      document.querySelector('#comparison-metrics')!.replaceChildren();
      feedback.textContent = active.length
        ? 'Choisissez une deuxième candidature.'
        : '';
      if (focus)
        selects
          .slice(0, count)
          .find((select) => !select.value)
          ?.focus();
      return;
    }
    feedback.textContent = 'Chargement des propositions…';
    document.querySelector('#comparison-metrics')!.replaceChildren();
    let data;
    try {
      data = await corpus();
    } catch {
      if (ticket === generation)
        feedback.textContent =
          'Le corpus interactif n’a pas pu être chargé. Les propositions restent accessibles depuis les pages thématiques.';
      return;
    }
    if (ticket !== generation) return;
    const versionIds = new Set(reading?.versions ?? []);
    const vByMeasure = new Map<string, Corpus['versions'][number]>();
    const versionsById = new Map(
      data.versions.map((version) => [version.id, version]),
    );
    const selected = data.candidates.filter(({ id }) => active.includes(id));
    const measuresById = new Map(data.measures.map((m) => [m.id, m]));
    const showCoalition = active.some((id) =>
      coalitionProjectDossiers.includes(id),
    );
    const complements = (reading?.complements ?? []).flatMap((complement) => {
      const version = versionsById.get(complement.versionId);
      const original = version && measuresById.get(version.measureId);
      if (!version || !original) return [];
      const shared = isCoalitionProjectMeasure(version.snapshot);
      if (shared ? !showCoalition : !active.includes(original.candidate))
        return [];
      const { id, parentId, candidate, theme, revision } = original;
      return [
        {
          justification: complement.justification,
          version,
          shared,
          measure: {
            ...version.snapshot,
            id,
            parentId,
            candidate,
            theme,
            revision,
          },
        },
      ];
    });
    const relevant = subject
      ? data.versions
          .filter((version) => versionIds.has(version.id))
          .flatMap((version) => {
            const measure = measuresById.get(version.measureId);
            if (!measure || !active.includes(measure.candidate)) return [];
            vByMeasure.set(measure.id, version);
            const { id, parentId, candidate, theme, revision } = measure;
            return [
              { ...version.snapshot, id, parentId, candidate, theme, revision },
            ];
          })
      : data.measures.filter(
          (measure) =>
            active.includes(measure.candidate) &&
            matchesTheme(measure, themeId) &&
            !isCoalitionProjectMeasure(measure) &&
            (measure.scope !== 'archive' || includeArchives),
        );
    const sharedProgramme = showCoalition
      ? subject
        ? complements
            .filter(({ shared }) => shared)
            .map(({ measure }) => measure)
        : data.measures.filter(
            (measure) =>
              isCoalitionProjectMeasure(measure) &&
              matchesTheme(measure, themeId),
          )
      : [];
    if (sharedProgramme.length) {
      const section = el('section'),
        list = el('ul');
      for (const measure of sharedProgramme) {
        const item = el('li');
        const version = subject
          ? complements.find((entry) => entry.measure.id === measure.id)
              ?.version
          : undefined;
        const fragment = version ? `version-${version.number}` : 'sources';
        item.append(
          anchor(measure.title, `/mesures/${measure.id}/#${fragment}`),
        );
        list.append(item);
      }
      section.append(
        el('h3', coalitionProjectLabel),
        el('p', coalitionProjectStatus),
        list,
      );
      positions.append(section);
      positions.hidden = false;
    }
    const approaches = el('ul');
    for (const approach of reading?.positions ?? []) {
      const authors = new Set<string>();
      for (const measure of relevant) {
        const version = vByMeasure.get(measure.id);
        if (!version || !approach.versions.includes(version.id)) continue;
        const candidateName = selected.find(
          ({ id }) => id === measure.candidate,
        )!.name;
        authors.add(attributionLabel(version.snapshot, candidateName));
      }
      if (authors.size) {
        const item = el('li');
        item.append(
          el('strong', approach.label),
          el('span', [...authors].join(' · ')),
        );
        approaches.append(item);
      }
    }
    if (approaches.childElementCount) {
      positions.append(el('h3', 'Approches documentées'), approaches);
      positions.hidden = false;
    }
    if (reading?.related) {
      positions.append(anchor(reading.related.label, reading.related.href));
      positions.hidden = false;
    }
    let available = 0;
    for (const id of active) {
      const candidate = selected.find((candidate) => candidate.id === id)!,
        items = relevant.filter((measure) => measure.candidate === id);
      const extra = complements.filter(
        ({ measure, shared }) => !shared && measure.candidate === id,
      );
      const card = el('article', undefined, 'comparison-card'),
        header = el('header');
      const photo = gallery.photos.get(id);
      if (photo) header.append(photo.cloneNode(true));
      header.append(el('p', candidate.party), el('h3', candidate.name));
      if (candidate.withdrawnOn)
        header.append(
          el('p', 'Candidature retirée le ' + date(candidate.withdrawnOn)),
        );
      const state = reading?.coverage[id];
      if (state && Object.hasOwn(coverageLabels, state))
        header.append(el('p', coverageLabels[state], 'compare-coverage'));
      const alert = reading?.alerts[id];
      if (alert) header.append(el('p', alert, 'compare-coverage'));
      if (items.length)
        header.append(
          el(
            'p',
            `${items.length} fiche${items.length === 1 ? '' : 's'}`,
            'comparison-count',
          ),
        );
      const body = el('details', undefined, 'comparison-body');
      body.open = true;
      body.append(el('summary', 'Propositions et sources'));
      if (items.length) {
        available++;
        for (const measure of items)
          body.append(
            measureCard(
              measure,
              data,
              true,
              'h4',
              vByMeasure.get(measure.id),
              reading?.scopeNotes?.[vByMeasure.get(measure.id)?.id ?? ''],
            ),
          );
      } else {
        const reviews =
          reading?.reviews.filter(({ candidate }) => candidate === id) ?? [];
        const old = data.measures.some(
          (measure) =>
            measure.candidate === id &&
            matchesTheme(measure, themeId) &&
            measure.scope === 'archive',
        );
        body.append(
          el(
            'h4',
            subject
              ? candidate.withdrawnOn
                ? 'Candidature retirée'
                : extra.length
                  ? 'Compléments documentaires'
                  : 'Position non documentée'
              : old
                ? 'Archive de 2022 disponible'
                : 'Aucune fiche dans le corpus',
          ),
          el(
            'p',
            subject
              ? candidate.withdrawnOn
                ? 'Le dossier du candidat conserve ses propositions et leurs dates.'
                : reviews.length
                  ? 'Les documents examinés figurent ci-dessous.'
                  : 'Aucune proposition reliée à cette question pour ce candidat.'
              : old
                ? 'Activez les archives pour consulter ce document avec son millésime.'
                : 'Le thème reste à renseigner pour ce candidat.',
          ),
        );
        for (const review of reviews) {
          const original = data.sources.find(
            ({ id }) => id === review.sourceId,
          );
          if (original) {
            const link = anchor(original.title, original.url);
            link.rel = 'noreferrer';
            const details = el('p');
            details.append(
              document.createTextNode(
                'Examiné le ' + date(review.checked) + ' · ',
              ),
              link,
            );
            body.append(details, el('p', review.locator));
          }
        }
        if (
          subjectTheme &&
          data.measures.some(
            (measure) =>
              measure.candidate === id &&
              matchesTheme(measure, subjectTheme.value) &&
              measure.scope !== 'archive',
          )
        ) {
          const details = el('p');
          details.append(
            anchor(
              `Voir les propositions du thème « ${subjectTheme.text} »`,
              comparisonPath(themeQuery),
            ),
          );
          body.append(details);
        }
      }
      for (const { measure, version, justification } of extra) {
        body.append(
          el('p', 'Complément · ' + justification, 'compare-complement'),
          measureCard(measure, data, true, 'h4', version),
        );
      }
      const footer = el('footer');
      footer.append(anchor('Dossier du candidat ↗', `/candidats/${id}/`));
      card.append(header, body, footer);
      card.id = 'comparaison-' + id;
      const jump = anchor(candidate.name, '#' + card.id);
      jump.addEventListener('click', (event) => {
        if (!location.hash.startsWith(comparisonFragment)) return;
        event.preventDefault();
        card.tabIndex = -1;
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: 'start' });
      });
      const tab = el('button', candidate.name);
      tab.type = 'button';
      tab.id = card.id + '-onglet';
      tab.value = id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', card.id);
      tabs.append(tab);
      jumps.append(jump);
      container.append(card);
      resultPanels.push({ id, card, jump, tab });
    }
    const metrics = document.querySelector<HTMLElement>('#comparison-metrics')!;
    renderMetricPlots(
      metrics,
      comparableMetricGroups(relevant, data.candidates),
    );
    if (subject)
      metrics.append(anchor('Voir toutes les réponses', questionDetail.href));
    const indicators = active.flatMap((id) =>
      (reading?.indicators ?? []).filter(
        ({ filters, references, sourceCommit }) =>
          filters.candidate === id &&
          versionIds.has(references.version) &&
          sourceCommit === currentRevision,
      ),
    );
    if (indicators.length) {
      const conditions = el('div', undefined, 'documentary-conditions');
      for (const indicator of indicators) {
        const column = documentaryConditionPanel(
          indicator.references.author,
          indicator.repers.filter(({ id }) => id === 'age' || id === 'duree'),
          anchor,
        );
        const others = el('details', undefined, 'documentary-proof');
        others.append(el('summary', 'Accès, pension et calendrier'));
        appendConditions(
          others,
          indicator.repers.filter(({ id }) => id !== 'age' && id !== 'duree'),
          anchor,
        );
        column.append(
          el('p', indicator.summary, 'documentary-state'),
          ...(indicator.caveat
            ? [el('p', indicator.caveat, 'documentary-note')]
            : []),
          el(
            'p',
            'Revue du ' +
              date(indicator.dates.reviewedOn) +
              ' · ' +
              indicator.references.version,
            'documentary-state',
          ),
          ...(indicator.review?.message
            ? [el('p', indicator.review.message, 'documentary-note')]
            : []),
          others,
          anchor('Lire les repères et les conditions', indicator.url),
          document.createTextNode(' · '),
          anchor('Studio', indicator.studio),
        );
        conditions.append(column);
      }
      brief.append(el('h3', 'Âge de départ et cotisation'), conditions);
      if (indicators.length < active.length)
        brief.append(
          el(
            'p',
            'La grille relue couvre une partie de la sélection. Les autres positions restent accessibles ci-dessous.',
            'muted',
          ),
        );
      brief.hidden = false;
    }
    updateResultLayout();
    const sourceIds = new Set(
      [
        ...relevant,
        ...sharedProgramme,
        ...complements.map(({ measure }) => measure),
      ].flatMap((item) => item.sourceRefs.map((ref) => ref.sourceId)),
    );
    const reviews = (reading?.reviews ?? []).filter(({ candidate }) =>
      active.includes(candidate),
    );
    for (const { sourceId } of reviews) sourceIds.add(sourceId);
    exportData = JSON.stringify(
      {
        corpusUpdated: data.meta.corpusUpdated,
        sourceCommit: form.dataset.revision ?? null,
        theme: themeId,
        candidates: active,
        includeArchives,
        measures: relevant,
        ...(!subject && sharedProgramme.length ? { sharedProgramme } : {}),
        sources: data.sources.filter((source) => sourceIds.has(source.id)),
        ...(subject
          ? {
              question: subject.value,
              ...(indicators.length ? { indicators } : {}),
              versions: [...vByMeasure.values()],
              complements,
              reviews,
              coverage: active.map((id) => ({
                candidate: id,
                withdrawnOn:
                  selected.find((c) => c.id === id)?.withdrawnOn ?? null,
                state: reading?.coverage[id] ?? null,
                alert: reading?.alerts[id] ?? null,
              })),
            }
          : {}),
      },
      null,
      2,
    );
    exportButton.disabled = false;
    savedView = {
      parameters: query,
      title: [
        subject?.text ?? theme.text,
        ...active.map(
          (id) => selected.find((candidate) => candidate.id === id)!.name,
        ),
      ].join(' · '),
    };
    saveButton.disabled = false;
    if (focus) {
      heading.focus({ preventScroll: true });
      comparison.scrollIntoView({ block: 'start' });
    }
    feedback.textContent = `${available} candidature${available > 1 ? 's' : ''} renseignée${available > 1 ? 's' : ''} sur ${active.length} · ${relevant.length} fiche${relevant.length > 1 ? 's' : ''} · corpus du ${date(data.meta.corpusUpdated)}`;
  }
  document.getElementById('comparison-edit')!.addEventListener('click', () => {
    form.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'start' });
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void render(true, 'push');
  });
  form.addEventListener('change', (event) => {
    selectionNote.hidden = true;
    if (event.target === third) count = third.checked ? 3 : 2;
    void render(false, 'push');
  });
  add.addEventListener('click', () => {
    if (count >= maxComparisonCandidates) return;
    count++;
    void render(false, 'push');
    selects[count - 1].focus();
  });
  slots.forEach(({ earlier, later, remove }, index) => {
    const move = (destination: number) => {
      [selects[index].value, selects[destination].value] = [
        selects[destination].value,
        selects[index].value,
      ];
      void render(false, 'push');
      selects[destination].focus();
    };
    earlier.addEventListener('click', () => move(index - 1));
    later.addEventListener('click', () => move(index + 1));
    remove.addEventListener('click', () => {
      const values = selects.slice(0, count).map((select) => select.value);
      values.splice(index, 1);
      count = Math.max(2, count - 1);
      selects.forEach((select, slot) => {
        select.value = values[slot] ?? '';
      });
      void render(false, 'push');
      selects[Math.min(index, count - 1)].focus();
    });
  });
  window.addEventListener('popstate', restore);
  pinned.addEventListener('change', () => {
    fixedRevision = pinned.checked ? (currentRevision ?? null) : null;
    void render(false, 'push');
  });
  nativeShare.addEventListener('click', async () => {
    try {
      await navigator.share({
        title: heading.textContent ?? 'Polradar',
        url: shareUrl.href,
      });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        feedback.textContent =
          'Le partage est indisponible. Vous pouvez copier le lien.';
    }
  });
  saveButton.addEventListener('click', async () => {
    if (savedView)
      feedback.textContent = await saveView(
        'compare',
        savedView.parameters,
        savedView.title,
      );
  });
  exportButton.addEventListener('click', () => {
    if (exportData)
      download(
        exportData,
        'application/json;charset=utf-8',
        'polradar-comparaison.json',
      );
  });
  document
    .querySelector('#comparison-share')!
    .addEventListener('click', async () => {
      const url = shareUrl.href;
      try {
        await navigator.clipboard.writeText(url);
        if (url === shareUrl.href)
          feedback.textContent = 'Lien de comparaison copié.';
      } catch {
        if (url !== shareUrl.href) return;
        shareFallback.hidden = false;
        shareFallbackInput.value = url;
        shareFallbackInput.focus();
        shareFallbackInput.select();
        feedback.textContent = 'Copiez le lien de comparaison affiché.';
      }
    });
  document
    .querySelector('#comparison-print')!
    .addEventListener('click', () => window.print());
  form.inert = false;
  restore();
}
start();
