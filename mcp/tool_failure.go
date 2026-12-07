package main

type toolFailureMetadata struct {
	Code      string `json:"code"`
	Action    string `json:"action"`
	Temporary bool   `json:"temporaire"`
	Revision  string `json:"revisionDuSite,omitempty"`
}

func (failure callFailure) metadata() toolFailureMetadata {
	switch failure {
	case invalidArguments:
		return toolFailureMetadata{Code: "parametre_invalide", Action: "corriger_arguments"}
	case revisionChanged:
		return toolFailureMetadata{Code: "revision_changee", Action: "reprendre_recherche"}
	case cursorRejected:
		return toolFailureMetadata{Code: "curseur_invalide", Action: "reprendre_recherche"}
	case dataUnavailable:
		return toolFailureMetadata{Code: "service_indisponible", Action: "reessayer", Temporary: true}
	case responseTooLarge:
		return toolFailureMetadata{Code: "taille_excessive", Action: "reduire_perimetre"}
	default:
		return toolFailureMetadata{Code: "appel_interrompu", Action: "reessayer", Temporary: true}
	}
}
