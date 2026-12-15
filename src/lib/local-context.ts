import { aplNumber, type TerritoryLanguage } from './dossiers-territoriaux';
import {
  communeCode,
  integerLabel,
  percentLabel,
  percentWidth,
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
  const end = Math.ceil(Math.max(5, health ?? 0, department?.value ?? 0));
  return [
    {
      key: 'population',
      label: t('Population', 'Population'),
      value: sameArea ? integerLabel(sameArea[0], language) : unavailable,
      unit: t('habitants en 2023', 'residents in 2023'),
      ratio: null,
    },
    {
      key: 'vacancy',
      label: t('Logements vacants', 'Vacant dwellings'),
      value: sameArea
        ? vacancyLabel(sameArea[2], sameArea[1], language)
        : unavailable,
      unit: t('du parc en 2023', 'of all dwellings in 2023'),
      ratio:
        sameArea && sameArea[1] > 0
          ? percentWidth(sameArea[2], sameArea[1])
          : null,
    },
    {
      key: 'participation',
      label: t('Participation à la présidentielle', 'Presidential turnout'),
      value: second
        ? percentLabel(second[1], second[0], language)
        : unavailable,
      unit: t(
        'des inscrits au 2ᵉ tour · 24 avril 2022',
        'of registered voters · run-off, 24 April 2022',
      ),
      ratio:
        second && second[0] > 0 ? percentWidth(second[1], second[0]) : null,
    },
    {
      key: 'access',
      label: t('Commune', 'Municipality'),
      value: health === null ? unavailable : number(health),
      ratio: health === null ? null : percentWidth(health, end),
    },
    {
      key: 'department',
      label:
        t('Département', 'Department') +
        (department ? ' · ' + department.name : ''),
      value: department?.value == null ? unavailable : number(department.value),
      ratio:
        department?.value == null ? null : percentWidth(department.value, end),
    },
  ];
}
