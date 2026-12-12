import { sruRateLabel, sruRateValue, type Sru } from './dossiers-territoriaux';

export function sruReading(row: Sru, language: 'en' | 'fr' = 'fr') {
  const t = (fr: string, en: string) => (language === 'en' ? en : fr);
  const value = sruRateValue(row.rate);
  const comparable =
    value !== null || (row.rate === '>25%' && row.target <= 25);
  const inScope = row.inScope === true;
  const below = inScope && value !== null && value < row.target;
  let status = t('Comparaison indisponible', 'Comparison unavailable');
  if (row.inScope === false)
    status = t(
      'Hors du périmètre SRU au 1ᵉʳ janvier 2026',
      'Outside the scope of the SRU scheme on 1 January 2026',
    );
  if (inScope && comparable) {
    if (value === row.target)
      status = t('Au seuil indiqué', 'At the listed threshold');
    else if (below)
      status = row.exempt
        ? t('Sous le seuil indiqué', 'Below the listed threshold')
        : t('Sous l’objectif', 'Below target');
    else
      status = row.exempt
        ? t('Au-dessus du seuil indiqué', 'Above the listed threshold')
        : t('Au-dessus de l’objectif', 'Above target');
  }

  // Garder le même axe jusqu’à 50 %, puis l’étendre pour les taux atypiques.
  const end = Math.max(
    50,
    Math.ceil(Math.max(value ?? 0, row.target) / 25) * 25,
  );
  const scale =
    inScope && value !== null
      ? {
          end: end + t(' %', '%'),
          width: (value / end) * 100,
          marker: (row.target / end) * 100,
        }
      : null;
  return {
    rate: sruRateLabel(row.rate, language),
    exact: value !== null,
    status,
    below,
    scale,
    target: row.target + t(' %', '%'),
    targetLabel:
      inScope && !row.exempt
        ? t('Objectif indiqué', 'Listed target')
        : t('Seuil indiqué dans le fichier', 'Threshold in the data file'),
    exempt: row.exempt === true,
  };
}
