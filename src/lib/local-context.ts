import { aplNumber, type TerritoryLanguage } from './dossiers-territoriaux';
import {
  communeCode,
  integerLabel,
  percentLabel,
  vacancyLabel,
  readCommune,
} from './communes.mjs';
type Record2022 = ReturnType<typeof readCommune>;
export interface Department {
  code: string;
  name: string;
  value: number | null;
}
export function territoryDepartment(code: string, areas: Department[]) {
  if (!communeCode.test(code)) return undefined;
  const key = /^9[78]/.test(code) ? code.slice(0, 3) : code.slice(0, 2);
  return areas.find((d) => d.code === key);
}
export function localContext(
  health: number | null,
  department: Department | undefined,
  votes: Record2022 | null,
  language: TerritoryLanguage = 'fr',
) {
  const sameArea = votes?.[3] ?? null;
  const second = sameArea ? votes?.[2] : null;
  const t = (fr: string, en: string) => (language === 'en' ? en : fr);
  const unavailable = t('Non disponible', 'Unavailable');
  const number = (value: number) => aplNumber(value, 2, language);
  return [
    {
      key: 'access',
      label: t(
        'Généralistes · commune, 2024',
        'GP access · municipality, 2024',
      ),
      value: health === null ? unavailable : number(health),
      unit: t(
        'consultations accessibles par an et par habitant standardisé',
        'accessible consultations per standardised resident per year',
      ),
    },
    {
      key: 'department',
      label: department
        ? t('Généralistes · ', 'GP access · ') + department.name + ', 2024'
        : t('Généralistes · département, 2024', 'GP access · department, 2024'),
      value: department?.value == null ? unavailable : number(department.value),
      unit: t(
        'même unité, moyenne pondérée du département',
        'same unit, weighted departmental average',
      ),
    },
    {
      key: 'population',
      label: t('Population · recensement 2023', 'Population · 2023 census'),
      value: sameArea ? integerLabel(sameArea[0], language) : unavailable,
      unit: t('habitants', 'residents'),
    },
    {
      key: 'vacancy',
      label: t(
        'Logements vacants · recensement 2023',
        'Vacant dwellings · 2023 census',
      ),
      value: sameArea
        ? vacancyLabel(sameArea[2], sameArea[1], language)
        : unavailable,
      unit: t('part du parc de logements', 'share of all dwellings'),
    },
    {
      key: 'participation',
      label: t(
        'Présidentielle · 24 avril 2022',
        'Presidential election · 24 April 2022',
      ),
      value: second
        ? percentLabel(second[1], second[0], language)
        : unavailable,
      unit: t(
        'part des inscrits ayant voté au second tour',
        'share of registered voters who voted in the run-off',
      ),
    },
  ];
}
