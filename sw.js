// Réseau d'abord (l'app reste à jour), copie locale si le réseau manque ou tarde.
const CACHE = 'prenoms-v1';
const FICHIERS = ['./', 'css/style.css', 'js/app.js', 'js/insee.js', 'js/logique.js', 'js/donnees.js', 'js/graphes.js', 'js/fiches.js',
  'vendor/firebase.js', 'data/insee.json', 'firestore.rules', 'manifest.webmanifest', 'icons/icone.svg', 'icons/icone-192.png', 'icons/icone-180.png'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('prenoms-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const cle = e.request.mode === 'navigate' ? './' : e.request;
    const reseau = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(cle, r.clone()); return r; });
    e.waitUntil(reseau.catch(() => {}));
    const copie = await c.match(cle);
    if (!copie) return reseau;
    return Promise.race([reseau.catch(() => copie), new Promise((ok) => setTimeout(() => ok(copie), 2500))]);
  })());
});
