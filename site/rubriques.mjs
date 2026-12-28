/**
 * @typedef {{id:string, title:string, ink:string, pale:string, path:string}} Rubrique
 * @typedef {{id?:string, title?:string, topics:object[]}} Groupe
 */

// Ordre de navigation, encres sur papier clair et sombre, dessin sur 24 × 24.
export const rubriques = [
  {
    id: 'politique', title: 'Politique', ink: '#963e30', pale: '#e6a38a',
    path: 'M2 9L12 3l10 6H2ZM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18'
  },
  {
    id: 'elections', title: 'Élections', ink: '#993951', pale: '#eca0ae',
    path: 'M3 12h18v9H3zM7 9h10M8 5l7-3 2 5-7 3zM9 16l2 2 4-4'
  },
  {
    id: 'europe', title: 'Europe', ink: '#444d88', pale: '#b8c4fa',
    path: 'M12.0 0.6L12.5 1.8L13.8 1.9L12.8 2.8L13.1 4.1L12.0 3.3L10.9 4.1L11.2 2.8L10.2 1.9L11.5 1.8ZM16.8 1.8L17.2 3.1L18.6 3.2L17.5 4.0L17.9 5.3L16.8 4.6L15.6 5.3L16.0 4.0L14.9 3.2L16.3 3.1ZM20.2 5.3L20.7 6.6L22.1 6.7L21.0 7.5L21.4 8.8L20.2 8.1L19.1 8.8L19.4 7.5L18.4 6.7L19.7 6.6ZM21.5 10.1L22.0 11.3L23.3 11.4L22.3 12.3L22.6 13.6L21.5 12.8L20.4 13.6L20.7 12.3L19.7 11.4L21.0 11.3ZM20.2 14.8L20.7 16.1L22.1 16.2L21.0 17.0L21.4 18.3L20.2 17.6L19.1 18.3L19.4 17.0L18.4 16.2L19.7 16.1ZM16.8 18.3L17.2 19.6L18.6 19.6L17.5 20.5L17.9 21.8L16.8 21.0L15.6 21.8L16.0 20.5L14.9 19.6L16.3 19.6ZM12.0 19.6L12.5 20.8L13.8 20.9L12.8 21.8L13.1 23.1L12.0 22.3L10.9 23.1L11.2 21.8L10.2 20.9L11.5 20.8ZM7.3 18.3L7.7 19.6L9.1 19.6L8.0 20.5L8.4 21.8L7.3 21.0L6.1 21.8L6.5 20.5L5.4 19.6L6.8 19.6ZM3.8 14.8L4.3 16.1L5.6 16.2L4.6 17.0L4.9 18.3L3.8 17.6L2.6 18.3L3.0 17.0L1.9 16.2L3.3 16.1ZM2.5 10.1L3.0 11.3L4.3 11.4L3.3 12.3L3.6 13.6L2.5 12.8L1.4 13.6L1.7 12.3L0.7 11.4L2.0 11.3ZM3.8 5.3L4.3 6.6L5.6 6.7L4.6 7.5L4.9 8.8L3.8 8.1L2.6 8.8L3.0 7.5L1.9 6.7L3.3 6.6ZM7.2 1.8L7.7 3.1L9.1 3.2L8.0 4.0L8.4 5.3L7.2 4.6L6.1 5.3L6.5 4.0L5.4 3.2L6.8 3.1Z'
  },
  {
    id: 'international', title: 'International', ink: '#24616b', pale: '#90cdd2',
    path: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20M4 6q8 3 16 0M4 18q8-3 16 0'
  },
  {
    id: 'justice', title: 'Justice', ink: '#744567', pale: '#dbafd1',
    path: 'M12 2v19M7 21h10M4 6h16M5 6l-4 9q4 5 8 0L5 6M1 15h8M19 6l-4 9q4 5 8 0l-4-9M15 15h8'
  },
  {
    id: 'securite', title: 'Sécurité', ink: '#37536d', pale: '#a6c6e2',
    path: 'M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3ZM12 6v12M7 10h10'
  },
  {
    id: 'economie', title: 'Économie', ink: '#805514', pale: '#e8c57d',
    path: 'M3 3v18h19M6 15l5-6 4 3 6-8M16 4h5v5M7 19v-1m5 1v-5m5 5v-4'
  },
  {
    id: 'ruralite', title: 'Ruralité', ink: '#746022', pale: '#d9c583',
    path: 'M12 22V9M12 9Q8 6 12 1q4 5 0 8ZM12 13Q5 13 5 6q7 1 7 7Zm0 6q-7 0-7-6 7 1 7 6Zm0-6q7 0 7-7-7 1-7 7Zm0 6q7 0 7-6-7 1-7 6Z'
  },
  {
    id: 'environnement', title: 'Environnement', ink: '#416338', pale: '#b4d297',
    path: 'M5 18C0 4 15 8 21 2c0 14-4 21-16 16ZM2 22L17 8m-6 5v-3m0 3h5'
  },
  {
    id: 'societe', title: 'Société', ink: '#914b60', pale: '#e4adbb',
    path: 'M8 10a4 4 0 1 0 0-8 4 4 0 1 0 0 8ZM1 21v-2a7 6 0 0 1 14 0v2ZM15 4a4 4 0 0 1 0 8m2 2q6 0 6 7h-5'
  },
  {
    id: 'sante', title: 'Santé', ink: '#236b5e', pale: '#95d5bf',
    path: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z'
  },
  {
    id: 'education', title: 'Éducation', ink: '#365882', pale: '#abc8f1',
    path: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 9l4 1m6 0 4-1M5 13l4 1m6 0 4-1'
  },
  {
    id: 'culture', title: 'Culture', ink: '#9a5024', pale: '#efb58f',
    path: 'M3 2h18v4H3zM6 10a2 2 0 1 1 2-2v11m10-9a2 2 0 1 0-2-2v11M12 10v9M6 22h12'
  },
  {
    id: 'sciences', title: 'Sciences', ink: '#685284', pale: '#cdb9ef',
    path: 'M3 4C8-1 26 16 21 20S-2 8 3 4ZM3 20C-2 16 16-1 21 4S8 25 3 20ZM10.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0'
  }
];

