const metrics = [
  {
    id: 'depart',
    label: 'Âge de départ',
    detail: 'Âge légal et objectifs des programmes',
    ticks: [60, 62, 64, 66, 68],
    multiplier: 12,
  },
  {
    id: 'duree',
    label: 'Durée d’assurance ou de cotisation',
    detail: 'En trimestres sur le graphique',
    ticks: [160, 165, 170, 175, 180],
    multiplier: 1,
  },
  {
    id: 'taux-plein',
    label: 'Taux plein sans durée requise',
    detail: 'Âge d’annulation de la décote',
    ticks: [60, 62, 64, 66, 68],
    multiplier: 12,
  },
];

export const retirementPath = '/comparer/retraites/';
export const retirementUrl = (id) =>
  id === '1969-et-apres' ? retirementPath : `${retirementPath}${id}/`;

export function formatAge(months) {
  const rest = months % 12;
  return `${Math.floor(months / 12)} ans${rest ? ` et ${rest} mois` : ''}`;
}

export function metricPosition(value, metric) {
  const min = metric.ticks[0] * metric.multiplier;
  const max = metric.ticks.at(-1) * metric.multiplier;
  if (value < min || value > max)
    throw new Error(`Valeur hors de l’axe ${metric.id}`);
  return (value - min) / (max - min);
}

/** @typedef {{id: string, title: string, url: string, checked: string}} ProgrammeSource */

export function retirementComparison(data, cohort, dataset) {
  const law = [cohort.ageMonths, cohort.quarters, data.automaticAgeMonths];
  /** @type {Array<{
   *   name: string,
   *   values: Array<{value: number, text: string, condition: string | null, timing: string | null, source: ProgrammeSource} | null>,
   *   note: string,
   *   timing: string | null,
   *   source: ProgrammeSource,
   *   detailSource?: {label: string, url: string},
   *   versionId: string,
   *   versionObservedOn: string,
   *   versionRecordedAt: string | null,
   *   versionChecked: string,
   *   versionLink: string
   * }>} */
  const programmes = data.programmes.map((programme) => {
    const candidate = dataset.candidates.find(
      ({ id }) => id === programme.candidate,
    );
    const version = dataset.versions.find(
      ({ id }) => id === programme.versionId,
    );
    const measure = dataset.measures.find(
      ({ id }) => id === version?.measureId,
    );
    if (
      !candidate ||
      !version ||
      measure?.candidate !== candidate.id ||
      measure.theme !== 'retraites' ||
      version.snapshot.scope !== 'campagne'
    ) {
      throw new Error(`Version de programme invalide : ${programme.versionId}`);
    }
    const values = programme.metrics.map((key, index) => {
      if (key === null) return null;
      const metric = version.snapshot.metrics.find(
        (value) => value.key === key,
      );
      const unit = index === 1 ? 'annuités' : 'ans';
      if (
        !metric ||
        metric.unit !== unit ||
        !Number.isSafeInteger(metric.value) ||
        metric.value <= 0
      )
        throw new Error(
          `Métrique absente ou invalide : ${version.id} / ${key}`,
        );
      const source = dataset.sources.find(({ id }) => id === metric.sourceId);
      if (
        source?.kind !== 'campagne' ||
        !version.snapshot.sourceRefs.some(
          ({ sourceId }) => sourceId === source.id,
        )
      )
        throw new Error(`Source de campagne invalide : ${version.id} / ${key}`);
      return {
        value: metric.value * (index === 1 ? 4 : 12),
        text:
          index === 1
            ? `${metric.value} annuités`
            : formatAge(metric.value * 12),
        condition: metric.condition ?? null,
        timing: version.snapshot.timing,
        source,
      };
    });
    return {
      name: candidate.name,
      values,
      note: programme.note,
      timing: version.snapshot.timing,
      source: values.find(Boolean).source,
      detailSource: programme.detailSource,
      versionId: version.id,
      versionObservedOn: version.observedOn,
      versionRecordedAt: version.recordedAt ?? null,
      versionChecked: version.snapshot.checked,
      versionLink: `/mesures/${measure.id}/#version-${version.number}`,
    };
  });
  const panels = metrics.map((metric, index) => ({
    ...metric,
    rows: [
      {
        name: 'Droit en vigueur',
        text: index === 1 ? `${law[index]} trimestres` : formatAge(law[index]),
        position: metricPosition(law[index], metric),
        scope: 'droit',
        condition: null,
        timing: null,
      },
      ...programmes.map(({ name, values }) => ({
        name,
        text: values[index]?.text ?? 'Non précisé',
        scope: 'campagne',
        condition: values[index]?.condition ?? null,
        timing: values[index]?.timing ?? null,
        position:
          values[index] === null
            ? null
            : metricPosition(values[index].value, metric),
      })),
    ],
    marks: metric.ticks.map((value) => ({
      value,
      position: metricPosition(value * metric.multiplier, metric),
    })),
  }));
  const editionOn = programmes.reduce(
    (latest, p) =>
      [
        p.versionObservedOn,
        p.versionRecordedAt?.slice(0, 10),
        p.versionChecked,
        ...p.values.map((value) => value?.source.checked),
      ].reduce((date, value) => (value && value > date ? value : date), latest),
    data.reviewedOn,
  );
  return { programmes, panels, editionOn };
}

