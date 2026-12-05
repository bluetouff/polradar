package main

import (
	"math/big"
	"regexp"
	"slices"
	"strings"
)

const comparedDocumentID = `(?:[«"]\s*)?([a-z0-9]+(?:-[a-z0-9]+)*)\b(?:\s*[»"])?`

var (
	documentPair      = regexp.MustCompile(`(?i)\b(?:documents?|sources?|divergences documentaires)\s+` + comparedDocumentID + `\s+(?:et|avec|contre|and)\s+(?:(?:les?|la)\s+(?:document|source)\s+)?` + comparedDocumentID)
	documentPairTopic = regexp.MustCompile(`(?i)^\s+(?:sur|concernant|au sujet de|about|on)\s+(.+)$`)
)

type documentDivergenceClaim struct {
	measure measure
	item    answerItem
	source  answerSource
	author  string
	subject string
	fact    answerFact
}

func asksDocumentDivergences(text string) bool {
	return answerHas(text, "compare les documents", "compare les sources", "comparez les documents",
		"comparer les documents", "comparer les sources", "compare documents", "divergence documentaire", "divergences documentaires") ||
		answerHas(text, "documents", "sources") && answerHas(text, "contradiction", "contradictions", "contradictoires", "se contredisent", "incompatibles", "divergent")
}

func (c *snapshot) answerDocumentDivergences(a answerArgs, text string) (documentaryAnswer, bool) {
	if !asksDocumentDivergences(text) {
		return documentaryAnswer{}, false
	}
	result := newDocumentaryAnswer("source")
	result.Title = "Comparer les preuves de deux documents"
	if a.Constraints != nil && (a.Constraints.hasFilters() || a.Constraints.Edition != "") {
		result.describe("ambigu", "contraintes_comparaison_documentaire", "Indiquez les deux documents et le libellé du fait dans la question. Les filtres structurés ne sont pas pris en charge pour cette comparaison.")
		return result, true
	}
	match := documentPair.FindStringSubmatchIndex(a.Question)
	if match == nil {
		result.describe("ambigu", "documents_de_comparaison_a_preciser", "Indiquez deux identifiants du catalogue, puis le libellé du fait à comparer si nécessaire.")
		return result, true
	}
	tail := a.Question[match[1]:]
	ids := [2]string{strings.ToLower(a.Question[match[2]:match[3]]), strings.ToLower(a.Question[match[4]:match[5]])}
	if ids[0] == ids[1] || strings.HasPrefix(normalize(tail), "et ") || strings.HasPrefix(normalize(tail), "and ") {
		result.describe("ambigu", "documents_de_comparaison_a_preciser", "Indiquez exactement deux documents distincts du catalogue.")
		return result, true
	}
	var notices []answerItem
	for _, id := range ids {
		doc := c.bySource[id]
		signature := c.DocumentAuthors[id]
		source := c.answerCitation(reference{SourceID: id, Locator: signature.Locator})
		if doc.ID == "" || source.URL == "" || source.Document == "" {
			continue
		}
		item := newAnswerItem(id, source.Document, source.URL)
		item.Content, item.Author = "notice-seule", documentDivergenceAuthor(signature)
		if dayOK(source.Publication) {
			item.Date, item.Kind = source.Publication, "publication"
		}
		item.addSource(source)
		notices = append(notices, item)
	}
	result.Results = notices
	result.Coverage.Scope = "Deux documents désignés et leurs faits rattachés à un passage"
	total := len(notices)
	result.Coverage.Total = &total
	if total < 2 {
		result.describe("sans-resultat", "document_de_comparaison_absent", "Au moins un document désigné est indisponible dans cette édition du catalogue.")
		return result, true
	}
	topic := ""
	if topicMatch := documentPairTopic.FindStringSubmatch(tail); topicMatch != nil {
		topic = normalize(topicMatch[1])
	}
	claims := c.documentDivergenceClaims(ids, topic)
	left, right, matches := comparableDocumentClaims(claims)
	switch matches {
	case 0:
		result.describe("partiel", "faits_documentaires_non_apparies", "Les deux documents sont identifiés. Le corpus ne relie pas un même objet à un passage précis dans chacun d’eux.")
	case 1:
		result.Results = []answerItem{left.item, right.item}
		classifyDocumentDivergence(&result, left, right, c.bySource[ids[0]].Kind, c.bySource[ids[1]].Kind)
	default:
		result.describe("ambigu", "plusieurs_faits_a_comparer", "Plusieurs affirmations se rapportent aux documents désignés. Précisez le libellé exact du fait à comparer.")
	}
	return result, true
}

