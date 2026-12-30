package main

import (
	"regexp"
	"slices"
	"strings"
)

// Unlike ranking, keep short words, place names, dates, qualifiers and
// potentially ambiguous terms (e.g. "pay", "term", "union") for proof.
// Only grammatical words and request scaffolding may disappear.
var campaignGrammar = wordSet(`
  a au aux chez d dans de des du en et il elle ils elles je l la le les leur leurs lui avec ou parce lorsqu nos on par pour qu que qui s sa se son ses sur t un une
  quel quels quelle quelles comment est mesure annoncee demande donner parle pouvoir aurait auraient devraient devront type propos ce selon faire fait ferait veut souhaite souhaiterait voudrait propose proposee proposent proposait avait dit disait donne
  devrait devraient faut pourrait pourraient demande mettre mettrait evoque imagine
  a an and are at about by do does did for from has have he her him his in into is it of on s she should the their them they to under was with would could
  how what who which kind want wants say said propose proposed proposal suggest mention get make making take put use deal or let help seek involved
`)

// Reserve both word boundaries so adjacent phrases can match without
// a replacement consuming the next phrase’s leading space.
func campaignPhraseInput(text string) string {
	return " " + strings.ReplaceAll(text, " ", "  ") + " "
}

func campaignReplacer(pairs ...string) *strings.Replacer {
	for i := 0; i < len(pairs); i++ {
		pairs[i] = campaignPhraseInput(pairs[i])
	}
	return strings.NewReplacer(pairs...)
}

var campaignPhrases = campaignReplacer(
	"intelligence artificielle", "ia", "alliance atlantique", "otan",
	"se prononcer", "voter", "coup de pouce", "aide", "au micro de", "sur",
	"net land take", "artificialisation", "in place of", "replace", "a la place de", "remplacer",
	"a la disposition", "acces", "mise a disposition", "acces",
	"remise en etat", "renovation", "faire appel", "demander", "d apres", "selon", "according to", "under",
	"equipe ministerielle", "gouvernement ministres", "minimum legal", "smic", "statutory minimum wage", "minimum wage",
	"apres prelevements", "nets", "take home pay", "net wages", "after payroll deductions", "net",
	"par mois", "mensuel", "a month", "monthly", "a l horizon", "en",
	"bas carbone", "decarbonee", "low carbon", "lowcarbon",
	"par an", "annuel", "chaque annee", "annuel", "every year", "annual", "a year", "annual",
	"bring down", "topple", "mettre au point", "definir", "a nouveau", "encore",
	"en provenance de", "de", "outre mer", "outremer", "territoires ultramarins", "outremer", "overseas france", "overseas",
	"union europeenne", "ue", "batiments militaires", "sitesmilitaires",
	"mise en place", "creation", "batiment", "construction", "a la place du", "remplacer",
	"au large", "mer", "premiere necessite", "essentiels",
	"en cas de victoire", "victoire", "goods", "produits", "public vote", "referendum", "port du", "",
	"droits de succession", "impot succession", "faire intervenir", "impliquer", "battery powered", "electric",
	"form of government", "regime", "faire trancher", "voter",
)

// These families are local to campaign proposals. They are never used
// to upgrade an opinion, a programme extract or a parliamentary vote.
var campaignLexicon = func() map[string]string {
	families := map[string]string{}
	for _, group := range []string{
		// Institutions and actions. Do not equate an elector to a
		// referendum, a country to its capital or a ministry to a minister.
		"government cabinet", "nommer nommerait nomination", "victory victoire gagne", "elected won",
		"regle norme", "regulation standard rule", "reexamen revue", "review reviewing", "confier confierait",
		"construction chantier", "president presidentiel elysee presidentielle presidence presidential presidency",
		"constitution constitutionnel constitutional", "juge magistrat", "judge judicial", "ban outlaw banning",
		"transparence transparent devoilent divulguer disclose", "decision deciderait decide definir",
		"privatisation privatiser privatise privatising", "sanction sanctionner",
		"gerer gestion", "derogation souplesse", "exception exemption", "medical medicale medicaux",
		"entrainement entrainer", "opposent opposaient", "clash clashed", "demander demanderait",
		"notaire notarie", "notary notarised notarized", "promesse engagement", "voile veil headscarf headscarves",
		// Schooling, benefits and services. A generic establishment, for
		// example, is not necessarily a school.
		"aide soutien", "aid support assistance", "enseignant professeur", "election legislative",
		"etudiant etudient", "ecole education schooling scolaire school", "baccalaureat bac baccalaureate",
		"examen epreuve", "exam assessment", "passer repasser", "candidature candidat", "application applicant",
		"selection admission recruter admitting", "formation instruction", "ouvrir creer", "handicap handicape",
		"requirement require", "employee worker", "ouvrier salarie", "condition circumstance", "failed fail", "retire retrait quitter",
		"continuer poursuivre poursuite maintiendrait maintenir", "financier financiere", "pret emprunt", "loan lending",
		"achat acheter", "buy buying", "succession heritage heriter heritent", "inherit inheritance", "fabriquee produite",
		// Infrastructure and geography.
		"antillais antillaise antilles", "plage cote littoral", "shore beach beaches", "atteindre arrivee", "reaching reaches",
		"logement habitation loger", "housing house home", "vide vacant inoccupe desaffecte", "repair fixing",
		"renovation rehabilitation rehabilite renovated refurbished", "parcel package", "paquet colis",
		"shipped sent", "basic essential", "chauffage chauffer", "deplacement deplacer", "emettre emission",
		"allocate split", "individual everyone", "repurpose convert", "output generation",
	} {
		ws := strings.Fields(group)
		for _, w := range ws {
			families[w] = ws[0]
		}
	}
	return families
}()

