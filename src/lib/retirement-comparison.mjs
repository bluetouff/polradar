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
