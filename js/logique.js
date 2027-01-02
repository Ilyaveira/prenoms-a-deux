import { plier } from './insee.js';

export const NOTES = [
  { id: 'adore', emoji: '💚', nom: 'J’adore', pts: 2 },
  { id: 'aime', emoji: '👍', nom: 'J’aime bien', pts: 1 },
  { id: 'ouvert', emoji: '🤔', nom: 'Pas fermé à l’idée', pts: 0 },
  { id: 'plutotpas', emoji: '😕', nom: 'Plutôt pas', pts: -1 },
  { id: 'non', emoji: '👎', nom: 'Non', pts: -2 },
  { id: 'veto', emoji: '⛔', nom: 'Véto', pts: -3 },
];
// « Neutre » n'est plus proposé, mais les votes déjà enregistrés restent lisibles tels quels.
const ANCIENNE = { id: 'neutre', emoji: '😐', nom: 'Neutre', pts: 0 };
export const NOTE = Object.fromEntries([...NOTES, ANCIENNE].map((n) => [n.id, n]));
export const GENRES = { G: 'Garçon', F: 'Fille', M: 'Mixte', '': 'Genre non précisé' };
export const autre = (qui) => (qui === 'p1' ? 'p2' : 'p1');
/** Deux premières lettres de chaque prénom, davantage si elles sont identiques (Marie, Marc → Mari, Marc). */
export function sigles([a, b]) {
  const x = [...a], y = [...b], c = (l, k) => l.slice(0, k).join('');
  let k = 2;
  while (plier(c(x, k)) === plier(c(y, k)) && k < Math.max(x.length, y.length)) k++;
  return [c(x, k), c(y, k)];
}
export const SEMAINE = 7 * 24 * 3600 * 1000;

export const idPrenom = (s) => plier(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Votes groupés : prenomId → { p1: [...], p2: [...] }, du plus ancien au plus récent. */
export function grouper(votes) {
  const m = new Map();
  for (const v of [...votes].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))) {
    if (!m.has(v.prenom)) m.set(v.prenom, { p1: [], p2: [] });
    m.get(v.prenom)[v.qui]?.push(v);
  }
  return m;
}

/** Situation d'un prénom vue par `moi`. Le vote de l'autre est masqué tant que je n'ai pas
 *  voté, et à nouveau quand mon vote est à refaire. */
export function situation(p, groupe, moi, semaines, maintenant = Date.now()) {
  const g = groupe || { p1: [], p2: [] };
  const mien = g[moi].at(-1) || null, sien = g[autre(moi)].at(-1) || null;
  const aRefaire = !!mien && maintenant - mien.at > semaines * SEMAINE;
  const visible = !!mien && !aRefaire;
  return { mien, sien: visible ? sien : null, sienExiste: !!sien, visible, aRefaire, categorie: categorie(p, mien, sien, visible) };
}

/** Une seule catégorie par prénom : les vues de synthèse ne se recouvrent pas. */
function categorie(p, mien, sien, visible) {
  if (p.archive) return 'archive';
  if (mien?.note === 'veto') return 'veto';
  if (!mien) return 'amoi';
  if (!sien) return 'alautre';
  if (!visible) return 'masque';
  if (sien.note === 'veto') return 'veto';
  const a = NOTE[mien.note].pts, b = NOTE[sien.note].pts;
  if (a > 0 && b > 0) return 'consensus';
  if (a * b < 0) return 'desaccord';
  return 'tiede';
}
/** Vrai si le dernier vote de l'un ou de l'autre est un véto, masqué ou non. */
export const aVeto = (groupe) => !!groupe && ['p1', 'p2'].some((q) => groupe[q].at(-1)?.note === 'veto');
export const score = (s) => (s.mien && s.sien ? NOTE[s.mien.note].pts + NOTE[s.sien.note].pts : null);

