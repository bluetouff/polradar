package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestPublicResourcesExposeExistingVersionedReader(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	init := rpc(h, "initialize", map[string]any{
		"protocolVersion": "2025-11-25", "capabilities": map[string]any{},
		"clientInfo": map[string]string{"name": "resource-test", "version": "1"},
	})
	var handshake struct {
		Result mcp.InitializeResult `json:"result"`
	}
	if init.Code != 200 || json.Unmarshal(init.Body.Bytes(), &handshake) != nil || handshake.Result.Capabilities.Resources == nil {
		t.Fatalf("resources capability absent: %s", init.Body)
	}
	templates := rpc(h, "resources/templates/list", map[string]any{})
	var list struct {
		Result mcp.ListResourceTemplatesResult `json:"result"`
	}
	if templates.Code != 200 || json.Unmarshal(templates.Body.Bytes(), &list) != nil || len(list.Result.ResourceTemplates) != 1 {
		t.Fatalf("resource template unavailable: %s", templates.Body)
	}
	uri := site + restPrefix + "mesures/mesure-exemple?version=1"
	wire := rpc(h, "resources/read", map[string]string{"uri": uri})
	var result struct {
		Result mcp.ReadResourceResult `json:"result"`
	}
	if wire.Code != 200 || json.Unmarshal(wire.Body.Bytes(), &result) != nil || len(result.Result.Contents) != 1 {
		t.Fatalf("resource read failed: %s", wire.Body)
	}
	content := result.Result.Contents[0]
	var envelope output
	if content.URI != uri || content.MIMEType != "application/json" || json.Unmarshal([]byte(content.Text), &envelope) != nil {
		t.Fatalf("invalid resource data: %+v", content)
	}
	if got, _ := answerAt(envelope.Data, "/versionDemandee"); got != "mesure-exemple-v1" {
		t.Errorf("unexpected historical version: %v", got)
	}
}

func TestResourceRequestOnlyAcceptsPublicCorpusAndMeasureRoutes(t *testing.T) {
	for _, address := range []string{
		"file:///var/www/html/index.html", site + "/api/v1/mesures/../corpus",
		site + restPrefix + "mesures/%2e%2e", site + restPrefix + "mesures/fiche?version=1&version=2",
		site + restPrefix + "corpus?autre=1", "https://polradar.fr.example.org/api/v1/corpus",
	} {
		if _, _, ok := publicResourceRequest(address); ok {
			t.Errorf("unexpected resource route: %s", address)
		}
	}
}
