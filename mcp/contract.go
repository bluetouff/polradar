package main

import (
	"maps"
	"slices"
	"sort"
	"strings"

	"github.com/google/jsonschema-go/jsonschema"
)

// Advertise the bounds the tools already enforce, so clients can build valid arguments.
func toolInput[I any](name string) *jsonschema.Schema {
	switch name {
	case radarFind, radarSensitivity, radarQualification, radarWatch, radarReplay, radarCompare, answerTool, scenarioTool, changesTool, briefingTool, verifyTool, "polradar_search", "polradar_measure", "polradar_donnees",
		"polradar_question", "polradar_comparer", "polradar_votes", "polradar_changements", "polradar_territoires":
	default:
		return nil
	}
	schema, err := jsonschema.For[I](&jsonschema.ForOptions{})
	if err != nil {
		panic(err)
	}
	props := schema.Properties
	if revision := props["expectedRevision"]; revision != nil {
		revision.Pattern = "^$|" + commitID.String()
	}
	if offset := props["offset"]; offset != nil {
		offset.Minimum = jsonschema.Ptr(0.0)
		offset.Maximum = jsonschema.Ptr(float64(maxPageOffset))
	}
	setEnum := func(key string, values ...string) {
		for _, value := range values {
			props[key].Enum = append(props[key].Enum, value)
		}
	}
	switch name {
	case changesTool, briefingTool, verifyTool:
		setEnum("format", "", "court", "dossier")
		props["ref"].Pattern = watchID.String()
		props["ref"].MaxLength = jsonschema.Ptr(watchIDLimit)
		props["date"].Format = "date"
		if name == verifyTool {
			schema.OneOf = []*jsonschema.Schema{{Required: []string{"ref"}}, {Required: []string{"question"}}}
			props["question"].MinLength = jsonschema.Ptr(1)
			props["question"].MaxLength = jsonschema.Ptr(watchQuestionLimit)
		} else {
			setEnum("niveau", watchLevels...)
			setEnum("domaine", "radar", "programme")
			props["candidat"].Pattern = watchID.String()
			props["candidat"].MaxLength = jsonschema.Ptr(watchIDLimit)
			props["depuis"].Format = "date"
			props["depuisEdition"].Pattern = commitID.String()
			schema.Not = &jsonschema.Schema{Required: []string{"depuis", "depuisEdition"}}
			schema.If = &jsonschema.Schema{Required: []string{"offset"}, Properties: map[string]*jsonschema.Schema{"offset": {Minimum: jsonschema.Ptr(1.0)}}}
			schema.Then = &jsonschema.Schema{Required: []string{"expectedRevision"}, Properties: map[string]*jsonschema.Schema{"expectedRevision": {Pattern: commitID.String()}}}
			props["limit"].Minimum = jsonschema.Ptr(1.0)
			props["limit"].Maximum = jsonschema.Ptr(float64(watchLimit))
		}
	case radarFind, radarSensitivity, radarQualification, radarWatch, radarReplay, radarCompare:
		radarSchema(name, schema)
	case answerTool:
		setEnum("mode", "", "recherche")
		setEnum("format", "", "court", "dossier")
		setEnum("language", "", "fr", "en")
		include := props["include"]
		include.Type, include.Types = "array", nil
		include.MinItems = jsonschema.Ptr(1)
		include.MaxItems = jsonschema.Ptr(len(answerInclusions))
		include.UniqueItems = true
		for _, key := range answerInclusions {
			include.Items.Enum = append(include.Items.Enum, key)
		}
		props["question"].MinLength = jsonschema.Ptr(1)
		props["question"].MaxLength = jsonschema.Ptr(answerMaxQuestion)
		schema.OneOf = []*jsonschema.Schema{{Required: []string{"question"}}, {Required: []string{"requests"}}}
		props["cursor"].Pattern = `^(?:debut|[A-Za-z0-9_-]{48})$`
		requests := props["requests"]
		requests.Type, requests.Types = "array", nil
		requests.MinItems = jsonschema.Ptr(2)
		requests.MaxItems = jsonschema.Ptr(answerBundleParts)
		request := requests.Items.Properties
		request["id"].Pattern = answerConstraintID.String()
		request["id"].MaxLength = jsonschema.Ptr(40)
		request["question"].MinLength = jsonschema.Ptr(1)
		request["question"].MaxLength = jsonschema.Ptr(answerMaxQuestion)
		request["mode"] = &jsonschema.Schema{Ref: "#/properties/mode"}
		request["language"] = &jsonschema.Schema{Ref: "#/properties/language"}
		constraint := props["constraints"]
		constraint.Type, constraint.Types = "object", nil
		filters := constraint.Properties
		filters["candidates"].Type, filters["candidates"].Types = "array", nil
		filters["candidates"].MaxItems = jsonschema.Ptr(answerComparisonLimit)
		filters["candidates"].UniqueItems = true
		filters["candidates"].Items.MaxLength = jsonschema.Ptr(96)
		filters["candidates"].Items.Pattern = answerConstraintID.String()
		filters["theme"].MaxLength = jsonschema.Ptr(96)
		filters["theme"].Pattern = answerConstraintID.String()
		filters["catalogueYear"].Pattern = answerConstraintYear.String()
		filters["year"].Pattern = answerConstraintYear.String()
		for _, key := range []string{"party", "author"} {
			filters[key].MinLength = jsonschema.Ptr(1)
			filters[key].MaxLength = jsonschema.Ptr(answerConstraintLabelLimit)
		}
		for _, key := range []string{"from", "to", "edition"} {
			filters[key].Pattern = `^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$`
		}
		for key, values := range map[string][]string{"type": answerConstraintTypes, "scope": answerConstraintScopes} {
			for _, value := range values {
				filters[key].Enum = append(filters[key].Enum, value)
			}
		}
		filters["archives"].Type, filters["archives"].Types = "boolean", nil
		filters["version"].Type, filters["version"].Types = "integer", nil
		filters["version"].Minimum = jsonschema.Ptr(1.0)
		filters["version"].Maximum = jsonschema.Ptr(float64(answerConstraintVersionLimit))
		request["constraints"] = &jsonschema.Schema{Ref: "#/properties/constraints"}
	case scenarioTool:
		setEnum("scenario", "electricite", "csg", "retraites", "impot-revenu")
		setEnum("mode", "", "calcul", "budget-annonce", scenarioParametersMode, electricityCombinationMode)
		props["candidat"].Pattern = "^$|" + documentaryNodeID.String()
		props["candidats"].Type, props["candidats"].Types = "array", nil
		props["candidats"].MaxItems = jsonschema.Ptr(2)
		props["candidats"].UniqueItems = true
		props["candidats"].Items.Pattern = documentaryNodeID.String()
		for _, kva := range electricityPowers {
			props["puissanceKva"].Enum = append(props["puissanceKva"].Enum, kva)
		}
		props["salaireBrutMensuelCentimes"].Type, props["salaireBrutMensuelCentimes"].Types = "integer", nil
		props["salaireBrutMensuelCentimes"].Minimum = jsonschema.Ptr(0.0)
		props["salaireBrutMensuelCentimes"].Maximum = jsonschema.Ptr(float64(csgMaxGrossCents))
		props["consommationKwh"].Minimum = jsonschema.Ptr(0.0)
		props["consommationKwh"].Maximum = jsonschema.Ptr(float64(electricityMaxAnnualKwh))
		props["consommationHeuresCreusesKwh"].Type, props["consommationHeuresCreusesKwh"].Types = "integer", nil
		props["consommationHeuresCreusesKwh"].Minimum = jsonschema.Ptr(0.0)
		props["consommationHeuresCreusesKwh"].Maximum = jsonschema.Ptr(float64(electricityMaxAnnualKwh))
		props["inclureAbonnement"].Type, props["inclureAbonnement"].Types = "boolean", nil
		props["revenuNetImposableAnnuelEuros"].Type, props["revenuNetImposableAnnuelEuros"].Types = "integer", nil
		props["revenuNetImposableAnnuelEuros"].Minimum = jsonschema.Ptr(0.0)
		props["revenuNetImposableAnnuelEuros"].Maximum = jsonschema.Ptr(float64(incomeTaxScenarioLimit))
		props["anneeRevenus"].Type, props["anneeRevenus"].Types = "integer", nil
		props["anneeRevenus"].Minimum = jsonschema.Ptr(1900.0)
		props["anneeRevenus"].Maximum = jsonschema.Ptr(2099.0)
		props["transmissionPourcent"].Minimum = jsonschema.Ptr(0.0)
		props["transmissionPourcent"].Maximum = jsonschema.Ptr(100.0)
		props["cohortes"].MaxItems = jsonschema.Ptr(2)
		props["cohortes"].UniqueItems = true
	case "polradar_search":
		schema.Description = "Renseignez au moins un filtre : query, candidate, theme, scope ou candidateStatus."
		for _, key := range []string{"query", "candidate", "theme", "scope", "candidateStatus"} {
			schema.AnyOf = append(schema.AnyOf, &jsonschema.Schema{
				Required:   []string{key},
				Properties: map[string]*jsonschema.Schema{key: {MinLength: jsonschema.Ptr(1)}},
			})
		}
		setEnum("scope", "", "campagne", "parti", "orientation", "archive")
		setEnum("candidateStatus", "", "toutes", "actives", "retirees")
		setEnum("sort", "", "pertinence", "alphabetique")
		setEnum("mode", "", "preuves")
		props["query"].MaxLength = jsonschema.Ptr(maxSearchQueryLength)
		props["limit"].Minimum = jsonschema.Ptr(0.0)
		props["limit"].Maximum = jsonschema.Ptr(float64(maxSearchLimit))
		schema.If = &jsonschema.Schema{
			Required:   []string{"mode"},
			Properties: map[string]*jsonschema.Schema{"mode": {Enum: []any{"preuves"}}},
		}
		schema.Then = &jsonschema.Schema{
			Properties: map[string]*jsonschema.Schema{"limit": {Maximum: jsonschema.Ptr(float64(maxProofSearchLimit))}},
		}
	case "polradar_measure":
		setEnum("language", "", "fr", "en")
		props["id"].MinLength = jsonschema.Ptr(1)
		props["id"].MaxLength = jsonschema.Ptr(160)
		props["version"].Minimum = jsonschema.Ptr(0.0)
		schema.OneOf = []*jsonschema.Schema{{Required: []string{"id"}}, {Required: []string{"ids"}}}
		ids := props["ids"]
		ids.Type, ids.Types = "array", nil
		ids.MinItems = jsonschema.Ptr(1)
		ids.MaxItems = jsonschema.Ptr(measureBatchLimit)
		ids.UniqueItems = true
		ids.Items.MaxLength = jsonschema.Ptr(160)
		ids.Items.Pattern = documentaryNodeID.String()
	case "polradar_donnees":
		schema.Description = "Pour découvrir les entrées, envoyez d’abord la collection seule. Pour lire une entrée, reprenez son identifiant exact."
		schema.OneOf = []*jsonschema.Schema{{Required: []string{"collection"}}, {Required: []string{"reads"}}}
		setEnum("collection", slices.Sorted(maps.Keys(collections))...)
		reads := props["reads"]
		reads.Type, reads.Types = "array", nil
		reads.MinItems = jsonschema.Ptr(2)
		reads.MaxItems = jsonschema.Ptr(dataBatchLimit)
		reads.UniqueItems = true
		entry := reads.Items.Properties
		entry["collection"].Enum = []any{"catalogue", "mesures", "preuves"}
		for _, collection := range slices.Sorted(maps.Keys(collections)) {
			entry["collection"].Enum = append(entry["collection"].Enum, collection)
		}
		entry["id"].Pattern = dataReadID.String()
		entry["id"].MaxLength = jsonschema.Ptr(collectionIDLimit("relations"))
		entry["version"].Minimum = jsonschema.Ptr(0.0)
		entry["version"].Maximum = jsonschema.Ptr(float64(answerConstraintVersionLimit))
		entry["evidenceId"].Pattern = dataEvidenceID.String()
		setEnum("institution", append([]string{""}, actChambers...)...)
		setEnum("nature", append([]string{""}, actNatures...)...)
		setEnum("position", append([]string{""}, actPositions...)...)
		queryCollections := append(slices.Collect(maps.Keys(collectionSearchFields)), "parlement", "relations")
		slices.Sort(queryCollections)
		props["query"].Description += " Utilisez query sans id, uniquement dans ces collections : " + strings.Join(queryCollections, ", ") + "."
		props["query"].MaxLength = jsonschema.Ptr(maxSearchQueryLength)
		props["id"].Description += " Avec id, omettez query, periode et les filtres parlementaires, et laissez offset à zéro."
		props["offset"].Description += " Pour une page suivante, reprenez suivant sans le modifier et conservez expectedRevision."
		props["periode"].Description += " Seulement pour les collections senat et parlement-europeen, sans id."
		for _, key := range []string{"recherche", "candidat", "institution", "debut", "fin", "nature", "position", "theme"} {
			props[key].Description += " Seulement dans la collection parlement, sans id ni periode."
		}
		schema.If = &jsonschema.Schema{
			Required:   []string{"collection"},
			Properties: map[string]*jsonschema.Schema{"collection": {Enum: []any{"relations"}}},
		}
		schema.Then = &jsonschema.Schema{
			Properties: map[string]*jsonschema.Schema{"id": {MaxLength: jsonschema.Ptr(collectionIDLimit("relations"))}},
		}
		schema.Else = &jsonschema.Schema{
			Properties: map[string]*jsonschema.Schema{"id": {MaxLength: jsonschema.Ptr(collectionIDLimit(""))}},
		}
	case "polradar_comparer":
		props["candidates"].Type = "array"
		props["candidates"].Types = nil
		props["candidates"].MinItems = jsonschema.Ptr(2)
		props["candidates"].MaxItems = jsonschema.Ptr(6)
		props["candidates"].UniqueItems = true
		props["question"].MinLength = jsonschema.Ptr(1)
	case "polradar_changements":
		setEnum("kind", changeKinds...)
		setEnum("dateBasis", "", "observation", "document")
	case "polradar_territoires":
		props["code"].Pattern = communeCode.String()
	}
	return schema
}

