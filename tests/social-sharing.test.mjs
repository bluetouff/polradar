import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import {
  validateBriefIllustrationPng,
  validateIllustrationThumbnail,
} from '../scripts/validate-brief-illustrations.mjs';
import {
  briefIllustrationHeight,
  briefIllustrationWidth,
  briefInk,
} from '../src/lib/brief-illustrations.mjs';
import { shareLinks } from '../src/lib/sharing.mjs';
import {
  sectionCards,
  socialImages as atlasImages,
  socialImageFor,
} from '../src/lib/social-images.mjs';
import { socialImageHtml } from '../src/lib/social-image-view.mjs';
import {
  articleIllustration,
  artworkPath,
} from '../src/lib/article-illustrations.mjs';
const socialImages = [...sectionCards, ...atlasImages];
const graphemes = (s) =>
  [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(s)].length;
test('les cinq partages n’ajoutent aucun paramètre de suivi et ignorent recherche et fragment', () => {
  const page = 'https://polradar.fr/mesures/retailleau-retraites-1/';
  const links = shareLinks(
    'Retraites & fiscalité <2027>',
    page + '?utm_source=secret#dossier=prive',
  );
  assert.deepEqual(
    links.map((l) => l.id),
    ['x', 'bluesky', 'linkedin', 'facebook', 'mail'],
  );
  const allowed = {
    x: ['text', 'url'],
    bluesky: ['text'],
    linkedin: ['url'],
    facebook: ['u'],
    mail: ['subject', 'body'],
  };
  for (const l of links) {
    const u = new URL(l.href);
    assert.deepEqual([...u.searchParams.keys()], allowed[l.id]);
    const content = [...u.searchParams.values()].join(' ');
    assert.ok(content.includes(page));
    assert.ok(!content.includes('secret') && !content.includes('prive'));
  }
});
test('les titres sont encodés et ne peuvent injecter d’en-tête mail', () => {
  const links = shareLinks(
    'Économie & salaires\r\nBcc: ex@example.org',
    'https://polradar.fr/',
  );
  const mail = new URL(links.at(-1).href);
  assert.equal(mail.searchParams.get('bcc'), null);
  assert.ok(!/[\r\n]/.test(mail.searchParams.get('subject')));
  assert.equal(
    new URL(links[0].href).searchParams.get('text'),
    'Économie & salaires Bcc: ex@example.org',
  );
});
test('seul le comparateur peut choisir de transmettre son fragment de comparaison', () => {
  const fragment =
    '#comparaison?c=melenchon%2Cphilippe&question=retraites-conditions-depart';
  const base = 'https://polradar.fr/comparer/';
  const links = shareLinks(
    'Retraites',
    base + '?utm_source=sans-effet' + fragment,
    true,
  );
  for (const link of links) {
    const intent = new URL(link.href);
    assert.ok(
      [...intent.searchParams.values()].some((value) =>
        value.endsWith(base + fragment),
      ),
    );
    assert.ok(!intent.href.includes('sans-effet'));
  }
  const unrelated = shareLinks(
    'Retraites',
    'https://polradar.fr/questions/' + fragment,
    true,
  );
  assert.ok(unrelated.every(({ href }) => !href.includes('melenchon')));
  const anchor = shareLinks('Retraites', base + '#comparaison-melenchon', true);
  assert.ok(anchor.every(({ href }) => !href.includes('melenchon')));
});
test('le texte Bluesky tient en 300 graphèmes et les adresses non canoniques sont refusées', () => {
  const long = '👨‍👩‍👧‍👦 e\u0301'.repeat(150);
  const text = new URL(
    shareLinks(long, 'https://polradar.fr/mesures/une-proposition/')[1].href,
  ).searchParams.get('text');
  assert.ok(graphemes(text) <= 300);
  assert.ok(text.includes('…\nhttps://polradar.fr/'));
  for (const u of [
    'https://example.org/',
    'http://polradar.fr/',
    'https://polradar.fr@evil.org/',
    'https://user:password@polradar.fr/',
    'https://polradar.fr/' + 'a'.repeat(300),
  ])
    assert.throws(() => shareLinks('Titre', u));
});
test('l’accueil et toutes les rubriques ont un PNG distinct et les sous-pages héritent de la bonne rubrique', () => {
  const pages = readdirSync(new URL('../src/pages/', import.meta.url), {
    withFileTypes: true,
  });
  const paths = pages
    .filter(
      (p) => p.isFile() && p.name.endsWith('.astro') && p.name !== '404.astro',
    )
    .map((p) =>
      p.name === 'index.astro' ? '/' : `/${p.name.replace('.astro', '')}/`,
    );
  paths.push(
    '/candidats/',
    '/presse/',
    '/studio/',
    '/documents/',
    '/breves/',
    '/communes/',
    '/comparer/retraites/',
    '/dossiers/',
    '/engagements/',
    '/mesures/',
    '/mcp/',
    '/mcp/documentation/',
    '/api/',
    '/mcp/statistiques/',
    '/numerique/',
    '/numerique/liberte-expression/',
    '/questions/',
    '/numerique/comparer/',
    '/numerique/ce-qui-changerait/',
    '/economie/',
    '/economie/declarations/',
    '/economie/simulateurs/',
    '/economie/simulateurs/electricite/',
    '/economie/simulateurs/smic/',
    '/economie/simulateurs/temps-de-travail/',
    '/economie/simulateurs/carburants/',
    '/economie/simulateurs/loyers/',
    '/economie/simulateurs/successions/',
    '/economie/simulateurs/allocations-familiales/',
    '/economie/simulateurs/impot-sur-le-revenu/',
    '/economie/simulateurs/consultation-medicale/',
    '/economie/simulateurs/abonnement-transports/',
    '/economie/simulateurs/creche/',
    '/economie/simulateurs/premier-achat-immobilier/',
    '/territoires/',
    '/economie/finances-publiques/',
    '/economie/simulateur-budgetaire/',
    '/themes/',
  );
  const data = (file) =>
    JSON.parse(
      readFileSync(new URL('../src/data/' + file, import.meta.url), 'utf8'),
    );
  paths.push(
    ...data('candidates.json').map(({ id }) => `/candidats/${id}/`),
    ...data('economy-series.json').map(({ id }) => `/economie/${id}/`),
  );
  paths.push(...Object.keys(data('section-cards.json')));
  assert.equal(socialImages.length, new Set(paths).size);
  const agenda = JSON.parse(
    readFileSync(
      new URL('../src/data/campaign-agenda.json', import.meta.url),
      'utf8',
    ),
  );
  const communes = new Set(
    agenda.events.map((event) => event.city).filter(Boolean),
  );
  assert.ok(
    socialImageFor('/agenda/').description.includes(
      `${communes.size} communes`,
    ),
  );
  assert.equal(socialImageFor('/agenda/').graphic.points.length, communes.size);
  assert.equal(
    new Set(socialImages.map((c) => c.url)).size,
    socialImages.length,
  );
  for (const path of paths) assert.equal(socialImageFor(path).path, path);
  for (const card of socialImages) {
    assert.equal(card.url, '/og/' + card.id + '.png?v=noir-1');
    assert.equal(socialImageFor(card.path + 'detail/').id, card.id);
  }
  assert.equal(socialImageFor('/mesures/une-fiche/').id, 'mesures');
});
test('Atlas conserve les références éditoriales et emploie les portraits réutilisables', () => {
  for (const [path, url] of [
    ['/breves/edition/2026-12-05/', '/og/breves.png'],
    [
      '/dossiers/budget-etat-loi-speciale/',
      '/partage/dossiers/budget-etat-loi-speciale.png',
    ],
    [
      '/dossiers/retraites-ages-et-conditions/',
      '/partage/dossiers/retraites-ages-et-conditions.png',
    ],
    [
      '/breves/lisnard-industrie-france-industrie-decembre-2026/',
      '/partage/breves/lisnard-industrie-france-industrie-decembre-2026.png',
    ],
  ]) {
    assert.equal(socialImageFor(path).url, url + '?v=noir-1');
  }
  const candidate = socialImageHtml(socialImageFor('/candidats/philippe/'));
  assert.ok(candidate.includes('Édouard Philippe'));
  assert.ok(candidate.includes('/assets/portraits/philippe.jpg'));
  assert.ok(candidate.includes('Jacques Paquier'));
  const collovati = socialImageHtml(socialImageFor('/candidats/collovati/'));
  assert.ok(collovati.includes('/assets/portraits/collovati.jpg'));
  assert.ok(collovati.includes('atlas-portrait-veil'));
  const inflation = socialImageHtml(socialImageFor('/economie/inflation/'));
  assert.ok(inflation.includes('atlas-series-plot'));
  assert.ok(inflation.includes('Eurostat'));
});
test('les OG utilisent les portraits réutilisables et indiquent les conditions de partage', () => {
  const shareAlike = socialImageHtml(
    socialImageFor('/candidats/dupont-aignan/'),
  );
  assert.ok(shareAlike.includes('/assets/portraits/dupont-aignan.jpg'));
  assert.ok(shareAlike.includes('Carte CC BY-SA 4.0'));
  assert.ok(shareAlike.includes('creativecommons.org/licenses/by-sa/4.0'));
  assert.ok(shareAlike.includes('polradar.fr/credits-photos/#dupont-aignan'));

  for (const id of ['mathieu', 'glucksmann']) {
    const original = socialImageHtml(socialImageFor(`/candidats/${id}/`));
    assert.ok(original.includes('atlas-portrait-original'));
    assert.ok(original.includes(`/assets/portraits/${id}.jpg`));
    assert.ok(!original.includes('atlas-portrait-veil'));
  }
  for (const id of ['bonnal', 'mikolajczak', 'villepin']) {
    const card = socialImageFor(`/candidats/${id}/`);
    assert.ok(card.graphic.photo);
    assert.ok(socialImageHtml(card).includes(`/assets/portraits/${id}.jpg`));
  }
  const portraits = JSON.parse(
    readFileSync(
      new URL('../src/data/portraits.json', import.meta.url),
      'utf8',
    ),
  );
  for (const { candidate, file } of portraits) {
    const card = socialImageFor(`/candidats/${candidate}/`);
    assert.equal(card.graphic.photo?.file, file, candidate);
  }
  const tonin = socialImageHtml(socialImageFor('/candidats/tonin/'));
  assert.ok(tonin.includes('/assets/portraits/tonin.jpg'));
});
test('Atlas garde les noms composés des candidats en entier', () => {
  const candidate = socialImageHtml(
    socialImageFor('/candidats/dupont-aignan/'),
  );
  assert.ok(candidate.includes('<h1 class="long">Nicolas Dupont‑Aignan</h1>'));
});
test('les visuels échappent leurs libellés et n’intègrent aucun script, événement ou ressource distante', () => {
  const hostile = '<img src="https://evil.test/pixel" onerror="alert(1)">';
  const card = structuredClone(socialImageFor('/sources/'));
  card.title = hostile;
  card.graphic.rows[0].label = hostile;
  const html = socialImageHtml(card);
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('<img'));
  for (const c of atlasImages) {
    const html = socialImageHtml(c);
    assert.ok(
      !/<script\b|\son[a-z]+=|\sstyle=|(?:src|href)="https?:/i.test(html),
    );
  }
});

