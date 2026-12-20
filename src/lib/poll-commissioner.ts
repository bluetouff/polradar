const englishNames = new Map([
  [
    'Association de la Presse Présidentielle',
    'Association of Presidential Reporters',
  ],
  ['BFMTV et La Tribune Dimanche', 'BFMTV and La Tribune Dimanche'],
  ['Backbone et Le Figaro', 'Backbone and Le Figaro'],
  [
    'Backbone, Public Sénat, la Presse Régionale et Le Nouvel Obs',
    'Backbone, Public Sénat, the regional press and Le Nouvel Obs',
  ],
  [
    'CEVIPOF, Le Monde, Fondation Jean Jaurès et Institut Montaigne',
    'CEVIPOF, Le Monde, Fondation Jean Jaurès and Institut Montaigne',
  ],
  [
    'CNews, Europe 1 et Le Journal du Dimanche',
    'CNews, Europe 1 and Le Journal du Dimanche',
  ],
  ['Challenges, M6 et RTL', 'Challenges, M6 and RTL'],
  ['CommStrat et L’Opinion', 'CommStrat and L’Opinion'],
  ['LCI et Le Figaro', 'LCI and Le Figaro'],
  ['LCI et Sud Radio', 'LCI and Sud Radio'],
  ['LCI, Le Figaro et Sud Radio', 'LCI, Le Figaro and Sud Radio'],
  ['LCI, le Figaro et Sud Radio', 'LCI, Le Figaro and Sud Radio'],
  ['Le Figaro Immobilier et Franceinfo', 'Le Figaro Immobilier and Franceinfo'],
  ['Le Figaro Magazine et Sud Radio', 'Le Figaro Magazine and Sud Radio'],
  ['Le Figaro et Backbone', 'Le Figaro and Backbone'],
  ['Le Figaro et Sud Radio', 'Le Figaro and Sud Radio'],
  ['Le Figaro, avec Backbone', 'Le Figaro, with Backbone'],
  [
    'Le Parisien, avec CESI École d’ingénieurs',
    'Le Parisien, with CESI engineering school',
  ],
  ['Les Echos et Radio Classique', 'Les Echos and Radio Classique'],
  ['Les Échos et Radio Classique', 'Les Échos and Radio Classique'],
  ['L’Opinion et Sud Radio', 'L’Opinion and Sud Radio'],
  ['M6 et RTL', 'M6 and RTL'],
  ['M6, RTL et L’Express', 'M6, RTL and L’Express'],
  [
    'Mascaret, Public Sénat et presse régionale',
    'Mascaret, Public Sénat and the regional press',
  ],
  ['Paris Match et Sud Radio', 'Paris Match and Sud Radio'],
  ['Public Sénat et presse régionale', 'Public Sénat and the regional press'],
  [
    'Public Sénat, la Presse Régionale et Le Nouvel Obs',
    'Public Sénat, the regional press and Le Nouvel Obs',
  ],
  [
    'Public Sénat, la Presse Régionale et Le Nouvel Obs, avec Mascaret',
    'Public Sénat, the regional press and Le Nouvel Obs, with Mascaret',
  ],
  ['RCF Notre Dame et La Vie', 'RCF Notre Dame and La Vie'],
  [
    'RTL et l’Observatoire santé PRO BTP',
    'RTL and the PRO BTP Health Observatory',
  ],
  [
    'Razel-Bec Fayat, en partenariat avec Régions Magazine',
    'Razel-Bec Fayat, in partnership with Régions Magazine',
  ],
  ['Région Occitanie', 'Occitanie regional council'],
  ['Sud Radio et Le Figaro', 'Sud Radio and Le Figaro'],
  ['Sud Radio et Le Figaro Magazine', 'Sud Radio and Le Figaro Magazine'],
  ['TF1-LCI, Le Figaro et Sud Radio', 'TF1-LCI, Le Figaro and Sud Radio'],
  [
    'Vae Solis, en partenariat avec Le Figaro',
    'Vae Solis, in partnership with Le Figaro',
  ],
  ['Verisure et Le Figaro', 'Verisure and Le Figaro'],
  ['la Fédération française du bâtiment', 'the French Building Federation'],
]);

export function pollCommissioner(name: string, language: 'en' | 'fr') {
  return language === 'en' ? (englishNames.get(name) ?? name) : name;
}
