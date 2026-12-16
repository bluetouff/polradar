package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

var citationKey = regexp.MustCompile("^cite-[a-z0-9]+(-[a-z0-9]+)*$")

type citationObservation struct {
	ID, Etat, Institut, Fin, Publication, Source, Notice, Description, Stamp string
}
type citationReading struct {
	Arret, Debut, Methode, Verdict, Conclusion string
	Limites                                    []string
	Effectifs                                  map[string]int
	Observations                               []citationObservation
	Paires                                     []struct{ Avant, Apres string }
}
type radarCitation struct {
	Ref, Edition, Empreinte, Question, Explication string
	Selection                                      struct{ Jours int }
	Origine, Actuel                                citationReading
	Jalons                                         []citationReading
	Rectification                                  bool
	Comparaison                                    struct {
		Entrees, Sorties, Revisions, Autres               []string
		VerdictModifie, MethodeModifiee, PerimetreModifie bool
	}
}

// The producer pins the SHA-256 of JSON.stringify({ref,question,selection,edition,lecture}).
// Use the original JSON tokens so accents, escaping and field order are preserved.
func (x *radarCitation) UnmarshalJSON(data []byte) error {
	type plain radarCitation
	var fields struct{ Ref, Question, Selection, Edition, Origine json.RawMessage }
	if json.Unmarshal(data, &fields) != nil || json.Unmarshal(data, (*plain)(x)) != nil {
		return invalidCorpus
	}
	original := fmt.Sprintf(`{"ref":%s,"question":%s,"selection":%s,"edition":%s,"lecture":%s}`, fields.Ref, fields.Question, fields.Selection, fields.Edition, fields.Origine)
	if fmt.Sprintf("%x", sha256.Sum256([]byte(original))) != x.Empreinte {
		return invalidCorpus
	}
	return nil
}

func (r *citationReading) valid(d *explorerData, days int, frozen bool) bool {
	if !validExplorerDay(r.Arret) || r.Arret > d.AsOf || r.Debut != windowStart(r.Arret, days) || !radarText(r.Conclusion) || !slices.Contains([]string{"affirmation-v1", "progression-v1", "deuxieme-v1"}, r.Methode) || !slices.Contains([]string{"verifie", "contredit", "indetermine", "partiel"}, r.Verdict) || len(r.Limites) == 0 || len(r.Limites) > 4 || len(r.Effectifs) == 0 || r.Observations == nil {
		return false
	}
	for _, note := range r.Limites {
		if !radarText(note) {
			return false
		}
	}
	for k, n := range r.Effectifs {
		if n < 0 || !slices.Contains([]string{"listes", "enquetes", "oui", "non", "indetermines", "egalites", "inverses", "mesures", "hausses", "baisses", "stables", "paires", "horsSerie", "accords", "desaccords", "incertains", "isoles", "ecartes"}, k) {
			return false
		}
	}
	states := map[string]int{}
	seen := map[string]bool{}
	for _, p := range r.Observations {
		if seen[p.ID] || !radarText(p.ID) || !radarText(p.Description) || !radarText(p.Institut) || !slices.Contains([]string{"oui", "non", "indetermine", "egalite", "mesure", "deuxieme"}, p.Etat) || !validExplorerDay(p.Fin) || !validExplorerDay(p.Publication) || p.Fin < r.Debut || p.Fin > p.Publication || p.Publication > r.Arret || publicOpinionURL(p.Source) == nil || publicOpinionURL(p.Notice) == nil {
			return false
		}
		seen[p.ID] = true
		states[p.Etat]++
		// A frozen reference can legitimately contain a row which has since been corrected or removed.
		if !frozen {
			row := d.rows[p.ID]
			if row == nil || row.Round != "premier" || row.Stamp != p.Stamp || row.Source != p.Source || row.Notice != p.Notice || row.End != p.Fin || row.Published != p.Publication || row.Institute != p.Institut {
				return false
			}
		}
	}
	for _, pair := range r.Paires {
		if pair.Avant == pair.Apres || !seen[pair.Avant] || !seen[pair.Apres] {
			return false
		}
	}
	counts := r.Effectifs
	switch r.Methode {
	case "affirmation-v1":
		return counts["listes"] == len(seen) && counts["oui"]+counts["non"]+counts["indetermines"] == len(seen) &&
			counts["egalites"] == states["egalite"] && counts["inverses"] == states["non"] && counts["oui"] == states["oui"] &&
			counts["non"] == states["egalite"]+states["non"] && counts["indetermines"] == states["indetermine"]
	case "progression-v1":
		return states["mesure"] == len(seen) && len(r.Paires) == counts["paires"] && counts["hausses"]+counts["baisses"]+counts["stables"] == len(r.Paires)
	case "deuxieme-v1":
		return states["deuxieme"]+states["indetermine"] == len(seen) && counts["mesures"] >= len(seen) && counts["ecartes"]+counts["isoles"]+2*(counts["accords"]+counts["desaccords"]+counts["incertains"]) <= len(seen)
	}
	return false
}

func (r *citationReading) brief() explorerFields {
	return explorerFields{"arret": r.Arret, "debut": r.Debut, "verdict": r.Verdict, "methode": r.Methode, "conclusion": r.Conclusion, "effectifs": r.Effectifs}
}

