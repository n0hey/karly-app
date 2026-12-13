/* Karly · ce que l'app garde sur l'appareil.
   - L'état (recherche, copie du profil, locations, messages, voitures mises en location) dans localStorage.
   - Les photos (état des lieux, voitures mises en location) dans IndexedDB, avec leur date et leur heure.
   Le compte et le profil sont enregistrés sur le serveur (serveur.js) ; le reste ne quitte pas encore l'appareil. */
(function (root) {
  "use strict";

  const CLE = "karly.v1";
  const BASE = "karly";
  const MAGASIN = "photos";
  let memoire = null;

  function vide() {
    return { recherche: {}, compte: null, inscription: null, apresInscription: null, paiement: null, reservations: [], brouillon: null,
      conversations: [], brouillonsMessages: {}, filtreMessages: "tous", voitures: [],
      /* Copies de ce que le serveur a renvoyé, pour s'afficher hors ligne. */
      partagees: [], conversationsServeur: [], messagesServeur: {}, reservationsProprio: [] };
  }

  function lire() {
    if (memoire) return memoire;
    let lu = null;
    try { lu = JSON.parse(root.localStorage.getItem(CLE)); } catch (e) { lu = null; }
    memoire = Object.assign(vide(), lu && typeof lu === "object" ? lu : {});
    ["reservations", "conversations", "voitures", "partagees", "conversationsServeur", "reservationsProprio"].forEach((c) => { if (!Array.isArray(memoire[c])) memoire[c] = []; });
    if (!memoire.messagesServeur || typeof memoire.messagesServeur !== "object") memoire.messagesServeur = {};
    if (!memoire.brouillonsMessages || typeof memoire.brouillonsMessages !== "object") memoire.brouillonsMessages = {};
    if (!memoire.recherche || typeof memoire.recherche !== "object") memoire.recherche = {};
    return memoire;
  }

  /* Renvoie false si l'appareil refuse l'écriture (stockage plein ou désactivé). */
  function ecrire() {
    try { root.localStorage.setItem(CLE, JSON.stringify(memoire)); return true; }
    catch (e) { return false; }
  }

  /* ---------- photos ---------- */
  let base = null;

  function ouvrir() {
    if (base) return base;
    base = new Promise((ok, ko) => {
      if (!root.indexedDB) { ko(new Error("indexedDB absent")); return; }
      const demande = root.indexedDB.open(BASE, 1);
      demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN, { keyPath: "cle" });
      demande.onsuccess = () => ok(demande.result);
      demande.onerror = () => ko(demande.error);
      demande.onblocked = () => ko(new Error("base bloquée"));
    }).catch((e) => { base = null; throw e; });
    return base;
  }

  function transaction(mode, action) {
    return ouvrir().then((db) => new Promise((ok, ko) => {
      const t = db.transaction(MAGASIN, mode);
      const resultat = action(t.objectStore(MAGASIN));
      t.oncomplete = () => ok(resultat && "result" in resultat ? resultat.result : undefined);
      t.onerror = () => ko(t.error);
      t.onabort = () => ko(t.error || new Error("transaction annulée"));
    }));
  }

  function mettrePhoto(cle, blob, date) {
    return transaction("readwrite", (m) => m.put({ cle, blob, date }));
  }

  /* Toutes les photos dont la clé commence par `prefixe`, dans l'ordre des clés. */
  function lirePhotos(prefixe) {
    const plage = root.IDBKeyRange.bound(prefixe, prefixe + "￿");
    return transaction("readonly", (m) => m.getAll(plage)).then((liste) => liste || []);
  }

  /* Échange deux photos en une seule opération : tout réussit, ou rien ne change.
     Si l'une des deux manque, l'autre prend simplement sa place. */
  function echangerPhotos(cleA, cleB) {
    return transaction("readwrite", (m) => {
      const a = m.get(cleA), b = m.get(cleB);
      b.onsuccess = () => {
        const x = a.result, y = b.result;
        if (x) m.put({ cle: cleB, blob: x.blob, date: x.date }); else m.delete(cleB);
        if (y) m.put({ cle: cleA, blob: y.blob, date: y.date }); else m.delete(cleA);
      };
    });
  }

  function supprimerPhotos(prefixe) {
    const plage = root.IDBKeyRange.bound(prefixe, prefixe + "￿");
    return transaction("readwrite", (m) => m.delete(plage));
  }

  function toutEffacer() {
    memoire = vide();
    try { root.localStorage.removeItem(CLE); } catch (e) { /* rien à effacer */ }
    return transaction("readwrite", (m) => m.clear()).catch(() => undefined);
  }

  root.KarlyStockage = { lire, ecrire, mettrePhoto, lirePhotos, echangerPhotos, supprimerPhotos, toutEffacer };
})(window);