test('les décryptages ont un dessin lisible et une carte par langue, sans chemin libre', async () => {
  const ids = Object.keys(
    JSON.parse(readFileSync('src/data/article-illustrations.json', 'utf8')),
  );
  assert.ok(ids.includes('villepin-abattement-pensions-retraites'));
  for (const id of ids) {
    assert.equal(
      socialImageFor('/en/explainers/' + id + '/', null).url,
      socialImageFor('/en/explainers/').url,
    );
    const src = articleIllustration(id);
    await assert.doesNotReject(
      validateIllustrationThumbnail(sharp('public' + src)),
      src,
    );
    for (const [route, folder] of [
      ['dossiers', 'dossiers'],
      ['en/explainers', 'explainers'],
    ]) {
      const card = socialImageFor('/' + route + '/' + id + '/', 'Titre');
      assert.equal(card.url, '/partage/' + folder + '/' + id + '.png?v=noir-1');
      assert.equal(card.alt, 'Polradar · Titre');
    }
  }
  for (const id of [
    'constructor',
    '../foo',
    '%2e%2e',
    '__proto__',
    'breves/a/b',
  ]) {
    assert.equal(articleIllustration(id), undefined);
    assert.throws(() => artworkPath(id));
    assert.ok(
      !socialImageFor('/dossiers/' + id + '/').url.startsWith('/partage/'),
    );
  }
});

