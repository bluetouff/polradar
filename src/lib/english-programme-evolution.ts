import { createHash } from 'node:crypto';
import copy from '../data/english-programme-evolution.json';
import canonical from '../data/proposal-evolution.json';
import { candidateById } from './data';
import { englishDocumentDate, englishScope } from './english';
import { proposalTracks, evolution } from './proposal-data';

export const englishProgrammeEvolutionPath = '/en/evolution/programme/';

const rawStates = new Map(canonical.states.map((state) => [state.id, state]));
const rawTracks = new Map(canonical.tracks.map((track) => [track.id, track]));
const trackCopy = new Map(Object.entries(copy.tracks));
const stateCopy = new Map(Object.entries(copy.states));
const hash = (raw: unknown) =>
  createHash('sha256').update(JSON.stringify(raw)).digest('hex');

export const englishProgrammeTracks = proposalTracks.map((track) => {
  const raw = rawTracks.get(track.id);
  const local = trackCopy.get(track.id);
  const translated =
    local?.[0] === hash([raw, track.stateIds.map((id) => rawStates.get(id))]);
  return {
    id: track.id,
    theme: track.theme,
    candidate: track.candidate,
    name: candidateById(track.candidate).name,
    title: translated ? local[1] : track.title,
    note: translated ? local[2] : track.note,
    language: translated ? 'en' : 'fr',
    url: englishProgrammeEvolutionPath + '#' + track.id,
    originalUrl: '/evolution/#dossier=' + track.id,
    measureIds: track.measureIds,
    states: track.states.map((state) => {
      const original = rawStates.get(state.id);
      const local = stateCopy.get(state.id);
      const translated = original && local?.[0] === hash(original);
      const match = evolution.versionDocuments.find(
        (link) => link.stateId === state.id,
      );
      return {
        ...state,
        date: englishDocumentDate(state.date),
        scopeLabel: englishScope[state.scope],
        statement: translated ? local[1] : state.statement,
        language: translated ? 'en' : 'fr',
        versionId: match?.versionId ?? null,
      };
    }),
  };
});
