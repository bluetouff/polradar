import { dossiers } from './dossiers';
import { proposalTracks } from '../proposal-data';
import {
  paireDeTextes,
  qualificationPolitique,
  surligner,
} from './rapprochement.mjs';
import type {
  Cause,
  Etat,
  Evenement,
  PieceVeille,
  Sujet,
} from '../veille/contrat';

type Dossier = (typeof dossiers)[number];
type Texte = Dossier['states'][number];
type Lecture = { lecteur: string; decision: string; empreinte: string };
type Angle = {
  objet: string;
  avant: string;
  apres: string;
  cause: Cause;
  incertain?: boolean;
  prioritaires?: [string, string];
  lectures?: Lecture[];
};

// Extraits de la synthèse des deux textes, distincts des citations originales.
// Leur rattachement est protégé par l'empreinte du dossier et de ses pièces.
const angles: Record<string, Angle> = {
  'philippe-retraites': {
    objet: 'Calendrier de la transition',
    avant: '65 ans et la durée de cotisation à 45 ans',
    apres: 'une montée en charge en moins de dix ans',
    cause: 'programme',
  },
  'roussel-retraites': {
    objet: 'Âge de départ',
    avant: 'retraite à 60 ans',
    apres: 'retraite à 60 ans',
    cause: 'declaration',
    prioritaires: ['an16-1240', 'roussel-retraites-juin-2026'],
  },
  'melenchon-retraite': {
    objet: 'Calendrier du retour à 60 ans',
    avant: 'Rétablir',
    apres: 'Rétablir progressivement',
    cause: 'programme',
  },
  'lepen-tva-energie': {
    objet: 'Taux proposé dans deux amendements distincts',
    avant: 'taux réduit de 5,5 %',
    apres: 'taux réduit de 5,5 %',
    cause: 'document',
    prioritaires: ['an17-4038', 'lepen-tva-energie-an-lepen-i792'],
  },
  'groupe-rn-aide-medicale': {
    objet: 'Soins mentionnés dans les deux dépôts',
    avant: 'risque vital ou d’altération grave et durable de la santé',
    apres: 'la maternité et la prévention des maladies contagieuses',
    cause: 'document',
  },
  'roussel-logements': {
    objet: 'Catégories de logements',
    avant: '200 000 logements sociaux',
    apres: '200 000 logements',
    cause: 'declaration',
    incertain: true,
  },
  'ruffin-logements': {
    objet: 'Objectif collectif et proposition individuelle',
    avant: 'logements publics par an pendant cinq ans',
    apres: 'logements publics à loyer abordable',
    cause: 'programme',
  },
  'melenchon-smic': {
    objet: 'Montant mensuel net annoncé',
    avant: '1 400 euros net par mois',
    apres: '1 700 euros net',
    cause: 'programme',
    prioritaires: ['melenchon-smic-2022', 'melenchon-smic-2026'],
  },
  'melenchon-autonomie': {
    objet: 'Bénéficiaires et seuil de référence',
    avant: 'seuil de pauvreté cité dans le programme',
    apres: 'pour une personne seule',
    cause: 'programme',
    incertain: true,
  },
};

function pieceTexte(s: Texte): PieceVeille {
  return {
    titre: s.source.title,
    url: s.source.url,
    passage: s.source.locator + ' · « ' + s.source.quote + ' »',
  };
}

function comparer(d: Dossier) {
  const paire = paireDeTextes(d);
  if (!paire) return null;
  const { avant, apres }: { avant: Texte; apres: Texte } = paire;
  const angle = angles[d.id];
  const t = proposalTracks.find((t) => t.id === d.id);
  if (!angle || !t) throw Error('Rapprochement à préparer pour ' + d.id);
  const note = d.qualification?.note ?? t.note;
  const politique = qualificationPolitique(
    d,
    { avant, apres, note },
    angle.lectures,
  );
  return {
    objet: angle.objet,
    note,
    politique,
    cause: angle.cause,
    lectures: [avant, apres].map((s, i) => ({
      ...s,
      extrait: surligner(s.text, i ? angle.apres : angle.avant),
    })),
  };
}

export const rapprochements = new Map(dossiers.map((d) => [d.id, comparer(d)]));

