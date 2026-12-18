import type { Corpus } from './data';
import type { DocumentaryRepers } from './documentary-indicators';
import type { publicMeasure, publicVersion } from './public-corpus-records';

export interface QuestionReading {
  indicators?: DocumentaryRepers[];
  versions: string[];
  candidates: number;
  coverage: Record<string, string>;
  alerts: Record<string, string>;
  complements: { versionId: string; justification: string }[];
  reviews: {
    candidate: string;
    sourceId: string;
    locator: string;
    checked: string;
  }[];
  scopeNotes?: Record<string, string>;
  context?: string;
  positions?: { label: string; versions: string[] }[];
  related?: { label: string; href: string };
}

export interface ComparisonChunk {
  measures: [number, ReturnType<typeof publicMeasure>][];
  versions: [number, ReturnType<typeof publicVersion>][];
  sources: [number, Corpus['sources'][number]][];
}

// Offsets and lengths are in UTF-8 bytes within each static JSON file.
export type ComparisonRange = [offset: number, length: number, digest: string];
export interface ComparisonSlice {
  gzip: ComparisonRange;
  plain: ComparisonRange;
}
export interface ComparisonPack {
  digest: string;
  length: number;
}
export interface ComparisonManifest {
  gzip: ComparisonPack;
  plain: ComparisonPack;
  candidates: Record<
    string,
    { current?: ComparisonSlice; archive?: ComparisonSlice }
  >;
  shared?: ComparisonSlice;
  reading?: QuestionReading;
  themeCandidates?: string[];
}
