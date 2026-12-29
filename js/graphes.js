import { NOTES, NOTE } from './logique.js';
const nb = (n) => n.toLocaleString('fr-FR');

/** Découpe la série aux années non communiquées : le trait s'interrompt, il ne descend pas à 0. */
function troncons(pts) {
  const out = [[]];
  for (const p of pts) p ? out.at(-1).push(p) : out.push([]);
  return out.filter((t) => t.length);
}
const trace = (t, r) => (t.length > 1
  ? `<polyline points="${t.map((p) => p.join(',')).join(' ')}"/>`
  : `<circle class="pt" cx="${t[0][0]}" cy="${t[0][1]}" r="${r}"/>`);

export function miniCourbe(total) {
  const L = 72, H = 22, max = Math.max(...total);
  if (!total.some((v) => v !== null)) return '';
  const pts = total.map((v, i) => v === null ? null : [+(3 + (i * (L - 6)) / (total.length - 1)).toFixed(1), +(H - 3 - (v / max) * (H - 6)).toFixed(1)]);
  const fin = pts.at(-1);
  return `<svg class="mini" viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" aria-hidden="true">${troncons(pts).map((t) => trace(t, 1.8)).join('')}${fin ? `<circle class="pt" cx="${fin[0]}" cy="${fin[1]}" r="2.6"/>` : ''}</svg>`;
}

export function courbe(total, annees, titre) {
  const L = 340, H = 130, g = 40, d = 14, h = 14, b = 22, max = Math.max(...total), pas = (L - g - d) / (total.length - 1);
  const x = (i) => g + i * pas, y = (v) => H - b - (v / max) * (H - b - h);
  const pts = total.map((v, i) => (v === null ? null : [+x(i).toFixed(1), +y(v).toFixed(1)]));
  return `<svg class="graphe" viewBox="0 0 ${L} ${H}" role="img" aria-label="${titre}, valeurs dans le tableau ci-dessous">
    <g class="grille"><line x1="${g}" x2="${L - d}" y1="${y(0)}" y2="${y(0)}"/><line x1="${g}" x2="${L - d}" y1="${y(max)}" y2="${y(max)}"/></g>
    <text x="${g - 6}" y="${y(0) + 4}" text-anchor="end">0</text><text x="${g - 6}" y="${y(max) + 4}" text-anchor="end">${nb(max)}</text>
    <text x="${x(0)}" y="${H - 5}" text-anchor="middle">${annees[0]}</text><text x="${x(total.length - 1)}" y="${H - 5}" text-anchor="end" dx="12">${annees.at(-1)}</text>
    <g class="serie">${troncons(pts).map((t) => trace(t, 3.5)).join('')}</g>
    ${total.map((v, i) => `<g class="survol" tabindex="-1"><rect x="${x(i) - pas / 2}" y="0" width="${pas}" height="${H - b}"/>${pts[i] ? `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="4"/>` : ''}<text x="${Math.min(Math.max(x(i), g + 45), L - 62)}" y="10" text-anchor="middle">${annees[i]} : ${v === null ? 'non communiqué' : '≈ ' + nb(v)}</text></g>`).join('')}
  </svg>`;
}

/** Votes successifs. series : [{ classe, nom, votes }] */
export function evolution(series) {
  const tous = series.flatMap((s) => s.votes);
  const L = 340, H = 195, g = 34, d = 14, h = 14, b = 24;
  const t0 = Math.min(...tous.map((v) => v.at)), t1 = Math.max(...tous.map((v) => v.at));
  const x = (t) => (t1 === t0 ? (g + L - d) / 2 : g + 10 + ((t - t0) / (t1 - t0)) * (L - g - d - 20));
  const y = (n) => h + ((2 - (n === 'neutre' ? -0.5 : NOTE[n].pts)) / 5) * (H - h - b);
  const jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' });
  const dessin = series.map((s, k) => {
    const p = s.votes.map((v) => [x(v.at).toFixed(1), (y(v.note) + (series.length > 1 ? (k ? 2.5 : -2.5) : 0)).toFixed(1)]);
    return `<g class="${s.classe}">${p.length > 1 ? `<polyline points="${p.map((q) => q.join(',')).join(' ')}"/>` : ''}${p.map((q) => (k ? `<rect class="marque" x="${q[0] - 4.5}" y="${q[1] - 4.5}" width="9" height="9" rx="1"/>` : `<circle class="marque" cx="${q[0]}" cy="${q[1]}" r="5"/>`)).join('')}</g>`;
  }).join('');
  return `<svg class="graphe evolution" viewBox="0 0 ${L} ${H}" role="img" aria-label="Évolution des votes, détail dans la liste ci-dessous">
    <g class="grille">${NOTES.map((n) => `<line x1="${g}" x2="${L - d}" y1="${y(n.id)}" y2="${y(n.id)}"/>`).join('')}</g>
    ${NOTES.map((n) => `<text x="8" y="${y(n.id) + 5}" class="emoji">${n.emoji}</text>`).join('')}
    ${jour(t0) === jour(t1) ? `<text x="${(g + L - d) / 2}" y="${H - 5}" text-anchor="middle">${jour(t0)}</text>` : `<text x="${g + 2}" y="${H - 5}">${jour(t0)}</text><text x="${L - d}" y="${H - 5}" text-anchor="end">${jour(t1)}</text>`}
    ${dessin}</svg>`;
}
