# Radar · dernière vague et déclenchement

La règle locale `lead` est relue à l’ouverture. Aucun abonnement ni envoi de fond. L’ancien état `status` sur le web et `resume.etat` dans le MCP concerne toujours la présence d’anciennes avances dans la fenêtre. Les événements v1 conservent leur date et leurs pièces, même après inversion. La vérification ne réécrit ni l’alerte locale ni une édition antérieure. Le passage à la nouvelle lecture peut signaler une alerte modifiée. Seul un geste du lecteur l’acquitte.

**Convergence-v2**. Lire `actuel` dans l’export JSON de la vue ou `resume.actuel` dans `radar_watch`. La date de rejeu optionnelle `date` limite les publications et les fins de terrain incluses. La fenêtre compte 7, 30 ou 90 jours civils inclus, depuis `debut` jusqu’à `arret`. Les documents sont ceux de la révision interrogée. Un rejeu par date de publication ne reconstitue pas les corrections éditoriales d’une autre révision. Pour cela utiliser l’édition archivée.

Pour chaque liste complète de premier tour incluant A et B, la clé de série distingue question, population, base, recueil et scénario selon le registre de comparabilité du Radar. L’identifiant de candidat est canonique. Les équivalences revues conservent leur périmètre et leur condition de contrôle. Les critères `exact`, `equivalence`, `attestation` renvoient à `methods` dans `/api/radar/analyses.json`. Les éditions dépourvues de clé ne peuvent établir une convergence. Leurs références sont dans `horsPerimetre`. Ne pas additionner les groupes, y compris quand une personne a répondu à plusieurs listes.

Par institut canonique, retenir la dernière fin de terrain publiée avant toute sélection de signe. À date identique les copies de la même paire chiffrée comptent une fois. Deux paires de scores incompatibles, une censure ou un manque empêchent de trancher. Chaque pièce conserve son écart A moins B en points, éventuellement nul ou indisponible. `total` est la somme des favorables, contraires, égalités et indéterminés. Sous le minimum, la lecture est insuffisante. Au seuil ou au-dessus, la convergence exige l’unanimité en faveur de A. Les autres cas sont contraire, égalité, indéterminé ou mixte. Les groupes multiples restent séparés. Aucune probabilité ni significativité déduite.

Exemple de requête de lecture, dont la réponse dépend de la révision.

```json
{
  "mode": "analyses",
  "vue": "alertes",
  "regle": "lead",
  "candidat": "melenchon",
  "adversaire": "lisnard",
  "minimum": 2,
  "jours": 30,
  "date": "2026-12-12"
}
```

Dans la fixture fictive, les pièces x1 et y1 déclenchent l’événement du 2 décembre. Au 12, x2 et y2 donnent respectivement −6 et −8 points. Les deux instituts sont désormais contraires.

Les autres règles gardent leurs horloges. `gap` constate un écart strictement inférieur au seuil dans la fenêtre, `duel` la première publication du corpus, `claim` la contradiction d’une affirmation précédemment vérifiée. Les changements d’écart utilisent les paires documentées, la robustesse montre l’effet des exclusions. La solidité distingue certitude, mobilisation, abstention, absence de choix, vote déclaré et préférence.

Dans la chronologie, les pièces sont ordonnées par publication puis identifiant. Les événements sont affichés du plus récent au plus ancien. À date égale, les groupes suivent l’ordre inverse de leur première pièce, comme dans la pagination du MCP. L’ordre de lecture est calculé sur une copie de l’historique.

Le paramètre facultatif `depuis` borne l’historique des quatre règles à partir de la date de publication indiquée, incluse. Il ne modifie ni les dates de terrain du calcul, ni la lecture courante, ni le suivi local. Le lien du MCP conserve cette borne. « Voir tout l’historique » la retire sans changer les autres paramètres. La lecture JSON d’une avance indique `depuis` lorsque ce filtre est actif.
