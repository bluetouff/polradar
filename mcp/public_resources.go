package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func registerPublicResources(server *mcp.Server, data *store) {
	read := func(ctx context.Context, req *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		uri := req.Params.URI
		path, query, ok := publicResourceRequest(uri)
		if !ok {
			return nil, mcp.ResourceNotFoundError(uri)
		}
		snapshot, release, err := data.borrow(ctx)
		if err != nil {
			return nil, publicCorpusError(err)
		}
		defer release()
		value, empty, err := snapshot.resource(path, query)
		if empty || errors.Is(err, errResource) || errors.Is(err, errFilter) {
			return nil, mcp.ResourceNotFoundError(uri)
		}
		if err != nil {
			return nil, publicCorpusError(err)
		}
		raw, err := json.Marshal(snapshot.envelope(value, false))
		if err != nil || len(raw) > maxOutput {
			return nil, errors.New("Ressource trop volumineuse.")
		}
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: uri, MIMEType: "application/json", Text: string(raw)}}}, ctx.Err()
	}
	server.AddResource(&mcp.Resource{URI: site + restPrefix + "corpus", Name: "corpus", Title: "Corpus and revisions", MIMEType: "application/json"}, read)
	server.AddResourceTemplate(&mcp.ResourceTemplate{URITemplate: site + restPrefix + "mesures/{id}{?version}", Name: "measure", Title: "Measure and evidence", Description: "Read a published measure by ID and optional exact version.", MIMEType: "application/json"}, read)
}

func publicResourceRequest(uri string) (string, url.Values, bool) {
	if len(uri) > 400 {
		return "", nil, false
	}
	u, err := url.Parse(uri)
	if err != nil || u.Scheme != "https" || u.Host != strings.TrimPrefix(site, "https://") || u.User != nil ||
		u.Opaque != "" || u.RawPath != "" || u.Fragment != "" || u.ForceQuery || !strings.HasPrefix(u.Path, restPrefix) {
		return "", nil, false
	}
	path := strings.TrimPrefix(u.Path, restPrefix)
	query, err := url.ParseQuery(u.RawQuery)
	if err != nil {
		return "", nil, false
	}
	if path == "corpus" {
		return path, query, len(query) == 0
	}
	id, isMeasure := strings.CutPrefix(path, "mesures/")
	return path, query, isMeasure && len(id) <= collectionIDLimit("") && documentaryNodeID.MatchString(id) && allowedParams(query, "version")
}