func campaignWords(text string) []string {
	var words []string
	for _, w := range strings.Fields(normalize(campaignPhrases.Replace(campaignPhraseInput(text)))) {
		if campaignGrammar[w] {
			continue
		}
		if alias, ok := campaignLexicon[w]; ok {
			w = alias
		} else if len(w) > 3 {
			w = strings.TrimSuffix(w, "s")
			if alias, ok := campaignLexicon[w]; ok {
				w = alias
			}
		}
		words = append(words, w)
	}
	slices.Sort(words)
	return slices.Compact(words)
}

func campaignConceptsCovered(topic string, item answerItem, en englishItemPresentation, publisher string) bool {
	text := campaignAssertions(item, en)
	words := campaignWords(topic)
	evidence := campaignEvidence(text, publisher)
	return len(words) >= 2 && !slices.ContainsFunc(words, func(w string) bool { return !slices.Contains(evidence, w) })
}

// Expand from what the approved text actually says, not from the
// question. For example, "renewable" can answer "a second term?";
// a generic mention of the presidency cannot.
func campaignEvidence(text, publisher string) []string {
	var b strings.Builder
	b.WriteString(text)
	add := func(words string, anchors ...string) {
		if answerHas(text, anchors...) {
			b.WriteByte(' ')
			b.WriteString(words)
		}
	}
	add("francais sitesmilitaires naval ships", "marine nationale", "french navy")
	add("canalisations pipes", "reseau d eau", "water network")
	add("cout", "plafonner le prix")
	add("kyiv", "soutien financier et militaire a l ukraine")
	add("militaires troops", "soldats", "soldiers")
	add("eleves", "jeunes et aux enseignants")
	add("etablissements", "agrement des ecoles")
	add("accreditation", "school approval")
	add("parliament mps", "national assembly")
	add("parliamentary", "elections")
	add("deputes", "assemblee nationale", "vote de confiance de l assemblee")
	add("renverser", "motion de censure")
	add("electeurs voter", "votations", "referendum")
	add("constitution", "constitutionnel")
	add("annuel", "annuelles")
	add("termes", "conditions d une paix")
	add("jeunes", "logement etudiant")
	add("emploi job", "salaries", "workers")
	add("risqueraient", "exposeraient", "exposerait")
	add("prevoir", "inclure")
	add("nouveaux projets", "moratoire immediat sur les eoliennes")
	add("military", "barracks")
	add("role confier", "presence de la marine")
	add("appel ask pay", "emprunt aupres", "borrow from")
	add("empecher keep", "avant leur arrivee", "before it reaches", "before it washes")
	add("contenir achats down keep", "plafonner", "maximum price", "cap the price")
	add("decide sending keep", "continue supporting", "continue financial")
	if campaignTermDuration.MatchString(text) {
		add("duree long", "mandat", "term")
	}
	add("deuxieme serve again", "renouvelable", "renewable")
	add("aide payer", "credit education", "education credit")
	add("faibles revenus", "modestes")
	add("plus", "majorer")
	add("paying families", "family circumstances", "school fees")
	add("produits exterieur venus soumis laisserait", "sur les importations")
	add("tax subject", "dock dues")
	add("sick soigner malades", "pediatrique", "paediatric")
	add("etablissement", "hopital")
	add("tous deviendrait", "sans acces initial")
	add("all joined moment union part", "eu membership")
	add("pupils", "young people and teachers")
	add("tool available", "provide young people")
	add("fois plusieurs", "a volonte")
	add("information", "criteria", "algorithms")
	add("universities", "higher education")
	add("etudiants students", "entree de l universite", "university admissions")
	add("builds", "new homes")
	add("settlement decide", "peace treaty")
	add("payer arrivent expedies", "taxation a l entree du marche")
	add("former together", "majorite de remplacement", "alternative majority")
	add("gouvernement", "motion de censure")
	add("ajout permettre change", "nouvel article", "add article")
	add("issues decide", "policy choices")
	add("devant electeurs renverrait", "dissoudre")
	add("donnees protection regles", "rgpd")
	add("data protection", "gdpr")
	if campaignTermDuration.MatchString(text) || answerHas(text, "months", "years") {
		add("temporary", "exemptions", "exceptions")
	}
	add("sitesmilitaires militaire usage", "casernes")
	add("organisme", "pole bancaire public")
	add("impliquer payer partie cout", "prendre en charge une part des interets")
	add("institution", "banking network")
	add("people", "buy", "deposits")
	add("paient reserve sort", "droits de succession")
	add("asset pay", "inheritance tax")
	add("protection perdent lose", "indemniser", "unemployment benefit")
	add("cas out", "retrait", "withdraw")
	add("electricite production vent", "eolien", "eoliennes")
	add("new projects", "moratorium on wind power")
	add("sols", "artificialisation")
	add("identical rules", "give local councils flexibility")
	add("argent depose clients", "depots")
	add("prets", "depots et les credits")
	add("remplissent", "respectent pas")
	add("penalty", "ineligible")
	add("laisser leave", "maintenir", "keep")
	add("hydroelectric", "dams under edf")
	add("droit", "quota")
	add("brisent", "promesses non tenues")
	add("losing risk", "forfeit")
	add("redissoudrait nouveaux", "dissoudre de nouveau")
	add("again", "second dissolution")
	add("lieux question where restrictions wearing", "interdiction du voile", "ban in these three settings")
	add("montant personnes payees", "euros nets")
	add("net", "after payroll deductions")
	add("people", "employees")
	if campaignCabinetSize.MatchString(text) {
		add("taille large", "government", "gouvernement")
	}
	add("accueillir obtenir", "inclusion scolaire")
	add("gain", "approval")
	add("appliquent", "normes de construction")
	add("charge", "professionals to review")
	add("volume produit changement change", "doubler", "double")
	add("regime current actuelle", "monarchie", "monarchy")
	b.WriteByte(' ')
	b.WriteString(normalize(publisher))
	return campaignWords(b.String())
}

