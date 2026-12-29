// Données partagées. Mode local (cet appareil) ou synchronisé (Firestore, y compris hors ligne).
import { champsManquants } from './logique.js';

const CLE = 'prenoms.donnees';
export const etat = { prenoms: new Map(), votes: new Map(), statut: 'local', erreur: '', pret: false };
let fb = null, refs = null, prevenir = () => {}, arreter = [];

export const surChangement = (f) => { prevenir = f; };

function lireLocal() {
  try { return JSON.parse(localStorage.getItem(CLE)) || { prenoms: [], votes: [] }; } catch { return { prenoms: [], votes: [] }; }
}
function ecrireLocal() {
  localStorage.setItem(CLE, JSON.stringify({ prenoms: [...etat.prenoms.values()], votes: [...etat.votes.values()] }));
}

export async function ouvrir(cfg) {
  arreter.forEach((f) => f()); arreter = []; refs = null;
  if (!cfg.firebase) {
    const l = lireLocal();
    etat.prenoms = new Map(l.prenoms.map((p) => [p.id, p]));
    etat.votes = new Map(l.votes.map((v) => [v.id, v]));
    Object.assign(etat, { statut: 'local', erreur: '', pret: true });
    return prevenir();
  }
  Object.assign(etat, { statut: 'connexion', erreur: '', pret: false, prenoms: new Map(), votes: new Map() });
  prevenir();
  fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(cfg.firebase, cfg.code);
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  if (cfg.firebase.emulateur) fb.connectFirestoreEmulator(db, '127.0.0.1', cfg.firebase.emulateur);
  refs = { db, prenoms: fb.collection(db, 'espaces', cfg.code, 'prenoms'), votes: fb.collection(db, 'espaces', cfg.code, 'votes') };
  const recu = { prenoms: false, votes: false }, serveur = { prenoms: false, votes: false }, attente = {};
  let migre = false;
  for (const nom of ['prenoms', 'votes']) {
    arreter.push(fb.onSnapshot(refs[nom], { includeMetadataChanges: true }, (s) => {
      etat[nom] = new Map(s.docs.map((d) => [d.id, { ...d.data(), id: d.id }]));
      recu[nom] = true;
      serveur[nom] = !s.metadata.fromCache;
      attente[nom] = s.metadata.hasPendingWrites;
      etat.pret = recu.prenoms && recu.votes;
      const enLigne = serveur.prenoms && serveur.votes;
      etat.statut = !enLigne ? 'horsligne' : attente.prenoms || attente.votes ? 'envoi' : 'synchro';
      if (enLigne && !migre) { // premier contact : on verse ce qui avait été saisi sur cet appareil
        migre = true;
        const l = lireLocal();
        if (l.prenoms.length || l.votes.length) {
          completer(l).then(() => localStorage.removeItem(CLE)).catch(echec);
        }
      }
      prevenir();
    }, echec));
  }
}

function echec(e) {
  etat.statut = 'erreur';
  etat.erreur = e.code === 'permission-denied'
    ? 'Accès refusé par Firebase : les règles de sécurité ne sont pas publiées, ou leur code ne correspond pas.'
    : `Erreur de synchronisation : ${e.message}`;
  prevenir();
}

/** ops : [{ type: 'prenoms'|'votes', id, val }]. Fusionne avec l'existant. */
async function ecrire(ops) {
  if (!refs) {
    for (const o of ops) etat[o.type].set(o.id, { ...etat[o.type].get(o.id), ...o.val, id: o.id });
    ecrireLocal(); prevenir();
    return;
  }
  const envois = [];
  for (let i = 0; i < ops.length; i += 400) {
    const lot = fb.writeBatch(refs.db);
    for (const { type, id, val } of ops.slice(i, i + 400)) {
      const { id: _, ...v } = val;
      lot.set(fb.doc(refs[type], id), v, type === 'votes' ? {} : { merge: true });
    }
    envois.push(lot.commit());
  }
  await Promise.all(envois);
}

// Hors ligne, Firestore ne répond qu'au retour du réseau : on n'attend pas, on signale les échecs.
const lancer = (ops) => { ecrire(ops).catch(echec); };

export const modifierPrenom = (id, val) => lancer([{ type: 'prenoms', id, val }]);
export const ajouterPrenoms = (liste) => lancer(liste.map((p) => ({ type: 'prenoms', id: p.id, val: p })));
export function voter(prenom, qui, note, commentaire) {
  const v = { prenom, qui, note, commentaire: commentaire.trim().slice(0, 1000), at: Date.now() };
  lancer([{ type: 'votes', id: crypto.randomUUID(), val: v }]);
}
/** Ajoute ce qui manque, sans jamais écraser une fiche ou un vote existant. */
function completer({ prenoms, votes }) {
  const p = prenoms.filter((x) => !etat.prenoms.has(x.id)), v = votes.filter((x) => !etat.votes.has(x.id));
  return ecrire([...p.map((val) => ({ type: 'prenoms', id: val.id, val })), ...v.map((val) => ({ type: 'votes', id: val.id, val }))]);
}
export function importer(d) {
  const n = { prenoms: d.prenoms.filter((x) => !etat.prenoms.has(x.id)).length, votes: d.votes.filter((x) => !etat.votes.has(x.id)).length };
  completer(d).catch(echec);
  return n;
}
/** Enrichissement : remplit les champs vides des fiches présentes, n'ajoute aucun prénom. */
export function enrichir(d) {
  const ops = d.prenoms.filter((p) => etat.prenoms.has(p.id)).map((p) => ({ type: 'prenoms', id: p.id, val: champsManquants(etat.prenoms.get(p.id), p) })).filter((o) => Object.keys(o.val).length);
  if (ops.length) lancer(ops);
  return ops.length;
}
export function supprimerPrenoms(ids) {
  if (!refs) { ids.forEach((id) => etat.prenoms.delete(id)); ecrireLocal(); prevenir(); return; }
  for (let i = 0; i < ids.length; i += 400) {
    const lot = fb.writeBatch(refs.db);
    ids.slice(i, i + 400).forEach((id) => lot.delete(fb.doc(refs.prenoms, id)));
    lot.commit().catch(echec);
  }
}
