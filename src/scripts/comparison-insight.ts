// Only clone cards and link to versions supplied by this edition of the page.
// A result may refer to a past version of a still-current proposal.
const cards = new Map<string, HTMLTemplateElement>();
for (const template of document.querySelectorAll<HTMLTemplateElement>(
  'template[data-economic-versions]',
)) {
  for (const id of template.dataset.economicVersions!.split(' '))
    cards.set(id, template);
}

export function reviewedVersions() {
  return cards.keys();
}

export function comparisonInsight(versionId: string) {
  const template = cards.get(versionId);
  if (!template) return;
  const link = template.content
    .querySelector('a')!
    .cloneNode(true) as HTMLAnchorElement;
  const id = versionId.replace(/-v\d+$/, '');
  link.href =
    document.documentElement.lang === 'en'
      ? '/en/records/' + id + '/#economic-context'
      : '/mesures/' + id + '/#repere-economique';
  return link;
}