export function retirementContext(programme) {
  const conditions = programme.values.flatMap((fact) =>
    fact?.condition ? [`${fact.text} · ${fact.condition}`] : [],
  );
  return programme.timing ? [...conditions, programme.timing] : conditions;
}

// A date, an age with a discount and an unconditional full pension are
// different claims. Only metrics on the cited version enter a numeric row.
export function retirementTargetFields(
  snapshot,
  sourceId,
  heading = 'Engagement annoncé',
) {
  const metricKeys = [
    'age-depart',
    'age-retraite',
    'age-retraite-penibilite',
    'annuites',
    'age-taux-plein',
  ];
  const figures = (snapshot.metrics ?? []).filter(
    (metric) => metric.sourceId === sourceId && metricKeys.includes(metric.key),
  );
  if (
    figures.some(
      (metric) =>
        !Number.isFinite(metric.value) ||
        metric.value <= 0 ||
        metric.unit !== (metric.key === 'annuites' ? 'annuités' : 'ans'),
    )
  )
    throw new Error('Unité ou valeur du repère retraite invalide');
  const fields = figures.map((metric) => ({
    heading: metric.label,
    label: metric.value.toLocaleString('fr-FR') + ' ' + metric.unit,
    detail: metric.condition ?? '',
    textual: false,
  }));
  if (!fields.length)
    fields.push({
      heading,
      label: snapshot.title,
      detail: snapshot.description,
      textual: true,
    });
  else if (!figures.some((metric) => metric.condition) && snapshot.description)
    fields.push({
      heading: 'Conditions annoncées',
      label: snapshot.description,
      detail: '',
      textual: true,
    });
  const scope = [snapshot.beneficiaries, snapshot.timing]
    .filter(Boolean)
    .join(' ');
  if (scope)
    fields.push({
      heading: 'Périmètre et calendrier',
      label: scope,
      detail: '',
      textual: true,
    });
  return fields;
}

