import { measureById, versions } from './data';
import {
  documentaryLabel,
  type DocumentaryNode,
} from './documentary-relations';
import { englishQuestions } from './english-questions';
import { englishPolicyVersion } from './english';
import {
  englishProgrammeTracks,
  englishProgrammeEvolutionPath,
} from './english-programme-evolution';
import { englishBallotRegister } from './english-votes';
import { readingNote } from './english-reference';

const questions = new Map(englishQuestions.map((q) => [q.original.id, q]));
const byVersion = new Map(versions.map((v) => [v.id, v]));

export function evidenceTarget(node: DocumentaryNode) {
  const { id, url, type } = node;
  const original = documentaryLabel(node);
  const fallback = { text: original, url, lang: 'fr' };
  switch (type) {
    case 'question': {
      const q = questions.get(id);
      if (q) return { text: q.title, url: q.url, lang: 'en' };
      break;
    }
    case 'version': {
      const version = byVersion.get(id);
      if (!version) break;
      const policy = englishPolicyVersion(
        measureById(version.measureId),
        version,
      );
      if (policy.recordHref)
        return {
          text: 'Version ' + version.number + ' · ' + policy.title,
          lang: policy.lang,
          url: policy.recordHref.split('#')[0] + '#' + id,
        };
      break;
    }
    case 'montant':
      return { ...readingNote(original), url: '/en/programme-budgets/#' + id };
    case 'version-document':
      for (const track of englishProgrammeTracks) {
        const state = track.states.find((s) => s.id === id);
        if (state)
          return {
            text: track.title + ' · ' + state.editionCopy.text,
            lang: track.language,
            url: englishProgrammeEvolutionPath + '#' + id,
          };
      }
      break;
    case 'droit-en-vigueur':
      if (id === 'loi-2026-794') return { ...readingNote(original), url };
      return {
        ...readingNote(original),
        url: url.replace('/numerique/ce-qui-changerait/', '/en/digital/law/'),
      };
    case 'scrutin': {
      const item = englishBallotRegister.find(({ ballot }) => ballot.id === id);
      if (!item) return { ...readingNote(original), url };
      const dossier = item.cases.find(
        (c) => c.href === url.replace('/votes/', '/en/votes/'),
      );
      return {
        text: item.copy.title,
        lang: item.copy.language,
        url: dossier ? dossier.href + '#roll-call-' + id : '/en/votes/#' + id,
      };
    }
  }
  return fallback;
}