// Each result has a concrete shape, including absent identifiers and empty pages.
func fields(spec map[string]string) map[string]any {
	properties := map[string]any{}
	required := []string{}
	for name, description := range spec {
		types := strings.Split(description, "|")
		if len(types) == 1 {
			properties[name] = map[string]any{"type": types[0]}
		} else {
			properties[name] = map[string]any{"type": types}
		}
		required = append(required, name)
	}
	sort.Strings(required)
	return map[string]any{"type": "object", "properties": properties, "required": required}
}

// Keep repeated result types local to this tool. Resolve the references
// against the envelope, just like the single-question and batch inputs.
// In particular nullable versions and non-null versions are distinct.
func sharedAnswerTypes(s *jsonschema.Schema) map[string]*jsonschema.Schema {
	p := s.Properties
	row := p["resultats"].Items.Properties
	history := p["historiqueDate"].Properties["fiches"].Items.Properties
	versions := p["historiqueVersions"].Properties
	part := p["volets"].Items.Properties
	defs := map[string]*jsonschema.Schema{
		"source":        row["sources"].Items,
		"relation":      row["relation"],
		"lien":          p["liens"].Items,
		"version":       versions["avant"],
		"option":        history["avant"],
		"modifications": versions["champsModifies"],
		"intention":     p["intention"],
	}
	ref := func(key string) *jsonschema.Schema { return &jsonschema.Schema{Ref: "#/$defs/" + key} }
	row["sources"].Items = ref("source")
	for _, entry := range []*jsonschema.Schema{row["biographie"].Items, row["passageIndexe"], row["passagesComplementaires"].Items, history["retraitDeCandidature"]} {
		entry.Properties["source"] = ref("source")
	}
	row["relation"] = ref("relation")
	row["comparaison"].Properties["supplementaires"].Items.Properties["relation"] = ref("relation")
	for _, collection := range []*jsonschema.Schema{p["liens"], p["pistes"], part["pistes"], p["clarifications"], row["passageIndexe"].Properties["references"], row["passagesComplementaires"].Items.Properties["references"]} {
		collection.Items = ref("lien")
	}
	versions["avant"], versions["apres"], history["etapes"].Items = ref("version"), ref("version"), ref("version")
	history["avant"], history["apres"] = ref("option"), ref("option")
	versions["champsModifies"], history["champsModifies"] = ref("modifications"), ref("modifications")
	p["intention"], part["volet"] = ref("intention"), ref("intention")
	return defs
}

