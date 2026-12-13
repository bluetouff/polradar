package main

import (
	"cmp"
	"math"
	"strings"
)

// Only a unique, documented ranking can be drawn. A censored score below
// the third score is harmless. An unknown value with no such bound is not.
func firstThree(r *explorerRow) (top [3]explorerScore, ok bool) {
	for _, s := range r.Results {
		if s.Rank == nil || *s.Rank > 3 {
			continue
		}
		if *s.Rank < 1 || top[*s.Rank-1].ID != "" || s.Value == nil || s.Below != nil ||
			s.TopTwo == nil || *s.TopTwo != (*s.Rank <= 2) {
			return top, false
		}
		top[*s.Rank-1] = s
	}
	if top[0].Value == nil || top[1].Value == nil || top[2].Value == nil ||
		*top[0].Value <= *top[1].Value || *top[1].Value <= *top[2].Value {
		return top, false
	}
	for _, s := range r.Results {
		if s.Rank != nil && *s.Rank <= 3 {
			continue
		}
		if s.Value == nil && (s.Below == nil || *s.Below > *top[2].Value) || s.Value != nil && *s.Value >= *top[2].Value {
			return top, false
		}
	}
	return top, true
}

type readingSwitch struct {
	ID               string         `json:"id"`
	URL              string         `json:"url"`
	Permutation      bool           `json:"permutation"`
	Differences      int            `json:"differences"`
	ChampsDifferents []string       `json:"champsDifferents"`
	Retires          []string       `json:"retires"`
	Ajoutes          []string       `json:"ajoutes"`
	A                explorerFields `json:"a"`
	B                explorerFields `json:"b"`
	end, published   string
}

// Minimum among actual reversals in the whole selection, before pagination.
func (s *readingSwitch) precedes(other *readingSwitch) bool {
	return s != nil && s.Permutation && (other == nil || cmp.Or(
		cmp.Compare(s.Differences, other.Differences),
		strings.Compare(other.end, s.end),
		strings.Compare(other.published, s.published),
		strings.Compare(s.ID, other.ID),
	) < 0)
}

func (doc *readingDocument) rankSwitch(d *explorerData, v readingRow) *readingSwitch {
	if v.Mode != "options" || v.Etat != "partielle" || !doc.sources[v.A].DansFenetre ||
		!doc.sources[v.B].DansFenetre || len(v.Retires)+len(v.Ajoutes) == 0 {
		return nil
	}
	x, y := d.rows[v.A], d.rows[v.B]
	if x.Survey != y.Survey || x.Institute != y.Institute || x.Start != y.Start || x.End != y.End {
		return nil
	}
	a, ok := firstThree(x)
	b, valid := firstThree(y)
	if !ok || !valid || a[0].ID != b[0].ID {
		return nil
	}
	swapped := a[1].ID == b[2].ID && a[2].ID == b[1].ID
	if !swapped && (a[1].ID != b[1].ID || a[2].ID != b[2].ID) {
		return nil
	}
	side := func(id string, trio [3]explorerScore) explorerFields {
		second, third := trio[1], trio[2]
		return explorerFields{
			"id": id, "premier": trio[0].ID, "scorePremier": *trio[0].Value,
			"deuxieme": second.ID, "nom": d.names[second.ID], "score": *second.Value,
			"troisieme": third.ID, "scoreTroisieme": *third.Value,
			"ecart": (math.Round(*second.Value*100) - math.Round(*third.Value*100)) / 100,
		}
	}
	return &readingSwitch{
		ID: v.ID, URL: site + "/radar/#bascule=" + v.ID + "&edition=" + d.SourceCommit,
		Permutation: swapped, Differences: len(v.Retires) + len(v.Ajoutes), ChampsDifferents: v.Differences,
		Retires: v.Retires, Ajoutes: v.Ajoutes,
		A: side(v.A, a), B: side(v.B, b), end: x.End, published: x.Published,
	}
}