// Select a counterexample for an absolute claim, and both ends of a
// comparison for a change. Never pick an isolated poll to prove unanimity.
func (r *citationReading) evidence(kind string) []explorerFields {
	out := []explorerFields{}
	add := func(p citationObservation) {
		out = append(out, explorerFields{"lecture": kind, "arret": r.Arret, "id": p.ID, "etat": p.Etat, "institut": p.Institut, "fin": p.Fin, "publication": p.Publication, "description": p.Description, "source": p.Source, "notice": p.Notice})
	}
	if len(r.Paires) > 0 {
		for _, id := range []string{r.Paires[0].Avant, r.Paires[0].Apres} {
			for _, p := range r.Observations {
				if p.ID == id {
					add(p)
					break
				}
			}
		}
	} else if r.Methode == "affirmation-v1" {
		for _, p := range r.Observations {
			if p.Etat == "non" || p.Etat == "egalite" {
				add(p)
				break
			}
		}
		if len(out) == 0 && len(r.Observations) > 0 {
			add(r.Observations[0])
		}
	}
	return out
}

func (c *snapshot) validatedCitations(d *explorerData) ([]radarCitation, error) {
	var doc struct {
		Version            int
		SourceCommit, AsOf string
		Citations          []radarCitation
	}
	if readData(filepath.Join(c.root, "api", "radar", "citations.json"), 2<<20, &doc) != nil || doc.Version != 1 || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || doc.Citations == nil || len(doc.Citations) > 12 {
		return nil, invalidCorpus
	}
	seen := map[string]bool{}
	for i := range doc.Citations {
		x := &doc.Citations[i]
		days := x.Selection.Jours
		if seen[x.Ref] || !citationKey.MatchString(x.Ref) || len(x.Ref) > 100 || !commitID.MatchString(x.Edition) || !radarText(x.Question) || !radarText(x.Explication) || !slices.Contains([]int{30, 90}, days) || !x.Origine.valid(d, days, true) || x.Actuel.Arret != d.AsOf || !x.Actuel.valid(d, days, false) || len(x.Jalons) < 2 || len(x.Jalons) > 12 || x.Comparaison.VerdictModifie != (x.Origine.Verdict != x.Actuel.Verdict) {
			return nil, invalidCorpus
		}
		seen[x.Ref] = true
		for j := range x.Jalons {
			step := &x.Jalons[j]
			if !step.valid(d, days, false) || j > 0 && step.Arret <= x.Jalons[j-1].Arret {
				return nil, invalidCorpus
			}
		}
		if x.Jalons[len(x.Jalons)-1].Arret != d.AsOf {
			return nil, invalidCorpus
		}
	}
	return doc.Citations, nil
}

func (c *snapshot) citationSummary(d *explorerData, ref string) (any, bool, error) {
	citations, err := c.validatedCitations(d)
	if err != nil {
		return nil, false, err
	}
	summaries := []explorerFields{}
	evidence := []explorerFields{}
	base := site + "/radar/citations/"
	link := base
	info := explorerFields{"vue": "citations", "complet": true, "donnees": site + "/api/radar/citations.json"}
	limit := "Chaque référence conserve une réponse datée. Les jalons sont recalculés avec les corrections de l’édition courante."
	for i := range citations {
		x := &citations[i]
		days := x.Selection.Jours
		if ref != "" && ref != x.Ref {
			continue
		}
		url := base + x.Ref + "/"
		summaries = append(summaries, explorerFields{"ref": x.Ref, "question": x.Question, "url": url, "jours": days, "dateCitation": x.Origine.Arret, "verdictInitial": x.Origine.Verdict, "verdictActuel": x.Actuel.Verdict})
		if ref == "" {
			continue
		}
		link = url
		info["ref"], info["question"], info["jours"] = x.Ref, x.Question, days
		info["editionOrigine"], info["empreinte"] = x.Edition, x.Empreinte
		info["origine"], info["actuel"] = x.Origine.brief(), x.Actuel.brief()
		info["explication"], info["recalculDifferent"] = x.Explication, x.Rectification
		diff := x.Comparaison
		info["changements"] = explorerFields{"verdictModifie": diff.VerdictModifie, "methodeModifiee": diff.MethodeModifiee, "perimetreModifie": diff.PerimetreModifie, "nouvellesPublications": len(diff.Entrees), "sortiesDePeriode": len(diff.Sorties), "revisions": len(diff.Revisions), "autres": len(diff.Autres)}
		milestones := []explorerFields{}
		for j := range x.Jalons {
			step := &x.Jalons[j]
			milestones = append(milestones, explorerFields{"arret": step.Arret, "verdict": step.Verdict, "effectifs": step.Effectifs})
			if j > 0 && step.Verdict != x.Jalons[j-1].Verdict && info["premierChangementObserve"] == nil {
				info["premierChangementObserve"] = explorerFields{"apres": x.Jalons[j-1].Arret, "au": step.Arret}
				evidence = append(evidence, step.evidence("reconstitution")...)
			}
		}
		info["jalonsReconstitues"] = milestones
		info["exemplesExhaustifs"] = false
		evidence = append(evidence, x.Origine.evidence("origine")...)
		evidence = append(evidence, x.Actuel.evidence("actuel")...)
		limit += " " + strings.Join(x.Actuel.Limites, " ")
	}
	if ref != "" && len(summaries) == 0 {
		return nil, false, fmt.Errorf("%w Citation indisponible. Reprenez une ref de la vue citations.", errFilter)
	}
	return explorerFields{"arret": d.AsOf, "methode": "citations-v1", "total": len(summaries), "offset": 0, "suivant": nil, "personnes": map[string]string{}, "resume": info, "resultats": summaries, "proches": false, "limites": limit, "url": link, "aCiter": evidence}, len(summaries) == 0, nil
}