// A caveat must remain visible to the reader but must not supply a
// missing detail. Split before normalization so that a later sentence
// with affirmative evidence can still support the answer.
var campaignMissing = regexp.MustCompile(`\b(?:ne (?:precise|chiffre|detaille|donne|fixe|nomme|mentionne|decrit|fournit|liste)` +
	`|sans (?:preciser|indiquer|detailler|donner|dire|mentionner|fixer)` +
	`|(?:does|do|did) not (?:specify|name|give|provide|detail|list|say|state|set|describe)` +
	`|(?:gives?|gave|provides?|sets?) no|without (?:saying|specifying|giving|listing|detailing))\b`)

func campaignAssertions(item answerItem, en englishItemPresentation) string {
	title, summary := item.Title, item.Summary
	if en.Title != "" {
		title, summary = en.Title, en.Summary
	}
	var evidence strings.Builder
	evidence.WriteString(normalize(title))
	for _, sentence := range strings.FieldsFunc(summary, func(r rune) bool { return r == '.' || r == '!' || r == '?' || r == ';' }) {
		text := normalize(sentence)
		if absent := campaignMissing.FindStringIndex(text); absent != nil {
			text = text[:absent[0]]
		}
		evidence.WriteByte(' ')
		evidence.WriteString(strings.TrimSpace(text))
	}
	return strings.TrimSpace(evidence.String())
}

// A question about identities cannot be answered with a headcount.
// Excluded groups and details mentioned only in a caveat must not
// satisfy either the normal proposal selector or video recovery.
func campaignUnsupportedDetail(topic string, item answerItem, en englishItemPresentation) bool {
	original := normalize(item.Title + " " + item.Summary)
	if answerHas(topic, "quels ministres", "quel ministre", "which ministers", "which minister", "what ministers", "noms", "names") &&
		campaignCabinetSize.MatchString(original) {
		return true
	}
	if answerHas(original, "non cadre", "non cadres") && answerHas(topic, "cadres", "cadre", "managers", "managerial") && !answerHas(topic, "non cadre", "non cadres", "non managerial") {
		return true
	}
	full := original
	if en.Title != "" {
		full = normalize(en.Title + " " + en.Summary)
	}
	if !campaignMissing.MatchString(full) {
		return false
	}
	asserted := tokenSet(campaignEvidence(campaignAssertions(item, en), ""))
	all := tokenSet(campaignWords(full))
	return slices.ContainsFunc(campaignWords(topic), func(w string) bool { return all[w] && !asserted[w] })
}
