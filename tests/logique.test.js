import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as I from '../js/insee.js';
import * as L from '../js/logique.js';
import { fusionner } from '../js/fiches.js';

const idx = I.indexer(JSON.parse(readFileSync(new URL('../data/insee.json', import.meta.url))));

test('INSEE : aucune valeur nulle, négative ou non arrondie à 5', () => {
  for (const e of idx.parNom.values()) for (const g of [...e.G, ...e.F]) for (const v of g.v) assert.ok(v === null || (v > 0 && v % 5 === 0));
});
test('INSEE : une année absente reste null, jamais 0', () => {
  const mini = I.indexer({ edition: 2025, annees: [2023, 2024, 2025], lignes: ['ÉMILE;1;10,,5', 'EMILE;1;5,,', 'ZOTIQUE;1;;1901;5'] });
  const f = I.frequence(mini, 'emile');
  assert.deepEqual(f.G.total, [15, null, 5]);
  assert.equal(f.F, null);
  assert.equal(f.G.graphies.length, 2);
  const z = I.frequence(mini, 'Zotique').G;
  assert.equal(z.recent, false); assert.deepEqual(z.dernier, { an: 1901, val: 5 }); assert.equal(z.derniere, null);
  assert.equal(I.valeurTri('G', f), 5); assert.equal(I.valeurTri('M', { G: null, F: null }), null);
});
test('orthographes proches rapprochées, pas additionnées', () => {
  assert.equal(I.cleProche('Philippe'), I.cleProche('Filipe'));
  assert.ok(I.orthographesProches(idx, 'Yanis').some((x) => x.nom === 'IANIS'));
  assert.notEqual(I.plier('Yanis'), I.plier('Ianis'));
});
test('tendance : seuils et petits effectifs', () => {
  assert.equal(I.tendance([5, 5, 5, 10, 10, 10]), null);
  assert.equal(I.tendance([100, 100, null, 100, 100, 100]), null);
  assert.equal(I.tendance([100, 100, 100, 130, 130, 130]).sens, 'hausse');
  assert.equal(I.tendance([100, 100, 100, 95, 105, 100]).sens, 'stable');
});
test('tranches : chaque valeur tombe dans une seule tranche', () => {
  for (const v of [null, 5, 45, 50, 195, 200, 995, 1000, 9000]) assert.equal(I.TRANCHES.filter((t) => t.test(v)).length, 1);
});

test('rang sur 5 ans : accentuations réunies, ex aequo, limite', () => {
  const mini = I.indexer({ edition: 2025, annees: [2020, 2021, 2022, 2023, 2024, 2025], lignes: ['ÉMILE;1;900,10,,5,,', 'EMILE;1;,5,,,,', 'ZOE;1;,20,,,,', 'ZOE;2;,30,,,,', 'ANA;1;,50,,,,', 'LOU;1;,5,,,,', 'VIEUX;1;900,,,,,'] });
  assert.deepEqual(I.rang(mini, 'Emile', 'G'), { rang: 2, total: 20 });
  assert.equal(I.rang(mini, 'Zoé', 'G').rang, 2); assert.equal(I.rang(mini, 'Lou', 'G').rang, 4); assert.equal(I.rang(mini, 'Vieux', 'G'), null);
  assert.deepEqual(I.plusDonnes(mini, 2).map((x) => x.graphie + x.genre), ['ANAG', 'ÉMILEG', 'ZOEM']);
});
test('les 200 plus donnés de chaque sexe', () => {
  const t = I.plusDonnes(idx, 200), n = (s) => t.filter((x) => x.genre === s || x.genre === 'M').length;
  assert.ok(n('G') >= 200 && n('F') >= 200); assert.equal(new Set(t.map((x) => L.idPrenom(x.graphie))).size, t.length);
});