/** @type {{ scope: string, evidence: { measure: string, source: string, label?: string }[] }[]} */
const retirementTargetEvidence = [
  {
    scope: 'Déclaration publique',
    evidence: [
      {
        measure: 'arthaud-retraites-tarbes-60-ans-37-5-annuites',
        source: 'arthaud-tarbes-retraites-20261125',
      },
    ],
  },
  {
    scope: 'Réponses écrites',
    evidence: [
      {
        measure: 'bonnal-age-legal-retraite-64-ans',
        source: 'bonnal-reponses-quiz-2026-10-24',
        label: 'Âge',
      },
      {
        measure: 'bonnal-taux-plein-retraite-41-annuites',
        source: 'bonnal-reponses-quiz-2026-10-24',
        label: 'Durée',
      },
    ],
  },
  {
    scope: 'Programme de campagne',
    evidence: [
      {
        measure: 'collovati-retraites-duree-depart',
        source: 'collovati-projet-2027',
      },
    ],
  },
  {
    scope: 'Premières mesures de campagne',
    evidence: [
      {
        measure: 'kazib-retraites-age',
        source: 'kazib-premieres-mesures-2027',
      },
    ],
  },
  {
    scope: 'Projet de campagne',
    evidence: [
      {
        measure: 'lepen-retraites-age-carriere',
        source: 'lepen-retraites-document-24-novembre',
      },
      {
        measure: 'lepen-fixer-un-plancher-de-160-trimestres',
        source: 'lepen-retraites-document-24-novembre',
        label: 'Plancher',
      },
      {
        measure: 'lepen-preserver-carrieres-longues-plus-favorables',
        source: 'lepen-retraites-document-24-novembre',
        label: 'Carrières longues',
      },
    ],
  },
  {
    scope: 'Entretien de campagne',
    evidence: [
      {
        measure: 'lisnard-age-legal-65-ans-43-ans-et-demi-cotisation',
        source: 'lisnard-grand-oral-2026-retraite-age-cotisation',
      },
    ],
  },
  {
    scope: 'Programme de campagne',
    evidence: [{ measure: 'melenchon-retraites-1', source: 'lfi-social' }],
  },
  {
    scope: 'Programme de campagne',
    evidence: [{ measure: 'philippe-retraites-1', source: 'philippe-pension' }],
  },
  {
    scope: 'Programme de campagne',
    evidence: [
      {
        measure: 'retailleau-retraites-1',
        source: 'retailleau-programme-mesure-108',
      },
    ],
  },
  {
    scope: 'Entretien de campagne',
    evidence: [
      {
        measure: 'zemmour-retraites-age-65-2032',
        source: 'zemmour-franceinfo-grand-enjeu-20261129-age-retraite',
      },
    ],
  },
];

/** @param {{ candidates: Array<{id: string, name: string}>, measures: Array<{id: string, candidate: string, revision: number}>, versions: Array<{id: string, measureId: string, number: number, snapshot: any}>, sources: Array<{id: string, title: string, url: string}> }} dataset */
export function retirementTargetRows(dataset) {
  const measures = new Map(
    dataset.measures.map((measure) => [measure.id, measure]),
  );
  const versions = new Map(
    dataset.versions.map((version) => [version.id, version]),
  );
  const candidates = new Map(
    dataset.candidates.map((candidate) => [candidate.id, candidate]),
  );
  const sources = new Map(dataset.sources.map((source) => [source.id, source]));
  return retirementTargetEvidence.map(({ scope, evidence }) => {
    const links = evidence.map(({ measure: id, source: sourceId, label }) => {
      const measure = measures.get(id);
      const version = versions.get(`${id}-v${measure?.revision}`);
      const ref = version?.snapshot.sourceRefs.find(
        (r) => r.sourceId === sourceId,
      );
      const source = sources.get(sourceId);
      const candidate = candidates.get(measure?.candidate ?? '');
      if (!version || !ref || !source || !candidate)
        throw new Error('Repère retraite sans preuve versionnée : ' + id);
      const sourceUrl = ref.fragment
        ? source.url.split('#')[0] + '#' + ref.fragment
        : source.url;
      return {
        version,
        sourceId,
        label,
        candidate,
        name: candidate.name,
        versionUrl: `/mesures/${id}/#version-${version.number}`,
        sourceUrl,
        sourceDocument: source.title,
        sourcePassage: ref.locator,
      };
    });
    const fields = links.flatMap(({ version, sourceId, label }) =>
      retirementTargetFields(version.snapshot, sourceId, label),
    );
    return { scope, name: links[0].name, fields, links };
  });
}