test('les brèves refusent un trait qui disparaît à taille de vignette', async () => {
  const width = briefIllustrationWidth;
  const height = briefIllustrationHeight;
  const rgba = Buffer.alloc(width * height * 4);
  async function swatch(opacity) {
    for (let y = 160; y < 300; y++) {
      for (let x = 340; x < 500; x++) {
        rgba.set(
          [briefInk.r, briefInk.g, briefInk.b, opacity],
          (y * width + x) * 4,
        );
      }
    }
    return sharp(rgba, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer();
  }
  await assert.rejects(
    validateBriefIllustrationPng(await swatch(96)),
    /Dessin trop pâle/,
  );
  await validateBriefIllustrationPng(await swatch(255));
});

test('les graphiques du numérique ne comptent que les candidatures actives', () => {
  const data = (file) =>
    JSON.parse(
      readFileSync(
        new URL('../src/data/' + file + '.json', import.meta.url),
        'utf8',
      ),
    );
  const active = new Set(
    data('candidates')
      .filter((c) => !c.withdrawnOn)
      .map((c) => c.id),
  );
  const records = new Set(
    data('measures')
      .filter((m) => active.has(m.candidate) && m.scope !== 'archive')
      .map((m) => m.id),
  );
  const topics = data('digital-topics');
  for (const [path, rows] of [
    ['/numerique/', topics],
    [
      '/numerique/liberte-expression/',
      topics.find((t) => t.id === 'liberte-expression').groups,
    ],
  ]) {
    assert.deepEqual(
      socialImageFor(path).graphic.rows,
      rows.map((row) => ({
        label: row.label,
        value: (
          row.measures ?? row.groups.flatMap((group) => group.measures)
        ).filter((id) => records.has(id)).length,
      })),
    );
  }
});
