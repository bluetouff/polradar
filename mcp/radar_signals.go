package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
)

// The marker is client-owned state, not an access token. Keep it well below
// the request limit and only ever accept canonical, ordered 96-bit IDs.
const signalMarkerLimit = 12 << 10

type radarSignal struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Date     string   `json:"date"`
	People   []string `json:"people"`
	Headline string   `json:"headline"`
	Detail   string   `json:"detail"`
	Link     string   `json:"link"`
	Rows     []string `json:"rows"`
}
type signalDocument struct {
	Version            int
	SourceCommit, AsOf string
	Signals            []radarSignal
}

func (d *explorerData) validSignals(doc *signalDocument) bool {
	if doc.Version != 1 || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || doc.Signals == nil {
		return false
	}
	seen := map[string]bool{}
	links := map[string]bool{}
	for _, v := range d.Changes {
		links[v.URL] = true
	}
	for _, p := range d.Pairs {
		links[p.URL] = true
	}
	for _, e := range doc.Signals {
		if len(e.ID) != 24 || seen[e.ID] || strings.ToLower(e.ID) != e.ID || e.Headline == "" || e.Detail == "" || len(e.Rows) == 0 || len(e.People) != 1 && e.Kind != "duel" {
			return false
		}
		if _, err := hex.DecodeString(e.ID); err != nil {
			return false
		}
		seen[e.ID] = true
		switch e.Kind {
		case "duel":
			if len(e.People) != 2 || e.People[0] == e.People[1] || len(e.Rows) != 1 {
				return false
			}
		case "entree", "sortie", "ordre", "variation", "liste", "convergence":
			if len(e.Rows) < 2 || !links[site+e.Link] {
				return false
			}
		default:
			return false
		}
		latest := ""
		used := map[string]bool{}
		for _, id := range e.Rows {
			r := d.rows[id]
			if r == nil || used[id] {
				return false
			}
			if e.Kind == "duel" {
				if r.Round != "second" || len(r.Results) != 2 || site+e.Link != r.URL {
					return false
				}
			} else if r.Round != "premier" {
				return false
			}
			for _, person := range e.People {
				if d.names[person] == "" || r.score(person) == nil {
					return false
				}
			}
			latest = max(latest, r.Published)
			used[id] = true
		}
		if latest != e.Date {
			return false
		}
	}
	return true
}

func markerChecksum(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:12])
}

func signalMarker(since, asOf, candidate string, ids []string) string {
	slices.Sort(ids)
	buf, err := hex.DecodeString(strings.Join(ids, ""))
	if err != nil {
		return ""
	}
	body := strings.Join([]string{"s1", since, asOf, candidate, base64.RawURLEncoding.EncodeToString(buf)}, ".")
	return body + "." + markerChecksum(body)
}

