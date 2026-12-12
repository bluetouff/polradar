const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const aliases = new Map([
  ['lepen', 'le pen'],
  ['sonde-bruno-le-maire', 'le maire'],
  ['dupont-aignan', 'dupont aignan'],
]);
export function parseQuestion(text, people, institutes) {
  if (!text.trim() || text.length > 220) return null;
  const query = fold(text);
  const tokens = query.split(' ');
  const names = people
    .flatMap((p) => {
      const full = fold(p.name);
      if (p.id === 'sonde-le-pen-ou-bardella') return [];
      return [full, aliases.get(p.id) ?? full.split(' ').at(-1)].map(
        (name) => ({ id: p.id, words: name.split(' ') }),
      );
    })
    .sort((a, b) => b.words.length - a.words.length);
  const avec = [],
    sans = [];
  let target = avec;
  for (let i = 0; i < tokens.length; i++) {
    if (
      [
        'sans',
        'hors',
        'absence',
        'retrait',
        'without',
        'excluding',
        'exclude',
        'except',
        'minus',
      ].includes(tokens[i])
    )
      target = sans;
    if (
      [
        'avec',
        'presence',
        'face',
        'contre',
        'with',
        'including',
        'include',
        'against',
        'versus',
        'vs',
      ].includes(tokens[i])
    )
      target = avec;
    const hit = names.find((n) => n.words.every((w, j) => tokens[i + j] === w));
    if (hit) {
      if (!target.includes(hit.id)) target.push(hit.id);
      i += hit.words.length - 1;
    }
  }
  if (avec.some((id) => sans.includes(id)) || avec.length + sans.length > 12)
    return null;
  const institute = institutes.find((n) =>
    (' ' + query + ' ').includes(' ' + fold(n) + ' '),
  );
  const params = {};
  if (institute) params.institut = institute;
  const date = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (date) params.date = date;
  if (
    /\b(sensibilite|sensibles?|variations?|changement|effet|sensitive|sensitivity|varies|vary|changes?|impact)\b/.test(
      query,
    )
  ) {
    if (avec.length > 1 || sans.length > 1) return null;
    return {
      ...params,
      vue: 'sensibilite',
      ...(avec.length ? { candidat: avec[0] } : {}),
      ...(sans.length ? { retrait: sans[0], type: 'retrait' } : {}),
    };
  }
  const duel =
    /\b(duels?|face a|contre|vs|versus|against|head to head|matchups?)\b/.test(
      query,
    );
  const qualification =
    /\b(qualifi\w*|classement|rang|deux premiers|arrive\w*|accede\w*|passe\w*|deuxieme place|tete|rank(?:s|ing|ings|ed)?|top (?:two|2)|second place|(?:makes?|reach(?:es)?|progress to|advance to|get to|through to) (?:it (?:to |into )?)?(?:the )?(?:run ?off|second round))\b/.test(
      query,
    );
  if (!duel && qualification && avec.length === 1)
    return {
      ...params,
      vue: 'classement',
      candidat: avec[0],
      ...(sans.length ? { sans: sans.join(',') } : {}),
    };
  if (!avec.length && !sans.length && !date && !institute) return null;
  if (avec.length) params.avec = avec.join(',');
  if (sans.length) params.sans = sans.join(',');
  if (
    duel ||
    /\b((?:second|deuxieme|2e) tour|second round|run ?offs?)\b/.test(query)
  )
    params.tour = 'second';
  return {
    ...params,
    vue:
      date && !avec.length && !sans.length && !institute ? 'date' : 'scenarios',
  };
}
