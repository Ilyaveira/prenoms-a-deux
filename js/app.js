import * as I from './insee.js';
import * as L from './logique.js';
import * as D from './donnees.js';
import * as Fi from './fiches.js';
import { miniCourbe, courbe, evolution } from './graphes.js';

// ---------- Outils
const $ = (s, r = document) => r.querySelector(s);
const vue = $('#vue');
class Brut { constructor(s) { this.s = s; } toString() { return this.s; } }
const brut = (s) => new Brut(s);
const ech = (x) => (Array.isArray(x) ? x.map(ech).join('') : x instanceof Brut ? x.s : x === null || x === undefined || x === false ? ''
  : String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
/** Gabarit HTML : toute valeur insérée est échappée, sauf un autre gabarit. */
const h = (t, ...v) => brut(t.reduce((a, s, i) => a + s + (i < v.length ? ech(v[i]) : ''), ''));
const nb = (n) => n.toLocaleString('fr-FR');
const jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const plur = (n, s, p = s + 's') => `${nb(n)} ${n > 1 ? p : s}`;

const CLE_CFG = 'prenoms.reglages';
let cfg = null;
try { cfg = JSON.parse(localStorage.getItem(CLE_CFG)); } catch { /* réglages illisibles : on repart de l'accueil */ }
const sauverCfg = () => localStorage.setItem(CLE_CFG, JSON.stringify(cfg));

let insee = null, groupes = new Map(), dernierToast, invitationUrl = '';
const filtres = { texte: '', genre: '', lot: '', tranche: '', tri: 'alpha', statut: 'actifs' };
let ongletSynthese = 'consensus', vueSynthese = 'apercu', caseOuverte = '';
const rapide = { mode: 'todo', genre: '', lot: '', file: null, i: 0, commentaire: '' };

const nomDe = (qui) => cfg.profils[qui === 'p1' ? 0 : 1];
const moi = () => cfg.moi;
const sigle = (qui) => L.sigles(cfg.profils)[qui === 'p1' ? 0 : 1];
const situ = (p) => L.situation(p, groupes.get(p.id), moi(), cfg.semaines);
const actifs = () => [...D.etat.prenoms.values()].filter((p) => !p.archive);
const memoFreq = new Map();
const freq = (p) => { if (!memoFreq.has(p.prenom)) memoFreq.set(p.prenom, I.frequence(insee, p.prenom)); return memoFreq.get(p.prenom); };

function toast(contenu, duree = 4500) {
  const t = $('#toast');
  t.innerHTML = ech(contenu); t.className = 'la';
  clearTimeout(dernierToast); dernierToast = setTimeout(() => { t.className = ''; }, duree);
}
async function copier(texte, message) {
  try { await navigator.clipboard.writeText(texte); toast(message); } catch { prompt('Copiez ce texte :', texte); }
}

// ---------- Fréquence
const SEXE = { G: 'garçons', F: 'filles' };
const FLECHE = { hausse: '↗', baisse: '↘', stable: '→' };
const NC = 'non communiqué';
const valeur = (v) => (v === null || v === undefined ? NC : `≈ ${nb(v)}`);

function tendanceHTML(t, long) {
  if (!t) return long ? h`<span class="doux">Tendance non calculée : effectifs trop faibles ou incomplets.</span>` : '';
  const pct = `${t.pct > 0 ? '+' : t.pct < 0 ? '−' : ''}${Math.abs(t.pct)} %`;
  return h`<span class="tendance" title="Moyenne des 3 dernières années comparée aux 3 précédentes">${FLECHE[t.sens]} ${pct}${long ? ` : moyenne ${insee.edition - 2}-${insee.edition} comparée à ${insee.edition - 5}-${insee.edition - 3}` : ''}</span>`;
}
const periode = () => `${insee.edition - I.NB_RANG + 1}-${insee.edition}`;
const rangHTML = (p, s) => { const r = I.rang(insee, p.prenom, s); return r ? h` <span class="rg">rang ${r.rang}</span>` : ''; };
function freqLignes(p) {
  const f = freq(p);
  return h`<span class="freq">${I.sexesAffiches(p.genre, f).map((s) => {
    const x = f[s];
    return h`<span class="freq-l"><span class="sexe">${SEXE[s]}</span> <b class="${x?.derniere ? '' : 'nc'}">${valeur(x?.derniere)}</b>${x?.recent ? h` ${brut(miniCourbe(x.total))} ${tendanceHTML(x.tendance)}` : ''}${rangHTML(p, s)}</span>`;
  })}<span class="an">naissances en ${insee.edition}${I.sexesAffiches(p.genre, f).some((s) => I.rang(insee, p.prenom, s)) ? ` · rang sur ${periode()}` : ''}</span></span>`;
}
function prochesListe(p) {
  const l = I.orthographesProches(insee, p.prenom, L.lireTags(p.variantes || ''));
  return l.map((x) => ({ nom: joli(x.nom, x.f), f: x.f, v: I.valeurTri('', x.f) }));
}
const casse = (s) => s.toLocaleLowerCase('fr').replace(/(^|[\s'-])(\p{L})/gu, (_, a, c) => a + c.toLocaleUpperCase('fr'));
const joli = (nom, f) => casse((f.G?.graphies[0] || f.F?.graphies[0])?.graphie || nom);

// ---------- Listes
function badgesVote(p, s = situ(p)) {
  const a = s.mien ? h`<span title="${nomDe(moi())}">${L.NOTE[s.mien.note].emoji}</span>` : h`<span class="creux" title="Pas encore voté">·</span>`;
  const b = s.sien ? h`<span title="${nomDe(L.autre(moi()))}">${L.NOTE[s.sien.note].emoji}</span>` : h`<span class="creux" title="${s.sienExiste ? 'Vote masqué' : 'Pas encore voté'}">${s.sienExiste ? '🔒' : '·'}</span>`;
  return h`<span class="votes"><span class="q">${sigle(moi())}</span>${a}<span class="q">${sigle(L.autre(moi()))}</span>${b}</span>`;
}
const rangee = (p) => {
  const pr = prochesListe(p).filter((x) => x.v !== null).sort((a, b) => b.v - a.v).slice(0, 2);
  return h`<li><a class="rang" href="#/p/${p.id}"><span class="r-haut"><span class="nom">${p.prenom}</span>${badgesVote(p)}</span>
  ${freqLignes(p)}${pr.length ? h`<span class="proche">Orthographe proche : ${pr.map((x) => `${x.nom} ≈ ${nb(x.v)}`).join(', ')}</span>` : ''}</a></li>`;
};

function filtrer(liste) {
  const t = I.plier(filtres.texte), tr = I.TRANCHES.find((x) => x.id === filtres.tranche);
  const val = new Map(liste.map((p) => [p.id, I.valeurTri(p.genre, freq(p))]));
  const alpha = (a, b) => a.prenom.localeCompare(b.prenom, 'fr');
  // Au tri, « non communiqué » (2 naissances ou moins) se place avant 5, sans être un 0 affiché.
  const rare = (p) => val.get(p.id) ?? -1;
  const sc = (p) => L.score(situ(p)) ?? -99;
  const rg = (p) => Math.min(...(p.genre === 'G' || p.genre === 'F' ? [p.genre] : ['G', 'F']).map((s) => I.rang(insee, p.prenom, s)?.rang ?? 1e6));
  const tris = { alpha, rang: (a, b) => rg(a) - rg(b) || alpha(a, b), rares: (a, b) => rare(a) - rare(b) || alpha(a, b), courants: (a, b) => rare(b) - rare(a) || alpha(a, b), recents: (a, b) => (b.cree || 0) - (a.cree || 0) || alpha(a, b), score: (a, b) => sc(b) - sc(a) || alpha(a, b) };
  return liste.filter((p) => (!t || I.plier(p.prenom).includes(t) || (p.tags || []).some((x) => I.plier(x).includes(t))) && (!filtres.genre || (p.genre || '?') === filtres.genre)
    && duLot(p, filtres.lot) && (!tr || tr.test(val.get(p.id)))).sort(tris[filtres.tri]);
}
const opt = (v, n, c) => h`<option value="${v}"${v === c ? brut(' selected') : ''}>${n}</option>`;
const optGenres = (c) => [opt('', 'Genre', c), opt('G', 'Garçon', c), opt('F', 'Fille', c), opt('M', 'Mixte', c), opt('?', 'Non précisé', c)];
const duLot = (p, t) => !t || (p.lot === 'insee') === (t === 'insee');
const selLot = (attr, c) => h`<select ${brut(attr)} aria-label="Provenance">${[opt('', 'Liste', c), opt('idees', 'Nos idées', c), opt('insee', 'Ajouts INSEE', c)]}</select>`;
/** Vetos exclus : le mien, ou celui de l'autre s'il m'est déjà dévoilé. Un veto encore masqué reste proposé, sans quoi on le devinerait. */
const sansVeto = (ou) => (ou === 'vote' ? cfg.vetosVote !== true : cfg.vetosCatalogue === false);
const estVeto = (p) => situ(p).categorie === 'veto';
const boutonVeto = (ou) => h`<button class="btn filtre" data-a="vetos" data-v="${ou}" aria-pressed="${sansVeto(ou) ? 'true' : 'false'}">Sans les vetos</button>`;
const barre = (avecStatut) => h`<div class="barre">
  <input type="search" data-f="texte" value="${filtres.texte}" placeholder="Chercher un prénom" aria-label="Chercher un prénom">
  <div class="selects"><select data-f="genre" aria-label="Genre">${optGenres(filtres.genre)}</select>
  ${selLot('data-f="lot"', filtres.lot)}
  <select data-f="tranche" aria-label="Naissances">${[opt('', `Naissances ${insee.edition}`, filtres.tranche), ...I.TRANCHES.map((t) => opt(t.id, t.nom, filtres.tranche))]}</select>
  <select data-f="tri" aria-label="Tri">${[['alpha', 'A → Z'], ['rang', `Rang ${periode()}`], ['rares', 'Rares d’abord'], ['courants', 'Courants d’abord'], ['score', 'Meilleur score'], ['recents', 'Ajout récent']].map(([a, b]) => opt(a, b, filtres.tri))}</select>
  ${avecStatut ? h`<select data-f="statut" aria-label="Statut">${[opt('actifs', 'En lice', filtres.statut), opt('archives', 'Écartés', filtres.statut)]}</select>${boutonVeto('catalogue')}` : ''}</div></div>`;
const listeHTML = (l, vide) => (l.length ? h`<p class="compte">${plur(l.length, 'prénom')}</p><ul class="liste">${l.map(rangee)}</ul>` : h`<p class="vide">${vide}</p>`);

// ---------- Vues
const vues = {
  catalogue() {
    return h`<header class="tete"><h1>Catalogue</h1><a class="btn plein" href="#/ajouter">Ajouter</a></header>${barre(true)}<div id="liste">${contenuListe()}</div>`;
  },
  synthese() {
    const bouton = (v, n) => h`<button data-a="vuesynthese" data-v="${v}" aria-pressed="${v === vueSynthese}">${n}</button>`;
    return h`<header class="tete"><h1>Synthèse</h1><div class="bascule" role="group" aria-label="Présentation">${bouton('apercu', 'Aperçu')}${bouton('listes', 'Listes')}</div></header>
      ${vueSynthese === 'apercu' ? h`<div class="selects"><select data-f="genre" aria-label="Genre">${optGenres(filtres.genre)}</select>${selLot('data-f="lot"', filtres.lot)}</div>`
      : h`<div class="puces" role="group" aria-label="Vues">${VUES.map((v) => h`<button data-a="onglet" data-v="${v.id}" aria-pressed="${v.id === ongletSynthese}">${v.nom} <b>${v.liste().length}</b></button>`)}</div>${barre(false)}`}<div id="liste">${contenuListe()}</div>`;
  },
  voter() {
    if (!rapide.file) construireFile();
    const p0 = courant(), p = p0 && Fi.complet(p0);
    const tete = h`<header class="tete"><h1>Vote rapide</h1><span class="doux">${rapide.file.length ? `${Math.min(rapide.i + 1, rapide.file.length)} / ${rapide.file.length}` : ''}</span>${boutonVeto('vote')}</header>
      <div class="selects trois"><select data-r="mode" aria-label="Prénoms à voter">${[['todo', 'À voter'], ['nouveaux', 'Jamais votés'], ['refaire', 'À réévaluer'], ['tous', 'Tous']].map(([a, b]) => opt(a, b, rapide.mode))}</select>
      <select data-r="genre" aria-label="Genre">${optGenres(rapide.genre)}</select>${selLot('data-r="lot"', rapide.lot)}</div>`;
    if (!p) {
      return h`${tete}<div class="fini"><p>${D.etat.prenoms.size ? 'Rien à voter dans cette sélection.' : 'Le catalogue est vide.'}</p>${D.etat.prenoms.size && rapide.mode === 'refaire' ? h`<p class="doux">${aideRefaire()}</p>` : ''}
        ${D.etat.prenoms.size ? h`${rapide.genre || rapide.lot ? h`<button class="btn plein" data-a="effacer">Effacer les filtres</button> ` : ''}<button class="btn" data-a="toutrevoter">Revoter sur tous les prénoms</button> <a class="btn" href="#/synthese">Voir la synthèse</a>` : h`<a class="btn plein" href="#/ajouter">Ajouter des prénoms</a> <button class="btn" data-a="fichier">Importer un fichier</button>`}</div>`;
    }
    return h`${tete}<article class="carte"><p class="genre">${L.GENRES[p.genre || '']}</p><h2 class="grand">${p.prenom}</h2>
      ${freqLignes(p)}${origineCarte(p)}
      <a class="lien" href="#/p/${p.id}">Voir la fiche</a></article>
      ${boutonsVote('voterapide', p.id, null)}
      <textarea data-commentaire rows="1" placeholder="Commentaire facultatif" aria-label="Commentaire facultatif" maxlength="1000">${rapide.commentaire}</textarea>
      <div class="bas"><button class="btn" data-a="precedent"${rapide.i ? '' : brut(' disabled')}>Précédent</button><button class="btn" data-a="passer">Passer</button></div>`;
  },
  p(id) {
    const p = D.etat.prenoms.get(id);
    if (!p) return h`<p class="vide">Prénom introuvable.</p><p><a class="btn" href="#/catalogue">Retour au catalogue</a></p>`;
    const s = situ(p), g = groupes.get(id) || { p1: [], p2: [] }, lui = L.autre(moi());
    const series = [moi(), lui].filter((q) => g[q].length && (q === moi() || s.visible)).map((q) => ({ classe: q, nom: nomDe(q), votes: g[q] })).sort((a, b) => (a.classe < b.classe ? -1 : 1));
    const histo = series.flatMap((x) => x.votes).sort((a, b) => b.at - a.at);
    return h`<p><button class="lien" data-a="retour">← Retour</button></p>
      <header class="fiche-tete"><p class="genre">${L.GENRES[p.genre || '']}${p.archive ? ' · écarté' : ''}</p><h1 class="grand">${p.prenom}</h1>${tagsHTML(p)}</header>
      ${p.archive ? h`<section><p>Ce prénom est écarté : il n’apparaît ni au vote ni dans les synthèses.</p><button class="btn" data-a="archiver" data-id="${id}" data-v="0">Remettre en lice</button></section>`
      : h`<section><h2>Mon vote</h2><p class="doux">${s.mien ? `Dernier vote : ${L.NOTE[s.mien.note].emoji} ${L.NOTE[s.mien.note].nom}, le ${jour(s.mien.at)}.` : 'Vous n’avez pas encore voté.'}${s.aRefaire ? ' À réévaluer.' : ''}</p>
        ${boutonsVote('voter', id, s.aRefaire ? null : s.mien?.note)}<textarea data-commentaire rows="2" placeholder="Commentaire facultatif, à écrire avant de voter" aria-label="Commentaire facultatif" maxlength="1000"></textarea>
        <p>${s.sien ? h`${nomDe(lui)} : ${L.NOTE[s.sien.note].emoji} ${L.NOTE[s.sien.note].nom}` : s.sienExiste ? h`🔒 ${nomDe(lui)} a voté. Son avis s’affichera après votre ${s.aRefaire ? 'réévaluation' : 'vote'}.` : h`${nomDe(lui)} n’a pas encore voté.`}</p></section>`}
      <section><h2>Naissances en France</h2>${frequenceDetail(p)}</section>
      <section><h2>Évolution de nos avis</h2>${histo.length ? h`${brut(evolution(series))}<p class="legende">${series.map((x) => h`<span class="${x.classe}"><i></i>${x.nom}</span>`)}</p>
        <ul class="histo">${histo.map((v) => h`<li><span class="e">${L.NOTE[v.note].emoji}</span><span><b>${nomDe(v.qui)}</b> : ${L.NOTE[v.note].nom} <span class="doux">${jour(v.at)} à ${heure(v.at)}</span>${v.commentaire ? h`<br>${v.commentaire}` : ''}</span></li>`)}</ul>` : h`<p class="doux">Aucun vote à afficher pour l’instant.</p>`}</section>
      ${aPropos(Fi.complet(p))}
      <section><details><summary><b>Modifier la fiche</b></summary><form data-form="fiche" data-id="${id}"><p class="doux">Ce que vous écrivez ici remplace le texte fourni par l’app. Un champ vide garde celui de l’app.</p>
        <label>Genre<select name="genre">${[opt('', 'Non précisé', p.genre), opt('G', 'Garçon', p.genre), opt('F', 'Fille', p.genre), opt('M', 'Mixte', p.genre)]}</select></label>
        ${[['origine', 'Origine'], ['signification', 'Signification'], ['personnes', 'Personnes connues'], ['notes', 'Notes libres']].map(([k, n]) => h`<label>${n}<textarea name="${k}" rows="${k === 'notes' ? 3 : 1}">${p[k]}</textarea></label>`)}
        <label>Tags, séparés par des virgules<input name="tags" value="${(p.tags || []).join(', ')}" list="tags"></label>
        <label>Source de l’idée<input name="source" value="${p.source}"></label>
        <label>Autres orthographes à surveiller, séparées par des virgules<input name="variantes" value="${p.variantes}"></label>
        <button class="btn plein">Enregistrer la fiche</button></form></details></section>
      ${p.archive ? '' : h`<section class="bas"><button class="btn" data-a="archiver" data-id="${id}" data-v="1">Écarter ce prénom</button>${g.p1.length + g.p2.length ? '' : h`<button class="btn danger" data-a="supprimer" data-id="${id}">Supprimer</button>`}</section>`}`;
  },
  ajouter() {
    return h`<p><button class="lien" data-a="retour">← Retour</button></p><header class="tete"><h1>Ajouter des prénoms</h1></header><form data-form="ajout">
      <label>Un ou plusieurs prénoms<textarea name="liste" rows="8" required placeholder="Un par ligne, ou séparés par des virgules"></textarea></label><p id="apercu" class="doux" role="status"></p>
      <label>Genre<select name="genre">${[opt('', 'Non précisé'), opt('G', 'Garçon'), opt('F', 'Fille'), opt('M', 'Mixte')]}</select></label>
      <label>Tags, séparés par des virgules<input name="tags"></label><label>Source de l’idée<input name="source"></label><button class="btn plein">Ajouter</button></form>
      <section><h2>Les plus donnés en France</h2><p>Ajoute les prénoms les plus donnés sur ${periode()}, filles et garçons. Ceux du catalogue ne sont pas modifiés.</p>
        <form data-form="top"><label>Combien par sexe<select name="n">${[100, 200, 300, 500].map((n) => opt(String(n), `Les ${n} premiers`, '200'))}</select></label><button class="btn plein">Ajouter ces prénoms</button></form>
        ${aRetirer().length ? h`<p>${plur(aRetirer().length, 'ajout INSEE sans vote', 'ajouts INSEE sans vote')}.</p><button class="btn" data-a="retirerlot">Les retirer</button>` : ''}</section>`;
  },
  reglages() {
    const e = D.etat, STAT = { local: 'Données sur cet appareil seulement', connexion: 'Connexion en cours…', synchro: 'Synchronisé', envoi: 'Envoi en attente', horsligne: 'Hors ligne : vos votes partiront au retour du réseau', erreur: 'Erreur' };
    const attendu = new Date() >= new Date(insee.edition + 2, 7, 1);
    return h`<header class="tete"><h1>Réglages</h1></header>
      <section><h2>Profil</h2><label>J’utilise cet appareil en tant que<select data-c="moi">${[opt('p1', cfg.profils[0], cfg.moi), opt('p2', cfg.profils[1], cfg.moi)]}</select></label>
        <label>Réévaluer un vote après (semaines)<input type="number" data-c="semaines" min="1" max="104" inputmode="numeric" value="${cfg.semaines}"></label><p class="doux">Passé ce délai, un prénom revient dans « À voter » et « À réévaluer ». Le délai ne vaut que pour cet appareil.</p></section>
      <section><h2>Synchronisation</h2><p><b>${STAT[e.statut]}</b></p>${e.erreur ? h`<p class="alerte">${e.erreur}</p><div class="bas"><button class="btn plein" data-a="recharger">Réessayer</button>${cfg.firebase ? h`<button class="btn" data-a="delier">Changer la configuration</button>` : ''}</div>` : ''}
        ${cfg.firebase ? h`<p>Pour relier un autre appareil, envoyez-lui l’invitation. Elle contient votre code secret : ne la partagez qu’entre vous.</p>
          <div class="bas"><button class="btn plein" data-a="inviter">Copier l’invitation</button><button class="btn" data-a="regles">Copier les règles Firebase</button></div>`
        : h`<p>Reliez vos deux téléphones avec un projet Firebase gratuit. Les étapes sont dans le <a href="https://github.com/Ilyaveira/prenoms-a-deux#activer-la-synchronisation" target="_blank" rel="noopener">guide</a>.</p>
          <p>1. Copiez les règles de sécurité et publiez-les dans Firebase.</p><button class="btn" data-a="regles">Copier les règles Firebase</button>
          <form data-form="firebase"><label>2. Collez la configuration de votre projet<textarea name="config" rows="5" required placeholder="const firebaseConfig = { … }"></textarea></label><button class="btn plein">Activer la synchronisation</button></form>
          <details><summary>J’ai reçu une invitation</summary>${formInvitation()}</details>`}</section>
      <section><h2>Sauvegarde</h2><p>${cfg.sauvegarde ? `Dernier export JSON depuis cet appareil : ${jour(cfg.sauvegarde)}.` : 'Aucun export JSON depuis cet appareil.'} Les exports contiennent les votes des deux profils, y compris ceux que l’app vous masque.</p>
        <div class="bas"><button class="btn plein" data-a="json">Exporter tout (JSON)</button><button class="btn" data-a="csvp">Prénoms (CSV)</button><button class="btn" data-a="csvv">Votes (CSV)</button><button class="btn" data-a="fichier">Importer un JSON</button></div><p class="doux">L’import ajoute ce qui manque, sans rien écraser.</p></section>
      <section><h2>Données INSEE</h2><p>Source : Insee, <a href="https://www.insee.fr/fr/statistiques/8595113" target="_blank" rel="noopener">Fichier des prénoms</a>, naissances de 1900 à ${insee.edition}. L’app en affiche les 10 dernières années.</p>${aideInsee()}
        ${attendu ? h`<p class="alerte">Les données ${insee.edition + 1} sont sans doute parues. Lancez la mise à jour depuis GitHub, comme indiqué dans le guide.</p>` : ''}</section>`;
  },
};
const formInvitation = () => h`<form data-form="invitation"><label>Invitation reçue<textarea name="inv" rows="3" required placeholder="Collez le message reçu">${invitationUrl}</textarea></label><button class="btn plein">Rejoindre</button></form>`;
const aideInsee = () => h`<p class="doux">Les effectifs sont arrondis par l’INSEE au multiple de 5 le plus proche. « Non communiqué » signifie 2 naissances ou moins cette année-là : l’INSEE ne publie pas le chiffre.</p>`;
const tagsHTML = (p) => (p.tags?.length ? h`<p class="tags">${p.tags.map((t) => h`<span>${t}</span>`)}</p>` : '');
const boutonsVote = (a, id, note) => h`<div class="notes">${L.NOTES.map((n) => h`<button data-a="${a}" data-id="${id}" data-v="${n.id}"${n.id === note ? brut(' class="choisi"') : ''}><span>${n.emoji}</span>${n.nom}</button>`)}</div>`;

function accueil() {
  return h`<header class="fiche-tete"><img src="icons/icone.svg" alt="" width="72" height="72"><h1 class="grand">Prénoms à deux</h1><p>Votez chacun de votre côté, revenez-y plus tard et comparez.</p></header>
    ${invitationUrl ? '' : h`<section><h2>Commencer</h2><form data-form="demarrer"><label>Votre prénom<input name="a" required maxlength="30" autocomplete="off"></label><label>Prénom de l’autre personne<input name="b" required maxlength="30" autocomplete="off"></label><button class="btn plein">Commencer</button></form></section>`}
    <section><h2>Rejoindre</h2>${formInvitation()}</section>`;
}
function choixProfil() {
  return h`<header class="fiche-tete"><h1 class="grand">Qui êtes-vous ?</h1></header><div class="bas">${['p1', 'p2'].map((q) => h`<button class="btn plein" data-a="profil" data-v="${q}">${nomDe(q)}</button>`)}</div>`;
}

const aideRefaire = () => `Un prénom arrive ici ${plur(cfg.semaines, 'semaine')} après votre dernier vote. L’avis de l’autre est alors masqué jusqu’à votre nouveau vote. Ce délai se change dans les réglages.`;
/** Ligne d'origine de la carte de vote : toujours présente, même pour dire qu'aucune source n'a été trouvée. */
function origineCarte(p) {
  if (p.origine || p.signification) return h`<p class="sens deux">${[p.origine, p.signification].filter(Boolean).join(' · ')}</p>`;
  if (p.extrait) return h`<p class="sens deux">${p.extrait}</p>`;
  if (p.proche) return h`<p class="sens deux"><span class="doux">Orthographe proche, ${p.proche.nom} :</span> ${p.proche.texte}</p>`;
  return h`<p class="sens doux">${Fi.enAttente(p.id) ? 'Origine en cours de chargement…' : 'Origine non trouvée'}</p>`;
}
function aPropos(p) {
  if (!p.origine && !p.signification && !p.personnes && !p.notes && !p.source && !p.connus?.length && !p.extrait && !p.proche) return h`<section><h2>À propos</h2><p class="doux">Non renseigné.</p></section>`;
  const bloc = (t, v) => (v ? h`<h3>${t}</h3><p class="texte">${v}</p>` : '');
  const lien = (nom, url) => (/^https:\/\//.test(url || '') ? h`<a href="${url}" target="_blank" rel="noopener">${nom}</a>` : nom);
  return h`<section><h2>À propos</h2>${bloc('Origine', p.origine)}${bloc('Signification', p.signification)}${p.extrait ? h`<h3>Étymologie, extrait du Wiktionnaire</h3><p class="texte">« ${p.extrait} »</p>` : ''}${p.proche ? h`<h3>Étymologie</h3><p class="texte">Non trouvée pour « ${p.prenom} ». Pour l’orthographe proche « ${p.proche.nom} » : ${p.proche.texte}</p><p class="doux">Rapprochement automatique : l’origine peut différer.</p>` : ''}
    ${p.connus?.length || p.personnes ? h`<h3>Personnes connues</h3>${p.personnes ? h`<p class="texte">${p.personnes}</p>` : ''}<ul class="connus">${(p.connus || []).map((c) => h`<li>${lien(c.nom, c.url)}${c.desc ? h`<span class="doux">${c.desc}</span>` : ''}</li>`)}</ul>` : ''}
    ${bloc('Notes', p.notes)}${bloc('Source de l’idée', p.source)}${p.refs?.length ? h`<p class="doux">Sources : ${p.refs.map((x, i) => h`${i ? ', ' : ''}${lien(x.nom || x.url, x.url)}`)}.</p>` : ''}</section>`;
}
function rangDetail(p, s) {
  const r = I.rang(insee, p.prenom, s);
  return r ? h`<p><b>Rang ${r.rang}</b> chez les ${SEXE[s]} sur ${periode()} (≈ ${nb(r.total)} naissances en ${I.NB_RANG} ans)</p>` : h`<p class="doux">Rang : au-delà du ${I.RANG_MAX}e sur ${periode()}.</p>`;
}
function frequenceDetail(p) {
  const f = freq(p), sx = I.sexesAffiches(p.genre, f), pr = prochesListe(p);
  return h`${sx.map((s) => {
    const x = f[s];
    if (!x) return h`<h3>${casse(SEXE[s])}</h3><p>Non communiqué : aucune année publiée depuis 1900.</p>`;
    return h`<h3>${casse(SEXE[s])} : ${valeur(x.derniere)} en ${insee.edition}</h3>${rangDetail(p, s)}
      ${x.recent ? h`${brut(courbe(x.total, insee.annees, `Naissances de ${SEXE[s]} par an`))}<p>${tendanceHTML(x.tendance, true)}</p>` : h`<p>Non communiqué de ${insee.annees[0]} à ${insee.edition}. Dernière année publiée : ${x.dernier.an} (≈ ${nb(x.dernier.val)}).</p>`}`;
  })}
  <details><summary>Naissances par an, de ${insee.annees[0]} à ${insee.edition}</summary><div class="defile"><table><caption>Nombre de naissances par an, « ${p.prenom} » toutes accentuations confondues</caption><thead><tr><th scope="col">Année</th>${sx.map((s) => h`<th scope="col">${casse(SEXE[s])}</th>`)}</tr></thead>
    <tbody>${insee.annees.map((a, i) => [a, i]).reverse().map(([a, i]) => h`<tr><th scope="row">${a}</th>${sx.map((s) => { const v = f[s]?.total[i] ?? null; return h`<td class="${v === null ? 'nc' : ''}">${valeur(v)}</td>`; })}</tr>`)}</tbody></table></div>${aideInsee()}<p class="doux">Le rang est calculé par l’app sur ces effectifs arrondis, accentuations réunies : il peut différer un peu du classement annuel de l’INSEE.</p></details>
  ${sx.filter((s) => f[s]?.graphies.length > 1).map((s) => h`<details><summary>Détail par orthographe (${SEXE[s]})</summary><div class="defile"><table><thead><tr><th scope="col">Année</th>${f[s].graphies.map((g) => h`<th scope="col">${casse(g.graphie)}</th>`)}</tr></thead>
    <tbody>${insee.annees.map((a, i) => [a, i]).reverse().map(([a, i]) => h`<tr><th scope="row">${a}</th>${f[s].graphies.map((g) => h`<td class="${g.v[i] === null ? 'nc' : ''}">${g.v[i] === null ? NC : nb(g.v[i])}</td>`)}</tr>`)}</tbody></table></div><p class="doux">Le total additionne ces chiffres arrondis ; les orthographes non communiquées n’y sont pas comptées.</p></details>`)}
  ${pr.length ? h`<h3>Orthographes proches</h3><p class="doux">Rapprochement automatique, compté à part.</p><ul class="proches">${pr.map((x) => h`<li><b>${x.nom}</b> ${['G', 'F'].filter((s) => x.f[s]?.recent).map((s) => { const y = x.f[s]; return h`<span>${SEXE[s]} : ${y.derniere !== null ? `≈ ${nb(y.derniere)} en ${insee.edition}` : `${NC} en ${insee.edition}, ≈ ${nb(y.dernier.val)} en ${y.dernier.an}`}</span>`; })}${x.f.G?.recent || x.f.F?.recent ? '' : h`<span>${NC} sur les 10 dernières années</span>`}</li>`)}</ul>` : ''}
  <p class="doux">Source : Insee, Fichier des prénoms, naissances de 1900 à ${insee.edition}.</p>`;
}

// ---------- Synthèse
const cat = (...c) => () => actifs().filter((p) => c.includes(situ(p).categorie));
const VUES = [
  { id: 'consensus', nom: 'Consensus', liste: cat('consensus'), aide: 'Vous aimez tous les deux.', vide: 'Pas encore de prénom aimé par vous deux.' },
  { id: 'desaccord', nom: 'À discuter', liste: cat('desaccord'), aide: 'L’un aime, l’autre penche pour le non.', vide: 'Aucun désaccord marqué.' },
  { id: 'tiede', nom: 'Sans élan', liste: cat('tiede'), aide: 'Ni consensus, ni désaccord : au moins un « pas fermé à l’idée », ou deux avis défavorables.', vide: 'Aucun prénom ici.' },
  { id: 'veto', nom: 'Vetos', liste: cat('veto'), aide: 'Le dernier vote de l’un de vous est un veto.', vide: 'Aucun veto visible.' },
  { id: 'amoi', nom: 'À moi de voter', liste: cat('amoi'), aide: 'Vous n’avez pas encore évalué ces prénoms.', vide: 'Vous avez voté partout.' },
  { id: 'alautre', nom: 'En attente', liste: cat('alautre'), aide: 'L’autre personne n’a pas encore évalué ces prénoms.', vide: 'Rien en attente.' },
  { id: 'refaire', nom: 'À réévaluer', liste: () => actifs().filter((p) => situ(p).aRefaire && !(sansVeto('vote') && estVeto(p))), vide: 'Tous vos votes sont récents.' },
  { id: 'classement', nom: 'Classement', liste: () => actifs().filter((p) => ['consensus', 'desaccord', 'tiede'].includes(situ(p).categorie)), vide: 'Le classement apparaîtra quand vous aurez voté tous les deux.' },
];
function contenuListe() {
  if (route()[0] === 'catalogue') {
    const base = [...D.etat.prenoms.values()].filter((p) => !!p.archive === (filtres.statut === 'archives') && !(sansVeto('catalogue') && estVeto(p)));
    return listeHTML(filtrer(base), D.etat.prenoms.size ? 'Aucun prénom ne correspond à ces filtres.' : 'Le catalogue est vide. Ajoutez des prénoms ou importez un fichier dans les réglages.');
  }
  if (vueSynthese === 'apercu') return apercu();
  const v = VUES.find((x) => x.id === ongletSynthese), base = v.liste(), masques = actifs().filter((p) => situ(p).categorie === 'masque').length;
  const aide = v.id === 'refaire' ? aideRefaire() : v.id === 'classement' ? 'Somme de vos deux derniers votes : J’adore 2, J’aime bien 1, Pas fermé à l’idée 0, Plutôt pas −1, Non −2. Les vetos sont exclus.' : v.aide;
  const l = filtrer(base);
  if (v.id === 'classement' && filtres.tri === 'alpha') l.sort((a, b) => L.score(situ(b)) - L.score(situ(a)) || a.prenom.localeCompare(b.prenom, 'fr'));
  return h`<p class="doux">${aide}</p>${masques && ['consensus', 'desaccord', 'tiede', 'veto', 'classement'].includes(v.id) ? h`<p class="alerte">${plur(masques, 'prénom masqué', 'prénoms masqués')} : votre vote est à refaire avant de revoir l’avis de ${nomDe(L.autre(moi()))}. <button class="lien" data-a="reevaluer">Réévaluer</button></p>` : ''}
    ${v.id === 'refaire' && base.length ? h`<button class="btn plein" data-a="reevaluer">Réévaluer maintenant</button>` : ''}${listeHTML(l, base.length ? 'Aucun prénom ne correspond à ces filtres.' : v.vide)}`;
}

/** Vue d'ensemble. Seuls les votes déjà dévoilés entrent dans la carte, les coups de cœur et les profils. */
function apercu() {
  const l = actifs().filter((p) => (!filtres.genre || (p.genre || '?') === filtres.genre) && duLot(p, filtres.lot)).map((p) => ({ p, s: situ(p) }));
  if (!l.length) return h`<p class="vide">Aucun prénom dans cette sélection.</p>`;
  const lui = L.autre(moi()), qui = ['p1', 'p2'], vus = l.filter((x) => x.s.sien), rg = (v) => (v.note === 'neutre' ? 'ouvert' : v.note);
  const nom = ({ p }) => h`<a href="#/p/${p.id}">${p.prenom}</a>`;
  const alpha = (a, b) => a.p.prenom.localeCompare(b.p.prenom, 'fr');
  const jauge = (n, c = '') => h`<span class="jauge ${c}"><i style="width:${brut((100 * n / l.length).toFixed(1))}%"></i></span>`;
  // Coups de cœur
  const cc = l.filter((x) => x.s.categorie === 'consensus').sort(alpha), MAX = 24;
  const paliers = [[4, '💚💚', 'Vous adorez tous les deux'], [3, '💚👍', 'L’un adore, l’autre aime bien'], [2, '👍👍', 'Vous aimez bien tous les deux']].map(([n, e, t]) => ({ n, e, t, x: cc.filter((x) => L.score(x.s) === n) })).filter((k) => k.x.length);
  // Carte des avis
  const cases = new Map();
  for (const x of vus) { const k = `${rg(x.s.mien)}|${rg(x.s.sien)}`; cases.set(k, [...(cases.get(k) || []), x]); }
  const max = Math.max(1, ...[...cases.values()].map((x) => x.length)), ouverte = cases.get(caseOuverte);
  const titre = (k) => { const [a, b] = k.split('|'); return `${nomDe(moi())} : ${L.NOTE[a].nom} · ${nomDe(lui)} : ${L.NOTE[b].nom}`; };
  // Répartition
  const lignes = [['consensus', 'Consensus'], ['desaccord', 'À discuter'], ['tiede', 'Sans élan'], ['veto', 'Vetos'], ['amoi', 'À moi de voter'], ['alautre', `En attente de ${nomDe(lui)}`], ['masque', 'À réévaluer pour revoir l’avis']]
    .map(([id, n]) => ({ id, n, k: l.filter((x) => x.s.categorie === id).length })).filter((x) => x.k || !['masque', 'veto'].includes(x.id));
  const part = (q, id) => vus.filter((x) => rg(q === moi() ? x.s.mien : x.s.sien) === id).length;
  return h`<section><h2>Où en êtes-vous ?</h2>
      ${qui.map((q) => { const n = l.filter((x) => groupes.get(x.p.id)?.[q].length).length; return h`<div class="ligne"><span>${nomDe(q)}</span>${jauge(n, q)}<span class="val">${nb(n)} / ${nb(l.length)}</span></div>`; })}<p class="doux">Prénoms votés au moins une fois.</p></section>
    <section><h2>Vos coups de cœur communs</h2>${paliers.length ? paliers.map((k) => h`<h3><span class="e2">${k.e}</span> ${k.t} <span class="doux">${nb(k.x.length)}</span></h3><p class="mur m${k.n}">${k.x.slice(0, MAX).map(nom)}</p>${k.x.length > MAX ? h`<p class="doux">Et ${nb(k.x.length - MAX)} de plus. <button class="lien" data-a="versliste" data-v="consensus">Voir tout le consensus</button></p>` : ''}`)
      : h`<p class="doux">Ils apparaîtront ici dès que vous aimerez un même prénom tous les deux.</p>`}</section>
    <section><h2>Carte de vos avis</h2>${vus.length ? h`<p class="doux">Touchez une case pour voir les prénoms. Le cadre entoure ceux que vous aimez tous les deux.</p>
      <table class="carte-avis"><caption><b>${nomDe(moi())}</b> en colonnes, <b>${nomDe(lui)}</b> en lignes</caption><thead><tr><td></td>${L.NOTES.map((n) => h`<th scope="col" title="${n.nom}">${n.emoji}</th>`)}</tr></thead>
      <tbody>${L.NOTES.map((b, j) => h`<tr><th scope="row" title="${b.nom}">${b.emoji}</th>${L.NOTES.map((a, i) => {
        const k = `${a.id}|${b.id}`, n = cases.get(k)?.length || 0, f = n ? Math.round(18 + 82 * n / max) : 0;
        const cadre = i < 2 && j < 2 ? ` cadre${i ? ' cd' : ' cg'}${j ? ' cb' : ' ch'}` : '';
        return h`<td class="${cadre}">${n ? h`<button data-a="case" data-v="${k}" aria-pressed="${k === caseOuverte}" aria-label="${titre(k)} : ${plur(n, 'prénom')}" class="${f > 55 ? 'fort' : ''}" style="--f:${brut(String(f))}%">${nb(n)}</button>` : ''}</td>`;
      })}</tr>`)}</tbody></table>
      <div id="case" role="status">${ouverte ? h`<h3>${plur(ouverte.length, 'prénom')}</h3><p class="doux">${titre(caseOuverte)}</p><p class="mur">${[...ouverte].sort(alpha).map(nom)}</p>` : ''}</div>`
      : h`<p class="doux">La carte se remplira avec les prénoms que vous aurez évalués tous les deux.</p>`}</section>
    <section><h2>Répartition</h2>${lignes.map((x) => h`<button class="ligne" data-a="versliste" data-v="${x.id === 'masque' ? 'refaire' : x.id}"><span>${x.n}</span>${jauge(x.k)}<span class="val">${nb(x.k)}</span></button>`)}<p class="doux">Chaque prénom en lice est compté une seule fois. Touchez une ligne pour ouvrir la liste.</p></section>
    ${vus.length ? h`<section><h2>Vos façons de voter</h2><p class="doux">Sur ${vus.length > 1 ? `les ${nb(vus.length)} prénoms évalués` : 'le prénom évalué'} par vous deux.</p>${qui.map((q) => h`<h3>${nomDe(q)}</h3><div class="parts" aria-hidden="true">${L.NOTES.map((n) => { const k = part(q, n.id); return k ? h`<i class="n-${n.id}" style="flex-grow:${k}"></i>` : ''; })}</div>
      <p class="detail">${L.NOTES.map((n) => h`<span title="${n.nom}"><i class="n-${n.id}"></i>${n.emoji} ${nb(part(q, n.id))}</span>`)}</p>`)}</section>` : ''}`;
}

// ---------- Vote rapide
function construireFile() {
  const l = actifs().filter((p) => {
    const s = situ(p);
    return !(sansVeto('vote') && s.categorie === 'veto') && ({ todo: !s.mien || s.aRefaire, nouveaux: !s.mien, refaire: s.aRefaire, tous: true })[rapide.mode]
      && (!rapide.genre || (p.genre || '?') === rapide.genre) && duLot(p, rapide.lot);
  }).map((p) => p.id);
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } // ordre au hasard : pas de prénom avantagé
  const lot = (id) => (D.etat.prenoms.get(id).lot === 'insee' ? 1 : 0);
  l.sort((a, b) => lot(a) - lot(b)); // vos idées d'abord, les ajouts INSEE ensuite
  Object.assign(rapide, { file: l, i: 0, commentaire: '' });
}
const courant = () => { while (rapide.i < rapide.file.length) { const p = D.etat.prenoms.get(rapide.file[rapide.i]); if (p && !p.archive) return p; rapide.i++; } return null; };
function lancerFile(mode) { rapide.mode = mode; rapide.genre = rapide.lot = ''; rapide.file = null; if (route()[0] === 'voter') rendre(true); else location.hash = '#/voter'; }

function enregistrerVote(id, note, commentaire) {
  const p = D.etat.prenoms.get(id), lui = L.autre(moi()), sien = groupes.get(id)?.[lui].at(-1);
  D.voter(id, moi(), note, commentaire);
  toast(h`${p.prenom} : ${L.NOTE[note].emoji}${sien ? h` · ${nomDe(lui)} : ${L.NOTE[sien.note].emoji} ${L.NOTE[sien.note].nom}` : ''}`);
}

// ---------- Export
async function telecharger(nom, contenu, type) {
  const f = new File([contenu], nom, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
const date = () => new Date().toISOString().slice(0, 10);
const tri = () => [...D.etat.prenoms.values()].sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'));

// ---------- Actions
const actions = {
  retour: () => (history.length > 1 ? history.back() : (location.hash = '#/catalogue')),
  vuesynthese: (d) => { vueSynthese = d.v; rendre(true); },
  versliste: (d) => { vueSynthese = 'listes'; ongletSynthese = d.v; filtres.texte = filtres.tranche = ''; rendre(true); scrollTo(0, 0); },
  case: (d) => { caseOuverte = caseOuverte === d.v ? '' : d.v; $('#liste').innerHTML = ech(contenuListe()); $(`[data-a=case][data-v="${d.v}"]`)?.focus({ preventScroll: true }); },
  onglet: (d) => { ongletSynthese = d.v; rendre(true); },
  vetos: (d) => { if (d.v === 'vote') { cfg.vetosVote = sansVeto('vote'); rapide.file = null; } else cfg.vetosCatalogue = sansVeto('catalogue'); sauverCfg(); rendre(true); },
  effacer: () => { rapide.genre = rapide.lot = ''; rapide.file = null; rendre(true); },
  reevaluer: () => lancerFile('refaire'),
  toutrevoter: () => lancerFile('tous'),
  voterapide: (d) => { const c = rapide.commentaire; rapide.i++; rapide.commentaire = ''; enregistrerVote(d.id, d.v, c); rendre(true); },
  voter: (d) => { const c = $('[data-commentaire]').value; enregistrerVote(d.id, d.v, c); rendre(true); },
  passer: () => { rapide.i++; rapide.commentaire = ''; rendre(true); },
  precedent: () => { rapide.i = Math.max(0, rapide.i - 1); rapide.commentaire = ''; rendre(true); },
  archiver: (d) => { D.modifierPrenom(d.id, { archive: d.v === '1' }); toast(d.v === '1' ? 'Prénom écarté. Vous le retrouverez dans le catalogue, statut « Écartés ».' : 'Prénom remis en lice.'); rendre(true); },
  supprimer: (d) => { if (confirm('Supprimer définitivement cette fiche ?')) { D.supprimerPrenoms([d.id]); location.hash = '#/catalogue'; } },
  retirerlot: () => { const l = aRetirer(); if (confirm(`Retirer ${l.length} prénoms ajoutés depuis l’INSEE et jamais votés ?`)) { D.supprimerPrenoms(l); rapide.file = null; rendre(true); toast(`${plur(l.length, 'prénom retiré', 'prénoms retirés')}.`); } },
  profil: (d) => { cfg.moi = d.v; sauverCfg(); rapide.file = null; location.hash = '#/voter'; rendre(true); },
  inviter: () => copier(`${location.origin}${location.pathname}#${L.creerInvitation(cfg)}`, 'Invitation copiée. Envoyez-la par message privé.'),
  regles: async () => {
    if (!cfg.code) { cfg.code = L.genererCode(); sauverCfg(); }
    const r = await (await fetch('firestore.rules')).text();
    copier(r.replace('VOTRE_CODE_SECRET', cfg.code), 'Règles copiées, avec votre code secret.');
  },
  recharger: () => location.reload(),
  delier: () => { if (confirm('Oublier la configuration Firebase sur cet appareil ? Les données déjà synchronisées restent dans Firebase.')) { delete cfg.firebase; sauverCfg(); location.reload(); } },
  json: async () => {
    const d = { format: 'prenoms-a-deux', version: 1, exporte: new Date().toISOString(), profils: cfg.profils, prenoms: tri(), votes: [...D.etat.votes.values()].sort((a, b) => a.at - b.at) };
    if (await telecharger(`prenoms-${date()}.json`, JSON.stringify(d, null, 1), 'application/json')) { cfg.sauvegarde = Date.now(); sauverCfg(); rendre(); }
  },
  csvp: () => {
    const an = (s) => insee.annees.map((a) => `${SEXE[s]} ${a} (arrondi à 5)`);
    const der = (p, q) => groupes.get(p.id)?.[q].at(-1);
    telecharger(`prenoms-${date()}.csv`, L.versCSV([['Prénom', 'Genre', 'Origine', 'Signification', 'Personnes connues', 'Notes', 'Tags', 'Source', 'Écarté', ...['p1', 'p2'].flatMap((q) => [`Dernier vote ${nomDe(q)}`, `Date ${nomDe(q)}`]), ...an('G'), ...an('F'), `Rang garçons ${periode()}`, `Rang filles ${periode()}`],
      ...tri().map(Fi.complet).map((p) => { const f = freq(p); return [p.prenom, L.GENRES[p.genre || ''], p.origine || p.extrait, p.signification, [p.personnes, ...(p.connus || []).map((c) => `${c.nom}${c.desc ? ` (${c.desc})` : ''}`)].filter(Boolean).join(' ; '), p.notes, (p.tags || []).join(', '), p.source, p.archive ? 'oui' : 'non',
        ...['p1', 'p2'].flatMap((q) => { const v = der(p, q); return v ? [L.NOTE[v.note].nom, new Date(v.at).toISOString()] : ['', '']; }), ...['G', 'F'].flatMap((s) => insee.annees.map((_, i) => f[s]?.total[i] ?? NC)), ...['G', 'F'].map((s) => I.rang(insee, p.prenom, s)?.rang ?? `au-delà de ${I.RANG_MAX}`)]; })]), 'text/csv');
  },
  csvv: () => telecharger(`votes-${date()}.csv`, L.versCSV([['Date', 'Prénom', 'Votant', 'Vote', 'Commentaire'], ...[...D.etat.votes.values()].sort((a, b) => a.at - b.at).map((v) => [new Date(v.at).toISOString(), D.etat.prenoms.get(v.prenom)?.prenom || v.prenom, nomDe(v.qui), L.NOTE[v.note].nom, v.commentaire])]), 'text/csv'),
  fichier: () => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      if (!D.etat.pret) return toast('Attendez la fin de la connexion, puis réessayez.');
      try {
        const d = L.lireSauvegarde(await i.files[0].text());
        if (d.enrichir) { const k = D.enrichir(d); rendre(true); return toast(k ? `${plur(k, 'fiche complétée', 'fiches complétées')}.` : 'Aucune fiche à compléter.'); }
        const n = D.importer(d); rapide.file = null; rendre(true); toast(`Import terminé : ${plur(n.prenoms, 'prénom ajouté', 'prénoms ajoutés')}, ${plur(n.votes, 'vote ajouté', 'votes ajoutés')}.`); }
      catch (e) { toast(e instanceof SyntaxError ? 'Fichier illisible : ce n’est pas du JSON.' : e.message); }
    };
    i.click();
  },
};
const formulaires = {
  demarrer(f) { cfg = { profils: [f.a.trim(), f.b.trim()], moi: 'p1', semaines: 8 }; if (!cfg.profils[0] || !cfg.profils[1]) { cfg = null; return toast('Indiquez les deux prénoms.'); } sauverCfg(); location.hash = '#/voter'; demarrerDonnees(); },
  invitation(f) {
    const i = L.lireInvitation(f.inv);
    if (!i) return toast('Invitation non reconnue. Copiez le message en entier.');
    cfg = { ...cfg, ...i, moi: null, semaines: cfg?.semaines || 8 }; sauverCfg(); invitationUrl = ''; demarrerDonnees();
  },
  firebase(f) {
    const c = L.lireConfigFirebase(f.config);
    if (!c) return toast('Configuration non reconnue : il manque apiKey ou projectId.');
    if (!cfg.code) return toast('Copiez et publiez d’abord les règles Firebase (étape 1).');
    cfg.firebase = c; sauverCfg(); demarrerDonnees();
  },
  fiche(f, form) {
    D.modifierPrenom(form.dataset.id, { genre: f.genre, origine: f.origine.trim(), signification: f.signification.trim(), personnes: f.personnes.trim(), notes: f.notes.trim(), source: f.source.trim(), variantes: f.variantes.trim(), tags: L.lireTags(f.tags) });
    toast('Fiche enregistrée.'); rendre(true);
  },
  top(f) {
    if (!D.etat.pret) return toast('Attendez la fin de la connexion, puis réessayez.');
    const cree = Date.now(), vus = new Set();
    const neufs = I.plusDonnes(insee, +f.n).map((x) => ({ id: L.idPrenom(x.graphie), prenom: casse(x.graphie), genre: x.genre, tags: [], source: `Insee, ${f.n} plus donnés ${periode()}`, lot: 'insee', archive: false, cree }))
      .filter((p) => !D.etat.prenoms.has(p.id) && !vus.has(p.id) && vus.add(p.id));
    if (!neufs.length) return toast('Tous ces prénoms sont déjà au catalogue.');
    D.ajouterPrenoms(neufs); rapide.file = null;
    toast(`${plur(neufs.length, 'prénom ajouté', 'prénoms ajoutés')}.`); location.hash = '#/catalogue';
  },
  ajout(f) {
    if (!D.etat.pret) return toast('Attendez la fin de la connexion, puis réessayez.');
    const { neufs } = trierAjout(f.liste), cree = Date.now();
    if (!neufs.length) return toast('Aucun nouveau prénom à ajouter.');
    D.ajouterPrenoms(neufs.map((p) => ({ ...p, genre: f.genre, tags: L.lireTags(f.tags), source: f.source.trim(), archive: false, cree })));
    rapide.file = null; toast(`${plur(neufs.length, 'prénom ajouté', 'prénoms ajoutés')}.`); location.hash = '#/catalogue';
  },
};
const aRetirer = () => [...D.etat.prenoms.values()].filter((p) => p.lot === 'insee' && !groupes.has(p.id)).map((p) => p.id);
const trierAjout = (t) => { const l = L.lireListe(t); return { neufs: l.filter((p) => !D.etat.prenoms.has(p.id)), deja: l.filter((p) => D.etat.prenoms.has(p.id)) }; };

// ---------- Rendu et navigation
const route = () => { const [, r, id] = location.hash.split('/'); return vues[r] ? [r, decodeURIComponent(id || '')] : ['voter', '']; };
const ONGLETS = [['voter', 'Voter', 'M12 20s-7-4.4-9-9c-1.2-3 .8-6 4-6 2 0 3.500 1 5 3 1.500-2 3-3 5-3 3.200 0 5.200 3 4 6-2 4.600-9 9-9 9z'], ['catalogue', 'Catalogue', 'M4 6h16M4 12h16M4 18h10'], ['synthese', 'Synthèse', 'M5 20v-7M12 20V5M19 20v-10'], ['reglages', 'Réglages', 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.500v5M9 13.500v5']];
let enAttente = false, derniereRoute = '';

function rendre(force) {
  const saisie = vue.contains(document.activeElement) && document.activeElement.matches('input, textarea, select');
  if (!force && (saisie || vue.querySelector('form.modifie'))) { enAttente = true; return; } // ne pas effacer une saisie en cours
  enAttente = false;
  const nav = $('#onglets'), pret = cfg && cfg.moi && insee;
  nav.hidden = !pret;
  if (!insee) return;
  if (!pret) { vue.innerHTML = ech(!cfg ? accueil() : choixProfil()); return; }
  const [r, id] = route(), cle = location.hash;
  const ouverts = [...vue.querySelectorAll('details')].map((d) => d.open);
  vue.innerHTML = D.etat.pret || r === 'reglages' ? ech(vues[r](id)) : ech(h`<p class="vide">${D.etat.erreur || 'Connexion en cours…'}</p>${D.etat.erreur ? h`<p><a class="btn" href="#/reglages">Ouvrir les réglages</a></p>` : ''}`);
  if (cle === derniereRoute) vue.querySelectorAll('details').forEach((d, i) => { d.open = !!ouverts[i]; });
  else { scrollTo(0, 0); derniereRoute = cle; }
  nav.innerHTML = ech(ONGLETS.map(([a, n, d]) => h`<a href="#/${a}"${a === r ? brut(' aria-current="page"') : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}${a === 'reglages' && D.etat.statut === 'erreur' ? ' ⚠️' : ''}</a>`));
}
let defilement = {}; // retrouver sa place dans une liste en revenant d'une fiche
addEventListener('hashchange', (e) => {
  if (lireInvitationUrl()) return;
  defilement[new URL(e.oldURL).hash] = positionAvant;
  const r = route()[0];
  if (r === 'voter' && rapide.file && !courant()) rapide.file = null;
  rendre(true);
  if (['catalogue', 'synthese'].includes(r) && e.oldURL.includes('#/p/')) scrollTo(0, defilement[location.hash] || 0);
});
let positionAvant = 0;
addEventListener('scroll', () => { positionAvant = scrollY; }, { passive: true });

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) actions[b.dataset.a](b.dataset);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  formulaires[e.target.dataset.form](Object.fromEntries(new FormData(e.target)), e.target);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.form) t.form.classList.add('modifie');
  if (t.dataset.f) { filtres[t.dataset.f] = t.value; $('#liste').innerHTML = ech(contenuListe()); }
  if (t.dataset.r) { rapide[t.dataset.r] = t.value; rapide.file = null; rendre(true); }
  if (t.hasAttribute('data-commentaire') && route()[0] === 'voter') rapide.commentaire = t.value;
  if (t.name === 'liste') { const { neufs, deja } = trierAjout(t.value); $('#apercu').textContent = `${plur(neufs.length, 'nouveau', 'nouveaux')}${deja.length ? ` · déjà au catalogue, ignorés : ${deja.map((p) => p.prenom).join(', ')}` : ''}`; }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.c === 'moi') cfg.moi = t.value;
  else if (t.dataset.c === 'semaines') t.value = cfg.semaines = Math.min(104, Math.max(1, Math.round(+t.value) || 8));
  else return;
  sauverCfg(); rapide.file = null; toast('Réglage enregistré.');
});
document.addEventListener('focusout', () => setTimeout(() => {
  const t = $('[data-commentaire]');
  if (enAttente && !(route()[0] === 'p' && t?.value)) rendre();
}, 0));

function lireInvitationUrl() {
  if (!location.hash.includes('PRENOMS-')) return false;
  invitationUrl = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  if (cfg?.firebase) { invitationUrl = ''; toast('Cet appareil est déjà synchronisé.'); }
  else if (cfg) { location.hash = '#/reglages'; }
  rendre(true);
  return true;
}
function demarrerDonnees() {
  rapide.file = null; rendre(true);
  D.ouvrir(cfg).then(() => rendre()).catch((e) => { Object.assign(D.etat, { statut: 'erreur', erreur: `Synchronisation impossible : ${e.message}` }); rendre(true); });
}
let nbVus = 0;
Fi.surFiches(() => rendre());
D.surChangement(() => {
  Fi.charger([...D.etat.prenoms.keys()]);
  groupes = L.grouper(D.etat.votes.values());
  if (D.etat.prenoms.size !== nbVus) { nbVus = D.etat.prenoms.size; if (rapide.file && !rapide.file.length) rapide.file = null; }
  rendre();
});

try {
  const r = await fetch('data/insee.json');
  if (!r.ok) throw new Error();
  insee = I.indexer(await r.json());
  lireInvitationUrl();
  if (cfg) demarrerDonnees(); else rendre(true);
} catch (e) { console.error(e); vue.innerHTML = '<p class="vide">Les données INSEE n’ont pas pu être chargées. Vérifiez votre connexion, puis rechargez la page.</p>'; }
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