// Compare sets, not just dates. This catches late notices, corrected rows
// and withdrawals across releases without storing a subscriber on the server.
func previousSignals(a radarArgs, asOf string) (string, map[string]bool, error) {
	prior := map[string]bool{}
	if a.Repere == "" {
		return a.Depuis, prior, nil
	}
	if len(a.Repere) > signalMarkerLimit {
		return "", nil, errFilter
	}
	p := strings.SplitN(a.Repere, ".", 6)
	if len(p) != 6 || p[0] != "s1" || !validExplorerDay(p[1]) || !validExplorerDay(p[2]) || p[1] > p[2] || p[2] > asOf || a.Depuis != "" && a.Depuis != p[1] || a.Candidat != p[3] || markerChecksum(strings.Join(p[:5], ".")) != p[5] {
		return "", nil, errFilter
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(p[4])
	if err != nil || len(raw)%12 != 0 || base64.RawURLEncoding.EncodeToString(raw) != p[4] {
		return "", nil, errFilter
	}
	last := ""
	for i := 0; i < len(raw); i += 12 {
		id := hex.EncodeToString(raw[i : i+12])
		if id <= last {
			return "", nil, errFilter
		}
		prior[id] = true
		last = id
	}
	return p[1], prior, nil
}

func (c *snapshot) exploreSignals(d *explorerData, a radarArgs) (any, bool, error) {
	since, prior, err := previousSignals(a, d.AsOf)
	if err != nil {
		return nil, false, fmt.Errorf("%w Renvoyez le repere intact de la dernière page avec le même candidat ou recommencez avec depuis, sans repere.", err)
	}
	var doc signalDocument
	if readData(filepath.Join(c.root, "api", "radar", "signaux.json"), 4<<20, &doc) != nil || !d.validSignals(&doc) {
		return nil, false, invalidCorpus
	}
	var ids []string
	var added []radarSignal
	for _, e := range doc.Signals {
		if e.Date < since || a.Candidat != "" && !slices.Contains(e.People, a.Candidat) {
			continue
		}
		ids = append(ids, e.ID)
		if !prior[e.ID] {
			added = append(added, e)
		}
		delete(prior, e.ID)
	}
	removed := make([]string, 0, len(prior))
	for id := range prior {
		removed = append(removed, id)
	}
	slices.Sort(removed)
	total := len(added) + len(removed)
	if a.Offset > 0 && a.Offset >= total {
		return nil, false, errFilter
	}
	end := min(total, a.Offset+a.Limit)
	items := make([]explorerFields, 0, end-a.Offset)
	link := site + "/radar/signaux/#vue=journal"
	names := d.names
	if a.Format == "court" {
		names = map[string]string{}
		if a.Candidat != "" {
			names[a.Candidat] = d.names[a.Candidat]
		}
	}
	for i := a.Offset; i < end; i++ {
		if i < len(removed) {
			items = append(items, explorerFields{"action": "retrait", "id": removed[i], "origine": "repere"})
			continue
		}
		e := added[i-len(removed)]
		evidence := make([]explorerFields, 0, len(e.Rows))
		for _, id := range e.Rows {
			r := d.rows[id]
			if a.Format == "court" {
				evidence = append(evidence, explorerFields{"id": id, "publication": r.Published, "fin": r.End, "institut": r.Institute, "source": r.Source})
				continue
			}
			scores := make([]*explorerScore, 0, len(e.People))
			for _, p := range e.People {
				scores = append(scores, r.score(p))
			}
			evidence = append(evidence, explorerFields{"id": id, "enquete": r.Survey, "institut": r.Institute, "liste": r.Title, "debut": r.Start, "fin": r.End, "publication": r.Published, "baseUtile": r.Sample, "scores": scores, "source": r.Source, "notice": r.Notice, "url": r.URL})
		}
		e.Link = site + e.Link
		item := explorerFields{"action": "ajout", "id": e.ID, "signal": e, "preuves": evidence, "url": link + "&signal=" + e.ID}
		if a.Format != "" {
			// The content ID changes with the published evidence. A stable key
			// only links the very same kind, people and observations.
			item["cleSuivi"] = markerChecksum(strings.Join([]string{e.Kind, strings.Join(e.People, ","), strings.Join(e.Rows, ",")}, "/"))
			if a.Format == "court" {
				for _, person := range e.People {
					names[person] = d.names[person]
				}
				item["signal"] = explorerFields{"kind": e.Kind, "date": e.Date, "people": e.People, "headline": e.Headline, "detail": e.Detail}
			}
		}
		items = append(items, item)
	}
	summary := explorerFields{"depuis": since, "candidat": a.Candidat, "ajouts": len(added), "retraits": len(removed)}
	if a.Format != "" {
		link += "&depuis=" + since
		if a.Candidat != "" {
			link += "&candidat=" + url.QueryEscape(a.Candidat)
		}
		link += "&edition=" + d.SourceCommit
		summary["reprise"] = "Le lien ouvre le journal de la période. Seul le résultat de la reprise indique les changements depuis le repère. Conserver id et cleSuivi avec le dernier repere. Un retrait et un ajout de même cleSuivi signalent une mise à jour des mêmes observations. Sans clé commune, les traiter séparément."
	}
	var next *int
	if end < total {
		next = &end
	} else {
		marker := signalMarker(since, d.AsOf, a.Candidat, ids)
		if marker == "" || len(marker) > signalMarkerLimit {
			return nil, false, errFilter
		}
		summary["repere"] = marker
	}
	return explorerFields{"arret": d.AsOf, "methode": d.MethodVersion, "personnes": names, "total": total, "offset": a.Offset, "suivant": next, "resultats": items, "resume": summary, "proches": false, "limites": "Le journal décrit des observations. Un retrait désigne un identifiant du repère transmis absent du journal actuel. Une correction retire l’ancien identifiant et ajoute le nouveau. Conserver le repère de la dernière page.", "url": link}, total == 0, nil
}