const aliases = {
  politique: 'institution|gouvernement|assemblee|parlement|politique francaise|politique nationale|parti|vie politique|politique interieure|politique et institution|politique et election',
  elections: 'election presidentielle|presidentielle|presidentielle 2027|election 2027|campagne electorale|scrutin|elections et sondages|sondage|vote|electoral|municipale|legislative|election municipale|election legislative',
  europe: 'ue|union europeenne|bruxelles|commission europeenne|parlement europeen|conseil europeen|politique europeenne|europe et union europeenne|europe et ue',
  international: 'monde|etranger|diplomatie|geopolitique|defense|guerre|conflit|armee|relation internationale|affaire etrangere|politique internationale|securite internationale|international et diplomatie|international et defense|monde et diplomatie|international et europe',
  justice: 'justice et liberte|droit|liberte|liberte publique|proces|tribunal|droit et liberte|liberte et justice|justice et droit|magistrature',
  securite: 'immigration|migration|frontiere|asile|insecurite|police|delinquance|terrorisme|fait divers|criminalite|securite et immigration|immigration et securite|ordre public|securite interieure|politique migratoire|flux migratoire|securite et fait diver',
  economie: 'energie|industrie|finance|budget|emploi|travail|entreprise|pouvoir d achat|fiscalite|economie et energie|economie et industrie|economie et finance|economie industrie et energie|nucleaire|electricite|energie et industrie|industrie et energie|energie et economie|marche|inflation',
  ruralite: 'agriculture|agriculteur|agricole|elevage|peche|terroir|campagne francaise|monde rural|agriculture et ruralite|ruralite et agriculture|agriculture et peche|agriculture elevage et peche|peche maritime|agriculture et elevage',
  environnement: 'ecologie|climat|biodiversite|pollution|meteo|catastrophe naturelle|transition ecologique|climat et environnement|environnement et climat',
  societe: 'france|fr|france et territoire|territoire|region|vie quotidienne|famille|identite|religion|foi|tradition|logement|transport|demographie|media|sport|solidarite|debat de societe',
  sante: 'hopital|hopitaux|soin|medecine|sante publique|sante et medecine|sanitaire|epidemie',
  education: 'enseignement|ecole|universite|formation|education nationale|enseignement superieur|scolarite|education et jeunesse',
  culture: 'art|patrimoine|culture et patrimoine|cinema|musique|livre|histoire|litterature|spectacle',
  sciences: 'recherche|technologie|tech|numerique|ia|intelligence artificielle|espace|science et numerique|science et technologie|innovation|cybersecurite'
};

function normalize(value) {
  return String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/s\b/g, '');
}

const lookup = new Map();
for (const item of rubriques) {
  for (const name of [item.id, ...aliases[item.id].split('|')]) {
    const key = normalize(name);
    if (lookup.has(key) && lookup.get(key) !== item) throw new Error('Alias ambigu : ' + name);
    lookup.set(key, item);
  }
}

/** @param {Groupe[]} groups Groupes de rédaction, dans l’ordre de priorité de la une.
 * @param {(group:Groupe) => void} [onUnknown] Signaler les replis sans bloquer la parution.
 * @returns {Groupe[]} Rubriques canoniques dans l’ordre de première apparition.
 */
export function regrouper(groups, onUnknown) {
  const result = new Map();
  for (const group of groups) {
    const item = lookup.get(normalize(group.id)) ?? lookup.get(normalize(group.title));
    if (!item) onUnknown?.(group);
    const {id, title} = item ?? lookup.get('societe');
    if (!result.has(id)) result.set(id, {id, title, topics: []});
    result.get(id).topics.push(...group.topics);
  }
  return [...result.values()];
}
