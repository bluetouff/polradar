// The liveblog’s entry IDs are published by LCI. The keys are its Paris times.
const restosLiveblogPosts = new Map([
  ['20:30', 'post-7b934ef6-3c89-4d09-954e-29a6a8539e1e'],
  ['20:34', 'post-e7801254-df65-4a7c-8445-654fbc24eb95'],
  ['20:37', 'post-d799ba67-b22a-4772-b34f-21c21483d06d'],
  ['21:03', 'post-1c6eb833-8eaf-415c-b8f9-93884549a11c'],
  ['21:12', 'post-57ec0a8c-1f62-4456-aeb7-1254f0e2b637'],
  ['21:16', 'post-ac022463-7332-4806-84ce-e080bb671cc5'],
  ['21:28', 'post-db1ff157-bd76-4efc-ae6a-1d906293ed50'],
  ['21:41', 'post-2268ec43-0e44-48ea-b51f-4a77983e178f'],
  ['21:57', 'post-cf6ba51c-1ae5-44ec-ab63-115649f740eb'],
  ['22:33', 'post-fc6a0739-87ec-4ae2-a819-a2ae5eedf6a8'],
  ['22:43', 'post-009ac5c5-9609-42ee-b9f7-dcdf995a2cc3'],
]);

export function debateSourceLink(
  source: { id: string; url: string },
  { locator, fragment }: { locator: string; fragment?: string },
) {
  const url = new URL(source.url);
  if (
    source.id === 'lci-restos-debat-16-novembre' &&
    url.origin === 'https://www.tf1info.fr' &&
    url.pathname.endsWith('-2471255.html')
  ) {
    const time =
      /^Direct du 16 novembre, (\d{2}) h (\d{2}) \(heure de Paris\),/.exec(
        locator,
      );
    if (time && !fragment) {
      const post = restosLiveblogPosts.get(time[1] + ':' + time[2]);
      if (post) url.hash = post;
    }
    if (
      locator === 'Débat du 16 novembre · 21 h 20' &&
      fragment ===
        ':~:text=il%20faut%20avant%20tout%20relancer%20la%20construction%20de%20logements%20sociaux'
    ) {
      url.hash = fragment;
      return {
        url: url.href,
        passage:
          'Débat du 16 novembre, 21 h 16 · Construction de logements sociaux',
      };
    }
    if (
      locator === 'Débat du 16 novembre · 21 h 49' &&
      fragment === ':~:text=un%20financement%20pluriannuel%20sur%20cinq%20ans'
    ) {
      url.hash = restosLiveblogPosts.get('21:57')!;
      return { url: url.href, passage: 'Débat du 16 novembre · 21 h 57' };
    }
  }
  if (fragment) url.hash = fragment;
  if (
    url.origin === 'https://www.youtube.com' &&
    !url.hash &&
    ((url.pathname === '/watch' &&
      /^[\w-]{11}$/.test(url.searchParams.get('v') ?? '')) ||
      /^\/live\/[\w-]{11}$/.test(url.pathname))
  ) {
    const timestamp =
      /^(?:De )?(?:(\d{1,2})\s*h\s*)?(\d{1,2})\s*min\s*(\d{1,2})\s*s\b/.exec(
        locator,
      ) ?? /^(?:De )?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?!\d)/.exec(locator);
    if (timestamp && Number(timestamp[3]) < 60) {
      const start =
        Number(timestamp[1] ?? 0) * 3600 +
        Number(timestamp[2]) * 60 +
        Number(timestamp[3]);
      const current = url.searchParams.get('t');
      const cue =
        current && /^\d+s?$/.test(current) ? parseInt(current, 10) : undefined;
      // An existing cue may introduce the answer. Preserve a brief lead-in.
      if (
        (current === null && !url.searchParams.has('start')) ||
        (cue !== undefined && (cue > start + 2 || start - cue > 10))
      )
        url.searchParams.set('t', start + 's');
    }
  }
  return { url: url.href, passage: locator };
}
