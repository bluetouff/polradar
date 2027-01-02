package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var errResource = errors.New("Ressource introuvable.")
var errFilter = errors.New("Paramètre de requête invalide.")

// Only explicitly public validation messages may cross the REST boundary.
type parameterError string

func (e parameterError) Error() string { return string(e) }

func parameterMessage(err error) string {
	var message parameterError
	if errors.As(err, &message) {
		return message.Error()
	}
	return errFilter.Error()
}

func apiError(w http.ResponseWriter, r *http.Request, status int, message string) {
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		json.NewEncoder(w).Encode(map[string]string{"erreur": message})
	}
}

func allowedParams(q url.Values, keys ...string) bool {
	for k, values := range q {
		if !slices.Contains(keys, k) || len(values) != 1 || values[0] == "" ||
			!utf8.ValidString(values[0]) || strings.IndexFunc(values[0], unicode.IsControl) >= 0 {
			return false
		}
	}
	return true
}

func numberParam(q url.Values, key string, fallback, minValue, maxValue int) (int, bool) {
	if !q.Has(key) {
		return fallback, true
	}
	raw := q.Get(key)
	n, err := strconv.Atoi(raw)
	return n, err == nil && strconv.Itoa(n) == raw && n >= minValue && n <= maxValue
}

func (c *snapshot) resource(path string, q url.Values) (any, bool, error) {
	switch path {
	case "":
		if len(q) != 0 {
			return nil, false, errFilter
		}
		return map[string]any{"version": "1", "documentation": site + "/api/", "openapi": site + "/api/openapi.json",
			"ressources": []string{"corpus", "candidats", "mesures", "donnees/{collection}", "reponse"}}, false, nil
	case "corpus":
		if len(q) != 0 {
			return nil, false, errFilter
		}
		return c.counts(struct{}{})
	case "candidats":
		if !allowedParams(q, "includeWithdrawn") {
			return nil, false, errFilter
		}
		option := q.Get("includeWithdrawn")
		if option != "" && option != "true" && option != "false" {
			return nil, false, errFilter
		}
		return c.listPeople(candidateArgs{IncludeWithdrawn: option == "true"})
	case "mesures":
		if !allowedParams(q, "query", "candidate", "theme", "scope", "limit", "offset", "candidateStatus", "sort", "mode") {
			return nil, false, errFilter
		}
		offset, okOffset := numberParam(q, "offset", 0, 0, maxPageOffset)
		limit, okLimit := numberParam(q, "limit", 0, 1, maxSearchLimit)
		if !okOffset || !okLimit || (q.Has("query") && normalize(q.Get("query")) == "") {
			return nil, false, errFilter
		}
		return c.matchMeasures(searchArgs{Query: q.Get("query"), Candidate: q.Get("candidate"),
			Theme: q.Get("theme"), Scope: q.Get("scope"), CandidateStatus: q.Get("candidateStatus"), Sort: q.Get("sort"), Mode: q.Get("mode"), Offset: offset, Limit: limit})
	}

	parts := strings.Split(path, "/")
	if len(parts) == 2 && parts[0] == "mesures" && parts[1] != "" && len(parts[1]) <= 160 {
		version, ok := numberParam(q, "version", 0, 1, 100000)
		if !ok || !allowedParams(q, "version", "language") {
			return nil, false, errFilter
		}
		v, empty, err := c.detail(measureArgs{ID: parts[1], Version: version, Language: q.Get("language")})
		if empty {
			return nil, false, errResource
		}
		return v, empty, err
	}
	if (len(parts) == 2 || len(parts) == 3) && parts[0] == "donnees" {
		if _, ok := collections[parts[1]]; !ok {
			return nil, false, errResource
		}
		args := dataArgs{Collection: parts[1]}
		if len(parts) == 3 {
			if parts[2] == "" || len(parts[2]) > collectionIDLimit(parts[1]) {
				return nil, false, errResource
			}
			if len(q) != 0 {
				return nil, false, errFilter
			}
			args.ID = parts[2]
		} else {
			offset, ok := numberParam(q, "offset", 0, 0, maxPageOffset)
			keys := []string{"offset", "query", "periode"}
			if parts[1] == "relations" {
				keys = append(keys, "relationType")
			}
			if parts[1] == "parlement" {
				keys = append(keys, "recherche", "candidat", "institution", "debut", "fin", "nature", "position", "theme")
			}
			if !ok || !allowedParams(q, keys...) || (q.Has("recherche") && q.Get("recherche") != "true" && q.Get("recherche") != "false") {
				return nil, false, errFilter
			}
			args.Offset = offset
			args.Query = q.Get("query")
			args.RelationType = q.Get("relationType")
			args.Periode = q.Get("periode")
			args.Recherche = q.Get("recherche") == "true"
			args.Candidat = q.Get("candidat")
			args.Institution = q.Get("institution")
			args.Debut = q.Get("debut")
			args.Fin = q.Get("fin")
			args.Nature = q.Get("nature")
			args.Position = q.Get("position")
			args.Theme = q.Get("theme")
		}
		v, empty, err := c.publicData(args)
		if args.ID != "" && empty {
			return nil, false, errResource
		}
		return v, empty, err
	}
	return nil, false, errResource
}

func serveData(w http.ResponseWriter, r *http.Request, data *store) {
	if len(r.URL.RawQuery) > 2048 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
		apiError(w, r, 400, "Requête trop longue ou corps de requête inattendu.")
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		apiError(w, r, 400, errFilter.Error())
		return
	}
	c, release, err := data.borrow(r.Context())
	if err != nil {
		apiError(w, r, 503, invalidCorpus.Error())
		return
	}
	defer release()
	if q.Has("expectedRevision") {
		if len(q["expectedRevision"]) != 1 || !commitID.MatchString(q.Get("expectedRevision")) {
			apiError(w, r, 400, errFilter.Error())
			return
		}
		if c.checkRevision(q.Get("expectedRevision")) != nil {
			apiError(w, r, 409, errRevision.Error())
			return
		}
		q.Del("expectedRevision")
	}
	v, empty, err := c.resource(strings.TrimPrefix(r.URL.Path, restPrefix), q)
	switch {
	case errors.Is(err, errResource):
		apiError(w, r, 404, errResource.Error())
	case errors.Is(err, invalidCorpus):
		apiError(w, r, 503, invalidCorpus.Error())
	case err != nil:
		apiError(w, r, 400, parameterMessage(err))
	default:
		if r.Method != http.MethodHead {
			json.NewEncoder(w).Encode(c.envelope(v, empty))
		}
	}
}
