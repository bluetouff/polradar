import type { APIRoute, GetStaticPaths } from 'astro';
import { economySources } from '../../../lib/municipal-economy';
import { economyAreas } from '../../../lib/municipal-economy-data';

export const getStaticPaths = (() =>
  Object.keys(economyAreas).map((area) => ({
    params: { area },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute = ({ params }) =>
  Response.json({
    department: params.area,
    geography: 2026,
    sources: economySources,
    definitions: {
      median:
        'Filosofi 2023 · niveau de vie médian en euros par an et par unité de consommation',
      poverty: 'Filosofi 2023 · taux de pauvreté à 60 % en %, borné à 3 et 97',
      unemployment: 'Recensement 2023 · chômage des actifs de 15 à 64 ans en %',
      sales: 'DVF · ventes de logements de juillet 2021 à juin 2026',
      price: 'DVF · médiane en euros par m² à partir de cinq ventes',
      revenue: 'DGFiP 2025 · produits de fonctionnement en euros par habitant',
      expenses: 'DGFiP 2025 · charges de fonctionnement en euros par habitant',
      debt: 'DGFiP 2025 · dette au 31 décembre en euros par habitant',
      C: 'Secret statistique ou fiscal',
      boundary: 'Périmètre ou code modifié',
      reference:
        'Valeurs du département. Un champ absent indique une donnée indisponible.',
    },
    ...economyAreas[params.area!],
  });
