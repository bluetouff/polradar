package main

import (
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

// Only equivalent expressions in the relevant context. A retrieval synonym
// such as "foreigner" for a named country cannot establish a fact.
func campaignReplacer(pairs ...string) *strings.Replacer {
	for i := 0; i < len(pairs); i++ {
		pairs[i] = " " + strings.ReplaceAll(pairs[i], " ", "  ") + " "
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
		"gouvernement government cabinet", "nommer appoint nommerait nomination",
		"victory victoire elected won gagne", "regle norme regulation rule standard",
		"reexamen review revue reviewing", "confier confierait",
		"construction construire building chantier", "permis permit autoriser approving",
		"remplacer replace", "annual annuel annuelle annually",
		"president presidentiel presidential elysee presidency presidentielle presidence", "mandat term",
		"depute parlement assemblee parliament parliamentary assembly mp mps", "dissoudre dissolution dissolve",
		"electeur voter votation referendum elector", "constitution constitutionnel constitutional",
		"election legislative", "ia ai",
		"ukraine ukrainien ukrainienne ukrainian kyiv", "militaire military soldat soldier troop",
		"aide soutien support aid assistance", "enseignement enseignant professeur teacher",
		"jeune pupil eleve student etudiant etudient", "baccalaureat bac baccalaureate",
		"juge magistrat judge judicial", "interdire interdiction ban outlaw banning",
		"syndicat union", "critere criterion criteria",
		"transparence transparent disclose devoilent divulguer", "famille family household",
		"enfant child children pediatrique paediatric", "emploi job salarie worker employee ouvrier employment",
		"fermeture ferme close closure closes", "indemniser indemnisation compensation",
		"logement habitation loger housing house home", "pret emprunt loan lending", "expedie shipped sent",
		"banque bancaire bank banking", "eau water canalisation pipe",
		"cout prix price cost", "produit goods good",
		"essentiel essential basic", "outremer ultramarin overseas",
		"antillais antillaise antilles caribbean caraibes", "sargasse sargassum",
		"voiture automobile car vehicule vehicle", "achat payer buy buying purchasing purchase",
		"succession heritage heriter heritent inherit inheritance", "eolien eolienne wind",
		"chauffage chauffer heating", "transport deplacement deplacer travel",
		"quota allowance", "emettre emission",
		"decarbone decarbonee lowcarbon", "electricite electricity",
		"barrage dam", "sanction sanctionner penalty",
		"contrat contract", "promesse engagement commitment promise",
		"perdre losing lose", "voile veil headscarf headscarves",
		"obtenir gain", "requirement require",
		"ecole education schooling school scolaire etablissement", "prive privatisation privatise privatiser privatising",
		"new nouvelle nouveaux neuve", "republic republique",
		"handicap handicape disability",
		"vide vacant empty inoccupe desaffecte", "passer repasser",
		"examen epreuve exam assessment", "atteindre reaching reaches arrivee",
		"littoral cote plage shore beach beaches", "impot taxe tax taxation",
		"colis paquet package parcel", "production output generation produire produite fabriquee",
		"ressource revenu", "admission admitting selection recruter candidature candidat application applicant",
		"formation instruction training", "continuer poursuivre poursuite continue maintiendrait maintenir",
		"financier financiere financial", "access acces available",
		"europeen europeenne european", "withdraw retrait retire quitter",
		"terme condition case circumstance", "opposent opposaient clash clashed",
		"notaire notarie notarised notarized notary", "menace risqueraient risk exposerait",
		"gerer gestion", "decision deciderait decide definir",
		"exception exemption derogation souplesse", "medical medicale medicaux",
		"entrainement entrainer", "change changement",
		"renverser censure topple", "prevoir inclure provision",
		"projet project", "failed fail",
		"renovation renover rehabilitation rehabilite renovate renovated refurbished repair fixing", "net nets",
		"individual chacun everyone", "repartir split allocate",
		"usage faire reconvertir repurpose convert", "ouvrir creer open",
		"agrement accreditation approval", "demander demanderait",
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
	for _, w := range strings.Fields(normalize(campaignPhrases.Replace(" " + strings.ReplaceAll(text, " ", "  ") + " "))) {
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
	text := normalize(item.Title + " " + item.Summary)
	if en.Title != "" {
		text = normalize(en.Title + " " + en.Summary)
	}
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
	add("role confier", "presence de la marine")
	add("appel ask pay", "emprunt", "borrow", "funds")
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
	add("tous deviendrait", "sans acces initial")
	add("all joined moment union part", "eu membership")
	add("pupils", "young people and teachers")
	add("tool available", "provide young people")
	add("fois plusieurs", "a volonte")
	add("information", "criteria", "algorithms")
	add("universities", "higher education")
	add("eleves", "entree de l universite", "university admissions")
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
	add("temporary", "two or three years")
	add("sitesmilitaires militaire usage", "casernes", "barracks")
	add("organisme", "pole bancaire public")
	add("impliquer payer partie cout", "prendre en charge une part des interets")
	add("institution", "banking network")
	add("people", "buy a french made", "deposits and lending")
	add("paient reserve sort", "droits de succession")
	add("asset pay", "inheritance tax")
	add("protection perdent lose", "indemniser", "unemployment benefit")
	add("cas out", "retrait", "withdraw")
	add("electricite production vent", "eolien", "eoliennes")
	add("new", "moratorium", "moratoire")
	add("sols", "artificialisation")
	add("identical rules", "flexibility in how areas meet")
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
