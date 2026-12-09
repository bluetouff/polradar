import { el } from './ui';

type Condition = {
  label: string;
  text: string;
  sources: { url: string; passage: string }[];
};

export function documentaryConditionPanel(
  author: string,
  conditions: Condition[],
  proofLink: (label: string, url: string) => HTMLAnchorElement | null,
) {
  const column = el('article');
  column.append(el('h4', author));
  for (const { label, text, sources } of conditions) {
    const reading = el('p');
    reading.append(el('strong', label), document.createTextNode(' · ' + text));
    column.append(reading);
    const links = el('ul');
    for (const source of sources) {
      const link = proofLink(source.passage, source.url);
      if (!link) continue;
      const reference = el('li');
      reference.append(link);
      links.append(reference);
    }
    if (links.childElementCount) {
      const proof = el('details', undefined, 'documentary-proof');
      proof.append(el('summary', 'Sources · ' + label.toLowerCase()), links);
      column.append(proof);
    }
  }
  return column;
}
