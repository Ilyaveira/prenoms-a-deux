// Fréquences INSEE. Règle d'or : une valeur absente reste `null` (« non communiqué »), jamais 0.

/** Forme de comparaison : sans accents, en majuscules. « Étienne » et « ETIENNE » → « ETIENNE ». */
export function plier(s) {
  return String(s).trim().replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/[’‘]/g, "'")
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toUpperCase();
}

/** Clé de rapprochement d'orthographes proches (Silas/Sylas). Sert à suggérer, jamais à additionner. */
export function cleProche(s) {
  return plier(s).replace(/[^A-Z]/g, '').replace(/PH/g, 'F').replace(/TH/g, 'T')
    .replace(/Y/g, 'I').replace(/K/g, 'C').replace(/(.)\1+/g, '$1');
}

export function indexer(data) {
  const parNom = new Map(), parCle = new Map();
  for (const l of data.lignes) {
    const [graphie, sexe, vals, an, val] = l.split(';');
    const v = vals ? vals.split(',').map((x) => (x === '' ? null : +x)) : data.annees.map(() => null);
    const nom = plier(graphie);
    if (!parNom.has(nom)) {
      parNom.set(nom, { G: [], F: [] });
      const c = cleProche(graphie);
      parCle.set(c, [...(parCle.get(c) || []), nom]);
    }
    parNom.get(nom)[sexe === '1' ? 'G' : 'F'].push({ graphie, v, ancien: an ? { an: +an, val: +val } : null });
  }
  return { annees: data.annees, edition: data.edition, parNom, parCle, rangs: { G: classer(parNom, 'G', NB_RANG), F: classer(parNom, 'F', NB_RANG) }, rangsAn: { G: classer(parNom, 'G', 1), F: classer(parNom, 'F', 1) } };
}

/** Classement par sexe sur les `n` dernières années, accentuations réunies : nom → { rang, total }.
 *  Calculé ici à partir des effectifs arrondis ; à égalité, même rang. */
export const NB_RANG = 5, RANG_MAX = 500;
function classer(parNom, sexe, n) {
  const l = [];
  for (const [nom, e] of parNom) {
    const total = e[sexe].reduce((a, g) => a + somme(g.v.slice(-n)), 0);
    if (total) l.push({ nom, total });
  }
  l.sort((a, b) => b.total - a.total || (a.nom < b.nom ? -1 : 1));
  const m = new Map();
  let rang = 0;
  l.forEach((x, i) => { if (!i || x.total !== l[i - 1].total) rang = i + 1; m.set(x.nom, { rang, total: x.total }); });
  return m;
}

/** Rang d'un prénom ; null au-delà de RANG_MAX, où l'arrondi brouille trop l'ordre. */
const borner = (r) => (r && r.rang <= RANG_MAX ? r : null);
export const rang = (idx, prenom, sexe) => borner(idx.rangs[sexe].get(plier(prenom)));
/** Même chose sur la dernière année seule : c'est le rang affiché à côté des naissances de l'année. */
export const rangAn = (idx, prenom, sexe) => borner(idx.rangsAn[sexe].get(plier(prenom)));

/** Les n prénoms les plus donnés de chaque sexe, avec leur accentuation la plus fréquente.
 *  Un prénom présent dans les deux classements est mixte. */
export function plusDonnes(idx, n) {
  const m = new Map();
  for (const s of ['G', 'F']) for (const [nom, { rang: r }] of idx.rangs[s]) {
    if (r > n) break;
    if (m.has(nom)) { m.get(nom).genre = 'M'; continue; }
    const g = [...idx.parNom.get(nom)[s]].sort((a, b) => somme(b.v.slice(-NB_RANG)) - somme(a.v.slice(-NB_RANG)))[0];
    m.set(nom, { graphie: g.graphie, genre: s });
  }
  return [...m.values()];
}

function serie(graphies, annees) {
  if (!graphies.length) return null;
  const total = annees.map((_, i) => {
    const connus = graphies.map((g) => g.v[i]).filter((x) => x !== null);
    return connus.length ? connus.reduce((a, b) => a + b, 0) : null;
  });
  let dernier = null;
  total.forEach((val, i) => { if (val !== null) dernier = { an: annees[i], val }; });
  if (!dernier) {
    const an = Math.max(...graphies.map((g) => g.ancien.an));
    dernier = { an, val: graphies.filter((g) => g.ancien.an === an).reduce((a, g) => a + g.ancien.val, 0) };
  }
  const recentes = graphies.filter((g) => g.v.some((x) => x !== null))
    .sort((a, b) => somme(b.v) - somme(a.v));
  return { total, recent: total.some((x) => x !== null), derniere: total[total.length - 1], dernier, graphies: recentes, tendance: tendance(total) };
}
const somme = (v) => v.reduce((a, b) => a + (b || 0), 0);

/** Moyenne des 3 dernières années contre les 3 précédentes. Refuse de conclure sur de petits effectifs. */
export function tendance(total) {
  const six = total.slice(-6);
  if (six.length < 6 || six.includes(null)) return null;
  const avant = somme(six.slice(0, 3)) / 3, apres = somme(six.slice(3)) / 3;
  if (Math.min(avant, apres) < 20) return null; // l'arrondi à 5 pèse trop
  const pct = Math.round((apres / avant - 1) * 100);
  return { pct, sens: pct >= 10 ? 'hausse' : pct <= -10 ? 'baisse' : 'stable' };
}

/** { G, F } : série par sexe, ou null si l'INSEE n'a jamais rien publié depuis 1900. */
export function frequence(idx, prenom) {
  const e = idx.parNom.get(plier(prenom)) || { G: [], F: [] };
  return { G: serie(e.G, idx.annees), F: serie(e.F, idx.annees) };
}

/** Sexes à montrer : celui de la fiche, plus l'autre dès que l'INSEE a publié un chiffre récent. */
export function sexesAffiches(genre, f) {
  if (genre === 'M') return ['G', 'F'];
  if (genre === 'G') return f.F?.recent ? ['G', 'F'] : ['G'];
  if (genre === 'F') return f.G?.recent ? ['F', 'G'] : ['F'];
  const vus = ['G', 'F'].filter((s) => f[s]?.recent);
  return vus.length ? vus : ['G', 'F'];
}

/** Valeur de tri et de filtre : dernière année, pour le genre de la fiche (somme si mixte ou inconnu). */
export function valeurTri(genre, f) {
  const l = (genre === 'G' || genre === 'F' ? [genre] : ['G', 'F']).map((s) => f[s]?.derniere ?? null).filter((x) => x !== null);
  return l.length ? somme(l) : null;
}

export function orthographesProches(idx, prenom, manuelles = []) {
  const moi = plier(prenom);
  const noms = new Set([...(idx.parCle.get(cleProche(prenom)) || []), ...manuelles.map(plier)]);
  noms.delete(moi); noms.delete('');
  return [...noms].map((nom) => ({ nom, f: frequence(idx, nom) }))
    .filter((x) => x.f.G?.recent || x.f.F?.recent || manuelles.some((m) => plier(m) === x.nom));
}

export const TRANCHES = [
  { id: 'nc', nom: 'Non communiqué', test: (v) => v === null },
  { id: 't1', nom: 'Moins de 50', test: (v) => v !== null && v < 50 },
  { id: 't2', nom: 'De 50 à 199', test: (v) => v >= 50 && v < 200 },
  { id: 't3', nom: 'De 200 à 999', test: (v) => v >= 200 && v < 1000 },
  { id: 't4', nom: '1 000 et plus', test: (v) => v >= 1000 },
];