func documentDivergenceAuthor(signature documentAuthor) string {
	if strings.TrimSpace(signature.Locator) == "" {
		return ""
	}
	return strings.TrimSpace(signature.Author)
}

func (c *snapshot) documentDivergenceClaims(ids [2]string, topic string) [2][]documentDivergenceClaim {
	var claims [2][]documentDivergenceClaim
	for _, m := range c.Measures {
		for i, id := range ids {
			var refs []reference
			for _, ref := range m.SourceRefs {
				if ref.SourceID == id {
					refs = append(refs, ref)
				}
			}
			if len(refs) == 0 {
				continue
			}
			filtered := m
			filtered.SourceRefs = refs
			item := c.measureAnswer(filtered)
			author := documentDivergenceAuthor(c.DocumentAuthors[id])
			for _, fact := range item.Facts {
				proof, ambiguous := answerFactReference(fact, item.Sources)
				if ambiguous || proof.ID != id || strings.TrimSpace(proof.Passage) == "" || proof.URL == "" {
					continue
				}
				subject := normalize(m.Title)
				if n := slices.IndexFunc(refs, func(ref reference) bool {
					return ref.Fact != nil && ref.Locator == proof.Passage && ref.Fact.Label == fact.Label && ref.Fact.Value == fact.Value
				}); n != -1 {
					subject = normalize(refs[n].Fact.Subject)
				}
				if topic != "" && topic != subject && topic != normalize(fact.Label) && topic != normalize(m.Title) {
					continue
				}
				fact.SourcePassage = proof.Passage
				factItem := item
				factItem.Facts, factItem.Sources = []answerFact{fact}, []answerSource{proof}
				factItem.Author = author
				factItem.Summary = ""
				if m.Edition != "" {
					factItem.Summary = "Édition de la fiche · " + m.Edition
				}
				claims[i] = append(claims[i], documentDivergenceClaim{m, factItem, proof, author, subject, fact})
			}
		}
	}
	return claims
}

func comparableDocumentClaims(documents [2][]documentDivergenceClaim) (left, right documentDivergenceClaim, matches int) {
	best := 0
	for _, a := range documents[0] {
		for _, b := range documents[1] {
			sameMeasure := a.measure.ID == b.measure.ID
			sameSubject := a.subject != "" && a.subject == b.subject && a.measure.Theme == b.measure.Theme
			if !sameMeasure && !sameSubject {
				continue
			}
			score := 1
			if passageTextKey(a.fact.Label) == passageTextKey(b.fact.Label) {
				score = 2
			}
			if score > best {
				best, matches = score, 0
			}
			if score == best {
				left, right, matches = a, b, matches+1
			}
		}
	}
	return left, right, matches
}