function lecture(d: Dossier) {
  const paire = rapprochements.get(d.id);
  const etat: Etat =
    !paire || angles[d.id].incertain || d.qualification?.kind === 'a-relire'
      ? 'indeterminee'
      : 'nuancer';
  const evenements: Evenement[] = [];
  const ref = d.id;
  const preuves = new Map(
    d.states.map((s) => {
      const piece = pieceTexte(s);
      // Garder le verbatim distinct du montant et du périmètre résumés dans la fiche.
      if (paire?.lectures.some((l) => l.id === s.id)) {
        piece.passage += ' · Synthèse Polradar (' + s.edition + ') · ' + s.text;
      }
      return [s.id, piece] as const;
    }),
  );
  if (paire) {
    const [avant, apres] = paire.lectures;
    // Un millésime d'édition ne correspond pas au 1er janvier.
    if (apres.date.value.length === 10)
      evenements.push({
        id: 'textes-' + ref + '-' + apres.date.value,
        ref,
        date: apres.date.value,
        nature: 'document',
        causes: [paire.cause],
        niveau: 'connaitre',
        etat,
        avant: avant.edition + ' · ' + avant.text,
        apres: apres.edition + ' · ' + apres.text,
        motif: apres.dateLabel + '. ' + paire.note,
        pieces: [pieceTexte(avant), pieceTexte(apres)],
      });
  }
  for (const v of d.votes) {
    const piece = {
      titre: v.source.title,
      url: v.source.url,
      passage: v.source.locator,
    };
    preuves.set(v.id, piece);
    evenements.push({
      id: 'vote-' + ref + '-' + v.id,
      ref,
      date: v.date,
      nature: 'document',
      causes: ['vote'],
      niveau: 'connaitre',
      etat: 'nuancer',
      avant: null,
      apres: v.actor + ' · ' + v.position + '. ' + v.title,
      motif: v.scope,
      pieces: [piece],
    });
  }
  for (const r of d.interventions) {
    const piece = {
      titre: r.source.title,
      url: r.source.url,
      passage: r.source.passage,
    };
    preuves.set(r.id, piece);
    if (!r.date || r.date.length !== 10) continue;
    evenements.push({
      id: 'parole-' + ref + '-' + r.source.id,
      ref,
      date: r.date,
      nature: 'document',
      causes: ['declaration'],
      niveau: 'connaitre',
      etat: 'nuancer',
      avant: null,
      apres: r.author + ' · ' + r.title,
      motif:
        (r.dateType === 'intervention' ? 'Intervention' : 'Publication') +
        ' · ' +
        r.source.passage,
      pieces: [piece],
    });
  }
  for (const c of d.changes) {
    if (c.kind !== 'correction') continue;
    const stable = c.id === 'philippe-retraites-1-v3' && !!paire;
    evenements.push({
      id: 'correction-' + c.id,
      ref,
      date: c.observedOn,
      nature: 'document',
      causes: ['correction'],
      niveau: stable ? 'stable' : 'verifier',
      etat: stable ? 'actualisee' : 'indeterminee',
      avant: null,
      apres: c.summary,
      motif: 'Correction de la fiche à la date du relevé par Polradar.',
      pieces: [
        { titre: 'Historique de la fiche', url: c.url, passage: c.summary },
      ],
    });
  }
  const date = [
    ...d.states.map((s) => s.date.value),
    ...d.changes.map((c) => c.observedOn),
    ...evenements.map((e) => e.date),
  ]
    .filter((v) => v.length === 10)
    .sort()
    .at(-1);
  if (!date) throw Error('Aucun repère daté pour ' + ref);
  // Les deux premières pièces sont aussi celles de la réponse MCP courte.
  const pieces: PieceVeille[] = [];
  for (const id of paire ? (angles[d.id].prioritaires ?? []) : []) {
    const preuve = preuves.get(id);
    if (!preuve) throw Error('Pièce prioritaire introuvable ' + id);
    pieces.push(preuve);
    preuves.delete(id);
  }
  pieces.push(...preuves.values());
  for (const s of d.sources) {
    if (!pieces.some((p) => p.url === s.url))
      pieces.push({ titre: s.title, url: s.url, passage: s.passage });
  }
  const sujet: Sujet = {
    ref,
    domaine: 'programme',
    candidats: ref === 'groupe-rn-aide-medicale' ? [] : [d.candidate],
    question: d.question,
    url: d.url,
    date,
    etat,
    reponse:
      d.answer ??
      'Une pièce ou une version a changé. La réponse doit être relue.',
    limites: [
      d.missing ??
        'Vérifier la version de référence avant de citer le dossier.',
    ],
    pieces,
    methode:
      'Textes, interventions et scrutins rapprochés par version. Date du dernier repère documentaire. Une consultation ne date pas la publication.',
  };
  return { sujet, evenements };
}

const lectures = dossiers.map(lecture);
export const sujetsProgramme: Sujet[] = lectures.map((l) => l.sujet);
export const evenementsProgramme: Evenement[] = lectures.flatMap(
  (l) => l.evenements,
);
