// Fiches fournies avec l'app (origine, signification, personnes connues), rangées par initiale.
// Elles complètent l'affichage sans rien écrire dans vos données : ce que vous saisissez prime toujours.
const lettres = new Map();
let prevenir = () => {};
export const surFiches = (f) => { prevenir = f; };

export function charger(ids) {
  for (const l of new Set(ids.map((id) => id[0]).filter((c) => /[a-z]/.test(c)))) {
    if (lettres.has(l)) continue;
    lettres.set(l, null);
    fetch(`data/fiches/${l}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((d) => { lettres.set(l, d); prevenir(); })
      .catch(() => { lettres.delete(l); }); // hors ligne : nouvel essai au prochain affichage
  }
}

/** Vrai tant que les fiches de cette initiale ne sont pas arrivées. */
export const enAttente = (id) => /[a-z]/.test(id[0]) && !lettres.get(id[0]);

/** Fiche affichée : vos champs d'abord, puis ceux de l'app pour ce qui est vide. */
export function fusionner(p, b) {
  if (!b) return p;
  const pris = { origine: p.origine || b.o || '', signification: p.signification || (p.origine && p.origine !== b.o ? '' : b.s) || '',
    connus: p.connus?.length ? p.connus : (b.c || []).map(([nom, desc, url]) => ({ nom, desc, url })) };
  const extrait = pris.origine || pris.signification ? '' : b.e || '';
  const proche = pris.origine || pris.signification || extrait || !b.v ? null : { nom: b.v[0], texte: b.v[1] };
  const vus = new Set((p.refs || []).map((r) => r.url));
  const aide = extrait || proche || (!p.origine && b.o) || (!p.signification && pris.signification);
  return { ...p, ...pris, extrait, proche, refs: [...(p.refs || []), ...(aide ? (b.r || []).filter(([, u]) => !vus.has(u)).map(([nom, url]) => ({ nom, url })) : [])] };
}
export function complet(p) { return fusionner(p, (lettres.get(p.id[0]) || {})[p.id]); }