func classifyDocumentDivergence(result *documentaryAnswer, a, b documentDivergenceClaim, kindA, kindB string) {
	if sameDocumentAddress(a.source.URL, b.source.URL) {
		result.describe("partiel", "origine_documentaire_commune", "Les passages pointent vers une même adresse de document. Les deux notices ne suffisent pas à établir deux pièces indépendantes.")
		return
	}
	if differences := documentContextDifferences(a, b, kindA, kindB); len(differences) != 0 {
		result.describe("partiel", "contextes_documentaires_distincts", "Les passages diffèrent sur "+strings.Join(differences, ", ")+". Consultez chaque valeur avec son propre périmètre et son repère.")
		return
	}
	if !comparableDocumentScope(a, b, kindA, kindB) {
		result.describe("partiel", "comparabilite_documentaire_non_etablie", "Les passages sont disponibles. L’attribution, la période ou les conditions documentées ne suffisent pas à établir un périmètre commun.")
		return
	}
	left, right := numericDocumentValue(a.fact.Value), numericDocumentValue(b.fact.Value)
	if left == nil || right == nil {
		result.describe("partiel", "qualification_documentaire_a_verifier", "Les deux passages sont rapprochés. Leur formulation demande une lecture des pièces pour qualifier un éventuel écart.")
		return
	}
	if left.Cmp(right) == 0 {
		result.describe("documente", "valeurs_documentaires_concordantes", "Les deux passages donnent la même valeur dans le périmètre documenté.")
		return
	}
	result.describe("ambigu", "valeurs_documentaires_incompatibles", "Les deux passages donnent des valeurs incompatibles pour le même fait dans le périmètre documenté. Vérifiez chaque valeur à son repère avant de la reprendre.")
}

func sameDocumentAddress(a, b string) bool {
	baseA, _, _ := strings.Cut(a, "#")
	baseB, _, _ := strings.Cut(b, "#")
	return baseA == baseB
}

func numericDocumentValue(value string) *big.Rat {
	if !answerNumberParts.MatchString(value) {
		return nil
	}
	n, _ := new(big.Rat).SetString(value)
	return n
}

func documentContextDifferences(a, b documentDivergenceClaim, kindA, kindB string) []string {
	var differences []string
	for _, field := range []struct{ name, left, right string }{
		{"le sujet indiqué", a.subject, b.subject}, {"l’objet du fait", a.fact.Label, b.fact.Label}, {"l’unité", a.fact.Unit, b.fact.Unit},
		{"la période", a.fact.Period, b.fact.Period}, {"la base de calcul ou la population", a.fact.Basis, b.fact.Basis},
		{"la condition", a.fact.Condition, b.fact.Condition}, {"le statut de la fiche", a.measure.Scope, b.measure.Scope},
		{"l’attribution de la fiche", a.measure.DisplayAuthor, b.measure.DisplayAuthor},
		{"l’édition de la fiche", a.measure.Edition, b.measure.Edition}, {"la nature de la source", kindA, kindB},
		{"l’auteur attesté du document", a.author, b.author}, {"la date de publication", a.source.Publication, b.source.Publication},
		{"les bénéficiaires renseignés", textOrEmpty(a.measure.Beneficiaries), textOrEmpty(b.measure.Beneficiaries)},
	} {
		if field.left != "" && field.right != "" && passageTextKey(field.left) != passageTextKey(field.right) {
			differences = append(differences, field.name)
		}
	}
	return differences
}

func comparableDocumentScope(a, b documentDivergenceClaim, kindA, kindB string) bool {
	// An omitted condition is unknown. A publication date is not a substitute
	// for the fact's period or proof that a number belongs to an author.
	known := func(c documentDivergenceClaim, kind string) bool {
		return c.author != "" && passageTextKey(c.author) == passageTextKey(c.measure.DisplayAuthor) &&
			dayOK(c.source.Publication) && kind != "" && c.measure.Scope != "" && c.measure.Edition != "" &&
			c.fact.Unit != "" && c.fact.Period != "" && c.fact.Basis != "" && c.fact.Condition != ""
	}
	return known(a, kindA) && known(b, kindB) && a.subject != "" && a.subject == b.subject &&
		passageTextKey(textOrEmpty(a.measure.Beneficiaries)) == passageTextKey(textOrEmpty(b.measure.Beneficiaries))
}

func textOrEmpty(text *string) string {
	if text != nil {
		return *text
	}
	return ""
}
