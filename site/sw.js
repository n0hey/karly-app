/* Karly · garde l'app utilisable sans réseau.
   Le réseau passe toujours d'abord : on ne sert la copie gardée que s'il ne répond pas.
   Ainsi une mise à jour du site s'affiche dès la visite suivante.
   L'outil de lecture du permis (js/vendor/tesseract, environ 6 Mo) n'est pas gardé d'avance :
   il l'est à sa première utilisation, comme tout fichier reçu du réseau. */
const CACHE = "karly-v8";
const BASE = [
  "./", "./css/karly.css", "./css/app.css",
  "./js/mascotte.js", "./js/prix.js", "./js/lieux.js", "./js/stockage.js", "./js/permis.js", "./js/vendor/supabase.js", "./js/config.js", "./js/serveur.js", "./js/app.js",
  "./donnees/voitures.json", "./donnees/lieux.json", "./donnees/marques.json", "./donnees/credits.json", "./img/karly-de-face.svg", "./img/icone.svg",
  "./img/icone-192.png", "./manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    /* « no-cache » : le navigateur redemande toujours au serveur si le fichier a changé. */
    fetch(req, { cache: "no-cache" }).then((rep) => {
      if (rep.ok) { const copie = rep.clone(); caches.open(CACHE).then((c) => c.put(req, copie)); }
      return rep;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((rep) => rep || Response.error()))
  );
});