// economicScenario constructs simulation rows, never the full-text search,
// translation, or history branches of polradar_answer. Advertise the actual
// subset, keeping the same mandatory fields, sources and fact constraints.
func scenarioOutput(s *jsonschema.Schema) {
	props := s.Properties
	props["intention"].Enum = []any{"simulation"}
	props["resultats"].MaxItems = jsonschema.Ptr(retirementScenarioResultLimit)
	for _, k := range []string{"historiqueDate", "historiqueVersions", "presentation", "absence", "clarifications", "indicateurs", "pistes", "volets", "contraintes"} {
		delete(props, k)
	}
	for _, k := range []string{"suivant", "curseurSuivant", "candidaturesSansResultatAttribue", "comparaison"} {
		delete(props["couverture"].Properties, k)
	}
	for _, k := range []string{"passageIndexe", "passagesComplementaires", "passagesTronques", "contenuDisponible", "biographie", "relation", "comparaison"} {
		delete(props["resultats"].Items.Properties, k)
	}
}

func toolOutput(name string) map[string]any {
	paged := map[string]string{"total": "integer", "offset": "integer", "resultats": "array", "suivant": "integer|null", "aucunResultat": "boolean", "finDeListe": "boolean"}
	var data any
	var defs map[string]*jsonschema.Schema
	absent := func(key string) map[string]any { return fields(map[string]string{key: "null"}) }
	alternatives := func(items ...map[string]any) map[string]any { return map[string]any{"type": "object", "oneOf": items} }
	switch name {
	case changesTool, briefingTool, verifyTool:
		schema, err := jsonschema.For[watchResult](nil)
		if err != nil {
			panic(err)
		}
		schema.Properties["etat"].Enum = []any{"ok", "sans-resultat", "a-preciser", "lecture-indisponible"}
		schema.Properties["resultats"].MaxItems = jsonschema.Ptr(watchLimit)
		data = schema
	case answerTool, scenarioTool:
		schema, err := jsonschema.For[documentaryAnswer](nil)
		if err != nil {
			panic(err)
		}
		props := schema.Properties
		props["etat"].Enum = []any{"documente", "partiel", "sans-resultat", "ambigu", "hors-perimetre"}
		props["absence"].Properties["portee"].Enum = []any{"document", "registre", "série"}
		for _, intent := range slices.Sorted(maps.Keys(answerRoutes)) {
			props["intention"].Enum = append(props["intention"].Enum, intent)
		}
		props["resultats"].MaxItems = jsonschema.Ptr(answerBundleItems)
		props["volets"].MaxItems = jsonschema.Ptr(answerBundleParts)
		part := props["volets"].Items.Properties
		// References are local to the complete tool output, not the data object.
		// Keep constraints shared with the single-question form.
		for _, name := range []string{"historiqueDate", "historiqueVersions", "presentation", "contraintes", "couverture"} {
			part[name] = &jsonschema.Schema{Ref: "#/properties/donnees/properties/" + name}
		}
		part["id"].Pattern = answerConstraintID.String()
		part["id"].MaxLength = jsonschema.Ptr(40)
		part["candidatures"].MaxItems = jsonschema.Ptr(answerComparisonLimit)
		part["indicesResultats"].MaxItems = jsonschema.Ptr(answerBundleItems)
		part["indicesResultats"].Items.Minimum = jsonschema.Ptr(0.0)
		part["indicesResultats"].Items.Maximum = jsonschema.Ptr(float64(answerBundleItems - 1))
		part["pistes"].MaxItems = jsonschema.Ptr(answerLimit)
		props["pistes"].MaxItems = jsonschema.Ptr(answerLimit)
		props["clarifications"].MaxItems = jsonschema.Ptr(2)
		props["indicateurs"].MaxItems = jsonschema.Ptr(answerComparisonLimit)
		props["indicateurs"].Items.Properties["conditions"].MaxItems = jsonschema.Ptr(2)
		props["resultats"].Items.Properties["sources"].MaxItems = jsonschema.Ptr(answerSourceLimit)
		props["resultats"].Items.Properties["chiffres"].MaxItems = jsonschema.Ptr(answerFactLimit)
		props["resultats"].Items.Properties["passagesComplementaires"].MaxItems = jsonschema.Ptr(answerSupplementLimit)
		props["resultats"].Items.Properties["chiffres"].Items.Properties["etatPreuve"].Enum = []any{"source_non_attribuee", "repere_ambigu"}
		props["resultats"].Items.Properties["biographie"].MaxItems = jsonschema.Ptr(answerBiographyLimit)
		item := props["resultats"].Items.Properties
		item["dateRetrait"].Format = "date"
		item["sourceStatut"].Format = "uri"
		for _, relation := range []*jsonschema.Schema{item["relation"], item["comparaison"].Properties["supplementaires"].Items.Properties["relation"]} {
			relation.Properties["dateVersionCitee"].Format = "date"
			relation.Properties["dateVersionCourante"].Format = "date"
		}
		comparison := props["resultats"].Items.Properties["comparaison"].Properties
		comparison["etat"].Enum = []any{"position", "complement-seul", "non-documente"}
		comparison["supplementaires"].MaxItems = jsonschema.Ptr(answerComparisonSupplementLimit)
		if name == scenarioTool {
			scenarioOutput(schema)
		} else {
			defs = sharedAnswerTypes(schema)
			schema.If = &jsonschema.Schema{Properties: map[string]*jsonschema.Schema{"intention": {Enum: []any{"dossier"}}}}
			schema.Else = &jsonschema.Schema{
				If:   &jsonschema.Schema{Properties: map[string]*jsonschema.Schema{"intention": {Enum: []any{"comparaison", "historique"}}}},
				Then: &jsonschema.Schema{Properties: map[string]*jsonschema.Schema{"resultats": {MaxItems: jsonschema.Ptr(answerComparisonLimit)}}},
				Else: &jsonschema.Schema{Properties: map[string]*jsonschema.Schema{"resultats": {MaxItems: jsonschema.Ptr(answerLimit)}}},
			}
		}
		data = schema
	case radarFind, radarSensitivity, radarQualification, radarWatch, radarReplay, radarCompare:
		data = fields(map[string]string{"arret": "string", "methode": "string", "total": "integer", "offset": "integer", "suivant": "integer|null", "personnes": "object", "resume": "object", "proches": "boolean", "url": "string", "limites": "string", "resultats": "array"})
	case "polradar_question", "polradar_comparer":
		data = alternatives(fields(paged), absent("question"))
	case "polradar_votes", "polradar_changements":
		data = fields(paged)
	case "polradar_territoires":
		data = alternatives(fields(map[string]string{"codeInsee": "string", "commune": "string", "definitions": "object"}), absent("commune"))
	case "polradar_methodologie":
		data = fields(map[string]string{"url": "string", "dates": "string", "attribution": "string", "votes": "string"})
	case "polradar_corpus":
		data = fields(map[string]string{"campagne": "integer", "parti": "integer", "orientations": "integer", "archives": "integer", "sources": "integer", "themes": "array", "contratsCollections": "object", "versionTransportCorpus": "integer", "limiteDossiersOctets": "integer"})
	case "polradar_candidates":
		data = fields(map[string]string{"candidatures": "array"})
	case "polradar_search":
		searchData := fields(map[string]string{"total": "integer", "offset": "integer", "suivant": "integer|null", "resultats": "array"})
		results := searchData["properties"].(map[string]any)["resultats"].(map[string]any)
		row := fields(map[string]string{
			"id": "string", "titre": "string", "auteur": "string", "candidatureAssociee": "string",
			"statut": "string", "edition": "string", "resume": "string", "url": "string", "urlVersion": "string|null", "source": "object",
		})
		props := row["properties"].(map[string]any)
		source := fields(map[string]string{"id": "string", "url": "string", "document": "string", "passage": "string"})
		source["properties"].(map[string]any)["fait"] = fields(map[string]string{
			"libelle": "string", "valeurCitable": "string", "urlSource": "string",
		})
		props["source"] = source
		evidence := fields(map[string]string{
			"description": "string", "chiffres": "array|null", "montants": "array|null",
			"beneficiaires": "string|null", "echeance": "string|null", "financement": "string|null", "sources": "array",
		})
		evidence["properties"].(map[string]any)["sources"].(map[string]any)["items"] = map[string]any{"$ref": "#/properties/donnees/properties/resultats/items/properties/source"}
		evidence["description"] = "Présent avec mode=preuves. Les valeurs nulles signalent une information absente de la fiche."
		props["preuves"] = evidence
		props["urlVersion"].(map[string]any)["description"] = "Lien Polradar vers la version citée. Utilisez url si la version manque."
		results["items"] = row
		data = searchData
	case "polradar_measure":
		fiche := fields(map[string]string{"id": "string", "titre": "string", "description": "string", "auteur": "string", "statutCandidatureActuel": "string", "sources": "array", "versions": "array", "liensDossierCourant": "object", "versionDemandee": "string|null", "url": "string", "urlVersion": "string|null"})
		presentation := fields(map[string]string{"language": "string", "id": "string", "versionId": "string", "title": "string", "summary": "string", "review": "string"})
		props := presentation["properties"].(map[string]any)
		props["language"] = map[string]any{"const": "en"}
		props["review"] = map[string]any{"enum": []string{"editorial", "machine"}}
		props["url"] = map[string]any{"type": "string", "format": "uri"}
		fiche["properties"].(map[string]any)["presentation"] = presentation
		group := fields(map[string]string{"fiches": "array"})
		rows := group["properties"].(map[string]any)["fiches"].(map[string]any)
		rows["maxItems"] = measureBatchLimit
		entry := fields(map[string]string{"id": "string", "etat": "string", "fiche": "object|null"})
		entry["properties"].(map[string]any)["fiche"] = map[string]any{"oneOf": []map[string]any{{"$ref": "#/properties/donnees/oneOf/0"}, {"type": "null"}}}
		rows["items"] = entry
		data = alternatives(fiche, absent("fiche"), group)
	case "polradar_donnees":
		index := fields(map[string]string{"collection": "string", "total": "integer", "offset": "integer", "publications": "array", "suivant": "integer|null"})
		group := fields(map[string]string{"lectures": "array"})
		rows := group["properties"].(map[string]any)["lectures"].(map[string]any)
		rows["maxItems"] = dataBatchLimit
		rows["items"] = fields(map[string]string{"id": "string", "collection": "string", "etat": "string", "publication": "object|null"})
		data = alternatives(index, fields(map[string]string{"collection": "string", "publication": "object", "rubrique": "string"}), fields(map[string]string{"collection": "string", "publication": "null"}), group)
	}
	out := map[string]any{"type": "object", "required": []string{"versionContrat", "revisionDuSite", "revisionDuService", "corpusVerifieLe", "sansResultat", "donnees"}, "properties": map[string]any{
		"versionContrat":    map[string]any{"type": "integer", "const": dataMajor},
		"revisionDuSite":    map[string]any{"type": "string", "pattern": "^[0-9a-f]{40}$"},
		"revisionDuService": map[string]any{"type": []string{"string", "null"}},
		"corpusVerifieLe":   map[string]any{"type": "string", "format": "date"},
		"sansResultat":      map[string]any{"type": "boolean"},
		"donnees":           data,
	}}
	if defs != nil {
		out["$defs"] = defs
	}
	return out
}
