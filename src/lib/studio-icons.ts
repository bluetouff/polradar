import { iconPaths } from './icons.mjs';

const studioIcons = {
  economie: 'sondages',
  sondages: 'people',
  radar: 'veille',
  retraites: 'retraites',
  fiscalite: 'fiscalite',
  scrutins: null,
  budgets: null,
  evolution: null,
  arcom: null,
  marches: null,
  logement: 'logement',
  soins: 'sante',
  elections: 'map-pin',
} satisfies Record<string, keyof typeof iconPaths | null>;

export type StudioIconFamily = keyof typeof studioIcons;

export function studioPictogram(
  family: StudioIconFamily,
  x: number,
  y: number,
  size: number,
) {
  const icon = studioIcons[family];
  if (!icon) return '';
  return `<g data-studio-pictogram="${family}" aria-hidden="true" transform="translate(${x} ${y}) scale(${size / 44})">
<circle cx="22" cy="22" r="20" fill="#e5f1f0" stroke="#a5c4c6"/>
<path d="M37 9a20 20 0 0 1 4.6 9" fill="none" stroke="#2b606b" stroke-opacity=".72" stroke-linecap="round"/>
<path d="${iconPaths[icon]}" transform="translate(9 9) scale(1.0833)" fill="none" stroke="#2b606b" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>
</g>`;
}