const J = 24 * 3600 * 1000, now = 1e12;
const sit = (a, b, age = 1) => {
  const votes = [];
  if (a) votes.push({ id: 'a', prenom: 'x', qui: 'p1', note: a, at: now - age * J });
  if (b) votes.push({ id: 'b', prenom: 'x', qui: 'p2', note: b, at: now - J });
  return L.situation({}, L.grouper(votes).get('x'), 'p1', 8, now);
};
test('le vote de l’autre est masqué avant mon vote et à la réévaluation', () => {
  const s = sit(null, 'veto');
  assert.equal(s.categorie, 'amoi'); assert.equal(s.sien, null); assert.equal(s.sienExiste, true);
  assert.equal(sit('aime', 'veto', 60).categorie, 'masque'); assert.equal(sit('aime', 'veto', 60).sien, null);
  assert.equal(sit('aime', 'veto').categorie, 'veto');
});
test('catégories de synthèse', () => {
  assert.equal(sit('adore', 'aime').categorie, 'consensus');
  assert.equal(sit('aime', 'non').categorie, 'desaccord');
  assert.equal(sit('adore', 'plutotpas').categorie, 'desaccord');
  assert.equal(sit('aime', 'neutre').categorie, 'tiede');
  assert.equal(sit('adore', 'ouvert').categorie, 'tiede');
  assert.equal(sit('ouvert', 'non').categorie, 'tiede');
  assert.equal(sit('non', 'non').categorie, 'tiede');
  assert.equal(sit('aime', null).categorie, 'alautre');
  assert.equal(sit('veto', null).categorie, 'veto');
});
test('seul le dernier vote compte, l’historique reste', () => {
  const g = L.grouper([{ id: '2', prenom: 'x', qui: 'p1', note: 'non', at: 2 }, { id: '1', prenom: 'x', qui: 'p1', note: 'adore', at: 1 }]).get('x');
  assert.equal(g.p1.length, 2); assert.equal(g.p1.at(-1).note, 'non');
});
test('liste collée', () => {
  assert.deepEqual(L.lireListe('- jean-paul\n2. Zoé (préférée), zoe; élodie.').map((x) => x.prenom), ['Jean-paul', 'Zoé', 'Élodie']);
});
test('invitation et configuration Firebase', () => {
  const f = L.lireConfigFirebase('const firebaseConfig = {\n apiKey: "k-1",\n projectId: "p",\n appId: "1:2" };');
  const c = { firebase: f, code: L.genererCode(), profils: ['Zoé', 'Léo'] };
  assert.match(c.code, /^[a-z2-9]{26}$/);
  assert.deepEqual(L.lireInvitation('https://x.fr/#' + L.creerInvitation(c)), c);
  assert.equal(L.lireInvitation('n’importe quoi'), null); assert.equal(L.lireConfigFirebase('rien'), null);
});
test('sauvegarde : refuse un autre fichier, écarte les votes invalides', () => {
  assert.throws(() => L.lireSauvegarde('{}'));
  const d = L.lireSauvegarde(JSON.stringify({ format: 'prenoms-a-deux', prenoms: [{ prenom: 'Zoé' }], votes: [{ id: 'abcdefgh', prenom: 'zoe', qui: 'p3', note: 'aime', at: 1 }] }));
  assert.equal(d.prenoms[0].id, 'zoe'); assert.equal(d.votes.length, 0);
});
test('enrichissement : ne remplit que les champs vides, liens https seulement', () => {
  const d = L.lireSauvegarde(JSON.stringify({ format: 'prenoms-a-deux', enrichir: true, prenoms: [{ prenom: 'Zoé', origine: 'Grecque', signification: 'Vie', connus: [{ nom: 'A', url: 'javascript:alert(1)' }, { nom: 'B', url: 'https://x.fr' }], refs: [{ nom: 'W', url: 'https://w.fr' }, { url: 'ftp://x' }] }] }));
  assert.equal(d.enrichir, true); assert.equal(d.prenoms[0].connus[0].url, ''); assert.equal(d.prenoms[0].refs.length, 1);
  const v = L.champsManquants({ origine: 'À moi', connus: [] }, d.prenoms[0]);
  assert.deepEqual(Object.keys(v).sort(), ['connus', 'refs', 'signification']);
});

test('Sigles : deux lettres, davantage si elles sont identiques', () => {
  assert.deepEqual(L.sigles(['Camille', 'Dominique']), ['Ca', 'Do']);
  assert.deepEqual(L.sigles(['Marie', 'Marc']), ['Mari', 'Marc']);
  assert.deepEqual(L.sigles(['Éli', 'Elise']), ['Éli', 'Elis']);
  assert.deepEqual(L.sigles(['Lou', 'Lou']), ['Lou', 'Lou']);
});

test('Fiches de l’app : elles complètent sans remplacer la saisie', () => {
  const b = { o: 'Latine', s: '« Lumière »', c: [['A B', 'peintre', 'https://x']], r: [['Src', 'https://s']] };
  const vide = fusionner({ id: 'x', origine: '', signification: '' }, b);
  assert.equal(vide.origine, 'Latine'); assert.equal(vide.refs.length, 1); assert.equal(vide.connus[0].nom, 'A B');
  const mien = fusionner({ id: 'x', origine: 'Mon texte', signification: '' }, b);
  assert.equal(mien.origine, 'Mon texte'); assert.equal(mien.signification, ''); // pas de mélange de deux origines
  assert.equal(fusionner({ id: 'x', origine: 'À moi' }, { e: 'Du latin' }).extrait, '');
  assert.equal(fusionner({ id: 'x' }, { v: ['Lina', 'De…'] }).proche.nom, 'Lina');
  assert.equal(fusionner(mien, undefined), mien);
});

test('rang de la dernière année : cohérent avec les naissances affichées', () => {
  assert.ok(I.rangAn(idx, 'Alphonse', 'G').rang < (I.rangAn(idx, 'Quentin', 'G')?.rang ?? Infinity));
  for (const s of ['G', 'F']) { // plus de naissances dans l'année = meilleur rang, pour tous les prénoms
    const l = [...idx.rangsAn[s]].map(([nom, r]) => [I.frequence(idx, nom)[s].derniere, r.rang]).sort((a, b) => a[1] - b[1]);
    l.forEach((x, i) => { if (i) assert.ok(x[0] === l[i - 1][0] ? x[1] === l[i - 1][1] : x[0] < l[i - 1][0]); });
  }
});

test('Exclure les vétos : le dernier vote de l’un ou de l’autre suffit', () => {
  const g = (a, b) => ({ p1: a.map((note) => ({ note })), p2: b.map((note) => ({ note })) });
  assert.equal(L.aVeto(g(['veto'], [])), true); assert.equal(L.aVeto(g(['adore'], ['aime', 'veto'])), true); assert.equal(L.aVeto(g([], ['veto'])), true);
  assert.equal(L.aVeto(g(['veto', 'aime'], ['non'])), false); assert.equal(L.aVeto(undefined), false);
});
