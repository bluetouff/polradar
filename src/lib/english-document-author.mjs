const authorLabels = new Map([
  ['Document de parti', 'Party document'],
  ['Gouvernement français', 'French government'],
  ['AFP, publié par TV5MONDE', 'AFP, published by TV5MONDE'],
  ['AFP, publiée par TV5MONDE', 'AFP, published by TV5MONDE'],
  ['Le Parisien avec AFP', 'Le Parisien with AFP'],
  ['Ifop pour le Medef', 'Ifop for Medef'],
  [
    'Élabé, notice déposée auprès de la Commission des sondages',
    'Élabé, notice filed with the French Polling Commission',
  ],
  [
    'Les Écologistes et Marine Tondelier',
    'Les Écologistes and Marine Tondelier',
  ],
  ['OFGL et DGCL', 'OFGL and DGCL'],
  ['Campagne Marine Le Pen 2027', 'Marine Le Pen’s 2027 campaign'],
  ['Campagne de Gabriel Attal', 'Gabriel Attal’s campaign'],
  ['Campagne Olivier Becht', 'Olivier Becht’s campaign'],
  [
    'Campagne Dieudonné et Francis Lalanne',
    'Dieudonné and Francis Lalanne’s campaign',
  ],
  ['Collectif Handicaps et CFHE', 'Collectif Handicaps and CFHE'],
  ['Parti socialiste et HES-LGBTI+', 'Parti socialiste and HES-LGBTI+'],
  [
    'ADN Tourisme, ANETT, Confédération des Acteurs du Tourisme et INNTO France',
    'ADN Tourisme, ANETT, Confédération des Acteurs du Tourisme and INNTO France',
  ],
  [
    'La France insoumise, campagne Jean-Luc Mélenchon 2027',
    'La France insoumise, Jean-Luc Mélenchon’s 2027 campaign',
  ],
  [
    'Parti communiste français · section de Loos',
    'French Communist Party, Loos branch',
  ],
  [
    'Rassemblement national · lettre signée Marine Le Pen',
    'Rassemblement national · Letter signed by Marine Le Pen',
  ],
  [
    'Ministère de la Transition écologique',
    'Ministry for the Ecological Transition',
  ],
  ['Commission européenne', 'European Commission'],
  ['Conseil de l’Union européenne', 'Council of the European Union'],
  ['Conseil constitutionnel', 'Constitutional Council'],
  [
    'Conseil économique, social et environnemental',
    'Economic, Social and Environmental Council',
  ],
  ['Présidence de la République', 'French Presidency'],
  ['Équipe de France olympique', 'French Olympic team'],
  ['Ville de Saint-Ouen-sur-Seine', 'City of Saint-Ouen-sur-Seine'],

  ['Campagne Mélenchon 2027', 'Mélenchon’s 2027 campaign'],
  ['Campagne Francis Lalanne', 'Francis Lalanne’s campaign'],
  ['Campagne Anasse Kazib 2027', 'Anasse Kazib’s 2027 campaign'],
  [
    'Éric Zemmour · vidéo CNews et Europe 1',
    'Éric Zemmour · video from CNews and Europe 1',
  ],
  ['Marine Le Pen, reprise de LCI', 'Marine Le Pen · clip from LCI'],
  [
    'LCI · vidéo publiée par Gabriel Attal',
    'LCI · video posted by Gabriel Attal',
  ],
  [
    'LCI (rediffusion par le Rassemblement national)',
    'LCI (rebroadcast by Rassemblement national)',
  ],
  [
    'LCI · Restos du Cœur (rediffusion par le RN)',
    'LCI · Restos du Cœur (rebroadcast by the RN)',
  ],
  [
    'Jean-Luc Mélenchon, reprise de franceinfo',
    'Jean-Luc Mélenchon · clip from franceinfo',
  ],
  ['Équipe de campagne de Delphine Batho', 'Delphine Batho’s campaign team'],
  ['Équipe de campagne d’Édouard Philippe', 'Édouard Philippe’s campaign team'],
  ['Assemblée nationale', 'National Assembly'],
  ['Commission des sondages', 'French Polling Commission'],
  ['Études économiques de BNP Paribas', 'BNP Paribas Economic Research'],
  [
    'Parti communiste français, section de Loos',
    'French Communist Party, Loos branch',
  ],
  [
    'Fayard, extrait diffusé par Numilog',
    'Fayard, excerpt distributed by Numilog',
  ],
  ['Ministère de l’Intérieur', 'Ministry of the Interior'],
  ['LCI et Les Restos du Cœur', 'LCI and Les Restos du Cœur'],
  ['BFMTV et RMC', 'BFMTV and RMC'],
  ['BFMTV et Le Figaro', 'BFMTV and Le Figaro'],
  ['SQOOL TV et Les Indécis', 'SQOOL TV and Les Indécis'],
  [
    'ADN Tourisme, ANETT, CAT et INNTO France',
    'ADN Tourisme, ANETT, CAT and INNTO France',
  ],
  ['Site de campagne de David Saforcada', 'David Saforcada’s campaign website'],
  ['Éric Zemmour · chaîne de campagne', 'Éric Zemmour’s campaign channel'],
  ['Campagne de Francis Lalanne', 'Francis Lalanne’s campaign'],
  [
    'Site de campagne de Rémi Revillon d’Apreval',
    'Rémi Revillon d’Apreval’s campaign website',
  ],
  ['Site de campagne de Serge Tinland', 'Serge Tinland’s campaign website'],
  ['Campagne de Raphaël Glucksmann', 'Raphaël Glucksmann’s campaign'],
  ['Campagne de Marine Le Pen', 'Marine Le Pen’s campaign'],
  ['Marine Le Pen · chaîne officielle', 'Marine Le Pen’s official channel'],
  ['Campagne de Fabien Roussel', 'Fabien Roussel’s campaign'],
  ['Marine Le Pen · chaîne de campagne', 'Marine Le Pen’s campaign channel'],
  ['Marine Le Pen · site de campagne', 'Marine Le Pen’s campaign website'],
  [
    'Jean-Luc Mélenchon · chaîne officielle',
    'Jean-Luc Mélenchon’s official channel',
  ],
  ['Campagne de Natacha Polony', 'Natacha Polony’s campaign'],
  [
    'Site de campagne de Bruno Retailleau',
    'Bruno Retailleau’s campaign website',
  ],
  [
    'Bruno Retailleau · site de campagne',
    'Bruno Retailleau’s campaign website',
  ],
  ['Campagne de Teddy Riner', 'Teddy Riner’s campaign'],
  ['Campagne de Jean-Luc Mélenchon', 'Jean-Luc Mélenchon’s campaign'],
  [
    'Antoine Waechter, Bruno Ladsous et Erwan Rohou, pour le Mouvement Écologiste Indépendant',
    'Antoine Waechter, Bruno Ladsous and Erwan Rohou, for the Mouvement Écologiste Indépendant',
  ],
  ['Campagne de Benoît Mathieu', 'Benoît Mathieu’s campaign'],
  ['Campagne de Bruno Retailleau', 'Bruno Retailleau’s campaign'],
  [
    'David Saforcada et L’Appel au Peuple',
    'David Saforcada and L’Appel au Peuple',
  ],
  [
    'Délégation française du groupe Patriotes pour l’Europe',
    'French delegation of the Patriots for Europe group',
  ],
  [
    'Démocratie Ouverte (ouvrage collectif coordonné par Armel Le Coz)',
    'Démocratie Ouverte (collective work edited by Armel Le Coz)',
  ],
  ['Francis Lalanne et Dieudonné', 'Francis Lalanne and Dieudonné'],
  [
    'Groupe Rassemblement national',
    'Rassemblement national parliamentary group',
  ],
  [
    'La France insoumise et Les Écologistes',
    'La France insoumise and Les Écologistes',
  ],
  [
    'Linda Kebbab, Bruno Pomart et Jean-Michel Fauvergue',
    'Linda Kebbab, Bruno Pomart and Jean-Michel Fauvergue',
  ],
  ['Marine Le Pen et Jordan Bardella', 'Marine Le Pen and Jordan Bardella'],
  [
    'Marine Le Pen et Jordan Bardella · Rassemblement national',
    'Marine Le Pen and Jordan Bardella · Rassemblement national',
  ],
  [
    'Nicolas Dupont-Aignan et Debout la France',
    'Nicolas Dupont-Aignan and Debout la France',
  ],
  [
    'Raphaël Glucksmann et Yannick Jadot',
    'Raphaël Glucksmann and Yannick Jadot',
  ],
  ['Reconquête, fédération des Deux-Sèvres', 'Reconquête, Deux-Sèvres branch'],
  ['Section PCF de la RATP', 'French Communist Party branch at the RATP'],
  [
    'Signataires Place publique et Place publique Jeunes',
    'Signatories from Place publique and Place publique Jeunes',
  ],
  ['Éric Darboux et Confluences', 'Éric Darboux and Confluences'],
  ['Éric Zemmour · CNews et Europe 1', 'Éric Zemmour · CNews and Europe 1'],
]);

/** @param {string} original */
export function englishDocumentAuthor(original) {
  return authorLabels.get(original) ?? original;
}