/** Découpe une liste collée : lignes, virgules ou points-virgules, puces et parenthèses ignorées. */
export function lireListe(texte) {
  const vus = new Set(), out = [];
  for (const brut of texte.split(/[\n,;]+/)) {
    const s = brut.replace(/\([^)]*\)/g, '').replace(/^[\s\-•*–\d.)]+/, '').replace(/[\s.]+$/, '').replace(/\s+/g, ' ');
    const id = idPrenom(s);
    if (!id || s.length > 60 || vus.has(id)) continue;
    vus.add(id);
    out.push({ id, prenom: s[0].toLocaleUpperCase('fr') + s.slice(1) });
  }
  return out;
}
export const lireTags = (s) => [...new Set(String(s).split(',').map((x) => x.trim()).filter(Boolean))];

const cel = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
export const versCSV = (lignes) => '\ufeff' + lignes.map((l) => l.map(cel).join(';')).join('\r\n');

// --- Synchronisation : code secret, invitation, configuration Firebase
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export const genererCode = () => [...crypto.getRandomValues(new Uint8Array(26))].map((o) => ALPHABET[o & 31]).join('');

export function lireConfigFirebase(texte) {
  const f = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'appId']) {
    const m = texte.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) f[k] = m[1];
  }
  return f.apiKey && f.projectId ? f : null;
}
export function creerInvitation({ firebase, code, profils }) {
  const o = new TextEncoder().encode(JSON.stringify({ f: firebase, c: code, p: profils }));
  return 'PRENOMS-' + btoa(String.fromCharCode(...o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function lireInvitation(texte) {
  try {
    const b = texte.match(/PRENOMS-([\w-]+)/)[1].replace(/-/g, '+').replace(/_/g, '/');
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))));
    if (!o.f?.apiKey || !o.f?.projectId || !/^[a-z0-9]{20,}$/.test(o.c) || o.p?.length !== 2) return null;
    return { firebase: o.f, code: o.c, profils: o.p.map(String) };
  } catch { return null; }
}

/** Contrôle d'un fichier de sauvegarde avant import. */
export function lireSauvegarde(texte) {
  const d = JSON.parse(texte);
  if (d.format !== 'prenoms-a-deux' || !Array.isArray(d.prenoms)) throw new Error('Ce fichier n’est pas une sauvegarde de l’app.');
  const str = (x) => (typeof x === 'string' ? x : '');
  const url = (x) => (/^https:\/\//.test(str(x)) ? x : '');
  const connus = (p) => (Array.isArray(p.connus) ? p.connus.filter((c) => str(c?.nom)).slice(0, 20).map((c) => ({ nom: c.nom, desc: str(c.desc), url: url(c.url) })) : []);
  const refs = (p) => (Array.isArray(p.refs) ? p.refs.filter((c) => url(c?.url)).slice(0, 10).map((c) => ({ nom: str(c.nom), url: c.url })) : []);
  const prenoms = d.prenoms.filter((p) => idPrenom(str(p.prenom))).map((p) => ({
    id: idPrenom(p.prenom), prenom: p.prenom.slice(0, 60), genre: ['G', 'F', 'M'].includes(p.genre) ? p.genre : '',
    origine: str(p.origine), signification: str(p.signification), personnes: str(p.personnes), notes: str(p.notes),
    source: str(p.source), variantes: str(p.variantes), tags: Array.isArray(p.tags) ? p.tags.map(String) : [], connus: connus(p), refs: refs(p),
    archive: p.archive === true, ...(p.lot === 'insee' ? { lot: 'insee' } : {}), cree: Number.isInteger(p.cree) ? p.cree : Date.now(),
  }));
  const votes = (d.votes || []).filter((v) => /^[\w-]{8,}$/.test(v.id) && v.prenom && ['p1', 'p2'].includes(v.qui) && NOTE[v.note] && Number.isInteger(v.at))
    .map((v) => ({ id: v.id, prenom: String(v.prenom), qui: v.qui, note: v.note, commentaire: str(v.commentaire).slice(0, 1000), at: v.at }));
  return { prenoms, votes, enrichir: d.enrichir === true };
}

/** Champs vides d'une fiche que le fichier importé peut remplir. Rien de déjà renseigné n'est touché. */
export function champsManquants(fiche, p) {
  const v = {};
  for (const k of ['origine', 'signification', 'personnes', 'notes', 'source', 'variantes']) if (!fiche[k] && p[k]) v[k] = p[k];
  for (const k of ['connus', 'refs']) if (!fiche[k]?.length && p[k].length) v[k] = p[k];
  return v;
}
