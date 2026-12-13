/* Karly · l'app.
   Une seule page, des écrans choisis par l'adresse (#/voiture/fiat-500, #/locations…).
   Le compte et le profil sont enregistrés sur le serveur (js/serveur.js). Les voitures viennent encore de
   donnees/voitures.json ; les locations, les messages et les voitures mises en location vivent sur l'appareil.
   Le permis de circulation se lit sur l'appareil (js/permis.js). */
(function () {
  "use strict";

  const P = window.KarlyPrix;
  const L = window.KarlyLieux;
  const M = window.KarlyMascotte;
  const S = window.KarlyStockage;
  const LP = window.KarlyPermis;
  /* Phase de test (config.js) : réservations acceptées d'office, permis de circulation facultatif, aucune vérification. */
  const TEST = !!(window.KarlyConfig && window.KarlyConfig.phaseTest);
  const etat = S.lire();
  /* Si le fichier du serveur n'a pas pu être chargé, chaque demande échoue proprement au lieu de planter. */
  const K = window.KarlyServeur || new Proxy({}, { get: (o, nom) => nom === "pret" ? () => false : nom === "surDeconnexion" ? () => {} : () => Promise.resolve({ erreur: "indisponible" }) });

  const HEURE = 3600000;
  const RAYONS = [5, 10, 25, 50, 100, 200];   // en kilomètres, autour du lieu cherché
  const RAYON_DEFAUT = 25;
  const LIEU_DEFAUT = { nom: "Lausanne", canton: "VD", lat: 46.5218, lon: 6.633 };
  const BOITES = [["automatique", "Boîte automatique"], ["manuelle", "Boîte manuelle"]];
  /* La distance que le propriétaire laisse parcourir, comptée sur toute la location. */
  const DISTANCES = [["", "Toutes les distances"], ["100", "Au moins 100 km"], ["250", "Au moins 250 km"], ["500", "Au moins 500 km"], ["1000", "Au moins 1'000 km"], ["illimite", "Distance illimitée"]];
  const TRIS = [["distance", "Les plus proches"], ["prix", "Les moins chères"], ["prix-haut", "Les plus chères"], ["note", "Les mieux notées"]];
  const ANGLES = ["Avant", "Avant droit", "Côté droit", "Arrière droit", "Arrière", "Arrière gauche", "Côté gauche", "Avant gauche"];
  const NIVEAUX = ["Plein", "3/4", "1/2", "1/4", "Presque vide"];
  const TYPES = [["citadine", "Citadine"], ["compacte", "Compacte"], ["familiale", "Familiale"], ["utilitaire", "Utilitaire"]];
  const CLES = { main: "Remise en main propre", boite: "Boîte à clés à code", telephone: "Ouverture par le téléphone" };
  const PAIEMENTS = { twint: "TWINT", carte: "Carte bancaire" };

  const vue = document.getElementById("vue");
  let jeton = 0;          // identifie l'écran affiché, pour ignorer les réponses arrivées trop tard
  let liens = [];         // adresses d'images à libérer au prochain écran
  let navigue = false;    // devient vrai au premier changement d'écran
  let avisLieu = "";      // message affiché une fois au-dessus des résultats
  let motDePasse = "";    // gardé en mémoire le temps de l'envoyer au serveur, jamais enregistré sur l'appareil
  let fluxMotDePasse = ""; // l'écran pour lequel il a été écrit : il ne passe pas d'un parcours à l'autre
  let codeAccepte = false; // mot de passe oublié : le code a été accepté, il ne sert pas deux fois
  let focusOnglet = false; // vrai quand on vient de changer d'onglet dans Locations

  /* ---------- petits outils ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ic = (nom) => `<svg aria-hidden="true" focusable="false"><use href="#i-${nom}"/></svg>`;
  const deux = (n) => String(n).padStart(2, "0");
  const chf = P.chf;

  function sauver() {
    if (!S.ecrire()) toast("Cet appareil refuse l'enregistrement. Tes changements seront perdus à la fermeture.");
  }

  const fmtJour = new Intl.DateTimeFormat("fr-CH", { weekday: "short", day: "numeric", month: "short" });
  function heure(d) { return d.getHours() + " h" + (d.getMinutes() ? " " + deux(d.getMinutes()) : ""); }
  function quand(iso) { const d = new Date(iso); return fmtJour.format(d) + " à " + heure(d); }
  const fmtJourLong = new Intl.DateTimeFormat("fr-CH", { weekday: "long", day: "numeric", month: "long" });
  /* Pour les phrases : « mercredi 25 novembre », sans point final qui doublerait celui de la phrase. */
  function jour(iso) { return fmtJourLong.format(new Date(iso)); }
  function pourChamp(d) { return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()) + "T" + deux(d.getHours()) + ":" + deux(d.getMinutes()); }
  function dans(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 60) return min + " min";
    const h = Math.floor(min / 60);
    if (h < 48) return h + " h" + (min % 60 ? " " + deux(min % 60) : "");
    return Math.floor(h / 24) + " jours";
  }
  function distance(a, b) {
    const rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  }
  function fmtDistance(km) {
    if (km < 1) return Math.max(50, Math.round(km * 20) * 50) + " m";
    return km.toFixed(km < 10 ? 1 : 0).replace(".", ",") + " km";
  }
  function fmtKm(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "'") + " km"; }
  function fmtNote(n) { return Number(n).toFixed(1).replace(".", ","); }

  /* ---------- recherche : valeurs par défaut ---------- */
  function datesParDefaut() {
    const d = new Date(Date.now() + 2 * HEURE);
    d.setSeconds(0, 0);
    d.setMinutes(d.getMinutes() > 30 ? 60 : d.getMinutes() > 0 ? 30 : 0);
    return { debut: pourChamp(d), fin: pourChamp(new Date(d.getTime() + 24 * HEURE)) };
  }
  function coordonnees(x) { return !!x && Number.isFinite(x.lat) && Number.isFinite(x.lon); }
  function recherche() {
    const r = etat.recherche;
    /* Le lieu : "moi" (avec la position), ou un lieu choisi { nom, lat, lon }.
       Avant la saisie libre, c'était l'identifiant d'une ville : origine() le convertit. */
    const lieuBon = r.lieu === "moi" ? coordonnees(r.position)
      : typeof r.lieu === "string" ? !!r.lieu
      : coordonnees(r.lieu) && typeof r.lieu.nom === "string" && !!r.lieu.nom;
    if (!lieuBon) r.lieu = Object.assign({}, LIEU_DEFAUT);
    if (!RAYONS.includes(r.rayon)) r.rayon = RAYON_DEFAUT;
    /* Anciens filtres : le type de voiture et la réservation immédiate n'existent plus dans la recherche. */
    if (r.auto && r.boite === undefined) r.boite = "automatique";
    delete r.auto; delete r.type; delete r.immediat;
    if (!BOITES.some(([id]) => id === r.boite)) r.boite = "";
    if (!DISTANCES.some(([id]) => id === r.km)) r.km = "";
    if (!TRIS.some(([id]) => id === r.tri)) r.tri = "distance";
    const passe = !r.debut || Number.isNaN(new Date(r.debut).getTime()) || new Date(r.debut).getTime() < Date.now();
    if (passe || !r.fin) Object.assign(r, datesParDefaut());
    return r;
  }

  /* ---------- données ---------- */
  let donnees = null;
  let enCours = null;
  function charger() {
    if (donnees) return Promise.resolve(donnees);
    if (!enCours) {
      enCours = fetch("donnees/voitures.json")
        .then((r) => { if (!r.ok) throw new Error("réponse " + r.status); return r.json(); })
        .then((j) => { donnees = j; return j; })
        .catch((e) => { enCours = null; throw e; });
    }
    return enCours;
  }
  /* ---------- voitures en ligne des membres (serveur) ----------
     Gardées aussi sur l'appareil : la recherche et les fiches restent consultables hors ligne.
     Renvoie une promesse qui ne rejette jamais ; elle vaut true si la liste a changé. */
  let partageesLe = 0, partageesEnCours = null;
  function rafraichirPartagees(force) {
    if (!K.pret()) return Promise.resolve(false);
    if (!force && Date.now() - partageesLe < 20000) return Promise.resolve(false);
    if (!partageesEnCours) {
      partageesEnCours = K.voituresEnLigne().then((r) => {
        partageesEnCours = null;
        if (r.erreur) return false;
        partageesLe = Date.now();
        const avant = JSON.stringify(etat.partagees || []);
        etat.partagees = r.voitures;
        if (JSON.stringify(r.voitures) === avant) return false;
        sauver();
        return true;
      });
    }
    return partageesEnCours;
  }
  /* Une voiture d'un membre, sous la forme d'une voiture du catalogue. */
  function ligneVersVoiture(l) {
    const moi = !!(etat.compte && etat.compte.id === l.proprietaire);
    return {
      id: l.id, partagee: true, aMoi: moi, proprietaireId: l.proprietaire, prenom: moi ? etat.compte.prenom : l.prenom || "",
      modele: l.modele, annee: l.annee, type: l.type, forme: l.type === "utilitaire" ? "fourgon" : "voiture", couleur: "",
      ville: "", villeNom: l.ville, quartier: l.quartier, lat: l.lat, lon: l.lon,
      prixJour: l.prix_jour, caution: CAUTIONS[l.type] || CAUTIONS.citadine, places: l.places, boite: l.boite, energie: l.energie,
      mode: l.mode, delaiReponseH: l.delai_h, cles: l.cles, ageMin: l.age_min, animaux: !!l.animaux, etranger: !!l.etranger,
      proprietaire: l.appartient === "entreprise" ? "professionnel" : l.appartient === "autre" ? "autre" : "particulier",
      kmParJour: l.km_jour == null ? "illimite" : l.km_jour, note: null, locations: 0,
      pneus: l.pneus || "", equipements: Array.isArray(l.equipements) ? l.equipements : [], description: l.description || "",
      photos: Array.isArray(l.photos) ? l.photos : [], version: l.maj_le || "",
    };
  }
  function photoPartagee(v, k) { return K.pret() ? K.photoVoiture(v.proprietaireId, v.id, k, v.version) : ""; }
  /* La voiture demandée. Celle d'un membre est relue sur le serveur : elle a pu être mise en pause ou modifiée.
     Sans réseau, la copie gardée sur l'appareil s'affiche. */
  async function voitureParId(d, id) {
    let v = trouverVoiture(d, id);
    if (!v || v.partagee) { await rafraichirPartagees(true); v = trouverVoiture(d, id); }
    return v;
  }

  function origine(d) {
    const r = recherche();
    if (r.lieu === "moi") return { nom: "ta position", lat: r.position.lat, lon: r.position.lon };
    if (typeof r.lieu === "string") {
      const v = d.villes.find((x) => x.id === r.lieu);
      r.lieu = v ? { nom: v.nom, lat: v.lat, lon: v.lon } : Object.assign({}, LIEU_DEFAUT);
    }
    return r.lieu;
  }

  /* ---------- réservations ---------- */
  const ACTIVES = ["demandee", "confirmee", "en_cours"];
  function reservation(id) { return etat.reservations.find((r) => r.id === id); }
  function chevauche(voitureId, debut, fin) {
    const d = new Date(debut).getTime(), f = new Date(fin).getTime();
    return etat.reservations.find((r) => r.voiture.id === voitureId && ACTIVES.includes(r.statut)
      && new Date(r.debut).getTime() < f && new Date(r.fin).getTime() > d);
  }
  /* creneaux : les dates prises d'une voiture d'un membre (serveur). */
  function prisParAutre(creneaux, debut, fin) {
    const d = new Date(debut).getTime(), f = new Date(fin).getTime();
    return (creneaux || []).some((c) => new Date(c.debut).getTime() < f && new Date(c.fin).getTime() > d);
  }
  /* Une demande sans réponse à temps expire seule, sans frais. Renvoie true si quelque chose a changé. */
  function mettreAJourStatuts() {
    let change = false;
    for (const r of etat.reservations) {
      if (r.statut === "demandee" && new Date(r.repondreAvant).getTime() <= Date.now()) { r.statut = "expiree"; change = true; }
    }
    if (change) sauver();
    return change;
  }
  const STATUTS = {
    demandee: ["warn", "clock", "Demande envoyée"],
    confirmee: ["ok", "check", "Confirmée"],
    en_cours: ["ok", "key", "En cours"],
    terminee: ["plain", "", "Terminée"],
    annulee: ["plain", "", "Annulée"],
    expiree: ["plain", "", "Demande expirée"],
  };
  function badgeStatut(s) {
    const [classe, icone, texte] = STATUTS[s] || STATUTS.terminee;
    return `<span class="k-badge ${classe}">${icone ? ic(icone) : ""}${texte}</span>`;
  }
  function badgeMode(v, long) {
    return v.mode === "immediate"
      ? `<span class="k-badge ok">${ic("bolt")}Réservation immédiate</span>`
      : `<span class="k-badge warn">${ic("clock")}Sur demande${long ? " · réponse sous " + v.delaiReponseH + " h" : ""}</span>`;
  }

  /* ---------- note, propriétaire, kilomètres ---------- */
  function noteVoiture(v) {
    if (!(v.locations > 0) || !(v.note > 0)) return `<span class="etoiles">Pas encore louée</span>`;
    return `<span class="etoiles">${ic("etoile")}<span class="sr">Note : </span><b>${fmtNote(v.note)}</b><span class="sr"> sur 5</span><span>· ${v.locations} ${v.locations > 1 ? "locations" : "location"}</span></span>`;
  }
  function prenomProprietaire(v) { return String((v.aMoi ? etat.compte && etat.compte.prenom : v.prenom) || "").trim(); }
  /* La photo de profil du propriétaire. Tant qu'il n'y a pas de vrais comptes, c'est l'initiale du prénom. */
  function avatar(v) {
    const prenom = prenomProprietaire(v);
    return `<span class="avatar" aria-hidden="true">${prenom ? esc(prenom.slice(0, 1).toUpperCase()) : ic("user")}</span>`;
  }
  function proprietaire(v) {
    const prenom = prenomProprietaire(v);
    return `<span class="hote">${avatar(v)}<span><span class="sr">Propriétaire : </span>${prenom ? esc(prenom) : "Propriétaire"}</span></span>`;
  }
  /* prix : le résultat de KarlyPrix.calculer, gardé tel quel dans les réservations. */
  function phraseKm(prix, court) {
    if (prix.kmIllimites) return court ? "Illimités, sans supplément" : "<b>Kilomètres illimités</b>, sans supplément au kilomètre.";
    return court ? `${prix.kmInclus} km inclus, puis ${chf(prix.prixKmSupplementaire)} par km`
      : `<b>${prix.kmInclus} km inclus</b>, puis ${chf(prix.prixKmSupplementaire)} par kilomètre en plus.`;
  }
  /* La localité d'une voiture : celle d'une annonce de cet appareil est écrite dessus, celle du catalogue se lit dans la liste des villes. */
  function villeDe(d, v) {
    if (v.villeNom) return v.villeNom;
    const x = d.villes.find((y) => y.id === v.ville);
    return x ? x.nom : "";
  }
  /* « Flon, Lausanne », ou « Gimel » quand aucun quartier n'est précisé. */
  function ouEst(v, ville) {
    const q = String(v.quartier || "").trim(), n = String(ville != null ? ville : v.villeNom || "").trim();
    return q && n && q !== n ? q + ", " + n : q || n;
  }
  /* « Professionnel », « Particulier », ou rien quand la voiture n'appartient ni à l'un ni à l'autre. */
  function typeProprietaire(v) { return v.proprietaire === "professionnel" ? "Professionnel" : v.proprietaire === "autre" ? "" : "Particulier"; }
  /* Le contenu d'une carte de voiture, dans la recherche comme dans l'aperçu d'une annonce. */
  function corpsCarte(v, lieu, prix, sousPrix, badge) {
    return `${visuel(v, "pic", "carte")}
      <span class="bas"><span class="mid"><b class="nom">${esc(v.modele)} <span class="an">${v.annee}</span></b><span class="ou">${lieu}</span>
        ${noteVoiture(v)}<span class="ou">Boîte ${esc(v.boite)} · ${prix.kmIllimites ? "km illimités" : prix.kmInclus + " km inclus"}</span>${badge || ""}${proprietaire(v)}</span>
      <span class="price"><b>${chf(prix.total)}</b><small>${sousPrix}</small></span></span>`;
  }

  /* ---------- photos des voitures ---------- */
  const TAILLES = { vignette: "88px", carte: "(min-width:900px) 340px, (min-width:560px) 50vw, 100vw", hero: "(min-width:672px) 608px, 100vw" };
  /* Une voiture du catalogue a sa photo dans img/voitures, une voiture en ligne d'un membre la sienne sur le serveur.
     Une annonce pas encore publiée a la sienne dans IndexedDB : elle est posée après l'affichage (poserPhotos). */
  function visuel(v, classe, taille, alt) {
    const id = encodeURIComponent(v.id);
    const source = v.partagee
      ? `src="${esc(photoPartagee(v, 0))}"`
      : v.aMoi
      ? `data-photo="voiture|${esc(v.id)}|0"`
      : `src="img/voitures/${id}-600.jpg" srcset="img/voitures/${id}-600.jpg 600w, img/voitures/${id}.jpg 1200w" sizes="${TAILLES[taille] || TAILLES.vignette}"`;
    return `<span class="${classe}"><img class="photo" ${source} alt="${esc(alt || "")}" width="600" height="400" decoding="async" data-forme="${esc(v.forme || "")}" data-couleur="${esc(v.couleur || "")}"></span>`;
  }
  /* Si la photo manque (hors ligne, fichier absent), une silhouette la remplace. */
  function sansPhoto(img) {
    if (img.dataset.absente === "retirer") { const li = img.closest("li"); if (li) li.hidden = true; return; }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "silhouette"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
    if (img.dataset.couleur) svg.style.color = img.dataset.couleur;
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", img.dataset.forme === "fourgon" ? "#van" : "#car");
    svg.appendChild(use);
    img.replaceWith(svg);
  }
  document.addEventListener("error", (e) => { const t = e.target; if (t && t.classList && t.classList.contains("photo")) sansPhoto(t); }, true);
  function poserPhotos(racine) {
    $$("img[data-photo]", racine).forEach((img) => {
      const cle = img.dataset.photo;
      img.removeAttribute("data-photo");
      S.lirePhotos(cle).then((liste) => {
        if (!img.isConnected) return;
        if (!liste.length) { sansPhoto(img); return; }
        const u = URL.createObjectURL(liste[0].blob); liens.push(u); img.src = u;
      }).catch(() => { if (img.isConnected) sansPhoto(img); });
    });
  }

  /* ---------- éléments communs ---------- */
  function toast(texte) {
    const t = document.getElementById("toast");
    t.innerHTML = `<span class="k-toast">${ic("check")}<span>${esc(texte)}</span></span>`;
    clearTimeout(toast.minuterie);
    toast.minuterie = setTimeout(() => { t.textContent = ""; }, 5000);
  }

  /* Question posée dans une fenêtre. Renvoie une promesse : true si la personne confirme. */
  function demander(q) {
    const d = document.getElementById("dialogue");
    if (!d || typeof d.showModal !== "function") return Promise.resolve(window.confirm(q.titre + "\n\n" + q.texte));
    d.innerHTML = `<h2 class="t-3" id="dlg-titre">${esc(q.titre)}</h2><p>${esc(q.texte)}</p>
      <div class="actions"><button class="k-btn ${q.danger ? "danger" : ""}" value="oui">${esc(q.oui)}</button><button class="k-btn sec" value="non">${esc(q.non)}</button></div>`;
    return new Promise((ok) => {
      const fermer = () => { d.removeEventListener("close", fermer); ok(d.returnValue === "oui"); };
      d.returnValue = "non";
      d.addEventListener("close", fermer);
      $$("button", d).forEach((b) => b.addEventListener("click", () => d.close(b.value)));
      d.showModal();
    });
  }

  /* Une étape est validée : une petite voiture traverse le bouton et laisse une coche, puis `puis` est appelé.
     Le dessin est dans css/karly.css. Si la personne a demandé moins de mouvement, la coche s'affiche sans trajet. */
  const CALME = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function partir(bouton, puis) {
    const moi = jeton;
    bouton.classList.add("va");
    bouton.setAttribute("aria-disabled", "true");
    bouton.insertAdjacentHTML("beforeend", `<span class="va-trace" aria-hidden="true"><svg class="va-auto" focusable="false"><use href="#car"/></svg></span><span class="va-coche" aria-hidden="true">${ic("check")}</span>`);
    setTimeout(() => { if (moi === jeton) puis(); }, CALME && CALME.matches ? 450 : 950);
  }

  /* Affiche les erreurs sous leurs champs et place le curseur sur le premier. Renvoie true s'il n'y en a aucune. */
  function montrerErreurs(erreurs, champs) {
    let premier = null, ok = true;
    champs.forEach((nom) => {
      const pb = erreurs[nom] || "";
      const bloc = $("#c-" + nom), el = $("#" + nom), zone = $("#e-" + nom);
      if (zone) zone.innerHTML = pb ? erreur(pb) : "";
      if (bloc) bloc.classList.toggle("err", !!pb);
      if (el) el.setAttribute("aria-invalid", !!pb);
      if (pb) { ok = false; if (!premier) premier = el || (bloc && $("input,select", bloc)); }
    });
    if (premier) premier.focus();
    return ok;
  }

  /* Un champ qu'on corrige perd son message d'erreur tout de suite. */
  function effacerErreur(nom) {
    const zone = $("#e-" + nom), bloc = $("#c-" + nom), el = $("#" + nom);
    if (zone) zone.innerHTML = "";
    if (bloc) bloc.classList.remove("err");
    if (el) el.removeAttribute("aria-invalid");
  }

  /* ---------- serveur ---------- */
  /* La phrase à afficher quand le serveur refuse ou ne répond pas. Les codes viennent de js/serveur.js. */
  const PHRASES_SERVEUR = {
    trop: "Trop d'essais en peu de temps. Attends une minute, puis réessaie.",
    "mdp-faible": "Ce mot de passe est trop simple. Choisis-en un plus long ou moins courant.",
    "email-invalide": "Cette adresse e-mail n'est pas acceptée. Vérifie-la, ou utilise une autre adresse.",
    "email-refuse": "Karly ne peut pas encore envoyer d'e-mail à cette adresse : l'inscription n'est pas encore ouverte à tout le monde.",
    existe: "Un compte existe déjà avec cette adresse.",
    code: "Ce code ne correspond pas ou n'est plus valable. Vérifie les 6 chiffres, ou demande un nouveau code.",
    identifiants: "L'e-mail ou le mot de passe ne correspond pas.",
    ferme: "Les inscriptions sont fermées pour l'instant.",
    age: "Il faut avoir 18 ans pour créer un compte.",
    session: "Ta session s'est fermée. Connecte-toi pour continuer.",
    refuse: "Ce n'est plus possible : la location ou la conversation a changé entre-temps. Recharge la page.",
  };
  function phraseServeur(code) {
    if (code === "reseau") return navigator.onLine === false
      ? "Tu es hors ligne. Ce que tu as écrit est gardé : réessaie quand le réseau sera là."
      : "Le serveur ne répond pas. Vérifie ta connexion, puis réessaie.";
    return PHRASES_SERVEUR[code] || "Quelque chose n'a pas marché de notre côté. Réessaie dans un instant.";
  }
  /* Pendant que le serveur répond, le bouton montre qu'il attend. */
  function occuper(bouton, oui) {
    if (!bouton) return;
    ["aria-disabled", "aria-busy"].forEach((a) => { if (oui) bouton.setAttribute(a, "true"); else bouton.removeAttribute(a); });
  }
  function avisLien(texte, href, libelle) {
    return `<p class="k-notice warn" role="alert">${ic("alert")}<span>${esc(texte)} <a href="${esc(href)}">${esc(libelle)}</a></span></p>`;
  }
  function champMotDePasse(libelle, auto, aide) {
    return `<div class="k-field" id="c-mdp"><label class="k-legend" for="mdp">${libelle}</label>
      <div class="avec-bouton"><input id="mdp" type="password" autocomplete="${auto}" maxlength="72" aria-describedby="e-mdp${aide ? " a-mdp" : ""}"><button type="button" class="k-link" id="voir" aria-label="Afficher le mot de passe">Afficher</button></div>
      <span id="e-mdp"></span>${aide ? `<small id="a-mdp">${aide}</small>` : ""}</div>`;
  }
  function brancherMotDePasse(flux) {
    const mdp = $("#mdp"), voir = $("#voir");
    if (fluxMotDePasse !== flux) { motDePasse = ""; fluxMotDePasse = flux; }
    mdp.value = motDePasse;
    mdp.addEventListener("input", () => { motDePasse = mdp.value; effacerErreur("mdp"); });
    voir.addEventListener("click", () => {
      const cache = mdp.type === "password";
      mdp.type = cache ? "text" : "password";
      voir.textContent = cache ? "Masquer" : "Afficher";
      voir.setAttribute("aria-label", (cache ? "Masquer" : "Afficher") + " le mot de passe");
    });
    return mdp;
  }

  /* Le membre connecté devient le compte de cet appareil.
     Ce que l'appareil gardait pour un autre membre (locations, messages, voitures, photos) est effacé. */
  async function adopter(p) {
    if (etat.dernierMembre && etat.dernierMembre !== p.id) {
      Object.assign(etat, { reservations: [], conversations: [], brouillonsMessages: {}, voitures: [], paiement: null, apresInscription: null,
        conversationsServeur: [], messagesServeur: {}, reservationsProprio: [] });
      try { await S.supprimerPhotos(""); } catch (e) { /* aucune photo à effacer */ }
    }
    etat.dernierMembre = p.id;
    etat.compte = { id: p.id, prenom: p.prenom, nom: p.nom, email: p.email, naissance: p.naissance, usage: p.usage };
    etat.inscription = null;
    delete etat.connexion;
    motDePasse = "";
    sauver(); pastille();
    /* Ce que le membre a déjà sur le serveur (voitures, locations, messages) arrive sans attendre. */
    synchroniserDonnees(true).then((change) => { if (change) rendre(); });
  }
  /* Un écran qui montre des données partagées les met à jour en arrivant ; il se redessine si elles ont changé. */
  /* Les locations et les réservations de mes voitures changent aussi chez l'autre membre : l'écran se relit tant qu'il est affiché.
     Il n'est pas redessiné pendant qu'une confirmation est ouverte. */
  function aJour() {
    const ici = jeton;
    const relire = (force) => synchroniserDonnees(force).then((change) => { if (change && ici === jeton && !document.querySelector("dialog[open]")) rendre(); });
    relire();
    ecouter(ici, 15000, () => relire(true));
  }
  /* La session est fermée : l'appareil n'affiche plus le compte. Renvoie true si quelque chose a changé. */
  function oublierCompte() {
    const c = etat.compte, i = etat.inscription;
    let change = !!c;
    etat.compte = null;
    if (c && !c.id) {
      /* Un compte créé avant l'arrivée du serveur n'existait que sur cet appareil : ce qui était écrit sert à créer le vrai compte. */
      const [a, m, j] = String(c.naissance || "").split("-").map(Number);
      etat.inscription = { email: c.email || "", prenom: c.prenom || "", nom: c.nom || "", annee: a || "", mois: m || "", jour: j || "", usage: c.usage || "" };
    } else if (i && (i.emailConfirme || "acces" in i)) {
      /* Sans session, l'e-mail n'est plus tenu pour confirmé : il faudra se connecter. */
      i.emailConfirme = false; i.envoyeA = "";
      delete i.acces; delete i.code; delete i.emailCode;
      change = true;
    }
    if (change) { sauver(); pastille(); }
    return change;
  }
  /* Le compte existe mais son inscription n'est pas finie : on la reprend au prénom, avec ce qui est déjà connu. */
  function reprendreInscription(p) {
    const i = etat.inscription && etat.inscription.email === p.email ? etat.inscription : {};
    const [a, m, j] = String(p.naissance || "").split("-").map(Number);
    etat.compte = null;
    etat.inscription = { email: p.email, envoyeA: p.email, emailConfirme: true,
      prenom: i.prenom || p.prenom, nom: i.nom || p.nom, annee: i.annee || a || "", mois: i.mois || m || "", jour: i.jour || j || "", usage: i.usage || p.usage };
    sauver(); pastille();
  }
  /* Une session vient de s'ouvrir : on lit le profil, puis on ouvre l'écran attendu. Renvoie un code d'erreur, ou "". */
  async function entrer(suite, moi, salut) {
    const r = await K.lireProfil();
    if (r.erreur) return r.erreur;
    if (r.profil.complet) {
      await adopter(r.profil);
      if (moi === jeton) { toast(salut || "Bonjour " + r.profil.prenom); location.replace(apresInscription(suite)); }
    } else {
      reprendreInscription(r.profil);
      if (moi === jeton) location.replace("#/inscription/nom" + queue(suite));
    }
    return "";
  }

  /* ---------- ce qui est partagé avec les autres membres (phase de test) ---------- */
  /* Une réservation du serveur, sous la forme d'une réservation de l'appareil. */
  function reservationDepuisServeur(l) {
    const d = l.donnees || {}, s = l.suivi || {};
    return { id: l.id, partagee: true, proprietaireId: l.proprietaire, voiture: d.voiture, debut: l.debut, fin: l.fin,
      options: d.options || {}, prix: d.prix, paiement: d.paiement || "", statut: l.statut, creeLe: l.cree_le, repondreAvant: l.cree_le,
      etats: s.etats || {}, final: s.final || undefined, annuleeLe: s.annuleeLe || undefined, rembourse: s.rembourse == null ? undefined : s.rembourse, saisie: {} };
  }
  /* Envoie au serveur où en est une location (départ, retour, annulation). Sans réseau, elle repartira à la prochaine synchronisation. */
  async function envoyerSuivi(r) {
    if (!r.partagee) return {};
    r.aEnvoyer = true; sauver();
    const suivi = { etats: { depart: r.etats.depart || null, retour: r.etats.retour || null }, final: r.final || null,
      annuleeLe: r.annuleeLe || null, rembourse: r.rembourse == null ? null : r.rembourse };
    const rep = await K.suivreReservation(r.id, r.statut, suivi);
    /* Refusé : la location a changé ailleurs (annulée par le propriétaire). La synchronisation reprendra l'état du serveur. */
    if (!rep.erreur || rep.erreur === "refuse") { delete r.aEnvoyer; sauver(); }
    return rep;
  }
  /* Une voiture du membre publiée depuis un autre appareil devient une annonce de cet appareil. */
  function annonceDepuisServeur(l) {
    return { id: l.id, statut: l.statut, creeLe: l.cree_le || l.maj_le, synchroLe: l.maj_le, permis: null, lu: {}, prixPropose: true, plaque: l.plaque || "",
      appartient: l.appartient || "particulier", precision: l.precision || "", marque: l.marque || "", modele: l.nom_modele || "", libre: true,
      annee: String(l.annee), km: String(l.km), type: l.type, boite: l.boite, energie: l.energie, places: String(l.places),
      pneus: l.pneus || "", equipements: Array.isArray(l.equipements) ? l.equipements.slice() : [], description: l.description || "", photos: {},
      lieu: l.lat == null ? null : { nom: l.ville, canton: "", npa: l.npa || "", lat: l.lat, lon: l.lon },
      adresse: l.adresse || "", quartier: l.quartier === l.ville ? "" : l.quartier, instructions: l.instructions || "", cles: l.cles,
      prix: String(l.prix_jour / 100), mode: l.mode, delai: l.mode === "demande" ? String(l.delai_h) : "",
      kmJour: l.km_jour == null ? "illimite" : String(l.km_jour), ageMin: String(l.age_min), animaux: !!l.animaux, etranger: !!l.etranger };
  }
  /* Les photos d'une voiture publiée depuis un autre appareil sont copiées sur celui-ci : l'annonce s'y modifie comme les autres.
     Une photo qui ne se télécharge pas (hors ligne) sera reprise à la prochaine synchronisation. */
  async function rapatrierPhotos(a, l) {
    for (const k of [0].concat(Array.isArray(l.photos) ? l.photos : [])) {
      if (a.photos[k]) continue;
      try {
        const r = await fetch(K.photoVoiture(l.proprietaire, l.id, k, l.maj_le));
        if (!r.ok) continue;
        await S.mettrePhoto("voiture|" + a.id + "|" + k, await r.blob(), l.maj_le);
        a.photos[k] = l.maj_le;
      } catch (e) { /* réessayé plus tard */ }
    }
  }
  /* Met l'appareil à jour avec le serveur : locations, réservations de mes voitures, mes voitures, conversations.
     Ne rejette jamais. Renvoie true si quelque chose a changé. */
  let synchroEnCours = null, synchroFaiteLe = 0;
  /* Après une synchronisation, les écrans n'en redemandent pas avant 10 secondes, sauf avec force. */
  function synchroniserDonnees(force) {
    if (!etat.compte || !K.pret()) return Promise.resolve(false);
    if (!force && !synchroEnCours && Date.now() - synchroFaiteLe < 10000) return Promise.resolve(false);
    if (!synchroEnCours) synchroEnCours = (async () => {
      synchroFaiteLe = Date.now();
      const avant = JSON.stringify([etat.reservations, etat.reservationsProprio, etat.voitures, etat.conversationsServeur]);
      const membre = etat.compte.id;
      for (const r of etat.reservations.filter((x) => x.aEnvoyer)) await envoyerSuivi(r);
      const [res, mes, conv] = await Promise.all([K.mesReservations(), K.mesVoitures(), K.conversations()]);
      if (!etat.compte || etat.compte.id !== membre) return false;
      if (!res.erreur) {
        res.reservations.filter((l) => l.locataire === res.moi && l.donnees && l.donnees.prix && l.donnees.voiture).forEach((l) => {
          const r = reservation(l.id);
          if (!r) { etat.reservations.push(reservationDepuisServeur(l)); return; }
          if (r.aEnvoyer || r.statut === l.statut) return;
          const x = reservationDepuisServeur(l);
          Object.assign(r, { statut: x.statut, final: x.final || r.final, annuleeLe: x.annuleeLe || r.annuleeLe, rembourse: x.rembourse == null ? r.rembourse : x.rembourse });
          ["depart", "retour"].forEach((ph) => { if (!r.etats[ph] && x.etats[ph]) r.etats[ph] = x.etats[ph]; });
        });
        etat.reservationsProprio = res.reservations.filter((l) => l.proprietaire === res.moi && l.donnees && l.donnees.prix).map((l) => {
          const v = l.donnees.voiture || {}, s = l.suivi || {};
          return { id: l.id, voiture: l.voiture, modele: v.modele || "Voiture", locataire: l.prenomAutre || "", debut: l.debut, fin: l.fin, statut: l.statut,
            gain: (v.prixJour || 0) * (l.donnees.prix.jours || 0), annuleeLe: s.annuleeLe || null };
        });
      }
      if (!mes.erreur) {
        for (const l of mes.voitures) {
          let a = annonce(l.id);
          if (!a) { a = annonceDepuisServeur(l); etat.voitures.push(a); }
          else if (a.synchroLe && a.statut !== l.statut) a.statut = l.statut;
          /* Une annonce venue du serveur dont la photo principale manque encore sur cet appareil. */
          if (a.synchroLe === l.maj_le && !a.photos[0]) await rapatrierPhotos(a, l);
        }
      }
      if (!conv.erreur) etat.conversationsServeur = conv.conversations;
      const change = JSON.stringify([etat.reservations, etat.reservationsProprio, etat.voitures, etat.conversationsServeur]) !== avant;
      if (change) sauver();
      return change;
    })().finally(() => { synchroEnCours = null; });
    return synchroEnCours;
  }

  /* Au démarrage : ce que l'appareil affiche doit correspondre à la session. Sans réseau, on ne change rien. */
  async function synchroniser() {
    if (!K.pret()) return;
    const s = await K.session();
    if (s.erreur) return;
    if (!s.membre) { if (oublierCompte()) rendre(); return; }
    const r = await K.lireProfil();
    if (r.erreur) return;
    const p = r.profil, c = etat.compte;
    if (p.complet) {
      if (c && c.id === p.id && ["prenom", "nom", "email", "naissance", "usage"].every((x) => c[x] === p[x])) {
        if (await synchroniserDonnees(true)) rendre();
        return;
      }
      await adopter(p);
    } else {
      const i = etat.inscription;
      if (!c && i && i.emailConfirme && i.email === p.email) return;
      reprendreInscription(p);
    }
    rendre();
  }

  function lignesPrix(prix) {
    return `<dl>${prix.lignes.map((l) => `<div><dt>${esc(l.libelle)}</dt><dd>${chf(l.montant)}</dd></div>`).join("")}</dl>
      <div class="sum"><span>Total</span><strong>${chf(prix.total)}</strong></div>`;
  }
  function erreur(texte) { return `<span class="k-error" role="alert">${ic("alert")}<span>${esc(texte)}</span></span>`; }
  function retour(href, texte) { return `<a class="retour" href="${href}">${ic("back")}<span>${esc(texte)}</span></a>`; }

  function afficher(html, flux) {
    liens.forEach((u) => URL.revokeObjectURL(u));
    liens = [];
    document.body.dataset.flux = flux ? "oui" : "non";
    vue.innerHTML = html;
    M.remplir(vue);
    poserPhotos(vue);
    /* Après un changement d'écran, le titre reçoit le focus : les lecteurs d'écran annoncent où on est. */
    const titre = document.getElementById("titre");
    if (titre && navigue) titre.focus({ preventScroll: true });
  }
  function ecranChargement(texte) {
    afficher(`<section class="page"><div class="k-load" role="status"><span data-m="drive"></span><span>${esc(texte)}</span></div>
      ${squelettes()}</section>`);
  }
  function squelettes(grille) {
    const lignes = `<span class="mid"><i style="width:60%"></i><i style="width:40%"></i><i style="width:50%"></i></span>`;
    return grille
      ? `<ul class="liste grille" aria-hidden="true">${`<li><div class="k-car grand k-skel"><span class="pic"></span><span class="bas">${lignes}</span></div></li>`.repeat(3)}</ul>`
      : `<ul class="liste" aria-hidden="true">${`<li><div class="k-car k-skel"><span class="pic"></span>${lignes}</div></li>`.repeat(3)}</ul>`;
  }
  function ecranErreur(titre, texte) {
    afficher(`<section class="page"><div class="k-vide"><h1 class="t-2" id="titre" tabindex="-1">${esc(titre)}</h1><p class="muted">${esc(texte)}</p>
      <button class="k-btn" id="reessayer">Réessayer</button></div></section>`);
    $("#reessayer").addEventListener("click", rendre);
  }
  const TEXTE_ERREUR = () => navigator.onLine === false
    ? "Tu es hors ligne. Les voitures reviendront dès que le réseau sera là."
    : "Le chargement a échoué. Vérifie ta connexion, puis réessaie.";

  /* ================= RECHERCHER ================= */
  async function vueRechercher(moi) {
    const r = recherche();
    const prochaine = etat.reservations.filter((x) => ACTIVES.includes(x.statut)).sort((a, b) => new Date(a.debut) - new Date(b.debut))[0];
    const nomLieu = () => (r.lieu === "moi" ? "Autour de moi" : typeof r.lieu === "string" ? "" : r.lieu.nom);
    const options = (choix, valeur) => choix.map(([id, nom]) => `<option value="${id}"${String(valeur) === String(id) ? " selected" : ""}>${nom}</option>`).join("");
    afficher(`<section class="page">
      ${prochaine ? `<a class="bandeau" href="#/location/${esc(prochaine.id)}">${badgeStatut(prochaine.statut)}<span><b>${esc(prochaine.voiture.modele)}</b> · ${esc(quand(prochaine.debut))}</span>${ic("next")}</a>` : ""}
      <h1 class="t-1" id="titre" tabindex="-1">Où et quand ?</h1>
      <form class="recherche k-card" id="f-recherche" novalidate>
        <div class="k-field lieu" id="c-lieu">
          <label class="k-legend" for="lieu">Lieu</label>
          <div class="combo">
            <input id="lieu" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="lieux" aria-describedby="e-lieu"
              autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" maxlength="60" placeholder="Ville, village ou code postal" value="${esc(nomLieu())}">
            <ul class="propositions" id="lieux" role="listbox" aria-label="Lieux proposés" hidden></ul>
          </div>
          <span id="e-lieu"></span>
          <button type="button" class="k-link moi" id="moi">${ic("pin")}Autour de moi</button>
        </div>
        <label class="k-field"><span>Rayon</span><select id="rayon">${options(RAYONS.map((n) => [n, n + " km"]), r.rayon)}</select></label>
        <label class="k-field"><span>Départ</span><input type="datetime-local" id="debut" step="1800" value="${esc(r.debut)}"></label>
        <label class="k-field"><span>Retour</span><input type="datetime-local" id="fin" step="1800" value="${esc(r.fin)}"></label>
      </form>
      <div class="filtres" role="group" aria-label="Filtres">
        ${BOITES.map(([id, nom]) => `<button type="button" class="k-chip" data-boite="${id}" aria-pressed="${r.boite === id}">${nom}</button>`).join("")}
        <label class="k-field tri"><span class="sr">Distance incluse dans la location</span><select id="km">${options(DISTANCES, r.km)}</select></label>
      </div>
      <div id="resultats">${`<div class="k-load" role="status"><span data-m="drive"></span><span>Recherche des voitures…</span></div>` + squelettes(true)}</div>
    </section>`);

    const zone = $("#resultats");
    const champ = $("#lieu"), propositions = $("#lieux"), boutonMoi = $("#moi");
    let echec = false;      // les voitures n'ont pas pu être chargées
    const montrerEchec = () => {
      zone.innerHTML = `<div class="k-vide"><h2 class="t-3">Les voitures ne s'affichent pas</h2><p class="muted">${esc(TEXTE_ERREUR())}</p><button class="k-btn" id="reessayer">Réessayer</button></div>`;
      $("#reessayer").addEventListener("click", rendre);
    };
    const rafraichir = () => {
      if (moi !== jeton) return;
      if (!donnees) { if (echec) montrerEchec(); return; }
      zone.innerHTML = resultats(donnees); M.remplir(zone); poserPhotos(zone); brancherResultats();
    };
    const majFiltres = () => {
      $$("[data-boite]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.boite === r.boite));
      $("#km").value = r.km; $("#rayon").value = r.rayon;
    };

    $("#f-recherche").addEventListener("submit", (e) => e.preventDefault());
    $("#debut").addEventListener("change", (e) => { r.debut = e.target.value; sauver(); rafraichir(); });
    $("#fin").addEventListener("change", (e) => { r.fin = e.target.value; sauver(); rafraichir(); });
    $("#rayon").addEventListener("change", (e) => { r.rayon = Number(e.target.value); sauver(); rafraichir(); });
    $("#km").addEventListener("change", (e) => { r.km = e.target.value; sauver(); rafraichir(); });
    $$("[data-boite]").forEach((b) => b.addEventListener("click", () => {
      r.boite = r.boite === b.dataset.boite ? "" : b.dataset.boite;
      sauver(); majFiltres(); rafraichir();
    }));

    /* ---------- le lieu : on écrit, des lieux sont proposés ---------- */
    let trouves = [];      // les lieux proposés sous le champ
    let actif = -1;        // celui que les flèches du clavier désignent
    let tour = 0;          // ignore les réponses d'une saisie déjà dépassée
    const message = (texte, estErreur) => {
      $("#e-lieu").innerHTML = !texte ? "" : estErreur ? erreur(texte) : `<small role="status">${esc(texte)}</small>`;
      $("#c-lieu").classList.toggle("err", !!texte && !!estErreur);
      if (texte && estErreur) champ.setAttribute("aria-invalid", "true"); else champ.removeAttribute("aria-invalid");
    };
    const fermer = () => {
      trouves = []; actif = -1; propositions.hidden = true; propositions.innerHTML = "";
      champ.setAttribute("aria-expanded", "false"); champ.removeAttribute("aria-activedescendant");
    };
    const designer = (i) => {
      actif = i;
      $$("[role=option]", propositions).forEach((li, k) => li.setAttribute("aria-selected", k === i));
      if (i >= 0) champ.setAttribute("aria-activedescendant", "lieu-" + i); else champ.removeAttribute("aria-activedescendant");
    };
    /* Renvoie les lieux trouvés ; null si la liste n'a pas pu être chargée ; rien si la saisie a changé entre-temps. */
    function proposer() {
      const texte = champ.value, n = ++tour;
      message("");
      if (L.norme(texte).length < 2) { fermer(); return Promise.resolve([]); }
      return L.charger().then((liste) => {
        if (moi !== jeton || n !== tour) return undefined;
        const liste6 = L.chercher(liste, texte, 6);
        if (!liste6.length) { fermer(); message("Aucun lieu de Suisse ne correspond pour l'instant."); return liste6; }
        trouves = liste6;
        propositions.innerHTML = trouves.map((p, i) => `<li role="option" id="lieu-${i}" data-i="${i}" aria-selected="false">${ic("pin")}<b>${esc(p.nom)}</b><span>${esc(p.npa)} · ${esc(p.canton)}</span></li>`).join("");
        propositions.hidden = false; champ.setAttribute("aria-expanded", "true"); designer(-1);
        return liste6;
      }, () => {
        if (moi !== jeton || n !== tour) return undefined;
        fermer();
        message(navigator.onLine === false ? "Tu es hors ligne : la liste des lieux n'est pas disponible. Essaie « Autour de moi »." : "La liste des lieux n'a pas pu être chargée. Vérifie ta connexion, puis réessaie.", true);
        return null;
      });
    }
    function choisir(p) {
      r.lieu = { nom: p.nom, canton: p.canton, lat: p.lat, lon: p.lon };
      champ.value = p.nom; fermer(); message(""); sauver(); rafraichir();
    }
    /* À la touche Entrée ou en quittant le champ : on prend le lieu désigné, sinon le premier proposé. */
    function valider() {
      const texte = champ.value.trim();
      if (!texte || texte === nomLieu()) { tour++; champ.value = nomLieu(); fermer(); message(""); return; }
      if (actif >= 0 && trouves[actif]) { choisir(trouves[actif]); return; }
      if (L.norme(texte).length < 2) { fermer(); message("Écris au moins deux lettres, ou un code postal.", true); return; }
      proposer().then((liste) => {
        if (!liste) return;
        if (liste.length) choisir(liste[0]);
        else message("Ce lieu est introuvable. Vérifie l'orthographe, ou écris un code postal.", true);
      });
    }
    champ.addEventListener("focus", () => champ.select());
    champ.addEventListener("input", proposer);
    champ.addEventListener("blur", () => { if (moi === jeton && champ.isConnected && !champ.disabled) valider(); });
    champ.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!trouves.length) { proposer(); return; }
        const pas = e.key === "ArrowDown" ? 1 : -1;
        designer(actif < 0 ? (pas > 0 ? 0 : trouves.length - 1) : (actif + pas + trouves.length) % trouves.length);
      } else if (e.key === "Enter") { e.preventDefault(); valider(); }
      else if (e.key === "Escape") { tour++; champ.value = nomLieu(); fermer(); message(""); champ.select(); }
    });
    /* Le champ garde le focus pendant qu'on touche une proposition : sinon elle disparaîtrait avant le clic. */
    propositions.addEventListener("mousedown", (e) => e.preventDefault());
    propositions.addEventListener("click", (e) => {
      const li = e.target.closest("[role=option]");
      if (li && trouves[li.dataset.i]) choisir(trouves[li.dataset.i]);
    });

    boutonMoi.addEventListener("click", () => {
      const fini = () => { boutonMoi.disabled = false; champ.disabled = false; champ.value = nomLieu(); };
      const refuse = () => {
        if (moi !== jeton) return;
        fini();
        avisLieu = "Ta position n'est pas disponible. Écris un lieu à la place.";
        rafraichir();
      };
      tour++; fermer(); message("");
      if (!navigator.geolocation) { refuse(); return; }
      boutonMoi.disabled = true; champ.disabled = true;
      zone.innerHTML = `<div class="k-load" role="status"><span data-m="drive"></span><span>Recherche de ta position…</span></div>`;
      M.remplir(zone);
      navigator.geolocation.getCurrentPosition((pos) => {
        if (moi !== jeton) return;
        r.lieu = "moi"; r.position = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        fini(); sauver(); rafraichir();
      }, refuse, { timeout: 10000, maximumAge: 300000 });
    });

    function brancherResultats() {
      const tri = $("#tri");
      if (tri) tri.addEventListener("change", () => { r.tri = tri.value; sauver(); rafraichir(); $("#tri").focus(); });
      $$("[data-action]", zone).forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.action === "lieu") { champ.focus(); return; }
        if (b.dataset.action === "sans-filtres") { r.boite = ""; r.km = ""; }
        if (b.dataset.action === "rayon") r.rayon = Number(b.dataset.rayon);
        if (b.dataset.action === "dates") { Object.assign(r, datesParDefaut()); $("#debut").value = r.debut; $("#fin").value = r.fin; }
        sauver(); majFiltres(); rafraichir(); $("#titre").focus();
      }));
    }

    /* La liste des lieux se charge sans attendre : elle sera prête à la première lettre, même hors ligne ensuite. */
    L.charger().catch(() => undefined);

    let d;
    try { d = await charger(); }
    catch (e) {
      if (moi !== jeton) return;
      echec = true; montrerEchec();
      return;
    }
    if (moi !== jeton) return;
    origine(d);
    if (document.activeElement !== champ) champ.value = nomLieu();
    rafraichir();
    /* Les voitures des membres arrivent du serveur : la liste se met à jour si elles ont changé. */
    rafraichirPartagees(true).then((change) => { if (change && moi === jeton) rafraichir(); });
    /* Tant que la recherche est affichée, une voiture mise en ligne entre-temps y apparaît. */
    ecouter(moi, 30000, () => rafraichirPartagees().then((change) => { if (change && moi === jeton) rafraichir(); }));
  }

  const TRI = {
    distance: (a, b) => a.km - b.km,
    prix: (a, b) => a.prix.total - b.prix.total || a.km - b.km,
    "prix-haut": (a, b) => b.prix.total - a.prix.total || a.km - b.km,
    /* Une voiture pas encore louée n'a pas de note : elle passe après les autres. */
    note: (a, b) => noteDe(b.v) - noteDe(a.v) || (b.v.locations || 0) - (a.v.locations || 0) || a.km - b.km,
  };
  function noteDe(v) { return v.locations > 0 && v.note > 0 ? v.note : 0; }

  function resultats(d) {
    const r = recherche();
    const avis = avisLieu ? `<p class="k-notice warn" role="status">${ic("alert")}<span>${esc(avisLieu)}</span></p>` : "";
    avisLieu = "";
    const pb = P.erreurDates(r.debut, r.fin);
    if (pb) {
      return avis + `<div class="k-vide"><h2 class="t-3">Ces dates ne vont pas</h2><p class="muted">${esc(pb)}</p>
        <button class="k-btn sec" data-action="dates">Remettre les dates proposées</button></div>`;
    }
    const o = origine(d);
    const toutes = toutesVoitures(d).map((v) => ({ v, km: distance(o, v) }));
    const proches = toutes.filter((x) => x.km <= r.rayon);
    const seuil = r.km === "illimite" ? Infinity : Number(r.km) || 0;
    const liste = proches.map((x) => Object.assign(x, { prix: P.calculer(x.v, r.debut, r.fin) }))
      .filter((x) => (!r.boite || x.v.boite === r.boite) && (x.prix.kmIllimites || x.prix.kmInclus >= seuil));
    liste.sort(TRI[r.tri] || TRI.distance);
    const n = P.jours(r.debut, r.fin);
    const duree = `<p class="muted small" id="duree">Durée : ${n} ${n > 1 ? "jours" : "jour"}. Le prix affiché est le total, assurance et frais compris.</p>`;

    if (!proches.length) {
      /* On dit où est la voiture la plus proche, et on propose le plus petit rayon qui l'atteint. */
      const plusProche = toutes.slice().sort((a, b) => a.km - b.km)[0];
      const rayon = plusProche && RAYONS.find((x) => x > r.rayon && x >= plusProche.km);
      return avis + `<div class="k-vide"><span data-m="flash"></span><h2 class="t-3">Aucune voiture à moins de ${r.rayon} km</h2>
        ${plusProche ? `<p class="muted">La voiture la plus proche est à ${fmtDistance(plusProche.km)} de ${esc(o.nom)}.</p>` : ""}
        ${rayon ? `<button class="k-btn sec" data-action="rayon" data-rayon="${rayon}">Élargir à ${rayon} km</button>`
          : `<button class="k-btn sec" data-action="lieu">Chercher ailleurs</button>`}</div>`;
    }
    if (!liste.length) {
      return avis + `<div class="k-vide"><h2 class="t-3">Aucune voiture avec ces filtres</h2><p class="muted">${proches.length} ${proches.length > 1 ? "voitures sont disponibles" : "voiture est disponible"} près de ${esc(o.nom)} sans les filtres.</p>
        <button class="k-btn sec" data-action="sans-filtres">Retirer les filtres</button></div>`;
    }
    return avis + `<div class="entete"><h2 class="t-2">${liste.length} ${liste.length > 1 ? "voitures" : "voiture"} près de ${esc(o.nom)}</h2>
        <label class="k-field tri"><span class="sr">Trier par</span><select id="tri">${TRIS.map(([id, nom]) => `<option value="${id}"${r.tri === id ? " selected" : ""}>${nom}</option>`).join("")}</select></label></div>
      ${duree}
      <ul class="liste grille">${liste.map(({ v, km, prix }) => `<li><a class="k-car grand" href="#/voiture/${esc(v.id)}">
        ${corpsCarte(v, esc(v.quartier) + (v.aMoi ? "" : " · à " + fmtDistance(km)), prix, "au total",
          v.aMoi ? `<span class="k-badge plain">Ta voiture</span>` : chevauche(v.id, r.debut, r.fin) ? `<span class="k-badge plain">Déjà réservée par toi</span>` : "")}</a></li>`).join("")}</ul>`;
  }

  /* ================= FICHE VOITURE ================= */
  async function vueVoiture(moi, id) {
    ecranChargement("Chargement de la voiture…");
    let d;
    try { d = await charger(); }
    catch (e) { if (moi === jeton) ecranErreur("La voiture ne s'affiche pas", TEXTE_ERREUR()); return; }
    if (moi !== jeton) return;
    const v = await voitureParId(d, id);
    if (moi !== jeton) return;
    if (!v) { vueIntrouvable("Cette voiture n'est plus proposée."); return; }
    const r = recherche();
    const ou = esc(ouEst(v, villeDe(d, v)));
    const B = P.BAREME;
    const kmJour = P.kmParJour(v);
    const prenom = prenomProprietaire(v);
    const type = typeProprietaire(v);

    afficher(`<section class="page fiche">
      ${retour("#/", "Retour aux voitures")}
      ${visuel(v, "hero", "hero", "Photo de la voiture : " + v.modele)}
      ${v.aMoi || v.partagee ? galerieVoiture(v) : ""}
      <h1 class="t-1" id="titre" tabindex="-1">${esc(v.modele)} <span class="an">${v.annee}</span></h1>
      <p class="muted">${ou}${v.aMoi ? "" : " · à " + fmtDistance(distance(origine(d), v))}</p>
      <div class="rang">${badgeMode(v, true)}${noteVoiture(v)}</div>
      ${TEST && v.mode !== "immediate" ? `<p class="muted small">Phase de test : les demandes sont acceptées d'office, la réservation se fait donc tout de suite.</p>` : ""}
      <div class="rang"><span class="k-chip">${v.places} places</span><span class="k-chip">Boîte ${esc(v.boite)}</span><span class="k-chip">${esc(v.energie)}</span>${pneusVoiture(v)}</div>

      <div class="k-card k-total">
        <h2 class="t-4">Tes dates</h2>
        <div class="dates">
          <label class="k-field"><span>Départ</span><input type="datetime-local" id="debut" step="1800" value="${esc(r.debut)}"></label>
          <label class="k-field"><span>Retour</span><input type="datetime-local" id="fin" step="1800" value="${esc(r.fin)}"></label>
        </div>
        <div id="bloc-prix" aria-live="polite"></div>
      </div>

      <h2 class="t-3">Ce qui est compris</h2>
      <ul class="points">
        <li>${ic("shield")}<span><b>Assurance</b> avec une franchise de ${chf(B.franchiseDeBase)}. La franchise est la part des dégâts qui reste à ta charge en cas de sinistre. Tu peux la réduire à l'étape suivante.</span></li>
        <li>${ic("road")}<span>${kmJour === Infinity ? "<b>Kilomètres illimités</b>, sans supplément au kilomètre." : `<b>${kmJour} km par jour</b> inclus, puis ${chf(B.prixKmSupplementaire)} par kilomètre en plus.`}</span></li>
        <li>${ic("lock")}<span><b>Caution de ${chf(v.caution)}</b>, bloquée au départ et rendue automatiquement ${B.liberationCautionJours} jours après le retour.</span></li>
      </ul>

      ${blocEquipements(v)}

      <h2 class="t-3">Où récupérer la voiture</h2>
      <ul class="points">
        <li>${ic("pin")}<span><b>${ou}</b>. L'adresse exacte est donnée après la confirmation.</span></li>
        <li>${ic("key")}<span><b>${esc(CLES[v.cles] || CLES.main)}</b></span></li>
      </ul>

      <h2 class="t-3">Le propriétaire</h2>
      <div class="hote grand">${avatar(v)}<span><b>${prenom ? esc(prenom) : "Propriétaire"}</b>
        <span class="muted small">${type ? type + ". " : ""}${v.mode === "demande" ? `Répond aux demandes sous ${v.delaiReponseH} h.` : "Accepte les réservations immédiates."}</span></span></div>
      ${v.aMoi ? "" : `<a class="k-btn quiet debut" href="#/messages/v-${esc(v.id)}">${ic("chat")}Poser une question</a>`}

      <h2 class="t-3">Les règles</h2>
      <ul class="points">
        <li>${ic("check")}<span>Âge minimum : ${v.ageMin} ans.</span></li>
        <li>${ic("check")}<span>${v.animaux ? "Les animaux sont acceptés." : "Les animaux ne sont pas acceptés."}</span></li>
        <li>${ic("check")}<span>${v.energie === "Électrique" ? "Batterie rendue au même niveau qu'au départ." : "Carburant rendu au même niveau qu'au départ."}</span></li>
        <li>${ic("check")}<span>${v.etranger ? "Sortie à l'étranger autorisée." : "La voiture reste en Suisse."}</span></li>
      </ul>

      <h2 class="t-3">Annulation</h2>
      <p>Gratuite jusqu'à ${B.annulationGratuiteHeures} h avant le départ. Ensuite, seule la première journée reste due. Le montant remboursé est affiché avant de confirmer l'annulation.</p>
    </section>
    <div class="barre" id="barre"></div>`, true);

    const bloc = $("#bloc-prix"), barre = $("#barre");
    /* Les dates déjà réservées par d'autres membres : la voiture n'est pas proposée sur ces dates. */
    let pris = [];
    function prixEtBarre() {
      const pb = P.erreurDates(r.debut, r.fin);
      if (pb) {
        bloc.innerHTML = erreur(pb);
        barre.innerHTML = `<div class="dedans"><p class="muted">Corrige les dates pour voir le prix.</p></div>`;
        return;
      }
      const prix = P.calculer(v, r.debut, r.fin);
      const deja = chevauche(v.id, r.debut, r.fin);
      const prise = !deja && prisParAutre(pris, r.debut, r.fin);
      bloc.innerHTML = lignesPrix(prix) + `<p class="note">Caution de ${chf(prix.caution)} bloquée au départ sans être débitée, puis libérée le ${esc(jour(prix.liberationCaution))}.</p>`;
      if (v.aMoi) {
        barre.innerHTML = `<div class="dedans"><p><b class="total">${chf(prix.total)}</b><span class="muted small">au total pour un locataire · c'est ta voiture</span></p>
          <a class="k-btn" href="#/ajouter/voitures">Gérer ma voiture</a></div>`;
        return;
      }
      barre.innerHTML = `<div class="dedans"><p><b class="total">${chf(prix.total)}</b><span class="muted small">au total · ${v.mode === "immediate" || TEST ? "rien n'est débité avant la confirmation" : "rien n'est débité avant l'accord du propriétaire"}</span></p>
        ${deja ? `<a class="k-btn" href="#/location/${esc(deja.id)}">Voir ma location</a>`
          : prise ? `<span class="muted small">Déjà réservée à ces dates. Choisis d'autres dates.</span>`
          : `<a class="k-btn" href="#/reserver/${esc(v.id)}">${v.mode === "immediate" || TEST ? "Réserver cette voiture" : "Demander cette voiture"}</a>`}</div>`;
      if (prise) bloc.insertAdjacentHTML("beforeend", `<p class="k-notice warn">${ic("cal")}<span>Cette voiture est déjà réservée sur une partie de ces dates. Choisis d'autres dates.</span></p>`);
    }
    $("#debut").addEventListener("change", (e) => { r.debut = e.target.value; sauver(); prixEtBarre(); });
    $("#fin").addEventListener("change", (e) => { r.fin = e.target.value; sauver(); prixEtBarre(); });
    prixEtBarre();
    if (v.partagee && !v.aMoi) {
      const c = await K.creneauxPris(v.id);
      if (moi === jeton && !c.erreur) { pris = c.creneaux; prixEtBarre(); }
    }
  }

  /* ================= RÉSERVER ================= */
  const NOMS_ETAPES = { options: "Options", compte: "Compte", paiement: "Paiement", recap: "Résumé" };

  function brouillonPour(v) {
    let b = etat.brouillon;
    if (!b || b.voitureId !== v.id) {
      b = etat.brouillon = { voitureId: v.id, protection: null, conducteur: false, moyen: null, etapes: null };
    }
    if (!b.etapes) b.etapes = ["options"].concat(etat.compte ? [] : ["compte"], etat.paiement ? [] : ["paiement"], ["recap"]);
    return b;
  }
  function progression(b, etape) {
    const i = b.etapes.indexOf(etape);
    return `<ol class="k-steps" style="--n:${b.etapes.length}" aria-label="Étapes de la réservation">${b.etapes.map((e, k) =>
      `<li class="${k < i ? "done" : k === i ? "now" : ""}"${k === i ? ' aria-current="step"' : ""}><i>${k < i ? ic("check") : ""}</i>${NOMS_ETAPES[e]}</li>`).join("")}</ol>`;
  }

  async function vueReserver(moi, id, etape) {
    ecranChargement("Préparation de la réservation…");
    let d;
    try { d = await charger(); }
    catch (e) { if (moi === jeton) ecranErreur("La réservation ne s'affiche pas", TEXTE_ERREUR()); return; }
    if (moi !== jeton) return;
    const v = await voitureParId(d, id);
    if (moi !== jeton) return;
    if (!v) { vueIntrouvable("Cette voiture n'est plus proposée."); return; }
    const r = recherche();
    if (v.aMoi || P.erreurDates(r.debut, r.fin) || chevauche(v.id, r.debut, r.fin)) { location.replace("#/voiture/" + encodeURIComponent(v.id)); return; }

    const b = brouillonPour(v);
    /* Le compte se crée dans l'inscription. Une fois qu'il existe, l'étape disparaît de la réservation. */
    if (b.etapes.includes("compte")) {
      if (etat.compte) {
        const apres = b.etapes[b.etapes.indexOf("compte") + 1];
        b.etapes = b.etapes.filter((e) => e !== "compte"); sauver();
        if (etape === "compte") { location.replace("#/reserver/" + encodeURIComponent(v.id) + "/" + apres); return; }
      } else if (etape === "compte" && b.protection) {
        location.replace("#/inscription/compte/reserver/" + encodeURIComponent(v.id) + "/compte"); return;
      }
    }
    if (!etape || !b.etapes.includes(etape)) { location.replace("#/reserver/" + encodeURIComponent(v.id) + "/" + b.etapes[0]); return; }
    /* On ne saute pas une étape qui n'est pas remplie. */
    const manque = b.etapes.slice(0, b.etapes.indexOf(etape)).find((e) =>
      (e === "options" && !b.protection) || (e === "compte" && !etat.compte) || (e === "paiement" && !etat.paiement));
    if (manque) { location.replace("#/reserver/" + encodeURIComponent(v.id) + "/" + manque); return; }

    const i = b.etapes.indexOf(etape);
    const base = "#/reserver/" + encodeURIComponent(v.id) + "/";
    const precedent = i === 0 ? "#/voiture/" + encodeURIComponent(v.id) : base + b.etapes[i - 1];
    const suivant = () => { location.hash = base + b.etapes[i + 1]; };
    const prix = () => P.calculer(v, r.debut, r.fin, { protection: b.protection || "base", conducteur: b.conducteur });
    const tete = `${retour(precedent, i === 0 ? "Retour à la voiture" : "Étape précédente")}${progression(b, etape)}
      <p class="muted small">${esc(v.modele)} · ${esc(quand(r.debut))} → ${esc(quand(r.fin))}</p>`;
    const B = P.BAREME;

    if (etape === "options") {
      const n = P.jours(r.debut, r.fin);
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Choisis ta protection</h1>
        <p>La franchise est la part des dégâts qui reste à ta charge en cas de sinistre. Rien n'est choisi d'avance.</p>
        <form id="f" novalidate>
          <fieldset class="choix-liste"><legend class="sr">Niveau de protection</legend>
            ${Object.entries(B.protections).map(([cle, p]) => `<label class="k-choix"><input type="radio" name="protection" value="${cle}"${b.protection === cle ? " checked" : ""}>
              <span><b>${esc(p.nom)}</b><small>${p.franchise ? "Franchise de " + chf(p.franchise) : "Aucune franchise à ta charge"}</small></span>
              <span class="cout">${p.parJour ? "+ " + chf(p.parJour * n) : "Inclus"}</span></label>`).join("")}
          </fieldset>
          <div id="err"></div>
          <h2 class="t-3">En option</h2>
          <label class="k-choix"><input type="checkbox" id="conducteur"${b.conducteur ? " checked" : ""}>
            <span><b>Conducteur supplémentaire</b><small>Une deuxième personne peut conduire.</small></span><span class="cout">+ ${chf(B.conducteurSupplementaire)}</span></label>
          <div class="k-card k-total" id="total" aria-live="polite"></div>
          <button class="k-btn block">Continuer avec ces options</button>
        </form></section>`, true);
      const total = () => { $("#total").innerHTML = lignesPrix(prix()); };
      $$("input[name=protection]").forEach((x) => x.addEventListener("change", () => { b.protection = x.value; sauver(); $("#err").innerHTML = ""; total(); }));
      $("#conducteur").addEventListener("change", (e) => { b.conducteur = e.target.checked; sauver(); total(); });
      $("#f").addEventListener("submit", (e) => {
        e.preventDefault();
        if (!b.protection) { $("#err").innerHTML = erreur("Choisis un niveau de protection pour continuer."); $("input[name=protection]").focus(); return; }
        suivant();
      });
      total();
      return;
    }

    if (etape === "paiement") {
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Choisis ton moyen de paiement</h1>
        <p>Il sera proposé d'office la prochaine fois.</p>
        <form id="f" novalidate>
          <fieldset class="choix-liste"><legend class="sr">Moyen de paiement</legend>
            ${Object.entries(PAIEMENTS).map(([cle, nom]) => `<label class="k-choix"><input type="radio" name="moyen" value="${cle}"${b.moyen === cle ? " checked" : ""}><span><b>${nom}</b></span></label>`).join("")}
          </fieldset>
          <div id="err"></div>
          <p class="k-notice">${ic("info")}<span>Le paiement n'est pas encore actif : aucun numéro de carte n'est demandé et rien n'est débité.</span></p>
          <button class="k-btn block">Continuer vers le récapitulatif</button>
        </form></section>`, true);
      $$("input[name=moyen]").forEach((x) => x.addEventListener("change", () => { b.moyen = x.value; sauver(); $("#err").innerHTML = ""; }));
      $("#f").addEventListener("submit", (e) => {
        e.preventDefault();
        if (!b.moyen) { $("#err").innerHTML = erreur("Choisis un moyen de paiement pour continuer."); $("input[name=moyen]").focus(); return; }
        etat.paiement = b.moyen; sauver(); suivant();
      });
      return;
    }

    /* récapitulatif */
    const p = prix();
    /* Phase de test : une demande est acceptée d'office, la réservation se fait donc tout de suite. */
    const immediat = v.mode === "immediate" || TEST;
    const ville = villeDe(d, v);
    afficher(`<section class="page etroit">${tete}
      <h1 class="t-1" id="titre" tabindex="-1">Vérifie avant de ${immediat ? "payer" : "demander"}</h1>
      <div class="k-card k-total"><h2 class="t-4">Prix total</h2>${lignesPrix(p)}</div>
      <ul class="points">
        <li>${ic("lock")}<span><b>Caution de ${chf(p.caution)}</b>, à part du total. Bloquée au départ, le ${esc(jour(r.debut))}. Rendue automatiquement le ${esc(jour(p.liberationCaution))}.</span></li>
        <li>${ic("shield")}<span><b>${esc(B.protections[b.protection].nom)}</b> : ${p.franchise ? "franchise de " + chf(p.franchise) : "aucune franchise à ta charge"}.</span></li>
        <li>${ic("road")}<span>${phraseKm(p)}</span></li>
        <li>${ic("pin")}<span><b>${esc(ouEst(v, ville))}</b> · ${esc(CLES[v.cles] || CLES.main)}.</span></li>
        <li>${ic("clock")}<span>Annulation gratuite jusqu'à ${B.annulationGratuiteHeures} h avant le départ. Ensuite, la première journée (${chf(p.premierJour)}) reste due.</span></li>
        <li>${ic("card")}<span>Paiement par <b>${esc(PAIEMENTS[etat.paiement] || "")}</b>. <a href="#/profil">Changer</a></span></li>
      </ul>
      <div id="err"></div>
      ${TEST && v.mode !== "immediate" ? `<p class="k-notice">${ic("info")}<span>Phase de test : cette voiture est d'habitude « sur demande », mais la demande est acceptée d'office.</span></p>` : ""}
      <button class="k-btn block" id="confirmer">${immediat ? "Payer " + chf(p.total) : "Envoyer la demande"}</button>
      <p class="muted small centre">${immediat ? "Le paiement n'est pas encore actif : rien n'est débité." : "Rien n'est débité avant l'accord du propriétaire."}</p>
    </section>`, true);

    $("#confirmer").addEventListener("click", async () => {
      const bouton = $("#confirmer");
      if (bouton.getAttribute("aria-busy") === "true") return;
      const pb = P.erreurDates(r.debut, r.fin);
      if (pb) { $("#err").innerHTML = erreur(pb + " Reviens à la voiture pour changer les dates."); return; }
      if (chevauche(v.id, r.debut, r.fin)) { $("#err").innerHTML = erreur("Tu as déjà réservé cette voiture à ces dates."); return; }
      const maintenant = Date.now();
      const debut = new Date(r.debut);
      const res = {
        id: "r" + maintenant.toString(36) + Math.random().toString(36).slice(2, 6),
        voiture: Object.assign({}, v, { villeNom: ville }),
        debut: debut.toISOString(), fin: new Date(r.fin).toISOString(),
        options: { protection: b.protection, conducteur: b.conducteur },
        prix: prix(), paiement: etat.paiement,
        statut: immediat ? "confirmee" : "demandee",
        creeLe: new Date(maintenant).toISOString(),
        repondreAvant: new Date(Math.min(maintenant + v.delaiReponseH * HEURE, debut.getTime())).toISOString(),
        etats: {}, saisie: {},
      };
      /* Une voiture d'un membre : la réservation passe par le serveur, qui refuse les dates déjà prises. */
      if (v.partagee) {
        occuper(bouton, true);
        const rep = await K.reserver(res.id, v.id, res.debut, res.fin, { voiture: res.voiture, options: res.options, prix: res.prix, paiement: res.paiement });
        if (moi !== jeton) return;
        occuper(bouton, false);
        if (rep.erreur) {
          $("#err").innerHTML = erreur(rep.erreur === "deja-reservee" ? "Cette voiture vient d'être réservée à ces dates par quelqu'un d'autre. Reviens à la voiture pour choisir d'autres dates."
            : rep.erreur === "voiture-introuvable" ? "Cette voiture n'est plus en ligne. Trouve une autre voiture."
            : rep.erreur === "dates" ? "Ces dates ne sont plus valables. Reviens à la voiture pour les changer."
            : phraseServeur(rep.erreur));
          return;
        }
        Object.assign(res, { partagee: true, proprietaireId: v.proprietaireId, statut: rep.reservation.statut });
      }
      etat.reservations.push(res);
      etat.brouillon = null;
      if (!S.ecrire()) {
        etat.reservations.pop();
        $("#err").innerHTML = erreur("La réservation n'a pas pu être enregistrée sur cet appareil. Libère de l'espace, puis réessaie.");
        return;
      }
      toast(v.mode !== "immediate" && TEST ? "Demande acceptée d'office : réservation confirmée" : immediat ? "Réservation confirmée" : "Demande envoyée");
      location.replace("#/location/" + res.id);
    });
  }

  /* ================= INSCRIPTION ================= */
  /* Cinq étapes courtes : e-mail et mot de passe, confirmation de l'e-mail, nom, date de naissance, usage.
     Le permis et les autres documents ne sont pas demandés ici : ils le seront au moment de louer
     ou de mettre une voiture en location.
     Le compte est créé sur le serveur : il envoie le code de confirmation par e-mail et garde le mot de passe,
     qui n'est jamais enregistré sur l'appareil. L'adresse porte l'étape, puis l'écran à ouvrir une fois
     le compte créé : #/inscription/nom/locations/a-venir. */
  const ETAPES_INSCRIPTION = ["compte", "code", "nom", "naissance", "usage"];
  const ICONES_INSCRIPTION = { compte: "mail", code: "shield", nom: "user", naissance: "cal", usage: "key" };
  const USAGES = [
    ["louer", "Louer une voiture", "Pour un trajet, un week-end ou des vacances."],
    ["proposer", "Mettre ma voiture en location", "Je la propose les jours où je ne m'en sers pas."],
    ["les-deux", "Les deux", "Je loue des voitures et je propose la mienne."],
  ];
  const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const AGE_COMPTE = 18;
  const MDP_MIN = 8;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const fmtDate = new Intl.DateTimeFormat("fr-CH", { day: "numeric", month: "long", year: "numeric" });

  /* La date choisie dans les trois listes, ou null si elle est incomplète ou n'existe pas (31 février). */
  function dateNaissance(i) {
    const j = Number(i.jour), m = Number(i.mois), a = Number(i.annee);
    if (!j || !m || !a) return null;
    const d = new Date(a, m - 1, j);
    return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j ? d : null;
  }
  function majeurLe(d) { return new Date(d.getFullYear() + AGE_COMPTE, d.getMonth(), d.getDate()); }

  /* Ce qui manque à une étape de l'inscription : un message par champ. */
  function erreursInscription(i, etape) {
    const e = {};
    if (etape === "compte") {
      if (!EMAIL.test(String(i.email || "").trim())) e.email = "Cette adresse e-mail est incomplète. Exemple : prenom@exemple.ch";
      if (motDePasse.length < MDP_MIN) e.mdp = "Choisis un mot de passe d'au moins " + MDP_MIN + " caractères.";
    } else if (etape === "nom") {
      if (!String(i.prenom || "").trim()) e.prenom = "Écris ton prénom.";
      if (!String(i.nom || "").trim()) e.nom = "Écris ton nom.";
    } else if (etape === "naissance") {
      const d = dateNaissance(i);
      if (!i.jour || !i.mois || !i.annee) e.naissance = "Choisis le jour, le mois et l'année.";
      else if (!d) e.naissance = "Cette date n'existe pas. Vérifie le jour et le mois.";
      else if (majeurLe(d) > new Date()) e.naissance = "Il faut avoir " + AGE_COMPTE + " ans pour créer un compte. Tu pourras t'inscrire dès le " + fmtDate.format(majeurLe(d)) + ".";
    } else if (etape === "usage") {
      if (!USAGES.some(([id]) => id === i.usage)) e.usage = "Choisis ce que tu veux faire avec Karly.";
    }
    return e;
  }
  function etapeInscriptionFaite(i, etape) {
    if (etape === "compte") return !!i.emailConfirme || (!!i.envoyeA && i.envoyeA === i.email);
    if (etape === "code") return !!i.emailConfirme;
    return !Object.keys(erreursInscription(i, etape)).length;
  }
  function inscriptionEnCours() { return !etat.compte && !!etat.inscription && !!etat.inscription.email; }

  function suiteInscription(suite) { return ["locations", "messages", "profil", "reserver", "ajouter"].includes(suite[0]) ? suite : []; }
  function adresseSuite(suite) { return "#/" + suite.map(encodeURIComponent).join("/"); }
  function queue(suite) { return suite.length ? "/" + suite.map(encodeURIComponent).join("/") : ""; }
  /* L'écran d'où la personne venait, pour le bouton de retour. */
  function origineDe(suite) {
    return suite[0] === "reserver" ? ["#/reserver/" + encodeURIComponent(suite[1] || "") + "/options", "Retour à la réservation"]
      : suite[0] === "locations" ? [adresseSuite(suite), "Retour aux locations"]
      : suite[0] === "messages" ? [adresseSuite(suite), "Retour aux messages"]
      : suite[0] === "profil" ? ["#/profil", "Retour au profil"]
      : suite[0] === "ajouter" ? ["#/ajouter", "Retour à Louer ma voiture"] : ["#/", "Retour aux voitures"];
  }
  /* Où aller une fois le compte créé : la voiture à mettre en ligne si la personne l'a demandé, sinon l'écran d'où elle venait. */
  function apresInscription(suite) {
    const a = etat.apresInscription && annonce(etat.apresInscription.annonce);
    return a ? "#/ajouter/voiture/" + encodeURIComponent(a.id) + "/permis" : adresseSuite(suite);
  }

  function vueInscription(demandee, reste) {
    const suite = suiteInscription(reste);
    if (etat.compte) { location.replace(apresInscription(suite)); return; }
    const moi = jeton;
    const i = etat.inscription || (etat.inscription = {});
    /* Quand on s'inscrit pour réserver, l'usage est connu : la question n'est pas posée. */
    const etapes = suite[0] === "reserver" ? ETAPES_INSCRIPTION.filter((e) => e !== "usage") : ETAPES_INSCRIPTION;
    const adresse = (e) => "#/inscription/" + e + queue(suite);
    const premiere = etapes.find((e) => !etapeInscriptionFaite(i, e)) || etapes[etapes.length - 1];
    const k = etapes.indexOf(demandee);
    /* On ne saute pas une étape, et on ne revient pas sur l'e-mail une fois qu'il est confirmé. */
    if (k < 0 || k > etapes.indexOf(premiere) || (i.emailConfirme && k < 2)) { location.replace(adresse(premiere)); return; }

    const etape = demandee;
    const dernier = k === etapes.length - 1;
    const arriere = k === 0 ? origineDe(suite) : i.emailConfirme && k === 2 ? null : [adresse(etapes[k - 1]), "Étape précédente"];

    const tete = (titre, texte) => `<div class="jalons" aria-hidden="true">${etapes.map((e, x) => `<i${x <= k ? ' class="fait"' : ""}></i>`).join("")}</div>
      <span class="tuile">${ic(ICONES_INSCRIPTION[etape])}</span>
      <p class="pas">Étape ${k + 1} sur ${etapes.length}</p>
      <h1 class="t-1" id="titre" tabindex="-1">${titre}</h1>
      <p class="muted">${texte}</p>`;
    const pied = (libelle) => `<div id="err"></div>
      <div class="pied">${arriere ? `<a class="arriere" href="${esc(arriere[0])}" aria-label="${esc(arriere[1])}">${ic("fleche")}</a>` : ""}
      <button class="k-btn" id="continuer">${esc(dernier ? "Terminer l'inscription" : libelle)}${ic("fleche")}</button></div>`;
    const ecran = (titre, texte, corps, libelle, apres) => afficher(`<section class="page etroit insc">${tete(titre, texte)}
      <form id="f" novalidate>${corps}${pied(libelle)}</form>${apres || ""}</section>`, true);
    const champ = (nom, libelle, attributs) => `<label class="k-field" id="c-${nom}"><span>${libelle}</span><input id="${nom}" ${attributs} value="${esc(i[nom] || "")}" aria-describedby="e-${nom}"><span id="e-${nom}"></span></label>`;

    let occupe = false;   // le serveur répond ou la voiture traverse le bouton : on n'envoie pas deux fois
    /* L'étape est bonne : on passe à la suivante, ou on enregistre le profil sur le serveur si c'était la dernière. */
    async function avancer() {
      const bouton = $("#continuer");
      if (!dernier) { sauver(); partir(bouton, () => { location.hash = adresse(etapes[k + 1]); }); return; }
      const d = dateNaissance(i);
      const p = { prenom: i.prenom.trim(), nom: i.nom.trim(),
        naissance: d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()), usage: etapes.includes("usage") ? i.usage : "louer" };
      occuper(bouton, true);
      const r = await K.enregistrerProfil(p);
      if (moi !== jeton) return;
      occuper(bouton, false);
      if (r.erreur) {
        occupe = false;
        if (r.erreur === "session") {
          i.emailConfirme = false; i.envoyeA = ""; sauver();
          $("#err").innerHTML = avisLien("Ta session s'est fermée. Ce que tu as écrit est gardé : connecte-toi pour terminer ton inscription.", "#/connexion" + queue(suite), "Me connecter");
        } else $("#err").innerHTML = erreur(phraseServeur(r.erreur));
        return;
      }
      await adopter(Object.assign(p, { id: r.id, email: r.email }));
      delete etat.saisieCompte;
      /* La personne veut louer sa voiture : la mise en ligne s'ouvre tout de suite, avec la possibilité de passer. */
      if (p.usage !== "louer") { const a = creerAnnonce(); if (a) etat.apresInscription = { annonce: a.id, suite: adresseSuite(suite) }; }
      sauver();
      if (moi !== jeton) return;
      partir(bouton, () => { toast("Bonjour " + p.prenom); location.replace(apresInscription(suite)); });
    }
    /* `controle` vérifie l'étape, au besoin avec le serveur, et répond true quand on peut avancer. */
    const envoi = (controle) => $("#f").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (occupe) return;
      occupe = true;
      const bouton = $("#continuer");
      $("#err").innerHTML = "";
      occuper(bouton, true);
      const bon = await controle();
      if (moi !== jeton) return;
      occuper(bouton, false);
      if (bon) avancer(); else occupe = false;
    });

    if (etape === "compte") {
      ecran("Crée ton compte", "Ton e-mail et un mot de passe suffisent pour commencer. Le permis et les autres documents ne sont demandés que plus tard, au moment de louer.",
        `${champ("email", "E-mail", 'type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120"')}
        ${champMotDePasse("Mot de passe", "new-password", MDP_MIN + " caractères au minimum.")}`,
        "Créer mon compte",
        `<p class="muted small">Tu as déjà un compte&nbsp;? <a class="k-link" href="#/connexion${queue(suite)}">Me connecter</a></p>`);
      const email = $("#email"), mdp = brancherMotDePasse("inscription");
      /* Un e-mail changé doit être confirmé de nouveau : l'étape n'est faite que pour l'adresse à laquelle le code est parti. */
      email.addEventListener("input", () => { i.email = email.value.trim(); sauver(); effacerErreur("email"); });
      envoi(async () => {
        i.email = email.value.trim(); motDePasse = mdp.value;
        if (!montrerErreurs(erreursInscription(i, "compte"), ["email", "mdp"])) return false;
        /* Le code est déjà parti à cette adresse : on n'en redemande pas un, l'écran suivant le permet. */
        if (i.envoyeA === i.email) return true;
        const r = await K.inscrire(i.email, motDePasse);
        if (moi !== jeton) return false;
        if (r.erreur === "existe") $("#err").innerHTML = avisLien(phraseServeur("existe"), "#/connexion" + queue(suite), "Me connecter");
        else if (r.erreur === "email-invalide" || r.erreur === "email-refuse") montrerErreurs({ email: phraseServeur(r.erreur) }, ["email"]);
        else if (r.erreur === "mdp-faible") montrerErreurs({ mdp: phraseServeur(r.erreur) }, ["mdp"]);
        else if (r.erreur) $("#err").innerHTML = erreur(phraseServeur(r.erreur));
        if (r.erreur) return false;
        i.envoyeA = i.email; i.emailConfirme = r.suite === "connecte"; sauver();
        return true;
      });
      return;
    }

    if (etape === "code") {
      const ATTENTE = "L'e-mail peut mettre une minute à arriver. Regarde aussi dans les courriers indésirables.";
      ecran("Confirme ton e-mail", `Écris le code à 6 chiffres envoyé à <b>${esc(i.email)}</b>. Il confirme que cette adresse est bien la tienne.`,
        `<label class="k-field" id="c-code"><span>Code de confirmation</span><input id="code" class="num" inputmode="numeric" autocomplete="one-time-code" maxlength="7" aria-describedby="e-code"><span id="e-code"></span></label>
        <button type="button" class="k-link" id="renvoyer">Recevoir un nouveau code</button>
        <p class="k-notice" id="avis-code" role="status">${ic("info")}<span>${ATTENTE}</span></p>`,
        "Confirmer mon e-mail");
      const code = $("#code"), avis = $("#avis-code"), renvoyer = $("#renvoyer");
      const dire = (texte, pb) => { avis.classList.toggle("warn", !!pb); $("span", avis).textContent = texte; };
      code.addEventListener("input", () => effacerErreur("code"));
      renvoyer.addEventListener("click", async () => {
        if (occupe) return;
        occupe = true; occuper(renvoyer, true);
        const r = await K.renvoyer(i.email);
        if (moi !== jeton) return;
        occupe = false; occuper(renvoyer, false);
        if (r.erreur) { dire(phraseServeur(r.erreur), true); return; }
        dire("Un nouveau code est parti à " + i.email + ". Seul le dernier code reçu fonctionne.");
        code.value = ""; effacerErreur("code"); code.focus();
      });
      envoi(async () => {
        const saisi = code.value.replace(/\D/g, "");
        if (!montrerErreurs({ code: /^\d{6}$/.test(saisi) ? "" : "Écris les 6 chiffres du code." }, ["code"])) return false;
        const r = await K.confirmer(i.email, saisi);
        if (moi !== jeton) return false;
        if (r.erreur === "code") montrerErreurs({ code: phraseServeur("code") }, ["code"]);
        else if (r.erreur) $("#err").innerHTML = erreur(phraseServeur(r.erreur));
        if (r.erreur) return false;
        /* Si cette adresse avait déjà été inscrite sans être confirmée, le serveur a gardé l'ancien mot de passe :
           celui qui vient d'être choisi le remplace, maintenant que l'adresse est prouvée. */
        if (motDePasse) await K.changerMotDePasse(motDePasse);
        i.emailConfirme = true; motDePasse = ""; sauver();
        return moi === jeton;
      });
      return;
    }

    if (etape === "nom") {
      ecran("Comment t'appelles-tu&nbsp;?", "Seul ton prénom est visible par les autres membres. Ton nom reste privé.",
        `${champ("prenom", "Prénom", 'autocomplete="given-name" autocapitalize="words" maxlength="40"')}
        ${champ("nom", "Nom", 'autocomplete="family-name" autocapitalize="words" maxlength="60"')}`,
        "Continuer");
      ["prenom", "nom"].forEach((nom) => $("#" + nom).addEventListener("input", (e) => { i[nom] = e.target.value; sauver(); effacerErreur(nom); }));
      envoi(() => montrerErreurs(erreursInscription(i, "nom"), ["prenom", "nom"]));
      return;
    }

    if (etape === "naissance") {
      const an = new Date().getFullYear();
      const liste = (nom, libelle, auto, choix) => `<label class="k-field"><span>${libelle}</span><select id="${nom}" autocomplete="${auto}" aria-describedby="e-naissance"><option value="">–</option>
        ${choix.map(([v, t]) => `<option value="${v}"${String(i[nom] || "") === String(v) ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
      const suiteDe = (n, depuis, pas) => Array.from({ length: n }, (x, r) => depuis + r * pas);
      ecran("Quelle est ta date de naissance&nbsp;?", "Il faut avoir " + AGE_COMPTE + " ans pour utiliser Karly.",
        `<fieldset id="c-naissance"><legend class="k-legend">Date de naissance</legend>
          <div class="naissance">${liste("jour", "Jour", "bday-day", suiteDe(31, 1, 1).map((n) => [n, n]))}
            ${liste("mois", "Mois", "bday-month", MOIS.map((nom, r) => [r + 1, nom]))}
            ${liste("annee", "Année", "bday-year", suiteDe(101, an, -1).map((n) => [n, n]))}</div>
          <div id="e-naissance"></div></fieldset>
        <p class="k-notice">${ic("shield")}<span>Ta date de naissance reste privée&nbsp;: elle n'apparaît jamais sur ton profil public.</span></p>`,
        "Continuer");
      const listes = ["jour", "mois", "annee"].map((nom) => $("#" + nom));
      const marquer = (pb) => {
        $("#e-naissance").innerHTML = pb ? erreur(pb) : "";
        listes.forEach((l) => { l.parentNode.classList.toggle("err", !!pb); if (pb) l.setAttribute("aria-invalid", "true"); else l.removeAttribute("aria-invalid"); });
      };
      listes.forEach((l) => l.addEventListener("change", () => { i[l.id] = l.value; sauver(); marquer(""); }));
      envoi(() => {
        const pb = erreursInscription(i, "naissance").naissance || "";
        marquer(pb);
        if (pb) (listes.find((l) => !l.value) || listes[0]).focus();
        return !pb;
      });
      return;
    }

    /* usage */
    ecran("Comment veux-tu utiliser Karly&nbsp;?", "Tu pourras changer d'avis à tout moment dans ton profil. Rien n'est choisi d'avance.",
      `<fieldset class="choix-liste" id="c-usage"><legend class="sr">Ton usage de Karly</legend>
        ${USAGES.map(([id, nom, aide]) => `<label class="k-choix"><input type="radio" name="usage" value="${id}"${i.usage === id ? " checked" : ""}><span><b>${nom}</b><small>${aide}</small></span></label>`).join("")}
        <div id="e-usage"></div></fieldset>
      <p class="k-notice" id="avec-voiture" role="status"${i.usage && i.usage !== "louer" ? "" : " hidden"}>${ic("info")}<span>Juste après, tu pourras mettre ta voiture en ligne. Tu pourras aussi passer cette étape et le faire plus tard.</span></p>`,
      "Terminer l'inscription");
    $$("input[name=usage]").forEach((x) => x.addEventListener("change", () => {
      i.usage = x.value; sauver(); effacerErreur("usage");
      $("#avec-voiture").hidden = i.usage === "louer";
    }));
    envoi(() => montrerErreurs(erreursInscription(i, "usage"), ["usage"]));
  }

  /* Sans compte, Locations et Messages n'ont rien à montrer : une phrase, un bouton pour créer son compte, un lien pour se connecter. */
  function vueCompteRequis(titre, phrase, texte, suite) {
    afficher(`<section class="page"><h1 class="t-1" id="titre" tabindex="-1">${esc(titre)}</h1>
      <div class="k-vide"><h2 class="t-3">${esc(phrase)}</h2>
      <p class="muted">${esc(texte)}</p>
      <a class="k-btn" href="#/inscription/compte${queue(suite)}">${inscriptionEnCours() ? "Reprendre mon inscription" : "Créer mon compte"}</a>
      <a class="k-link" href="#/connexion${queue(suite)}">J'ai déjà un compte</a></div></section>`);
  }

  /* ================= CONNEXION ================= */
  /* Les écrans de connexion reprennent la mise en page de l'inscription, sans les jalons. */
  function ecranCompte(o) {
    afficher(`<section class="page etroit insc"><span class="tuile">${ic(o.icone)}</span>
      <h1 class="t-1" id="titre" tabindex="-1">${o.titre}</h1>
      <p class="muted">${o.texte}</p>
      <form id="f" novalidate>${o.corps}<div id="err"></div>
        <div class="pied"><a class="arriere" href="${esc(o.arriere[0])}" aria-label="${esc(o.arriere[1])}">${ic("fleche")}</a>
        <button class="k-btn" id="continuer">${esc(o.libelle)}${ic("fleche")}</button></div></form>${o.apres || ""}</section>`, true);
  }
  const champEmail = (valeur) => `<label class="k-field" id="c-email"><span>E-mail</span><input id="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120" value="${esc(valeur)}" aria-describedby="e-email"><span id="e-email"></span></label>`;
  /* L'e-mail écrit pour se connecter est gardé d'un écran à l'autre ; le mot de passe, jamais. */
  function saisieConnexion() {
    if (!etat.connexion || typeof etat.connexion !== "object") etat.connexion = { email: (etat.inscription && etat.inscription.email) || "" };
    return etat.connexion;
  }
  /* Envoie le formulaire une seule fois à la fois. `action` répond true quand l'écran suivant s'ouvre. */
  function envoiCompte(moi, action) {
    let occupe = false;
    $("#f").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (occupe) return;
      occupe = true;
      const bouton = $("#continuer");
      $("#err").innerHTML = "";
      occuper(bouton, true);
      const fini = await action();
      if (moi !== jeton || fini) return;
      occuper(bouton, false);
      occupe = false;
    });
  }

  function vueConnexion(reste) {
    const suite = suiteInscription(reste);
    if (etat.compte) { location.replace(apresInscription(suite)); return; }
    const moi = jeton, c = saisieConnexion();
    ecranCompte({ icone: "user", titre: "Connecte-toi", texte: "Écris l'e-mail et le mot de passe de ton compte Karly.",
      corps: `${champEmail(c.email)}
        ${champMotDePasse("Mot de passe", "current-password", "")}
        <a class="k-link" href="#/mot-de-passe/email${queue(suite)}">Mot de passe oublié</a>`,
      libelle: "Me connecter", arriere: origineDe(suite),
      apres: `<p class="muted small">Pas encore de compte&nbsp;? <a class="k-link" href="#/inscription/compte${queue(suite)}">Créer mon compte</a></p>` });
    const email = $("#email"), mdp = brancherMotDePasse("connexion");
    email.addEventListener("input", () => { c.email = email.value.trim(); sauver(); effacerErreur("email"); });
    envoiCompte(moi, async () => {
      c.email = email.value.trim(); motDePasse = mdp.value;
      if (!montrerErreurs({ email: EMAIL.test(c.email) ? "" : "Cette adresse e-mail est incomplète. Exemple : prenom@exemple.ch", mdp: motDePasse ? "" : "Écris ton mot de passe." }, ["email", "mdp"])) return false;
      const r = await K.connecter(c.email, motDePasse);
      if (moi !== jeton) return true;
      if (r.erreur === "non-confirme") {
        /* Le compte existe mais l'e-mail n'a jamais été confirmé : un nouveau code part, et l'inscription reprend là. */
        const i = etat.inscription && etat.inscription.email === c.email ? etat.inscription : {};
        etat.inscription = Object.assign(i, { email: c.email, envoyeA: c.email, emailConfirme: false });
        sauver();
        await K.renvoyer(c.email);
        if (moi === jeton) location.replace("#/inscription/code" + queue(suite));
        return true;
      }
      if (r.erreur === "identifiants") { montrerErreurs({ email: "", mdp: phraseServeur("identifiants") }, ["email", "mdp"]); return false; }
      if (r.erreur) { $("#err").innerHTML = erreur(phraseServeur(r.erreur)); return false; }
      const pb = await entrer(suite, moi);
      if (pb && moi === jeton) { $("#err").innerHTML = erreur(phraseServeur(pb)); return false; }
      return true;
    });
  }

  /* Mot de passe oublié, en deux écrans : l'e-mail, puis le code reçu et le nouveau mot de passe. */
  function vueMotDePasse(etape, reste) {
    const suite = suiteInscription(reste);
    if (etat.compte) { location.replace(apresInscription(suite)); return; }
    const moi = jeton, c = saisieConnexion();
    const adresse = (e) => "#/mot-de-passe/" + e + queue(suite);
    if (etape !== "email" && !(etape === "nouveau" && c.codePour)) { location.replace(adresse("email")); return; }

    if (etape === "email") {
      ecranCompte({ icone: "mail", titre: "Mot de passe oublié", texte: "Écris l'e-mail de ton compte. Si un compte existe avec cette adresse, tu reçois un code à 6 chiffres pour choisir un nouveau mot de passe.",
        corps: champEmail(c.email), libelle: "Recevoir un code", arriere: ["#/connexion" + queue(suite), "Retour à la connexion"] });
      const email = $("#email");
      email.addEventListener("input", () => { c.email = email.value.trim(); sauver(); effacerErreur("email"); });
      envoiCompte(moi, async () => {
        c.email = email.value.trim();
        if (!montrerErreurs({ email: EMAIL.test(c.email) ? "" : "Cette adresse e-mail est incomplète. Exemple : prenom@exemple.ch" }, ["email"])) return false;
        const r = await K.demanderCodeMotDePasse(c.email);
        if (moi !== jeton) return true;
        if (r.erreur === "email-invalide" || r.erreur === "email-refuse") { montrerErreurs({ email: phraseServeur(r.erreur) }, ["email"]); return false; }
        if (r.erreur) { $("#err").innerHTML = erreur(phraseServeur(r.erreur)); return false; }
        c.codePour = c.email; codeAccepte = false; motDePasse = ""; sauver();
        location.hash = adresse("nouveau");
        return true;
      });
      return;
    }

    ecranCompte({ icone: "shield", titre: "Choisis un nouveau mot de passe", texte: `Écris le code à 6 chiffres envoyé à <b>${esc(c.codePour)}</b>, puis ton nouveau mot de passe.`,
      corps: `<label class="k-field" id="c-code"><span>Code reçu par e-mail</span><input id="code" class="num" inputmode="numeric" autocomplete="one-time-code" maxlength="7" aria-describedby="e-code"><span id="e-code"></span></label>
        ${champMotDePasse("Nouveau mot de passe", "new-password", MDP_MIN + " caractères au minimum.")}
        <p class="k-notice" role="status">${ic("info")}<span>L'e-mail peut mettre une minute à arriver. Regarde aussi dans les courriers indésirables. Pour un nouveau code, reviens à l'écran précédent.</span></p>`,
      libelle: "Changer mon mot de passe", arriere: [adresse("email"), "Étape précédente"] });
    const code = $("#code"), mdp = brancherMotDePasse("nouveau");
    code.addEventListener("input", () => effacerErreur("code"));
    envoiCompte(moi, async () => {
      const saisi = code.value.replace(/\D/g, "");
      motDePasse = mdp.value;
      if (!montrerErreurs({ code: codeAccepte || /^\d{6}$/.test(saisi) ? "" : "Écris les 6 chiffres du code.",
        mdp: motDePasse.length < MDP_MIN ? "Choisis un mot de passe d'au moins " + MDP_MIN + " caractères." : "" }, ["code", "mdp"])) return false;
      if (!codeAccepte) {
        const r = await K.confirmerCodeMotDePasse(c.codePour, saisi);
        if (moi !== jeton) return true;
        if (r.erreur === "code") { montrerErreurs({ code: phraseServeur("code"), mdp: "" }, ["code", "mdp"]); return false; }
        if (r.erreur) { $("#err").innerHTML = erreur(phraseServeur(r.erreur)); return false; }
        codeAccepte = true;
      }
      const r = await K.changerMotDePasse(motDePasse);
      if (moi !== jeton) return true;
      if (r.erreur === "mdp-faible") { montrerErreurs({ code: "", mdp: phraseServeur("mdp-faible") }, ["code", "mdp"]); return false; }
      if (r.erreur) { $("#err").innerHTML = erreur(phraseServeur(r.erreur)); return false; }
      codeAccepte = false; delete c.codePour; sauver();
      const pb = await entrer(suite, moi, "Mot de passe changé");
      if (pb && moi === jeton) { $("#err").innerHTML = erreur(phraseServeur(pb)); return false; }
      return true;
    });
  }

  /* ================= LOCATIONS ================= */
  /* Trois onglets, chacun avec son adresse : le choix survit à un retour en arrière et à une mise en veille. */
  const ONGLETS_LOCATIONS = [
    ["en-cours", "En cours", (r) => r.statut === "en_cours"],
    ["a-venir", "À venir", (r) => r.statut === "demandee" || r.statut === "confirmee"],
    ["terminees", "Terminées", (r) => !ACTIVES.includes(r.statut)],
  ];
  const LOCATIONS_VIDES = {
    "en-cours": ["Aucune location en cours", "Une location passe ici dès que l'état des lieux de départ est validé."],
    "a-venir": ["Aucune location à venir", "Ta prochaine réservation s'affichera ici, avec l'heure et le lieu de prise en charge."],
    "terminees": ["Aucune location terminée", "Ton historique s'affichera ici, avec le prix payé et les photos d'état des lieux."],
  };
  function ongletDe(r) { return ONGLETS_LOCATIONS.find((o) => o[2](r))[0]; }

  function carteLocation(r) {
    return `<li><a class="k-car loc" href="#/location/${esc(r.id)}">${visuel(r.voiture, "pic")}
      <span class="mid"><b class="nom">${esc(r.voiture.modele)}</b><span class="ou">${esc(quand(r.debut))} → ${esc(quand(r.fin))}</span>${badgeStatut(r.statut)}</span>
      <span class="price"><b>${chf(r.final ? r.final.total : r.prix.total)}</b><small>au total</small></span></a></li>`;
  }
  function vueLocations(demande) {
    if (!etat.compte) {
      vueCompteRequis("Locations", "Crée ton compte pour voir tes locations", "Tu y retrouves tes locations en cours, à venir et terminées.", ["locations"]);
      return;
    }
    mettreAJourStatuts();
    aJour();
    const tri = (a, b) => new Date(a.debut) - new Date(b.debut);
    const groupes = ONGLETS_LOCATIONS.map(([id, nom, garde]) => ({ id, nom, liste: etat.reservations.filter(garde).sort(tri) }));
    groupes[2].liste.reverse();
    if (demande && !groupes.some((g) => g.id === demande)) { vueIntrouvable(); return; }
    /* Sans onglet demandé : le premier qui contient une location, sinon « À venir ». */
    const choisi = groupes.find((g) => g.id === demande) || groupes.find((g) => g.liste.length) || groupes[1];
    const onglets = `<nav class="onglets" aria-label="Locations par statut">${groupes.map((g) => {
      const n = g.liste.length;
      return `<a href="#/locations/${g.id}"${g === choisi ? ' aria-current="page"' : ""}>${g.nom}${n ? ` <span class="n">${n}<span class="sr"> ${n > 1 ? "locations" : "location"}</span></span>` : ""}</a>`;
    }).join("")}</nav>`;

    if (choisi.liste.length) {
      afficher(`<section class="page"><div class="entete"><h1 class="t-1" id="titre" tabindex="-1">Locations</h1>
        <a class="k-btn quiet" href="#/">${ic("plus")}Nouvelle location</a></div>
        ${onglets}
        <h2 class="sr">${choisi.nom}</h2><ul class="liste">${choisi.liste.map(carteLocation).join("")}</ul></section>`);
    } else {
      const [titre, texte] = LOCATIONS_VIDES[choisi.id];
      /* La mascotte dort quand aucune location n'est en cours. */
      const endormie = !groupes[0].liste.length && (choisi.id === "en-cours" || (choisi.id === "a-venir" && !groupes[1].liste.length));
      afficher(`<section class="page"><h1 class="t-1" id="titre" tabindex="-1">Locations</h1>
        ${onglets}
        <div class="k-vide">${endormie ? `<span data-m="sleep"></span>` : ""}<h2 class="t-3">${titre}</h2>
        <p class="muted">${texte}</p>
        <a class="k-btn" href="#/">Trouver une voiture</a></div></section>`);
    }
    $$(".onglets a").forEach((a) => a.addEventListener("click", () => { focusOnglet = a.getAttribute("href") !== location.hash; }));
    /* Après un changement d'onglet, le focus reste sur l'onglet choisi plutôt que de remonter au titre. */
    if (focusOnglet) { focusOnglet = false; const a = $(".onglets [aria-current]"); if (a) a.focus({ preventScroll: true }); }
  }

  function etapesLocation(r) {
    const ordre = ["confirmee", "en_cours", "terminee"];
    const rang = r.statut === "demandee" ? -1 : ordre.indexOf(r.statut);
    const noms = [r.statut === "demandee" ? "Demandée" : "Réservée", "En cours", "Rendue"];
    return `<ol class="k-steps" style="--n:3" aria-label="Étapes de la location">${noms.map((nom, k) => {
      const fait = k < rang || (k === rang && r.statut === "terminee");
      const ici = !fait && (k === rang || (rang === -1 && k === 0));
      return `<li class="${fait ? "done" : ici ? "now" : ""}"${ici ? ' aria-current="step"' : ""}><i>${fait ? ic("check") : ""}</i>${nom}</li>`;
    }).join("")}</ol>`;
  }

  async function vueLocation(moi, id) {
    mettreAJourStatuts();
    const r = reservation(id);
    if (!r) { vueIntrouvable("Cette location n'existe pas sur cet appareil."); return; }
    /* Une location avec un membre peut être annulée de l'autre côté. */
    if (r.partagee) aJour();
    const v = r.voiture, p = r.prix;
    const gps = "https://www.openstreetmap.org/?mlat=" + v.lat + "&mlon=" + v.lon + "#map=17/" + v.lat + "/" + v.lon;
    const carburant = v.energie === "Électrique" ? "Batterie" : "Carburant";
    let suite = "", action = "";

    if (r.statut === "demandee") {
      suite = `<p class="k-notice warn">${ic("clock")}<span>Le propriétaire a jusqu'au <b>${esc(quand(r.repondreAvant))}</b> pour répondre, soit encore ${dans(new Date(r.repondreAvant) - Date.now())}. Sans réponse, la demande s'annule seule, sans frais. Rien n'est débité avant son accord.</span></p>`;
      action = `<button class="k-btn sec block" data-faire="accepter">Simuler l'accord du propriétaire</button>`;
    } else if (r.statut === "confirmee") {
      suite = `<p class="k-notice ok">${ic("check")}<span>Prochaine étape : l'état des lieux de départ, le <b>${esc(quand(r.debut))}</b>. Tu peux déjà le commencer.</span></p>`;
      action = `<a class="k-btn block" href="#/location/${esc(r.id)}/etat/depart">Commencer l'état des lieux</a>`;
    } else if (r.statut === "en_cours") {
      suite = `<p class="k-notice ok">${ic("key")}<span>Location en cours. Retour attendu le <b>${esc(quand(r.fin))}</b>.</span></p>`;
      action = `<a class="k-btn block" href="#/location/${esc(r.id)}/etat/retour">Rendre la voiture</a>`;
    } else if (r.statut === "terminee") {
      suite = `<p class="k-notice">${ic("check")}<span>Voiture rendue le ${esc(quand(r.etats.retour.date))}. La caution de ${chf(p.caution)} est libérée le ${esc(jour(r.final.liberationCaution))}, sans démarche de ta part.</span></p>`;
      action = `<a class="k-btn block" href="#/">Trouver une autre voiture</a>`;
    } else if (r.statut === "annulee") {
      suite = `<p class="k-notice">${ic("info")}<span>Location annulée le ${esc(quand(r.annuleeLe))}. ${r.rembourse == null ? "Rien n'avait été débité." : "Montant remboursé : " + chf(r.rembourse) + "."}</span></p>`;
      action = `<a class="k-btn block" href="#/">Trouver une autre voiture</a>`;
    } else {
      suite = `<p class="k-notice">${ic("info")}<span>Le propriétaire n'a pas répondu à temps. La demande est annulée, rien n'a été débité.</span></p>`;
      action = `<a class="k-btn block" href="#/">Trouver une autre voiture</a>`;
    }

    const regle = { demandee: "Rien n'est débité pour l'instant", confirmee: "Réglé", en_cours: "Réglé", terminee: "Réglé", annulee: r.rembourse == null ? "Rien n'a été débité" : "Remboursé : " + chf(r.rembourse), expiree: "Rien n'a été débité" }[r.statut];
    const dep = r.etats.depart, ret = r.etats.retour;
    const actifs = ACTIVES.includes(r.statut);

    afficher(`<section class="page etroit">
      ${retour("#/locations/" + ongletDe(r), "Toutes les locations")}
      <div class="tete-loc">${visuel(v, "pic")}<div><h1 class="t-1" id="titre" tabindex="-1">${esc(v.modele)}</h1>${badgeStatut(r.statut)}</div></div>
      ${actifs || r.statut === "terminee" ? etapesLocation(r) : ""}
      ${suite}
      ${action}

      <h2 class="t-3">La location</h2>
      <dl class="fiche-liste">
        <div><dt>Départ</dt><dd>${esc(quand(r.debut))}</dd></div>
        <div><dt>Retour</dt><dd>${esc(quand(r.fin))}</dd></div>
        <div><dt>Lieu</dt><dd>${esc(ouEst(v))}<br><a href="${esc(gps)}" target="_blank" rel="noopener">Ouvrir la carte</a></dd></div>
        <div><dt>Clés</dt><dd>${esc(CLES[v.cles] || CLES.main)}</dd></div>
        <div><dt>Kilomètres</dt><dd>${phraseKm(p, true)}${dep ? "<br>Compteur au départ : " + fmtKm(dep.km) : ""}${ret ? "<br>Compteur au retour : " + fmtKm(ret.km) + "<br>Parcourus : " + fmtKm(ret.km - dep.km) : ""}</dd></div>
        ${dep ? `<div><dt>${carburant}</dt><dd>Au départ : ${esc(dep.carburant)}${ret ? "<br>Au retour : " + esc(ret.carburant) : "<br>Attendu au retour : " + esc(dep.carburant)}</dd></div>` : ""}
        <div><dt>Caution</dt><dd>${chf(p.caution)}, ${r.statut === "terminee" ? "libérée le " + esc(jour(r.final.liberationCaution)) : actifs ? "bloquée au départ, libérée le " + esc(jour(p.liberationCaution)) : "non bloquée"}</dd></div>
      </dl>

      <h2 class="t-3">Le prix</h2>
      <div class="k-card k-total">
        <dl>${p.lignes.map((l) => `<div><dt>${esc(l.libelle)}</dt><dd>${chf(l.montant)}</dd></div>`).join("")}
        ${r.final ? `<div><dt>${r.final.kmEnPlus ? r.final.kmEnPlus + " km en plus à " + chf(p.prixKmSupplementaire) : "Kilomètres en plus"}</dt><dd>${chf(r.final.supplement)}</dd></div>` : ""}</dl>
        <div class="sum"><span>${r.final ? "Total final" : "Total"}</span><strong>${chf(r.final ? r.final.total : p.total)}</strong></div>
        <p class="note">${esc(regle)}</p>
      </div>

      <div id="photos"></div>

      ${actifs ? `<h2 class="t-3">Besoin d'autre chose</h2><div class="rang">
        <a class="k-btn quiet" href="#/messages/l-${esc(r.id)}">${ic("chat")}Envoyer un message</a>
        <a class="k-btn quiet" href="#/location/${esc(r.id)}/aide">${ic("help")}Obtenir de l'aide</a>
        ${r.statut !== "en_cours" ? `<button class="k-btn quiet" data-faire="annuler">${r.statut === "demandee" ? "Annuler la demande" : "Annuler la location"}</button>` : ""}</div>` : ""}
    </section>`);

    $$("[data-faire]").forEach((b) => b.addEventListener("click", async () => {
      if (b.dataset.faire === "accepter") {
        r.statut = "confirmee"; sauver(); toast("Demande acceptée : réservation confirmée"); rendre(); return;
      }
      const demande = r.statut === "demandee";
      const rendu = demande ? null : P.remboursement(p, r.debut);
      const oui = await demander({
        titre: demande ? "Annuler cette demande ?" : "Annuler cette location ?",
        texte: demande ? "Rien n'a été débité. La demande sera retirée." : "Tu seras remboursé de " + chf(rendu) + " sur " + chf(p.total) + (rendu < p.total ? ". Le départ est dans moins de " + P.BAREME.annulationGratuiteHeures + " h : la première journée reste due." : "."),
        oui: demande ? "Annuler la demande" : "Annuler la location", non: demande ? "Garder la demande" : "Garder la location", danger: true,
      });
      if (!oui || moi !== jeton) return;
      r.statut = "annulee"; r.annuleeLe = new Date().toISOString(); r.rembourse = rendu;
      sauver(); envoyerSuivi(r); toast(demande ? "Demande annulée" : "Location annulée"); rendre();
    }));

    /* Photos d'état des lieux, avec leur date et leur heure. */
    if (dep || ret) {
      let photos = [];
      try { photos = await S.lirePhotos(r.id + "|"); } catch (e) { photos = null; }
      if (moi !== jeton) return;
      const zone = $("#photos");
      if (!zone) return;
      if (photos === null) { zone.innerHTML = `<h2 class="t-3">Photos d'état des lieux</h2><p class="k-notice warn">${ic("alert")}<span>Les photos ne peuvent pas être relues sur cet appareil.</span></p>`; return; }
      zone.innerHTML = [["depart", "Photos au départ"], ["retour", "Photos au retour"]].map(([phase, titre]) => {
        const liste = photos.filter((x) => x.cle.indexOf("|" + phase + "|") > 0);
        if (!liste.length) return "";
        return `<h2 class="t-3">${titre}</h2><ul class="galerie">${liste.map((x) => {
          const u = URL.createObjectURL(x.blob); liens.push(u);
          const i = Number(x.cle.split("|")[2]);
          return `<li><img src="${u}" alt="${esc(ANGLES[i] || "Photo")}" loading="lazy"><b>${esc(ANGLES[i] || "")}</b><small>${esc(quand(x.date))}</small></li>`;
        }).join("")}</ul>`;
      }).join("");
    }
  }

  /* ================= ÉTAT DES LIEUX ================= */
  function reduire(fichier) {
    return new Promise((ok, ko) => {
      const u = URL.createObjectURL(fichier);
      const img = new Image();
      img.onload = () => {
        const echelle = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * echelle));
        c.height = Math.max(1, Math.round(img.naturalHeight * echelle));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob((b) => (b ? ok(b) : ko(new Error("image vide"))), "image/jpeg", 0.75);
      };
      img.onerror = () => { URL.revokeObjectURL(u); ko(new Error("image illisible")); };
      img.src = u;
    });
  }

  async function vueEtat(moi, id, phase) {
    const r = reservation(id);
    const attendu = { depart: "confirmee", retour: "en_cours" }[phase];
    if (!r || !attendu) { vueIntrouvable("Cet état des lieux n'existe pas."); return; }
    if (r.statut !== attendu) { location.replace("#/location/" + encodeURIComponent(r.id)); return; }
    const depart = phase === "depart";
    const prefixe = r.id + "|" + phase + "|";
    const s = r.saisie[phase] || (r.saisie[phase] = { km: "", carburant: "", note: "" });
    const elec = r.voiture.energie === "Électrique";

    afficher(`<section class="page etroit">
      ${retour("#/location/" + esc(r.id), "Retour à la location")}
      <h1 class="t-1" id="titre" tabindex="-1">État des lieux ${depart ? "de départ" : "de retour"}</h1>
      <p>${depart ? "Avant de partir" : "Avant de rendre la voiture"} : 8 photos, puis le compteur et ${elec ? "la batterie" : "le carburant"}. Tout est enregistré sur ton téléphone avec la date et l'heure, même sans réseau.</p>
      <h2 class="t-3" id="avancement" aria-live="polite">Les 8 photos</h2>
      <div id="err-photo"></div>
      <ul class="angles" id="angles"></ul>
      <form id="f" novalidate>
        <label class="k-field" id="c-km"><span>Compteur, en kilomètres</span><input id="km" inputmode="numeric" autocomplete="off" maxlength="7" value="${esc(s.km)}" aria-describedby="e-km"><span id="e-km"></span>${!depart ? `<small>Au départ : ${fmtKm(r.etats.depart.km)}</small>` : ""}</label>
        <label class="k-field" id="c-carb"><span>${elec ? "Niveau de batterie" : "Niveau de carburant"}</span><select id="carburant" aria-describedby="e-carb"><option value="">Choisir</option>${NIVEAUX.map((n) => `<option${s.carburant === n ? " selected" : ""}>${n}</option>`).join("")}</select><span id="e-carb"></span>${!depart ? `<small>Attendu : ${esc(r.etats.depart.carburant)}</small>` : ""}</label>
        <label class="k-field"><span>${depart ? "Dégât déjà présent (facultatif)" : "Remarque (facultatif)"}</span><textarea id="note" maxlength="500">${esc(s.note)}</textarea></label>
        <div id="err"></div>
        <button class="k-btn block">${depart ? "Valider l'état des lieux" : "Rendre la voiture"}</button>
      </form></section>`, true);

    let photos = {};
    let stockageOk = true;
    async function relire() {
      try { const liste = await S.lirePhotos(prefixe); photos = {}; liste.forEach((x) => { photos[Number(x.cle.split("|")[2])] = x; }); }
      catch (e) { stockageOk = false; }
    }
    function dessiner(focus) {
      const faits = Object.keys(photos).length;
      $("#avancement").textContent = faits === 8 ? "Les 8 photos sont prises" : faits + " " + (faits > 1 ? "photos prises" : "photo prise") + " sur 8";
      liens.forEach((u) => URL.revokeObjectURL(u)); liens = [];
      $("#angles").innerHTML = ANGLES.map((nom, i) => {
        const x = photos[i];
        let image = `<span class="vide">${ic("camera")}</span>`;
        if (x) { const u = URL.createObjectURL(x.blob); liens.push(u); image = `<img src="${u}" alt="">`; }
        return `<li><label class="angle${x ? " fait" : ""}"><input type="file" accept="image/*" capture="environment" class="sr" data-i="${i}" id="angle-${i}">
          ${image}<b>${esc(nom)}</b><small>${x ? "Prise " + esc(quand(x.date)) + " · refaire" : "À prendre"}</small></label></li>`;
      }).join("");
      $$("#angles input").forEach((champ) => champ.addEventListener("change", () => prendre(champ)));
      if (focus != null) { const c = $("#angle-" + focus); if (c) c.focus(); }
    }
    async function prendre(champ) {
      const fichier = champ.files && champ.files[0];
      const i = Number(champ.dataset.i);
      if (!fichier) return;
      $("#err-photo").innerHTML = "";
      try {
        const blob = await reduire(fichier);
        const date = new Date().toISOString();
        await S.mettrePhoto(prefixe + i, blob, date);
        if (moi !== jeton) return;
        photos[i] = { cle: prefixe + i, blob, date };
        dessiner(i);
      } catch (e) {
        if (moi !== jeton) return;
        champ.value = "";
        $("#err-photo").innerHTML = erreur("La photo « " + ANGLES[i] + " » n'a pas pu être enregistrée. Reprends-la, ou choisis une image JPEG ou PNG.");
      }
    }

    const noter = () => { s.km = $("#km").value; s.carburant = $("#carburant").value; s.note = $("#note").value; sauver(); };
    ["km", "carburant", "note"].forEach((c) => { $("#" + c).addEventListener("input", noter); $("#" + c).addEventListener("change", noter); });

    $("#f").addEventListener("submit", (e) => {
      e.preventDefault();
      noter();
      const brut = s.km.replace(/[\s']/g, "");
      const km = /^\d{1,7}$/.test(brut) ? Number(brut) : NaN;
      let pbKm = Number.isNaN(km) ? "Écris le kilométrage affiché au compteur, en chiffres." : "";
      if (!pbKm && !depart && km < r.etats.depart.km) pbKm = "Le compteur ne peut pas être plus bas qu'au départ (" + fmtKm(r.etats.depart.km) + ").";
      const pbCarb = s.carburant ? "" : "Choisis le niveau affiché.";
      const manquantes = ANGLES.filter((_, i) => !photos[i]);
      $("#e-km").innerHTML = pbKm ? erreur(pbKm) : ""; $("#c-km").classList.toggle("err", !!pbKm); $("#km").setAttribute("aria-invalid", !!pbKm);
      $("#e-carb").innerHTML = pbCarb ? erreur(pbCarb) : ""; $("#c-carb").classList.toggle("err", !!pbCarb); $("#carburant").setAttribute("aria-invalid", !!pbCarb);
      $("#err").innerHTML = manquantes.length ? erreur("Il manque " + manquantes.length + (manquantes.length > 1 ? " photos : " : " photo : ") + manquantes.join(", ") + ".") : "";
      if (manquantes.length) { const c = $("#angle-" + ANGLES.indexOf(manquantes[0])); if (c) c.focus(); return; }
      if (pbKm) { $("#km").focus(); return; }
      if (pbCarb) { $("#carburant").focus(); return; }

      const date = new Date().toISOString();
      r.etats[phase] = { km, carburant: s.carburant, note: s.note.trim(), date };
      if (depart) { r.statut = "en_cours"; }
      else {
        const sup = P.supplementKm(km - r.etats.depart.km, r.prix.kmInclus);
        r.statut = "terminee";
        r.final = { kmParcourus: km - r.etats.depart.km, kmEnPlus: sup.kmEnPlus, supplement: sup.montant, total: r.prix.total + sup.montant,
          liberationCaution: new Date(Date.now() + P.BAREME.liberationCautionJours * 24 * HEURE).toISOString() };
      }
      delete r.saisie[phase];
      sauver();
      envoyerSuivi(r);
      toast(depart ? "État des lieux enregistré : bonne route" : "Voiture rendue");
      location.replace("#/location/" + r.id);
    });

    await relire();
    if (moi !== jeton) return;
    if (!stockageOk) { $("#err-photo").innerHTML = `<p class="k-notice err" role="alert">${ic("alert")}<span>Cet appareil ne permet pas d'enregistrer des photos (navigation privée ou stockage désactivé). Ouvre Karly dans une fenêtre normale pour faire l'état des lieux.</span></p>`; }
    dessiner();
  }

  /* ================= AIDE ================= */
  function vueAide(id) {
    const r = reservation(id);
    if (!r) { vueIntrouvable("Cette location n'existe pas sur cet appareil."); return; }
    const cas = [
      ["La voiture ne s'ouvre pas", ["Vérifie que tu es devant la bonne voiture : " + r.voiture.modele + ", " + r.voiture.quartier + ".", "Relis le mode de remise des clés : " + (CLES[r.voiture.cles] || CLES.main).toLowerCase() + ".", "Si rien ne marche, ne force pas la serrure."]],
      ["Je ne trouve pas la voiture", ["Ouvre la carte depuis la location pour voir l'emplacement.", "Fais le tour du pâté de maisons : elle peut être garée dans une rue voisine."]],
      ["Accident ou panne", ["Mets-toi en sécurité, gilet et triangle.", "S'il y a un blessé, appelle le 144. Pour la police, le 117.", "Prends des photos de la voiture et des lieux.", "Ne signe aucune reconnaissance de responsabilité sur place."]],
      ["Dégât constaté", ["Prends le dégât en photo avant de rouler.", "Note-le dans l'état des lieux de départ : il ne te sera pas reproché."]],
      ["Je serai en retard", ["Préviens dès que tu le sais, avant l'heure de retour.", "Roule prudemment : un retard vaut mieux qu'un accident."]],
      ["Autre chose", ["Garde sous la main le nom de la voiture et les dates de la location."]],
    ];
    afficher(`<section class="page etroit">
      ${retour("#/location/" + esc(r.id), "Retour à la location")}
      <h1 class="t-1" id="titre" tabindex="-1">Que se passe-t-il ?</h1>
      <p class="muted">${esc(r.voiture.modele)} · ${esc(quand(r.debut))} → ${esc(quand(r.fin))}</p>
      <div class="aides">${cas.map(([titre, pas]) => `<details class="k-card"><summary>${esc(titre)}</summary><ol>${pas.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></details>`).join("")}</div>
      <p class="k-notice">${ic("info")}<span>Personne ne répond encore derrière cet écran. À l'ouverture de Karly, chaque situation mènera à une personne de l'équipe, par message ou par téléphone en cas d'urgence.</span></p>
    </section>`, true);
  }

  /* ================= PROFIL ================= */
  function vueProfil() {
    const c = etat.compte, moi = jeton;
    const ne = c && c.naissance ? new Date(c.naissance + "T12:00:00") : null;
    const champ = (nom, libelle, auto, max) => `<label class="k-field" id="c-${nom}"><span>${libelle}</span><input id="${nom}" autocomplete="${auto}" autocapitalize="words" maxlength="${max}" value="${esc(c[nom] || "")}" aria-describedby="e-${nom}"><span id="e-${nom}"></span></label>`;
    afficher(`<section class="page etroit">
      <div class="tete-profil"><span data-m="idle"></span><h1 class="t-1" id="titre" tabindex="-1">${c && c.prenom ? "Bonjour " + esc(c.prenom) : "Ton profil"}</h1></div>
      ${c ? `<form id="f-profil" novalidate>
        ${champ("prenom", "Prénom", "given-name", 40)}
        ${champ("nom", "Nom", "family-name", 60)}
        <p class="muted small">Seul ton prénom est visible par les autres membres.</p>
        <div id="err-profil"></div>
        <button class="k-btn block" id="enregistrer">Enregistrer mon profil</button></form>
      <dl class="fiche-liste"><div><dt>E-mail</dt><dd>${esc(c.email)}</dd></div>
        <div><dt>Date de naissance</dt><dd>${ne && !Number.isNaN(ne.getTime()) ? esc(fmtDate.format(ne)) + " · privée" : "Non renseignée"}</dd></div></dl>
      <h2 class="t-3">Ton usage de Karly</h2>
      <fieldset class="choix-liste"><legend class="sr">Ton usage de Karly</legend>
        ${USAGES.map(([id, nom, aide]) => `<label class="k-choix"><input type="radio" name="usage" value="${id}"${c.usage === id ? " checked" : ""}><span><b>${nom}</b><small>${aide}</small></span></label>`).join("")}
        <div id="err-usage"></div>
      </fieldset>`
      : `<p>Crée ton compte en cinq étapes courtes. Le permis et les autres documents ne sont demandés que plus tard, au moment de louer ou de mettre une voiture en location.</p>
      <a class="k-btn block" href="#/inscription/compte/profil">${inscriptionEnCours() ? "Reprendre mon inscription" : "Créer mon compte"}</a>
      <a class="k-btn sec block" href="#/connexion/profil">Me connecter</a>`}
      <h2 class="t-3">À compléter plus tard</h2>
      <ul class="points">
        <li>${ic("card")}<span><b>Permis de conduire et pièce d'identité</b> : demandés avant ta première location, jamais devant la voiture.</span></li>
        <li>${ic("key")}<span><b>Permis de circulation</b> : demandé avant la mise en ligne de ta voiture.</span></li>
      </ul>
      <p class="k-notice">${ic("info")}<span>La vérification n'est pas encore active. Elle se fera une fois ici, avant le jour de la location, avec son statut et son délai.</span></p>
      <h2 class="t-3">Moyen de paiement</h2>
      <fieldset class="choix-liste"><legend class="sr">Moyen de paiement enregistré</legend>
        ${Object.entries(PAIEMENTS).map(([cle, nom]) => `<label class="k-choix"><input type="radio" name="moyen" value="${cle}"${etat.paiement === cle ? " checked" : ""}><span><b>${nom}</b></span></label>`).join("")}
      </fieldset>
      <p class="muted small">Le paiement n'est pas encore actif : aucun numéro de carte n'est demandé.</p>
      ${c ? `<h2 class="t-3">Ton compte et tes données</h2>
      <p class="muted">Ton compte (e-mail, prénom, nom, date de naissance, usage) est enregistré sur le serveur de Karly. Tes locations, tes messages, tes voitures et tes photos ne le sont pas encore : ils restent sur cet appareil.</p>
      <div id="err-compte"></div>
      <button class="k-btn sec block" id="deconnecter">Me déconnecter</button>
      <button class="k-btn danger block" id="supprimer">Supprimer mon compte</button>`
      : `<h2 class="t-3">Les données de cet appareil</h2>
      <p class="muted">Ta recherche, tes brouillons et, si un compte a déjà été utilisé ici, ses locations, ses messages, ses voitures et ses photos sont gardés sur cet appareil.</p>
      <button class="k-btn danger" id="effacer">Effacer les données de cet appareil</button>`}
    </section>`);
    $$("input[name=moyen]").forEach((x) => x.addEventListener("change", () => { etat.paiement = x.value; sauver(); toast("Moyen de paiement enregistré"); }));
    if (!c) {
      $("#effacer").addEventListener("click", async () => {
        const oui = await demander({ titre: "Effacer les données de cet appareil ?", texte: "La recherche, les brouillons, les locations, les messages, les voitures et les photos gardés sur cet appareil seront supprimés. Cette action est définitive.", oui: "Effacer les données", non: "Tout garder", danger: true });
        if (!oui) return;
        await S.toutEffacer();
        location.href = "./";
      });
      return;
    }

    let occupe = false;   // une seule demande au serveur à la fois
    /* Envoie le profil au serveur. Renvoie true si c'est enregistré ; sinon l'erreur s'affiche dans `zone`. */
    async function envoyer(bouton, zone, p) {
      occupe = true; occuper(bouton, true);
      zone.innerHTML = "";
      const r = await K.enregistrerProfil(p);
      if (moi !== jeton) return false;
      occupe = false; occuper(bouton, false);
      if (r.erreur === "session") { oublierCompte(); toast("Ta session s'est fermée"); location.replace("#/connexion/profil"); return false; }
      if (r.erreur) { zone.innerHTML = erreur(phraseServeur(r.erreur)); return false; }
      Object.assign(c, p); sauver(); pastille();
      return true;
    }
    ["prenom", "nom"].forEach((nom) => $("#" + nom).addEventListener("input", () => effacerErreur(nom)));
    $("#f-profil").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (occupe) return;
      const saisi = { prenom: $("#prenom").value, nom: $("#nom").value };
      if (!montrerErreurs(erreursInscription(saisi, "nom"), ["prenom", "nom"])) return;
      if (!await envoyer($("#enregistrer"), $("#err-profil"), { prenom: saisi.prenom.trim(), nom: saisi.nom.trim(), naissance: c.naissance, usage: c.usage })) return;
      toast("Profil enregistré");
      $("#titre").textContent = "Bonjour " + c.prenom;
    });
    $$("input[name=usage]").forEach((x) => x.addEventListener("change", async () => {
      const remettre = () => $$("input[name=usage]").forEach((y) => { y.checked = y.value === c.usage; });
      if (occupe) { remettre(); return; }
      if (await envoyer(null, $("#err-usage"), { prenom: c.prenom, nom: c.nom, naissance: c.naissance, usage: x.value })) toast("Usage enregistré");
      else if (moi === jeton) remettre();
    }));
    $("#deconnecter").addEventListener("click", async () => {
      if (occupe) return;
      const oui = await demander({ titre: "Te déconnecter de cet appareil ?", texte: "Tes locations, tes messages, tes voitures et tes photos restent sur cet appareil : tu les retrouves en te reconnectant. Si une autre personne se connecte ici, ils sont effacés.", oui: "Me déconnecter", non: "Rester sur mon compte" });
      if (!oui || moi !== jeton) return;
      occupe = true; occuper($("#deconnecter"), true);
      const r = await K.deconnecter();
      if (moi !== jeton) return;
      occupe = false; occuper($("#deconnecter"), false);
      if (r.erreur) { $("#err-compte").innerHTML = erreur(phraseServeur(r.erreur)); return; }
      oublierCompte();
      toast("Session fermée sur cet appareil");
      rendre();
    });
    $("#supprimer").addEventListener("click", async () => {
      if (occupe) return;
      const oui = await demander({ titre: "Supprimer ton compte ?", texte: "Ton compte est supprimé du serveur de Karly. Tes locations, tes messages, tes voitures et tes photos sont effacés de cet appareil. Cette action est définitive.", oui: "Supprimer mon compte", non: "Tout garder", danger: true });
      if (!oui || moi !== jeton) return;
      occupe = true; occuper($("#supprimer"), true);
      const r = await K.supprimerCompte();
      if (r.erreur) {
        if (moi !== jeton) return;
        occupe = false; occuper($("#supprimer"), false);
        $("#err-compte").innerHTML = erreur(phraseServeur(r.erreur));
        return;
      }
      await S.toutEffacer();
      location.href = "./";
    });
  }

  /* ================= MESSAGES ================= */
  /* Une conversation porte sur une voiture (« v-fiat-500 », avant de réserver) ou sur une location (« l-… »).
     Elle n'est enregistrée qu'au premier message envoyé. */
  const HORS_KARLY = /(esp[eè]ces|cash|liquide|virement|iban|paypal|revolut|twint|hors de karly|en dehors de karly|de la main [aà] la main)/i;

  function conversation(cle) { return etat.conversations.find((c) => c.cle === cle); }
  function dernier(c) { return c.messages[c.messages.length - 1]; }
  function quandCourt(iso) {
    const d = new Date(iso);
    return d.toDateString() === new Date().toDateString() ? heure(d) : fmtJour.format(d);
  }
  function fil(messages, vide) {
    if (!messages.length) return `<p class="muted">${esc(vide || "Aucun message pour l'instant. Écris ta question au propriétaire.")}</p>`;
    return `<ol class="fil">${messages.map((m) => `<li${m.de === "moi" ? "" : ` class="eux"`}><p>${esc(m.texte)}</p><small>${m.exemple ? "Réponse d'exemple · " : ""}${esc(quand(m.date))}</small></li>`).join("")}</ol>`;
  }
  /* Non lue : le dernier message vient de l'autre personne et la conversation n'a pas été ouverte depuis. */
  function nonLue(c) {
    const m = dernier(c);
    return m.de !== "moi" && !(c.luLe && new Date(c.luLe) >= new Date(m.date));
  }
  const FILTRES_MESSAGES = [["tous", "Tous"], ["nonlus", "Non lus"], ["archives", "Archivés"]];


  /* ---------- conversations entre membres (serveur) ---------- */
  /* Une conversation du serveur, sous la forme d'une conversation de l'appareil (pour la liste). */
  function convDepuisServeur(c) {
    const moiLoc = !!(etat.compte && c.locataire === etat.compte.id);
    const l = (etat.partagees || []).find((x) => x.id === c.voiture);
    return { cle: "c-" + c.id, serveur: c, role: moiLoc ? "locataire" : "proprietaire", autre: c.prenomAutre || "",
      voiture: { id: c.voiture || "", modele: c.voiture_modele, partagee: !!c.voiture, proprietaireId: c.proprietaire, version: l ? l.maj_le : "",
        forme: l && l.type === "utilitaire" ? "fourgon" : "voiture" },
      archivee: moiLoc ? c.archivee_locataire : c.archivee_proprietaire, luLe: moiLoc ? c.lu_locataire : c.lu_proprietaire,
      messages: c.dernier_texte ? [{ de: c.dernier_auteur === (etat.compte && etat.compte.id) ? "moi" : "eux", texte: c.dernier_texte, date: c.dernier_le }] : [] };
  }
  /* Tant que l'écran est affiché, les conversations sont relues toutes les quelques secondes. */
  function ecouter(ici, delai, action) {
    const minuterie = setInterval(() => { if (ici !== jeton) { clearInterval(minuterie); return; } action(); }, delai);
  }
  async function relireConversations() {
    const r = await K.conversations();
    if (r.erreur || !etat.compte) return false;
    if (JSON.stringify(r.conversations) === JSON.stringify(etat.conversationsServeur)) return false;
    etat.conversationsServeur = r.conversations; sauver();
    return true;
  }

  /* Personne ne répond encore derrière la maquette. Pour qu'on voie une conversation vivre (message reçu,
     non lu), une réponse d'exemple arrive peu après un envoi. Elle est toujours signalée comme exemple.
     L'heure prévue est gardée avec la conversation : la réponse arrive aussi si l'app a été fermée entre-temps. */
  const DELAI_EXEMPLE = 8000;
  const REPONSES_EXEMPLE = [
    "Bonjour, merci pour ton message. Je regarde ça et je te réponds dans la journée.",
    "Bien reçu. Je vérifie et je te confirme ce soir.",
    "Merci pour ta question. Je reviens vers toi dès que j'ai l'information.",
  ];
  let surExemple = null;   // ce que l'écran affiché fait quand une réponse arrive
  let minuterieExemple = 0;

  function livrerExemples() {
    const maintenant = Date.now();
    let livre = false;
    etat.conversations.forEach((c) => {
      if (!c.exempleLe) return;
      const prevu = new Date(c.exempleLe).getTime();
      if (prevu > maintenant) return;
      const rang = c.messages.filter((m) => m.exemple).length;
      c.messages.push({ de: "proprio", exemple: true, texte: REPONSES_EXEMPLE[rang % REPONSES_EXEMPLE.length],
        date: isNaN(prevu) ? new Date().toISOString() : c.exempleLe });
      delete c.exempleLe;
      livre = true;
    });
    if (livre) S.ecrire();
    return livre;
  }
  function programmerExemples() {
    clearTimeout(minuterieExemple);
    const prevus = etat.conversations.filter((c) => c.exempleLe).map((c) => new Date(c.exempleLe).getTime() || 0);
    if (!prevus.length) return;
    minuterieExemple = setTimeout(() => {
      if (livrerExemples() && surExemple) surExemple();
      programmerExemples();
    }, Math.max(0, Math.min(...prevus) - Date.now()) + 50);
  }

  function vueMessages() {
    if (!etat.compte) {
      vueCompteRequis("Messages", "Crée ton compte pour voir tes messages", "Tu y retrouves tes échanges avec les propriétaires.", ["messages"]);
      return;
    }
    const ici = jeton;
    const active = (c) => { const r = c.reservationId && reservation(c.reservationId); return r && ACTIVES.includes(r.statut) ? 1 : 0; };
    /* « Tous » ne montre pas les conversations archivées : elles ont leur propre filtre.
       Les conversations avec les voitures d'exemple vivent sur l'appareil, celles entre membres sur le serveur. */
    const ranger = () => {
      const toutes = etat.conversations.filter((c) => c.messages.length).concat((etat.conversationsServeur || []).map(convDepuisServeur).filter((c) => c.messages.length))
        .sort((a, b) => active(b) - active(a) || new Date(dernier(b).date) - new Date(dernier(a).date));
      return {
        tous: toutes.filter((c) => !c.archivee),
        nonlus: toutes.filter((c) => !c.archivee && nonLue(c)),
        archives: toutes.filter((c) => c.archivee),
      };
    };
    let par = ranger();
    const libelle = (id, nom) => nom + (id === "nonlus" && par.nonlus.length ? `<span class="compte"><span class="sr">, </span>${par.nonlus.length}</span>` : "");
    if (!par[etat.filtreMessages]) etat.filtreMessages = "tous";

    const ligne = (c) => {
      const r = c.reservationId && reservation(c.reservationId);
      const m = dernier(c);
      const neuf = nonLue(c);
      const sous = c.serveur ? (c.role === "proprietaire" ? "Locataire : " : "Propriétaire : ") + esc(c.autre || "un membre")
        : r ? esc(quand(r.debut)) + " → " + esc(quand(r.fin)) : "Question avant de réserver";
      return `<li><a class="k-car${neuf ? " nonlu" : ""}" href="#/messages/${esc(c.cle)}">${visuel(c.voiture, "pic")}
        <span class="mid"><b class="nom">${esc(c.voiture.modele)}</b><span class="ou">${sous}</span>
          <span class="extrait">${neuf ? `<span class="sr">Non lu : </span>` : ""}${m.de === "moi" ? "Toi : " : ""}${esc(m.texte)}</span></span>
        <span class="price"><small>${esc(quandCourt(m.date))}</small>${neuf ? `<i class="point" aria-hidden="true"></i>` : ""}</span></a></li>`;
    };
    const rien = (filtre) => {
      if (filtre === "archives") return `<div class="k-vide"><h2 class="t-3">Aucune conversation archivée</h2>
        <p class="muted">Pour ranger une conversation terminée, ouvre-la, puis choisis «&nbsp;Archiver la conversation&nbsp;».</p></div>`;
      if (filtre === "nonlus") return `<div class="k-vide"><span data-m="talk"></span><h2 class="t-3">Aucun message non lu</h2>
        <p class="muted">Tu es à jour. Les réponses des propriétaires s'afficheront ici.</p>
        ${par.tous.length ? `<button type="button" class="k-btn quiet" data-aller="tous">Voir tous les messages</button>` : ""}</div>`;
      if (par.archives.length) return `<div class="k-vide"><span data-m="talk"></span><h2 class="t-3">Aucune conversation en cours</h2>
        <p class="muted">Tes conversations sont rangées dans les archivés.</p>
        <button type="button" class="k-btn quiet" data-aller="archives">Voir les archivés</button></div>`;
      return `<div class="k-vide"><span data-m="talk"></span><h2 class="t-3">Aucun message pour l'instant</h2>
        <p class="muted">Tu peux écrire à un propriétaire depuis la fiche de sa voiture, ou depuis une de tes locations.</p>
        <a class="k-btn" href="#/">Trouver une voiture</a></div>`;
    };

    afficher(`<section class="page etroit"><h1 class="t-1" id="titre" tabindex="-1">Messages</h1>
      <div class="filtres" role="group" aria-label="Filtrer les conversations">
        ${FILTRES_MESSAGES.map(([id, nom]) => `<button type="button" class="k-chip" data-filtre="${id}" aria-pressed="${etat.filtreMessages === id}">${libelle(id, nom)}</button>`).join("")}
      </div>
      <div id="conversations"></div></section>`);

    const zone = $("#conversations");
    const montrer = () => {
      const filtre = etat.filtreMessages;
      zone.innerHTML = par[filtre].length ? `<ul class="liste">${par[filtre].map(ligne).join("")}</ul>` : rien(filtre);
      M.remplir(zone);
      poserPhotos(zone);
    };
    const choisir = (filtre) => {
      etat.filtreMessages = filtre; sauver();
      $$("[data-filtre]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.filtre === filtre));
      montrer();
    };
    $$("[data-filtre]").forEach((b) => b.addEventListener("click", () => choisir(b.dataset.filtre)));
    /* Les boutons des écrans vides changent de filtre ; le focus suit vers le filtre choisi. */
    zone.addEventListener("click", (e) => {
      const b = e.target.closest("[data-aller]");
      if (!b) return;
      const filtre = b.dataset.aller;
      choisir(filtre);
      $(`[data-filtre="${filtre}"]`).focus();
    });
    montrer();
    /* Une réponse arrive pendant que la liste est affichée : la liste et le compteur se mettent à jour sur place. */
    surExemple = () => {
      par = ranger();
      FILTRES_MESSAGES.forEach(([id, nom]) => { $(`[data-filtre="${id}"]`).innerHTML = libelle(id, nom); });
      montrer();
    };
    /* Les messages des autres membres arrivent du serveur. */
    const relire = () => relireConversations().then((change) => { if (change && ici === jeton && surExemple) surExemple(); });
    relire();
    ecouter(ici, 8000, relire);
  }

  async function vueConversation(moi, cle) {
    if (!etat.compte) {
      vueCompteRequis("Messages", "Crée ton compte pour écrire au propriétaire", "Ta conversation se retrouve ensuite dans l'onglet Messages.", ["messages", cle]);
      return;
    }
    if (cle.indexOf("c-") === 0) { await vueConversationServeur(moi, cle.slice(2), null); return; }
    const c = conversation(cle);
    const r = cle.indexOf("l-") === 0 ? reservation(cle.slice(2)) : null;
    /* La location d'une voiture d'un membre : sa conversation est sur le serveur. */
    if (r && r.partagee) {
      ecranChargement("Ouverture de la conversation…");
      const rep = await K.ouvrirConversation(r.id);
      if (moi !== jeton) return;
      if (rep.erreur) { ecranErreur("La conversation ne s'ouvre pas", phraseServeur(rep.erreur)); return; }
      await relireConversations();
      if (moi === jeton) location.replace("#/messages/c-" + rep.conversation);
      return;
    }
    let voiture = r ? r.voiture : c ? c.voiture : null;
    if (!voiture && cle.indexOf("v-") === 0) {
      if (!donnees) ecranChargement("Ouverture de la conversation…");
      let d;
      try { d = await charger(); }
      catch (e) { if (moi === jeton) ecranErreur("La conversation ne s'affiche pas", TEXTE_ERREUR()); return; }
      if (moi !== jeton) return;
      const v = await voitureParId(d, cle.slice(2));
      if (moi !== jeton) return;
      if (v && v.partagee && !v.aMoi) {
        /* Une voiture d'un membre : la conversation existe peut-être déjà sur le serveur. */
        const deja = (etat.conversationsServeur || []).find((x) => x.voiture === v.id && etat.compte && x.locataire === etat.compte.id);
        if (deja) { location.replace("#/messages/c-" + deja.id); return; }
        await vueConversationServeur(moi, null, v);
        return;
      }
      if (v && !v.aMoi && !v.partagee) {
        voiture = Object.assign({}, v, { villeNom: villeDe(d, v) });
      }
    }
    if (!voiture) { vueIntrouvable("Cette conversation n'existe pas sur cet appareil."); return; }
    /* Ouvrir une conversation la marque comme lue. */
    if (c && c.messages.length && nonLue(c)) { c.luLe = new Date().toISOString(); S.ecrire(); }

    const lien = r
      ? `<a class="bandeau" href="#/location/${esc(r.id)}">${badgeStatut(r.statut)}<span>${esc(quand(r.debut))} → ${esc(quand(r.fin))}</span>${ic("next")}</a>`
      : `<a class="bandeau" href="#/voiture/${esc(voiture.id)}"><span class="k-badge plain">Avant de réserver</span><span>Voir la voiture</span>${ic("next")}</a>`;

    afficher(`<section class="page etroit">
      ${retour("#/messages", "Tous les messages")}
      <div class="tete-loc">${visuel(voiture, "pic")}<div><h1 class="t-1" id="titre" tabindex="-1">${esc(voiture.modele)}</h1>
        <p class="muted small">Propriétaire${typeProprietaire(voiture) ? " " + typeProprietaire(voiture).toLowerCase() : ""} · ${esc(ouEst(voiture))}</p></div></div>
      ${lien}
      <div id="fil" aria-live="polite">${fil(c ? c.messages : [])}</div>
      <form id="f-msg" novalidate>
        <label class="k-field" id="c-msg"><span>Ton message</span><textarea id="msg" maxlength="1000" aria-describedby="e-msg">${esc(etat.brouillonsMessages[cle] || "")}</textarea><span id="e-msg"></span></label>
        <div id="avert"></div>
        <button class="k-btn block">Envoyer le message</button>
      </form>
      <div id="rangement"></div>
      <p class="k-notice">${ic("info")}<span>Cette voiture est un exemple : personne ne reçoit tes messages. Pour montrer une conversation, la maquette écrit elle-même une réponse d'exemple quelques secondes après ton message. Avec les voitures mises en ligne par les membres, tes messages arrivent vraiment au propriétaire.</span></p>
    </section>`, true);

    const champ = $("#msg");
    const avertir = () => {
      $("#avert").innerHTML = HORS_KARLY.test(champ.value)
        ? `<p class="k-notice warn" role="status">${ic("alert")}<span>Un paiement en dehors de Karly n'est pas protégé : ni assurance, ni remboursement. Sur Karly, rien n'est débité avant la confirmation.</span></p>` : "";
    };
    const montrer = (pb) => { $("#e-msg").innerHTML = pb ? erreur(pb) : ""; $("#c-msg").classList.toggle("err", !!pb); champ.setAttribute("aria-invalid", !!pb); };
    champ.addEventListener("input", () => { etat.brouillonsMessages[cle] = champ.value; sauver(); avertir(); montrer(""); });
    avertir();
    /* Une réponse qui arrive pendant qu'on regarde la conversation s'ajoute au fil et compte comme lue.
       Le champ de saisie n'est pas touché. */
    surExemple = () => {
      const conv = conversation(cle);
      if (!conv) return;
      if (nonLue(conv)) { conv.luLe = new Date().toISOString(); S.ecrire(); }
      $("#fil").innerHTML = fil(conv.messages);
    };

    /* Archiver range la conversation hors de la liste principale, sans rien effacer.
       Le bouton n'existe qu'une fois le premier message envoyé. */
    const rangement = (pb) => {
      const conv = conversation(cle);
      $("#rangement").innerHTML = conv && conv.messages.length
        ? `<button type="button" class="k-btn quiet" id="archiver">${ic("archive")}${conv.archivee ? "Désarchiver la conversation" : "Archiver la conversation"}</button>${pb ? erreur(pb) : ""}` : "";
    };
    rangement();
    $("#rangement").addEventListener("click", (e) => {
      if (!e.target.closest("#archiver")) return;
      const conv = conversation(cle);
      if (!conv) return;
      conv.archivee = !conv.archivee;
      if (!S.ecrire()) {
        conv.archivee = !conv.archivee;
        rangement("Le changement n'a pas pu être enregistré sur cet appareil. Libère de l'espace, puis réessaie.");
        $("#archiver").focus();
        return;
      }
      if (conv.archivee) { toast("Conversation archivée"); location.hash = "#/messages"; return; }
      toast("Conversation désarchivée");
      rangement();
      $("#archiver").focus();
    });

    $("#f-msg").addEventListener("submit", (e) => {
      e.preventDefault();
      const texte = champ.value.trim();
      if (!texte) { montrer("Écris ton message avant de l'envoyer."); champ.focus(); return; }
      let conv = conversation(cle);
      const nouvelle = !conv;
      if (nouvelle) { conv = { cle, voiture, reservationId: r ? r.id : null, messages: [] }; etat.conversations.push(conv); }
      conv.messages.push({ de: "moi", texte, date: new Date().toISOString() });
      const dejaPrevu = conv.exempleLe;
      if (!dejaPrevu) conv.exempleLe = new Date(Date.now() + DELAI_EXEMPLE).toISOString();
      delete etat.brouillonsMessages[cle];
      if (!S.ecrire()) {
        conv.messages.pop();
        if (!dejaPrevu) delete conv.exempleLe;
        if (nouvelle) etat.conversations.pop();
        etat.brouillonsMessages[cle] = champ.value;
        montrer("Le message n'a pas pu être enregistré sur cet appareil. Libère de l'espace, puis réessaie.");
        return;
      }
      montrer("");
      champ.value = "";
      avertir();
      $("#fil").innerHTML = fil(conv.messages);
      rangement();
      programmerExemples();
      champ.focus();
    });
  }

  /* Une conversation entre deux membres, sur le serveur. id : la conversation ; nouvelle : la voiture à qui écrire
     pour la première fois (la conversation n'existe qu'au premier message). */
  async function vueConversationServeur(moi, id, nouvelle) {
    let c = id ? (etat.conversationsServeur || []).find((x) => x.id === id) : null;
    if (id && !c) {
      ecranChargement("Ouverture de la conversation…");
      await relireConversations();
      if (moi !== jeton) return;
      c = (etat.conversationsServeur || []).find((x) => x.id === id);
      if (!c && navigator.onLine === false) { ecranErreur("La conversation ne s'affiche pas", "Tu es hors ligne. Réessaie quand le réseau sera là."); return; }
      if (!c) { vueIntrouvable("Cette conversation n'existe pas, ou tu n'y participes pas."); return; }
    }
    const cle = id ? "c-" + id : "v-" + nouvelle.id;
    const conv = c ? convDepuisServeur(c) : null;
    const voiture = conv ? conv.voiture : nouvelle;
    const autre = (conv ? conv.autre : nouvelle.prenom) || "";
    const role = conv ? conv.role : "locataire";
    const ici = jeton;
    const liste = () => ((id && etat.messagesServeur[id]) || []).map((m) => ({ de: m.auteur === etat.compte.id ? "moi" : "eux", texte: m.texte, date: m.cree_le }));
    const vide = role === "proprietaire" ? "Aucun message pour l'instant. Écris au locataire." : "Aucun message pour l'instant. Écris ta question au propriétaire.";
    /* Pour le locataire, la location en cours ou à venir de cette voiture. */
    const loc = role === "locataire" && voiture.id ? etat.reservations.filter((r) => r.voiture && r.voiture.id === voiture.id && ACTIVES.includes(r.statut))
      .sort((a, b) => new Date(a.debut) - new Date(b.debut))[0] : null;
    const lien = loc
      ? `<a class="bandeau" href="#/location/${esc(loc.id)}">${badgeStatut(loc.statut)}<span>${esc(quand(loc.debut))} → ${esc(quand(loc.fin))}</span>${ic("next")}</a>`
      : role === "proprietaire" ? `<a class="bandeau" href="#/ajouter/voitures"><span class="k-badge plain">Ta voiture</span><span>Voir mes voitures</span>${ic("next")}</a>`
      : voiture.id ? `<a class="bandeau" href="#/voiture/${esc(voiture.id)}"><span class="k-badge plain">Avant de réserver</span><span>Voir la voiture</span>${ic("next")}</a>` : "";

    afficher(`<section class="page etroit">
      ${retour("#/messages", "Tous les messages")}
      <div class="tete-loc">${visuel(voiture, "pic")}<div><h1 class="t-1" id="titre" tabindex="-1">${esc(voiture.modele)}</h1>
        <p class="muted small">${role === "proprietaire" ? "Locataire" : "Propriétaire"} : ${esc(autre || "un membre de Karly")}</p></div></div>
      ${lien}
      <div id="etat-fil"></div>
      <div id="fil" aria-live="polite">${id && !etat.messagesServeur[id] ? `<p class="muted centre" role="status">Chargement des messages…</p>` : fil(liste(), vide)}</div>
      <form id="f-msg" novalidate>
        <label class="k-field" id="c-msg"><span>Ton message</span><textarea id="msg" maxlength="1000" aria-describedby="e-msg">${esc(etat.brouillonsMessages[cle] || "")}</textarea><span id="e-msg"></span></label>
        <div id="avert"></div>
        <button class="k-btn block" id="envoyer">Envoyer le message</button>
      </form>
      <div id="rangement"></div>
    </section>`, true);

    const champ = $("#msg");
    const avertir = () => {
      $("#avert").innerHTML = HORS_KARLY.test(champ.value)
        ? `<p class="k-notice warn" role="status">${ic("alert")}<span>Un paiement en dehors de Karly n'est pas protégé : ni assurance, ni remboursement. Sur Karly, rien n'est débité avant la confirmation.</span></p>` : "";
    };
    const montrer = (pb) => { $("#e-msg").innerHTML = pb ? erreur(pb) : ""; $("#c-msg").classList.toggle("err", !!pb); champ.setAttribute("aria-invalid", !!pb); };
    champ.addEventListener("input", () => { etat.brouillonsMessages[cle] = champ.value; sauver(); avertir(); montrer(""); });
    avertir();

    /* Les messages : ceux gardés sur l'appareil s'affichent tout de suite, puis ceux du serveur. */
    async function relire() {
      if (!id) return;
      const r = await K.messagesDe(id);
      if (ici !== jeton) return;
      if (r.erreur) {
        const garde = !!etat.messagesServeur[id], horsLigne = r.erreur === "reseau" && navigator.onLine === false;
        $("#etat-fil").innerHTML = `<p class="k-notice warn" role="status">${ic("alert")}<span>${esc(
          horsLigne ? (garde ? "Tu es hors ligne : voici les derniers messages gardés sur cet appareil." : "Tu es hors ligne : les messages s'afficheront quand le réseau sera là.")
          : garde ? "Les nouveaux messages ne se chargent pas. Ils s'afficheront dès que le serveur répondra."
          : "Les messages ne se chargent pas. Ils s'afficheront dès que le serveur répondra.")}</span></p>`;
        if (!etat.messagesServeur[id]) $("#fil").innerHTML = "";
        return;
      }
      $("#etat-fil").innerHTML = "";
      const avant = etat.messagesServeur[id] ? JSON.stringify(etat.messagesServeur[id]) : null;
      etat.messagesServeur[id] = r.messages.slice(-200);
      const change = JSON.stringify(etat.messagesServeur[id]) !== avant;
      if (change) { sauver(); $("#fil").innerHTML = fil(liste(), vide); }
      /* La conversation ouverte compte comme lue. */
      const row = (etat.conversationsServeur || []).find((x) => x.id === id);
      const lu = row && (role === "locataire" ? row.lu_locataire : row.lu_proprietaire);
      if (row && row.dernier_auteur !== etat.compte.id && !(lu && new Date(lu) >= new Date(row.dernier_le))) {
        const maintenant = new Date().toISOString();
        if (role === "locataire") row.lu_locataire = maintenant; else row.lu_proprietaire = maintenant;
        sauver();
        K.marquerLue(id);
      }
    }
    if (id) { relire(); ecouter(ici, 4000, () => relireConversations().then(relire)); }

    /* Archiver range la conversation hors de la liste principale, sans rien effacer. */
    const rangement = (pb) => {
      const row = id && (etat.conversationsServeur || []).find((x) => x.id === id);
      const archivee = row && (role === "locataire" ? row.archivee_locataire : row.archivee_proprietaire);
      $("#rangement").innerHTML = row ? `<button type="button" class="k-btn quiet" id="archiver">${ic("archive")}${archivee ? "Désarchiver la conversation" : "Archiver la conversation"}</button>${pb ? erreur(pb) : ""}` : "";
    };
    rangement();
    $("#rangement").addEventListener("click", async (e) => {
      const b = e.target.closest("#archiver");
      if (!b) return;
      const row = (etat.conversationsServeur || []).find((x) => x.id === id);
      if (!row) return;
      const champArchive = role === "locataire" ? "archivee_locataire" : "archivee_proprietaire";
      const nouveau = !row[champArchive];
      occuper(b, true);
      const rep = await K.archiverConversation(id, nouveau);
      if (ici !== jeton) return;
      if (rep.erreur) { rangement(phraseServeur(rep.erreur)); $("#archiver").focus(); return; }
      row[champArchive] = nouveau; sauver();
      if (nouveau) { toast("Conversation archivée"); location.hash = "#/messages"; return; }
      toast("Conversation désarchivée");
      rangement();
      $("#archiver").focus();
    });

    $("#f-msg").addEventListener("submit", async (e) => {
      e.preventDefault();
      const bouton = $("#envoyer");
      if (bouton.getAttribute("aria-busy") === "true") return;
      const texte = champ.value.trim();
      if (!texte) { montrer("Écris ton message avant de l'envoyer."); champ.focus(); return; }
      occuper(bouton, true);
      const rep = await K.envoyerMessage(texte, id, id ? null : voiture.id);
      if (ici !== jeton) return;
      occuper(bouton, false);
      if (rep.erreur) {
        /* Le texte reste dans le champ : rien n'est perdu. */
        montrer(rep.erreur === "voiture-introuvable" ? "Cette voiture n'est plus en ligne : son propriétaire ne peut plus être contacté d'ici."
          : rep.erreur === "trop" ? "Tu as envoyé beaucoup de messages en peu de temps. Attends une minute, puis réessaie."
          : phraseServeur(rep.erreur));
        return;
      }
      delete etat.brouillonsMessages[cle];
      const m = rep.message;
      if (!id) {
        etat.messagesServeur[m.conversation] = [{ id: m.id, auteur: m.auteur, texte: m.texte, cree_le: m.cree_le }];
        sauver();
        await relireConversations();
        if (ici === jeton) location.replace("#/messages/c-" + m.conversation);
        return;
      }
      etat.messagesServeur[id] = (etat.messagesServeur[id] || []).concat({ id: m.id, auteur: m.auteur, texte: m.texte, cree_le: m.cree_le });
      const row = (etat.conversationsServeur || []).find((x) => x.id === id);
      if (row) Object.assign(row, { dernier_texte: m.texte.slice(0, 140), dernier_auteur: m.auteur, dernier_le: m.cree_le });
      sauver();
      montrer("");
      champ.value = "";
      avertir();
      $("#fil").innerHTML = fil(liste(), vide);
      rangement();
      champ.focus();
    });
  }

  /* ================= AJOUTER : louer sa voiture ================= */
  const ETAPES_ANNONCE = [["permis", "Permis"], ["voiture", "Voiture"], ["details", "Détails"], ["photos", "Photos"], ["lieu", "Lieu"], ["prix", "Prix"], ["apercu", "Aperçu"]];
  /* La photo principale (numéro 0), puis sept autres au plus : le numéro tient sur un chiffre, ce qui garde les photos dans l'ordre. */
  const PHOTOS_MAX = 8;
  const APPARTIENT = [["particulier", "À un particulier", "Elle est à ton nom, ou au nom d'un proche."], ["entreprise", "À une entreprise", "Elle est au nom d'une société."], ["autre", "Autre", "Leasing, association ou autre cas."]];
  const ENERGIES = ["Essence", "Diesel", "Hybride", "Hybride rechargeable", "Électrique"];
  /* Identifiant, nom dans le formulaire, nom sur la fiche. */
  const PNEUS = [["ete", "Été", "Pneus été"], ["toutes-saisons", "Toutes saisons", "Pneus toutes saisons"], ["hiver", "Hiver", "Pneus hiver"], ["hiver-cloutes", "Hiver cloutés", "Pneus hiver cloutés"]];
  const EQUIPEMENTS = [
    ["Sécurité et assistance", [["regulateur", "Régulateur de vitesse"], ["4x4", "Quatre roues motrices"], ["capteurs", "Capteurs de stationnement"], ["camera", "Caméra de recul"], ["attelage", "Crochet d'attelage"], ["chaines", "Chaînes à neige"]]],
    ["Confort", [["clim", "Climatisation"], ["sieges", "Sièges chauffants"], ["isofix", "Compatible siège enfant (Isofix)"]]],
    ["Multimédia", [["carplay", "Apple CarPlay"], ["android", "Android Auto"], ["bluetooth", "Bluetooth"], ["usb", "Prise USB"], ["aux", "Prise AUX"], ["gps", "Navigation GPS"]]],
  ];
  const STATUTS_ANNONCE = { brouillon: ["warn", "À compléter"], a_publier: ["warn", "À publier"], en_ligne: ["ok", "En ligne"], en_pause: ["plain", "En pause"] };
  const CANTONS = ["AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE", "NW", "OW", "SG", "SH", "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH"];
  /* Les champs de l'étape « Ta voiture » que la lecture du permis peut remplir. */
  const LUS_SUR_PERMIS = ["plaque", "marque", "modele", "annee", "places", "energie", "type"];
  /* Exemples, comme les barèmes de prix.js : les montants réels ne sont pas encore décidés. */
  const PRIX_JOUR_MIN = 2000, PRIX_JOUR_MAX = 50000;
  const CAUTIONS = { citadine: 30000, compacte: 30000, familiale: 40000, utilitaire: 50000 };
  const UN_JOUR = [new Date(0).toISOString(), new Date(24 * HEURE).toISOString()];
  /* Les kilomètres que le propriétaire inclut par jour de location. */
  const KM_JOUR = [["50", "50 km par jour"], ["100", "100 km par jour"], ["150", "150 km par jour"], ["200", "200 km par jour"], ["300", "300 km par jour"], ["illimite", "Kilomètres illimités"]];
  const AGES_MIN = [18, 19, 20, 21, 22, 23, 24, 25];
  const RAYON_PRIX = 25;   // en kilomètres : les voitures « proches » pour le prix suggéré

  /* Les annonces commencées avant un changement du parcours reçoivent les champs qui leur manquent. */
  etat.voitures.forEach((a) => {
    /* Avant le choix des kilomètres : 100 km par jour valaient pour toutes les voitures. */
    if (a.kmJour === undefined) a.kmJour = a.mode ? "100" : "";
    /* Avant la liste des marques, la marque et le modèle s'écrivaient dans un seul champ. */
    if (a.marque === undefined) {
      const t = String(a.modele || "").trim(), i = t.indexOf(" ");
      a.marque = i < 0 ? t : t.slice(0, i);
      a.modele = i < 0 ? "" : t.slice(i + 1).trim();
      a.libre = !!t;
    }
    /* Une annonce déjà publiée était présentée comme celle d'un particulier. */
    if (a.appartient === undefined) { a.appartient = a.statut === "brouillon" ? "" : "particulier"; a.precision = ""; }
    if (a.pneus === undefined) a.pneus = "";
    if (!Array.isArray(a.equipements)) a.equipements = [];
    if (a.description === undefined) a.description = "";
    if (a.adresse === undefined) a.adresse = "";
    if (a.lieu === undefined) a.lieu = null;
    if (!a.photos || typeof a.photos !== "object") a.photos = {};
  });

  function annonce(id) { return etat.voitures.find((a) => a.id === id); }
  function clePermis(id) { return "permis|" + id + "|recto"; }
  /* La lecture du permis en cours (une à la fois) : elle continue si l'on quitte l'écran, et l'écran la retrouve en revenant. */
  let lecturePermis = null;
  /* « Fiat 500 » : la marque puis le modèle. */
  function nomAnnonce(a) { return [a.marque, a.modele].map((x) => String(x || "").trim()).filter(Boolean).join(" "); }
  function entier(v, min, max) {
    const t = String(v == null ? "" : v).replace(/[\s']/g, "");
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    return n >= min && n <= max ? n : NaN;
  }
  /* « 72 », « 72.50 » ou « 72,50 » en centimes. */
  function centimes(v) {
    const t = String(v == null ? "" : v).trim().replace(",", ".");
    return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
  }

  /* Le nom du compte tel qu'il a été comparé au permis : s'il change, le permis doit être relu. */
  function nomCompte() { return etat.compte ? ((etat.compte.prenom || "") + " " + (etat.compte.nom || "")).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim() : ""; }
  /* « vd 123 456 » devient « VD 123456 ». Une chaîne vide si ce n'est pas une plaque suisse. */
  function plaqueNette(v) {
    const m = String(v || "").toUpperCase().replace(/[\s.·'-]/g, "").match(/^([A-Z]{2})(\d{1,6})$/);
    return m && CANTONS.includes(m[1]) ? m[1] + " " + m[2] : "";
  }

  /* Ce qui manque à une étape : un message par champ. Un objet vide veut dire que l'étape est complète. */
  function erreursAnnonce(a, etape) {
    const e = {};
    const ecrit = (v) => String(v == null ? "" : v).trim();
    if (etape === "permis") {
      const p = a.permis;
      /* Phase de test : la photo du permis est facultative, et un permis à un autre nom ne bloque pas. */
      if (TEST) return e;
      if (!p || !p.date) e.permis = "Ajoute la photo du recto de ton permis de circulation.";
      else if (!p.lu) e.permis = "Ton permis n'a pas encore été lu. Lance la lecture pour continuer.";
      else if (!p.titulaire) e.permis = "Ce permis n'est pas à ton nom. Seul le détenteur inscrit sur le permis peut mettre la voiture en location.";
      else if (etat.compte && p.nom !== nomCompte()) e.permis = "Le nom de ton compte a changé depuis la lecture du permis. Reprends la photo pour le vérifier.";
    } else if (etape === "voiture") {
      const max = new Date().getFullYear();
      if (!plaqueNette(a.plaque) && !(TEST && !ecrit(a.plaque))) e.plaque = "Écris la plaque comme sur le permis, par exemple « VD 123456 ».";
      if (!APPARTIENT.some(([id]) => id === a.appartient)) e.appartient = "Choisis à qui appartient la voiture.";
      if (a.appartient === "autre" && ecrit(a.precision).length < 2) e.precision = "Écris à qui appartient la voiture, par exemple « Leasing ».";
      if (ecrit(a.marque).length < 2) e.marque = a.libre ? "Écris la marque, par exemple « Fiat »." : "Choisis la marque dans la liste.";
      if (!ecrit(a.modele)) e.modele = a.libre ? "Écris le modèle, par exemple « 500 »." : "Choisis le modèle dans la liste.";
      if (Number.isNaN(entier(a.annee, 1990, max))) e.annee = "Écris l'année de la première immatriculation, entre 1990 et " + max + ".";
      if (Number.isNaN(entier(a.km, 0, 999999))) e.km = "Écris le kilométrage affiché au compteur, en chiffres.";
      if (!TYPES.some(([id]) => id === a.type)) e.type = "Choisis le type de voiture.";
      if (!["manuelle", "automatique"].includes(a.boite)) e.boite = "Choisis la boîte de vitesses.";
      if (!ENERGIES.includes(a.energie)) e.energie = "Choisis l'énergie.";
      if (Number.isNaN(entier(a.places, 2, 9))) e.places = "Choisis le nombre de places.";
    } else if (etape === "details") {
      if (!PNEUS.some(([id]) => id === a.pneus)) e.pneus = "Choisis les pneus montés sur la voiture.";
    } else if (etape === "photos") {
      if (!a.photos || !a.photos[0]) e.photos = "Ajoute la photo principale.";
    } else if (etape === "lieu") {
      if (!coordonnees(a.lieu) || !a.lieu.nom) e.localite = "Choisis la localité où la voiture est garée.";
      if (ecrit(a.adresse).length < 3) e.adresse = "Écris la rue et le numéro, par exemple « Rue du Lac 12 ».";
      if (!["main", "boite"].includes(a.cles)) e.cles = "Choisis comment tu remets les clés.";
    } else if (etape === "prix") {
      const c = centimes(a.prix);
      if (Number.isNaN(c) || c < PRIX_JOUR_MIN || c > PRIX_JOUR_MAX) e.prix = "Écris un prix par jour entre " + chf(PRIX_JOUR_MIN) + " et " + chf(PRIX_JOUR_MAX) + ".";
      if (!["immediate", "demande"].includes(a.mode)) e.mode = "Choisis comment tu acceptes les réservations.";
      if (a.mode === "demande" && Number.isNaN(entier(a.delai, 1, 48))) e.delai = "Choisis ton délai de réponse.";
      if (!KM_JOUR.some(([id]) => id === String(a.kmJour))) e.kmJour = "Choisis les kilomètres inclus par jour.";
      if (Number.isNaN(entier(a.ageMin, 18, 30))) e.ageMin = "Choisis l'âge minimum du conducteur.";
    }
    return e;
  }
  function etapeManquante(a) {
    const m = ETAPES_ANNONCE.find(([id]) => Object.keys(erreursAnnonce(a, id)).length);
    return m ? m[0] : null;
  }
  /* Les numéros des photos qui suivent la photo principale, dans l'ordre. */
  function autresPhotos(a) {
    return Object.keys(a.photos || {}).map(Number).filter((k) => k > 0 && k < PHOTOS_MAX).sort((x, y) => x - y);
  }

  /* L'annonce sous la forme d'une voiture du catalogue, pour la recherche et la fiche. Elle doit être complète. */
  function annonceVersVoiture(a) {
    return {
      id: a.id, aMoi: true, modele: nomAnnonce(a), annee: entier(a.annee, 0, 9999), type: a.type, forme: a.type === "utilitaire" ? "fourgon" : "voiture", couleur: "",
      ville: "", villeNom: a.lieu.nom, quartier: String(a.quartier || "").trim() || a.lieu.nom, lat: a.lieu.lat, lon: a.lieu.lon,
      prixJour: centimes(a.prix), caution: CAUTIONS[a.type] || CAUTIONS.citadine,
      places: entier(a.places, 0, 99), boite: a.boite, energie: a.energie, mode: a.mode, delaiReponseH: a.mode === "demande" ? entier(a.delai, 0, 99) : 0,
      proprietaire: a.appartient === "entreprise" ? "professionnel" : a.appartient === "autre" ? "autre" : "particulier",
      cles: a.cles, ageMin: entier(a.ageMin, 0, 99), animaux: !!a.animaux, etranger: !!a.etranger,
      kmParJour: a.kmJour === "illimite" ? "illimite" : entier(a.kmJour, 1, 9999), note: null, locations: 0,
      pneus: a.pneus, equipements: a.equipements.slice(), description: String(a.description || "").trim(), photos: autresPhotos(a),
    };
  }
  /* Les voitures d'exemple, puis celles que les membres ont mises en ligne. */
  function toutesVoitures(d) {
    return d.voitures.concat((etat.partagees || []).map(ligneVersVoiture));
  }
  function trouverVoiture(d, id) { return toutesVoitures(d).find((x) => x.id === id); }

  /* ---------- ce que la fiche dit de la voiture ---------- */
  function pneusVoiture(v) {
    const p = PNEUS.find(([id]) => id === v.pneus);
    return p ? `<span class="k-chip">${esc(p[2])}</span>` : "";
  }
  /* La description écrite par le propriétaire, puis chaque groupe d'équipements qui a quelque chose de coché. */
  function blocEquipements(v) {
    const coches = Array.isArray(v.equipements) ? v.equipements : [];
    const groupes = EQUIPEMENTS.map(([titre, liste]) => [titre, liste.filter(([id]) => coches.includes(id))]).filter(([, liste]) => liste.length);
    const texte = String(v.description || "").trim();
    return (texte ? `<h2 class="t-3">Le mot du propriétaire</h2><p class="description">${esc(texte)}</p>` : "")
      + (groupes.length ? `<h2 class="t-3">Équipements</h2>` + groupes.map(([titre, liste]) =>
        `<h3 class="t-4">${titre}</h3><ul class="rang puces">${liste.map(([, nom]) => `<li class="k-chip">${esc(nom)}</li>`).join("")}</ul>`).join("") : "");
  }
  /* Les photos d'une voiture mise en location depuis cet appareil, après la photo principale. */
  function galerieVoiture(v) {
    const n = Array.isArray(v.photos) ? v.photos : [];
    /* Les photos d'une voiture de membre viennent du serveur ; celles d'une annonce de cet appareil, de l'appareil. */
    const source = (k) => (v.partagee ? `src="${esc(photoPartagee(v, k))}" loading="lazy"` : `data-photo="voiture|${esc(v.id)}|${k}"`);
    return n.length ? `<ul class="galerie">${n.map((k, i) => `<li><img class="photo" ${source(k)} data-absente="retirer" alt="Photo ${i + 2} de la voiture" width="600" height="400"></li>`).join("")}</ul>` : "";
  }

  /* ---------- marques et modèles ---------- */
  let marques = null;
  let marquesEnCours = null;
  function chargerMarques() {
    if (marques) return Promise.resolve(marques);
    if (!marquesEnCours) {
      const ordre = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
      const ligne = (nom, autre) => ({ nom, cle: L.norme(nom), autre: L.norme(autre || "") });
      marquesEnCours = fetch("donnees/marques.json")
        .then((r) => { if (!r.ok) throw new Error("réponse " + r.status); return r.json(); })
        .then((j) => {
          marques = j.marques.map(([nom, modeles, autre]) => Object.assign(ligne(nom, autre), { modeles: modeles.map((m) => ligne(m)).sort((x, y) => ordre.compare(x.nom, y.nom)) }))
            .sort((x, y) => ordre.compare(x.nom, y.nom));
          return marques;
        })
        .catch((e) => { marquesEnCours = null; throw e; });
    }
    return marquesEnCours;
  }
  /* Les lignes d'une liste qui répondent à ce qui est écrit : celles qui commencent ainsi, puis celles dont un mot commence ainsi.
     Sans rien d'écrit, toute la liste. « model3 » trouve « Model 3 », « vw » trouve la marque par son autre nom. */
  function filtrer(liste, texte) {
    const q = L.norme(texte), serre = q.replace(/ /g, "");
    if (!q) return liste;
    const rang = (x) => (x.cle === q || x.autre === q ? 0
      : x.cle.startsWith(q) || x.cle.replace(/ /g, "").startsWith(serre) || (x.autre && x.autre.startsWith(q)) ? 1
      : (" " + x.cle).includes(" " + q) ? 2
      : q.length > 2 && x.cle.includes(q) ? 3 : -1);
    return liste.map((x, i) => ({ x, i, r: rang(x) })).filter((y) => y.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((y) => y.x);
  }

  /* ---------- un champ où l'on écrit, avec des propositions juste dessous ---------- */
  function champCombo(nom, libelle, valeur, o) {
    return `<div class="k-field" id="c-${nom}"><label class="k-legend" for="${nom}">${libelle}</label>
      <div class="combo"><input id="${nom}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="l-${nom}" aria-describedby="e-${nom}"
        autocomplete="off" autocapitalize="${o.capitales || "off"}" spellcheck="false" maxlength="${o.max}"${o.mode ? ` inputmode="${o.mode}"` : ""}${o.exemple ? ` placeholder="${esc(o.exemple)}"` : ""} value="${esc(valeur)}">
        <ul class="propositions" id="l-${nom}" role="listbox" aria-label="${esc(o.liste)}" hidden></ul></div>
      <span id="e-${nom}"></span>${o.aide ? `<small>${o.aide}</small>` : ""}</div>`;
  }
  /* o.chercher(texte) : les propositions, ou une promesse ; un échec veut dire que la liste n'a pas pu être chargée.
     o.texte(p) : ce qui s'écrit dans le champ. o.ligne(p) : ce qui s'affiche dans la liste.
     o.choisir(p, parGeste) : la proposition retenue, ou null quand le champ est vidé. parGeste : choisie d'un clic ou de la touche Entrée.
     o.toutAuFocus : la liste entière s'ouvre dès qu'on entre dans le champ. o.libre : ce qui est écrit vaut tel quel, la liste ne fait qu'aider.
     En quittant le champ, on prend la proposition désignée, sinon la première, comme pour le lieu de la recherche. */
  function brancherCombo(nom, o) {
    const moi = jeton;
    const champ = $("#" + nom), liste = $("#l-" + nom);
    let trouves = [];      // les propositions affichées
    let actif = -1;        // celle que les flèches du clavier désignent
    let tour = 0;          // ignore les réponses d'une saisie déjà dépassée
    let retenu = champ.value.trim();   // le dernier choix validé
    const vivant = () => moi === jeton && champ.isConnected;
    const phrase = (x) => (typeof x === "function" ? x() : x);
    const fermer = () => {
      trouves = []; actif = -1; liste.hidden = true; liste.innerHTML = "";
      champ.setAttribute("aria-expanded", "false"); champ.removeAttribute("aria-activedescendant");
    };
    const designer = (i) => {
      actif = i;
      $$("[role=option]", liste).forEach((li, k) => li.setAttribute("aria-selected", k === i));
      if (i < 0) { champ.removeAttribute("aria-activedescendant"); return; }
      champ.setAttribute("aria-activedescendant", nom + "-" + i);
      const li = liste.children[i];
      if (li) li.scrollIntoView({ block: "nearest" });
    };
    const signaler = (texte) => {
      $("#e-" + nom).innerHTML = erreur(texte);
      $("#c-" + nom).classList.add("err");
      champ.setAttribute("aria-invalid", "true");
    };
    /* puis(liste) reçoit les propositions ; null si la liste n'a pas pu être chargée. Rien n'est appelé si la saisie a changé entre-temps.
       Une liste déjà sur l'appareil répond tout de suite : le choix est fait avant que le champ suivant reçoive le focus. */
    function proposer(tout, puis) {
      const n = ++tour;
      const suite = (props) => {
        if (!vivant() || n !== tour) return;
        if (!props || !props.length) fermer();
        else {
          trouves = props;
          liste.innerHTML = props.map((p, i) => `<li role="option" id="${nom}-${i}" data-i="${i}" aria-selected="false">${o.ligne(p)}</li>`).join("");
          liste.hidden = false; liste.scrollTop = 0; champ.setAttribute("aria-expanded", "true"); designer(-1);
        }
        if (puis) puis(props ? props : props === null ? null : []);
      };
      let r;
      try { r = o.chercher(tout ? "" : champ.value); } catch (e) { r = null; }
      if (r && typeof r.then === "function") r.then(suite, () => suite(null));
      else suite(r);
    }
    const ouvrir = () => proposer(!champ.value.trim() || champ.value.trim() === retenu);
    function prendre(p, parGeste) {
      tour++; retenu = o.texte(p); champ.value = retenu; fermer(); effacerErreur(nom);
      o.choisir(p, !!parGeste);
    }
    function valider(parGeste) {
      const texte = champ.value.trim();
      if (actif >= 0 && trouves[actif]) { prendre(trouves[actif], parGeste); return; }
      if (o.libre || texte === retenu) { tour++; fermer(); retenu = texte; return; }
      if (!texte) { tour++; fermer(); retenu = ""; o.choisir(null, false); return; }
      proposer(false, (props) => {
        if (props && props.length) { prendre(props[0], parGeste); return; }
        retenu = ""; o.choisir(null, false);
        signaler(phrase(props === null ? o.panne : o.introuvable));
      });
    }
    champ.addEventListener("focus", () => { champ.select(); if (o.toutAuFocus) ouvrir(); });
    champ.addEventListener("input", () => proposer(false));
    champ.addEventListener("blur", () => { if (vivant()) valider(false); });
    champ.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (liste.hidden) { ouvrir(); return; }
        const pas = e.key === "ArrowDown" ? 1 : -1;
        designer(actif < 0 ? (pas > 0 ? 0 : trouves.length - 1) : (actif + pas + trouves.length) % trouves.length);
      } else if (e.key === "Enter") {
        /* Liste fermée et rien à valider : la touche Entrée envoie le formulaire, comme dans les autres champs. */
        if (liste.hidden && (o.libre || champ.value.trim() === retenu)) return;
        e.preventDefault(); valider(true);
      } else if (e.key === "Escape" && !liste.hidden) {
        e.preventDefault(); tour++;
        if (!o.libre) champ.value = retenu;
        fermer();
      }
    });
    /* Le champ garde le focus pendant qu'on touche une proposition : sinon elle disparaîtrait avant le clic. */
    liste.addEventListener("mousedown", (e) => e.preventDefault());
    liste.addEventListener("click", (e) => {
      const li = e.target.closest("[role=option]");
      if (li && trouves[li.dataset.i]) prendre(trouves[li.dataset.i], true);
    });
    return { vider() { tour++; retenu = ""; champ.value = ""; fermer(); effacerErreur(nom); } };
  }

  /* Renvoie une annonce vide à remplir (celle déjà commencée s'il y en a une), ou null si l'appareil refuse l'enregistrement. */
  function creerAnnonce() {
    let a = etat.voitures.find((x) => x.statut === "brouillon" && !nomAnnonce(x) && !(x.photos && x.photos[0]) && !(x.permis && x.permis.date));
    if (!a) {
      a = { id: "m" + Date.now().toString(36), statut: "brouillon", creeLe: new Date().toISOString(),
        permis: null, lu: {}, plaque: "", appartient: "", precision: "", marque: "", modele: "", libre: false, annee: "", km: "", type: "", boite: "", energie: "", places: "",
        pneus: "", equipements: [], description: "", photos: {},
        lieu: null, adresse: "", quartier: "", instructions: "", cles: "", prix: "", mode: "", delai: "", kmJour: "", ageMin: "", animaux: false, etranger: false };
      etat.voitures.push(a);
      if (!S.ecrire()) { etat.voitures.pop(); toast("Cet appareil refuse l'enregistrement. Libère de l'espace, puis réessaie."); return null; }
    }
    return a;
  }
  function nouvelleAnnonce() {
    const a = creerAnnonce();
    if (a) location.hash = "#/ajouter/voiture/" + a.id + "/permis";
  }

  /* Le permis de circulation doit être au nom du compte : la mise en ligne commence donc connecté. */
  function compteRequisAnnonce(suite) {
    vueCompteRequis("Louer ma voiture", "Crée ton compte pour mettre ta voiture en ligne",
      "Ta voiture doit être à ton nom : Karly compare le détenteur inscrit sur ton permis de circulation avec le nom de ton compte.", suite);
  }
  /* « Mettre ma voiture en ligne » sans être connecté : une fois le compte ouvert, on revient ici et la mise en ligne commence. */
  function vueAjouterCompte() {
    if (!etat.compte) { compteRequisAnnonce(["ajouter", "compte"]); return; }
    const a = creerAnnonce();
    location.replace(a ? "#/ajouter/voiture/" + encodeURIComponent(a.id) + "/permis" : "#/ajouter");
  }

  function vueAjouter() {
    if (etat.voitures.length) { vueMesVoitures(); return; }
    afficher(`<section class="page etroit">
      <h1 class="t-1" id="titre" tabindex="-1">Gagne de l'argent avec ta voiture</h1>
      <p>Mets-la en location les jours où tu ne t'en sers pas. Tu fixes le prix et tu choisis si les réservations passent par toi.</p>
      <ul class="points">
        <li>${ic("shield")}<span><b>Assurance incluse</b> dans chaque location.</span></li>
        <li>${ic("user")}<span><b>Locataires vérifiés</b> : leur identité et leur permis sont contrôlés par Karly.</span></li>
        <li>${ic("camera")}<span><b>Photos au départ et au retour</b>, datées et visibles des deux côtés.</span></li>
        <li>${ic("card")}<span><b>Versement à une date connue</b> d'avance.</span></li>
      </ul>
      <button class="k-btn block" id="commencer">Mettre ma voiture en ligne</button>
      <p class="muted small centre">On commence par une photo de ton permis de circulation : Karly en tire ton annonce. Tu peux t'arrêter et reprendre plus tard.</p>
    </section>`);
    $("#commencer").addEventListener("click", () => {
      if (etat.compte) nouvelleAnnonce(); else location.hash = "#/ajouter/compte";
    });
  }

  /* La photo d'une annonce : celle de l'appareil, sinon celle déjà publiée sur le serveur. */
  function carteAnnonce(a) {
    const manque = etapeManquante(a);
    /* Une annonce terminée mais pas encore envoyée sur Karly (publiée avant la phase de test, ou sans réseau) est « À publier ». */
    const aPublier = !manque && a.statut !== "brouillon" && !a.synchroLe;
    const [classe, texte] = STATUTS_ANNONCE[manque ? "brouillon" : aPublier ? "a_publier" : a.statut] || STATUTS_ANNONCE.brouillon;
    const prix = centimes(a.prix);
    const base = "#/ajouter/voiture/" + esc(a.id) + "/";
    const lieu = esc(ouEst({ quartier: a.quartier, villeNom: a.lieu ? a.lieu.nom : a.villeNom }));
    const action = manque || a.statut === "brouillon" || aPublier
      ? `<a class="k-btn quiet" href="${base}${manque || "apercu"}">${aPublier ? "Publier ma voiture" : "Reprendre la mise en ligne"}</a>`
      : `<a class="k-btn quiet" href="#/voiture/${esc(a.id)}"${a.statut === "en_ligne" ? "" : " hidden"}>Voir l'annonce</a>
         <a class="k-btn quiet" href="${base}voiture">Modifier</a>
         <button class="k-btn quiet" data-faire="${a.statut === "en_ligne" ? "pause" : "reprise"}" data-id="${esc(a.id)}">${a.statut === "en_ligne" ? "Mettre en pause" : "Remettre en ligne"}</button>`;
    return `<li class="k-card annonce">
      <div class="k-car nu">${visuel({ id: a.id, aMoi: true, forme: a.type === "utilitaire" ? "fourgon" : "voiture" }, "pic")}
        <span class="mid"><b class="nom">${esc(nomAnnonce(a) || "Voiture sans nom")}${a.annee ? ` <span class="an">${esc(a.annee)}</span>` : ""}</b>
          <span class="ou">${lieu || "Lieu à préciser"}${Number.isNaN(prix) ? "" : " · " + chf(prix) + " par jour"}</span>
          <span class="k-badge ${classe}">${texte}</span></span></div>
      <div class="rang">${action}<button class="k-btn quiet" data-faire="supprimer" data-id="${esc(a.id)}">Supprimer</button></div></li>`;
  }

  /* Une réservation d'une de mes voitures, vue par le propriétaire. */
  function carteReservationProprio(x) {
    return `<li class="k-card annonce">
      <div class="k-car nu"><span class="mid"><b class="nom">${esc(x.modele)}</b>
        <span class="ou">Louée par ${esc(x.locataire || "un membre")} · ${esc(quand(x.debut))} → ${esc(quand(x.fin))}</span>
        ${x.statut === "annulee" ? "" : `<span class="ou">Tu reçois ${chf(x.gain)}</span>`}
        ${badgeStatut(x.statut)}</span></div>
      <div class="rang"><button class="k-btn quiet" data-faire="ecrire" data-id="${esc(x.id)}">${ic("chat")}Écrire à ${esc(x.locataire || "ce membre")}</button>
        ${x.statut === "confirmee" ? `<button class="k-btn quiet" data-faire="annuler-loc" data-id="${esc(x.id)}">Annuler cette location</button>` : ""}</div></li>`;
  }

  function vueMesVoitures() {
    const moi = jeton;
    aJour();
    const liste = etat.voitures.slice().sort((a, b) => new Date(b.creeLe) - new Date(a.creeLe));
    /* À venir et en cours d'abord, puis le reste, du plus récent au plus ancien. */
    const rang = (x) => (x.statut === "en_cours" ? 0 : x.statut === "confirmee" ? 1 : 2);
    const resaProprio = (etat.reservationsProprio || []).slice().sort((a, b) => rang(a) - rang(b) || (rang(a) < 2 ? new Date(a.debut) - new Date(b.debut) : new Date(b.debut) - new Date(a.debut)));
    if (!liste.length) {
      afficher(`<section class="page"><h1 class="t-1" id="titre" tabindex="-1">Mes voitures</h1>
        <div class="k-vide"><h2 class="t-3">Aucune voiture en location</h2>
        <p class="muted">Mets ta voiture en ligne en quelques étapes courtes, à partir d'une photo de ton permis de circulation. Tu peux t'arrêter et reprendre plus tard.</p>
        <button class="k-btn" data-faire="nouvelle">Mettre ma voiture en ligne</button></div></section>`);
    } else {
      afficher(`<section class="page etroit"><div class="entete"><h1 class="t-1" id="titre" tabindex="-1">Mes voitures</h1>
        <button class="k-btn quiet" data-faire="nouvelle">${ic("plus")}Ajouter une voiture</button></div>
        <ul class="liste">${liste.map(carteAnnonce).join("")}</ul>
        <h2 class="t-3">Réservations de mes voitures</h2>
        ${resaProprio.length ? `<ul class="liste">${resaProprio.map(carteReservationProprio).join("")}</ul>`
          : `<p class="muted">Aucune réservation pour l'instant. Quand un membre réserve une de tes voitures, elle s'affiche ici avec son prénom et ses dates.${TEST ? " Pendant la phase de test, les réservations sont acceptées d'office." : ""}</p>`}
        <div id="err-voitures"></div>
      </section>`);
    }
    $$("[data-faire]").forEach((b) => b.addEventListener("click", async () => {
      const faire = b.dataset.faire;
      if (faire === "nouvelle") { if (etat.compte) nouvelleAnnonce(); else location.hash = "#/ajouter/compte"; return; }
      const zoneErr = $("#err-voitures");
      const echec = (texte) => { if (moi !== jeton) return; occuper(b, false); if (zoneErr) zoneErr.innerHTML = erreur(texte); else toast(texte); };
      if (faire === "ecrire") {
        occuper(b, true);
        const rep = await K.ouvrirConversation(b.dataset.id);
        if (rep.erreur) { echec(phraseServeur(rep.erreur)); return; }
        if (moi === jeton) location.hash = "#/messages/c-" + rep.conversation;
        return;
      }
      if (faire === "annuler-loc") {
        const x = (etat.reservationsProprio || []).find((y) => y.id === b.dataset.id);
        if (!x) return;
        const oui = await demander({ titre: "Annuler cette location ?", texte: (x.locataire || "Le locataire") + " verra l'annulation dans ses locations. Le paiement n'est pas encore actif : rien n'a été débité. Cette action est définitive.", oui: "Annuler la location", non: "Garder la location", danger: true });
        if (!oui || moi !== jeton) return;
        occuper(b, true);
        const rep = await K.suivreReservation(x.id, "annulee", { annuleeLe: new Date().toISOString(), annuleePar: "proprietaire", rembourse: null });
        if (rep.erreur) { echec(phraseServeur(rep.erreur)); return; }
        x.statut = "annulee"; sauver();
        if (moi === jeton) { toast("Location annulée"); rendre(); }
        return;
      }
      const a = annonce(b.dataset.id);
      if (!a) return;
      if (faire === "pause" || faire === "reprise") {
        const statut = faire === "pause" ? "en_pause" : "en_ligne";
        if (a.synchroLe) {
          occuper(b, true);
          const rep = await K.changerStatutVoiture(a.id, statut);
          if (rep.erreur) { echec(phraseServeur(rep.erreur)); return; }
          rafraichirPartagees(true);
        }
        a.statut = statut;
        sauver(); toast(faire === "pause" ? "Voiture en pause : elle n'apparaît plus dans la recherche" : "Voiture en ligne");
        if (moi === jeton) rendre();
        return;
      }
      const oui = await demander({ titre: "Supprimer cette voiture ?", texte: "L'annonce et ses photos seront supprimées de Karly et de cet appareil. Les locations déjà réservées restent visibles. Cette action est définitive.", oui: "Supprimer la voiture", non: "Garder la voiture", danger: true });
      if (!oui || moi !== jeton) return;
      if (a.synchroLe) {
        occuper(b, true);
        const rep = await K.supprimerVoiture(a.id);
        if (rep.erreur) { echec(phraseServeur(rep.erreur)); return; }
        rafraichirPartagees(true);
      }
      etat.voitures = etat.voitures.filter((x) => x.id !== a.id);
      sauver();
      S.supprimerPhotos("voiture|" + a.id + "|").catch(() => undefined);
      S.supprimerPhotos(clePermis(a.id)).catch(() => undefined);
      toast("Voiture supprimée"); rendre();
    }));
  }

  async function vueAnnonce(moi, id, etape) {
    const a = annonce(id);
    if (!a) { vueIntrouvable("Cette voiture n'existe pas sur cet appareil."); return; }
    if (!etat.compte) { compteRequisAnnonce(["ajouter", "voiture", a.id].concat(etape ? [etape] : [])); return; }
    const ids = ETAPES_ANNONCE.map((e) => e[0]);
    const base = "#/ajouter/voiture/" + encodeURIComponent(a.id) + "/";
    const manque = etapeManquante(a);
    /* On ne saute pas une étape qui n'est pas remplie. */
    if (!ids.includes(etape)) { location.replace(base + (manque || "apercu")); return; }
    if (manque && ids.indexOf(manque) < ids.indexOf(etape)) { location.replace(base + manque); return; }

    if (!donnees || (etape === "voiture" && !marques)) ecranChargement("Préparation de l'annonce…");
    let d;
    try { d = await charger(); }
    catch (e) { if (moi === jeton) ecranErreur("L'annonce ne s'affiche pas", TEXTE_ERREUR()); return; }
    if (moi !== jeton) return;
    /* Avant le lieu libre, on choisissait une des villes proposées : elle devient la localité de l'annonce. */
    if (!a.lieu && a.ville) {
      const x = d.villes.find((y) => y.id === a.ville);
      if (x) { a.lieu = { nom: x.nom, canton: "", npa: "", lat: x.lat, lon: x.lon }; sauver(); }
    }

    const i = ids.indexOf(etape);
    const suivant = () => { location.hash = base + ids[i + 1]; };
    const tete = `${retour(i === 0 ? "#/ajouter/voitures" : base + ids[i - 1], i === 0 ? "Mes voitures" : "Étape précédente")}
      <ol class="k-steps" style="--n:${ids.length}" aria-label="Étapes de la mise en ligne">${ETAPES_ANNONCE.map(([, nom], k) =>
        `<li class="${k < i ? "done" : k === i ? "now" : ""}"${k === i ? ' aria-current="step"' : ""}><i>${k < i ? ic("check") : ""}</i>${nom}</li>`).join("")}</ol>`;

    const champ = (nom, libelle, corps, aide) => `<label class="k-field" id="c-${nom}"><span>${libelle}</span>${corps}<span id="e-${nom}"></span>${aide ? `<small>${aide}</small>` : ""}</label>`;
    const saisie = (nom, valeur, max, mode) => `<input id="${nom}" maxlength="${max}" autocomplete="off"${mode ? ` inputmode="${mode}"` : ""} value="${esc(valeur)}" aria-describedby="e-${nom}">`;
    const liste = (nom, choix, valeur) => `<select id="${nom}" aria-describedby="e-${nom}"><option value="">Choisir</option>${choix.map(([v, t]) => `<option value="${esc(v)}"${String(valeur) === String(v) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
    const radios = (nom, legende, choix, valeur) => `<fieldset class="choix-liste" id="c-${nom}"><legend class="k-legend">${legende}</legend>
      ${choix.map(([v, t, aide]) => `<label class="k-choix"><input type="radio" name="${nom}" value="${v}"${valeur === v ? " checked" : ""}><span><b>${t}</b><small>${aide}</small></span></label>`).join("")}
      <div id="e-${nom}"></div></fieldset>`;
    const coche = (nom, texte, valeur) => `<label class="k-choix"><input type="checkbox" id="${nom}"${valeur ? " checked" : ""}><span><b>${texte}</b></span></label>`;
    const choisi = (nom) => { const x = $(`input[name=${nom}]:checked`); return x ? x.value : ""; };
    const montrer = montrerErreurs;
    function formulaire(champs, lire) {
      /* Un champ qu'on corrige perd son message d'erreur tout de suite. */
      const noter = (e) => {
        lire(); sauver();
        const nom = e && e.target && (e.target.name || e.target.id);
        if (nom && champs.includes(nom)) {
          const zone = $("#e-" + nom), bloc = $("#c-" + nom);
          if (zone) zone.innerHTML = "";
          if (bloc) bloc.classList.remove("err");
          if (e.target.id) e.target.removeAttribute("aria-invalid");
        }
      };
      $("#f").addEventListener("input", noter);
      $("#f").addEventListener("change", noter);
      $("#f").addEventListener("submit", (e) => {
        e.preventDefault(); noter();
        if (!montrer(erreursAnnonce(a, etape), champs)) return;
        /* La mise en ligne est commencée : « Passer cette étape » n'a plus lieu d'être. */
        if (etat.apresInscription && etat.apresInscription.annonce === a.id) { etat.apresInscription = null; sauver(); }
        suivant();
      });
    }

    /* L'étape du permis : une photo du recto, lue sur l'appareil. Elle remplit l'étape suivante et vérifie que la voiture est au nom du compte. */
    async function etapePermis() {
      chargerMarques().catch(() => undefined);
      /* Juste après l'inscription d'un propriétaire : la mise en ligne s'ouvre, et on peut la remettre à plus tard. */
      const accueil = etat.apresInscription && etat.apresInscription.annonce === a.id ? etat.apresInscription : null;
      const cle = clePermis(a.id);
      const nomAffiche = [etat.compte.prenom, etat.compte.nom].filter((x) => x && String(x).trim()).join(" ");
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Ton permis de circulation</h1>
        <p>${accueil ? "Ton compte est créé. " : ""}Photographie le recto de ton permis de circulation, la carte grise. Karly y lit ta plaque, ta voiture et son année, et prépare l'annonce : tu vérifieras tout à l'étape suivante.</p>
        ${TEST ? `<p class="k-notice">${ic("info")}<span>Phase de test : la photo est facultative. Sans elle, tu rempliras l'annonce à la main à l'étape suivante.</span></p>` : ""}
        <div class="permis-photo"><label class="angle" id="c-permis"></label></div>
        <p class="muted small" id="conseil-permis">${TEST ? "" : "Le permis doit être à ton nom. "}Pose-le à plat, bien éclairé, sans reflet. La photo reste sur ton appareil : elle n'est envoyée nulle part.</p>
        <div id="lecture"></div>
        <div id="e-permis"></div>
        <button class="k-btn block" id="continuer">Continuer vers ta voiture</button>
        ${accueil ? `<button type="button" class="k-btn sec block" id="passer">Passer cette étape</button>` : ""}
      </section>`, true);

      let photo = null;      // { blob, date } : la photo gardée sur l'appareil
      let echec = "";        // « image » ou « demarrage » : la dernière lecture n'a pas abouti
      let stockage = true;   // false si l'appareil refuse d'enregistrer des photos
      const enCours = () => !!(lecturePermis && lecturePermis.id === a.id);

      function resultat() {
        if (!stockage) return `<p class="k-notice err" role="alert">${ic("alert")}<span>Cet appareil ne permet pas d'enregistrer des photos (navigation privée ou stockage désactivé). Ouvre Karly dans une fenêtre normale pour photographier ton permis.</span></p>`;
        if (enCours()) return `<p class="k-notice" role="status">${ic("clock")}<span>Lecture du permis en cours… <span id="avance" aria-hidden="true">${Math.round((lecturePermis.part || 0) * 100)} %</span></span></p>`;
        const p = a.permis;
        if (!p || !photo) return "";
        if (!p.lu) {
          const phrase = echec === "image" ? "Cette image n'a pas pu être ouverte. Reprends la photo, ou choisis une image JPEG ou PNG."
            : echec === "demarrage" ? (navigator.onLine === false ? "Tu es hors ligne : la première lecture d'un permis a besoin du réseau. Ensuite, elle marche sans."
              : "La lecture du permis n'a pas pu démarrer. Vérifie ta connexion, puis réessaie.")
            : "Ce permis n'a pas encore été lu.";
          return `<div class="k-notice ${echec ? "err" : ""}" role="${echec ? "alert" : "status"}">${ic(echec ? "alert" : "info")}<span>${phrase}
            <span class="rang">${echec === "image" ? `<button type="button" class="k-btn" data-reprendre>Reprendre la photo</button>` : `<button type="button" class="k-btn" data-relire>${echec ? "Réessayer la lecture" : "Lire mon permis"}</button>`}</span></span></div>`;
        }
        if (!p.titulaire && TEST) {
          /* Phase de test : un permis à un autre nom ne bloque pas. On le signale, et ce qui a été lu sert quand même. */
          const lu = a.lu || {};
          const valeurs = [lu.plaque, [lu.marque, lu.modele].filter(Boolean).join(" "), lu.annee, lu.places ? lu.places + " places" : "", lu.energie].filter(Boolean);
          return `<p class="k-notice warn" role="status">${ic("alert")}<span>${p.ressemble ? "<b>Ton nom n'a pas été trouvé sur ce permis.</b> Pendant la phase de test, tu peux continuer quand même." : "<b>Cette photo n'a pas pu être lue comme un permis de circulation.</b> Tu peux la reprendre, ou continuer et remplir l'annonce à la main."}
            ${valeurs.length ? " Lu sur la photo : " + valeurs.map(esc).join(" · ") + "." : ""}</span></p>`;
        }
        if (!p.titulaire) {
          const phrase = !p.ressemble
            ? "<b>Cette photo n'a pas pu être lue comme un permis de circulation.</b> Reprends le recto du permis, à plat, bien éclairé et sans reflet."
            : `<b>Ton nom n'a pas été trouvé sur ce permis.</b> Seul le détenteur inscrit sur le permis de circulation peut mettre la voiture en location. Si c'est bien ton permis, reprends la photo, à plat et sans reflet. Le nom de ton compte est « ${esc(nomAffiche)} » : s'il est mal écrit, corrige-le dans ton profil.`;
          return `<div class="k-notice err" role="alert">${ic("alert")}<span>${phrase}
            <span class="rang"><button type="button" class="k-btn" data-reprendre>Reprendre la photo</button>${p.ressemble ? `<a class="k-link" href="#/profil">Corriger mon nom</a>` : ""}</span></span></div>`;
        }
        if (!TEST && p.nom !== nomCompte()) {
          return `<div class="k-notice err" role="alert">${ic("alert")}<span>Le nom de ton compte a changé depuis la lecture du permis. Reprends la photo pour vérifier qu'il est à ton nom.
            <span class="rang"><button type="button" class="k-btn" data-reprendre>Reprendre la photo</button></span></span></div>`;
        }
        const lu = a.lu || {};
        const valeurs = [lu.plaque, [lu.marque, lu.modele].filter(Boolean).join(" "), lu.annee, lu.places ? lu.places + " places" : "", lu.energie, lu.type === "utilitaire" ? "utilitaire" : ""].filter(Boolean);
        const noms = { plaque: "la plaque", marque: "la marque et le modèle", annee: "l'année", places: "le nombre de places" };
        const manque = Object.keys(noms).filter((nom) => !lu[nom]).map((nom) => noms[nom]);
        const fin = !valeurs.length ? "Les informations de la voiture n'ont pas pu être lues : tu les écriras à l'étape suivante."
          : "Lu sur la photo : " + valeurs.map(esc).join(" · ") + "." + (manque.length ? " Pas lu : " + manque.join(", ") + ". Tu l'écriras à l'étape suivante." : "");
        return `<p class="k-notice ok" role="status">${ic("check")}<span><b>Le permis est à ton nom.</b> ${fin}</span></p>`;
      }

      function dessiner(focus) {
        liens.forEach((u) => URL.revokeObjectURL(u)); liens = [];
        const bon = !!(photo && !Object.keys(erreursAnnonce(a, "permis")).length);
        let image = `<span class="vide">${ic("camera")}</span>`;
        if (photo) { const u = URL.createObjectURL(photo.blob); liens.push(u); image = `<img src="${u}" alt="">`; }
        const carte = $("#c-permis");
        carte.classList.toggle("fait", bon);
        carte.innerHTML = `<input type="file" accept="image/*" class="sr" id="photo-permis" aria-describedby="conseil-permis e-permis"${stockage && !enCours() ? "" : " disabled"}>
          ${image}<b>Recto du permis</b><small>${photo ? "Changer la photo" : "Photographier mon permis"}</small>`;
        $("#photo-permis").addEventListener("change", (e) => prendre(e.target));
        $("#lecture").innerHTML = resultat();
        $("#continuer").setAttribute("aria-busy", enCours() ? "true" : "false");
        /* Le permis est refusé ou pas lu : l'action de l'écran devient celle du message (reprendre la photo, relire). */
        $("#continuer").hidden = !enCours() && !!photo && stockage && !!a.permis && !!erreursAnnonce(a, "permis").permis;
        const reprendre = $("[data-reprendre]"), relire = $("[data-relire]");
        if (reprendre) reprendre.addEventListener("click", () => $("#photo-permis").click());
        if (relire) relire.addEventListener("click", () => { if (photo) lire(photo.blob, photo.date); });
        if (focus) { const c = $("#photo-permis"); if (c) c.focus(); }
      }

      /* « Volkswagen Golf 1.5 TSI », lu d'un bloc, devient la marque de la liste et le reste du modèle, écrits à la main. */
      function separer(texte) {
        const mots = String(texte).trim().split(/\s+/);
        const tout = L.norme(texte);
        const debuts = (x) => [x.cle, x.autre].filter((c) => c && (tout === c || tout.startsWith(c + " ")));
        const m = (marques || []).filter((x) => debuts(x).length).sort((x, y) => debuts(y)[0].length - debuts(x)[0].length)[0];
        const n = m ? debuts(m)[0].split(" ").length : 1;
        return { marque: m ? m.nom : mots[0], modele: mots.slice(n).join(" ") };
      }
      /* Les champs lus remplissent l'annonce, sans écraser ce que le propriétaire a corrigé lui-même. */
      function appliquer(champs) {
        const avant = a.lu || {}, lu = {};
        const lus = Object.assign({}, champs);
        if (lus.modele) Object.assign(lus, separer(lus.modele));
        LUS_SUR_PERMIS.forEach((nom) => {
          const v = lus[nom];
          if (!v) return;
          const actuel = String(a[nom] == null ? "" : a[nom]);
          if (!actuel.trim() || actuel === String(avant[nom] == null ? "" : avant[nom])) a[nom] = v;
          lu[nom] = v;
        });
        /* Le modèle lu sur le permis est rarement écrit comme dans la liste : les deux champs passent en saisie libre. */
        if ((lu.marque && a.marque === lu.marque) || (lu.modele && a.modele === lu.modele)) a.libre = true;
        a.lu = lu;
      }

      async function lire(source, date) {
        if (enCours()) return;
        if (!LP) { echec = "demarrage"; dessiner(); return; }
        echec = "";
        lecturePermis = { id: a.id, date, part: 0 };
        $("#e-permis").innerHTML = "";
        dessiner();
        const ici = () => moi === jeton;
        let texte = null, code = "";
        try {
          texte = await LP.lire(source, (part) => {
            if (lecturePermis && lecturePermis.date === date) lecturePermis.part = part;
            const x = $("#avance");
            if (x && location.hash === base + "permis") x.textContent = Math.round(part * 100) + " %";
          });
        } catch (e) { code = e && e.code === "image" ? "image" : "demarrage"; }
        lecturePermis = null;
        /* Une autre photo a été prise entre-temps : cette lecture ne compte plus. */
        if (!a.permis || a.permis.date !== date) return;
        if (texte !== null) {
          const r = LP.analyser(texte, etat.compte);
          a.permis = { date, lu: true, titulaire: r.titulaire, ressemble: r.ressemble, nom: nomCompte() };
          if (r.titulaire || TEST) appliquer(r.champs);
          sauver();
        }
        if (ici()) { echec = code; dessiner(); }
        else if (location.hash === base + "permis") rendre();
      }

      async function prendre(c) {
        const fichier = c.files && c.files[0];
        if (!fichier) return;
        /* Le résultat de la photo précédente ne vaut plus : on ne le laisse pas croire fini. */
        $("#e-permis").innerHTML = "";
        $("#lecture").innerHTML = `<p class="k-notice" role="status">${ic("clock")}<span>Préparation de la photo…</span></p>`;
        $("#continuer").setAttribute("aria-busy", "true");
        let blob;
        try { blob = await reduire(fichier); }
        catch (e) {
          if (moi !== jeton) return;
          dessiner();
          $("#e-permis").innerHTML = erreur("Cette image n'a pas pu être ouverte. Reprends la photo, ou choisis une image JPEG ou PNG.");
          return;
        }
        const date = new Date().toISOString();
        try { await S.mettrePhoto(cle, blob, date); }
        catch (e) {
          if (moi !== jeton) return;
          dessiner();
          $("#e-permis").innerHTML = erreur("La photo n'a pas pu être enregistrée sur cet appareil. Libère de l'espace, puis réessaie.");
          return;
        }
        a.permis = { date, lu: false };
        /* La mise en ligne est commencée : « Passer cette étape » n'a plus lieu d'être. */
        if (etat.apresInscription && etat.apresInscription.annonce === a.id) etat.apresInscription = null;
        sauver();
        if (moi !== jeton) return;
        photo = { blob, date };
        const passer = $("#passer");
        if (passer) passer.remove();
        /* La photo d'origine, plus grande que celle qu'on garde, se lit mieux. */
        lire(fichier, date);
      }

      $("#continuer").addEventListener("click", () => {
        const pb = enCours() ? "La lecture du permis est en cours : attends quelques secondes." : erreursAnnonce(a, "permis").permis;
        $("#e-permis").innerHTML = pb ? erreur(pb) : "";
        if (pb) { const c = $("#photo-permis"); if (c && !c.disabled) c.focus(); return; }
        suivant();
      });
      if (accueil) $("#passer").addEventListener("click", () => {
        /* Rien n'a été commencé : l'annonce vide n'encombre pas « Mes voitures ». */
        const rien = !(a.permis && a.permis.date) && !nomAnnonce(a);
        if (rien) etat.voitures = etat.voitures.filter((x) => x.id !== a.id);
        etat.apresInscription = null;
        sauver();
        toast(rien ? "Tu pourras mettre ta voiture en ligne plus tard, depuis « Louer ma voiture »" : "Ta voiture t'attend dans « Mes voitures »");
        location.replace(accueil.suite || "#/");
      });

      let lues = null;
      try { lues = await S.lirePhotos(cle); } catch (e) { lues = null; }
      if (moi !== jeton) return;
      if (lues === null) stockage = false;
      else {
        const x = lues.find((y) => y.cle === cle);
        if (x) photo = { blob: x.blob, date: x.date };
        /* L'annonce ne retient que la photo réellement présente sur l'appareil. */
        if (!x && a.permis) { a.permis = null; sauver(); }
        else if (x && a.permis && a.permis.date !== x.date) { a.permis = { date: x.date, lu: false }; sauver(); }
      }
      dessiner();
    }

    if (etape === "permis") { etapePermis(); return; }

    if (etape === "voiture") {
      /* Sans la liste des marques (hors ligne à la première visite), la marque et le modèle s'écrivent à la main. */
      let listes = null;
      try { listes = await chargerMarques(); } catch (e) { listes = null; }
      if (moi !== jeton) return;
      const cetteAnnee = new Date().getFullYear();
      const annees = [];
      for (let y = cetteAnnee; y >= 1990; y--) annees.push({ nom: String(y), cle: String(y), autre: "" });
      const aLaMain = () => a.libre || !listes;
      /* Un champ rempli par la lecture du permis, et pas retouché depuis, le dit sous le champ. */
      const lu = (nom) => (a.lu && a.lu[nom] != null && String(a[nom]) === String(a.lu[nom]) ? "Lu sur ton permis : vérifie." : "");
      const dejaLu = LUS_SUR_PERMIS.some((nom) => lu(nom));
      /* Juste après l'inscription d'un propriétaire : la mise en ligne s'ouvre, et on peut la remettre à plus tard. */
      const accueil = etat.apresInscription && etat.apresInscription.annonce === a.id ? etat.apresInscription : null;
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Ta voiture</h1>
        <p>${accueil ? "Ton compte est créé. Décris ta voiture pour la mettre en ligne, ou passe cette étape : tu pourras le faire plus tard depuis « Louer ma voiture »."
          : dejaLu ? "Une partie de l'annonce vient de ton permis. Vérifie les champs marqués « Lu sur ton permis » : la lecture d'une photo peut se tromper. Complète le reste."
          : "Ces informations s'affichent sur l'annonce. Tout est enregistré au fur et à mesure : tu peux t'arrêter et reprendre plus tard."}</p>
        <form id="f" novalidate>
          ${radios("appartient", "Avant de commencer : à qui appartient la voiture ?", APPARTIENT, a.appartient)}
          <div id="zone-precision"${a.appartient === "autre" ? "" : " hidden"}>${champ("precision", "Précise à qui elle appartient", saisie("precision", a.precision, 60))}</div>
          ${champ("plaque", "Plaque d'immatriculation", saisie("plaque", a.plaque || "", 10), [lu("plaque"), TEST ? "Facultatif pendant la phase de test." : "", "Elle n'apparaît pas sur l'annonce."].filter(Boolean).join(" "))}
          <div class="zone" id="zone-marque"></div>
          <div class="duo">${champCombo("annee", "Année de première immatriculation", a.annee, { max: 4, mode: "numeric", liste: "Années proposées", aide: lu("annee") || "Écris-la, ou choisis-la dans la liste." })}${champ("km", "Kilométrage", saisie("km", a.km, 7, "numeric"))}</div>
          ${champ("type", "Type de voiture", liste("type", TYPES, a.type), lu("type"))}
          <div class="duo">${champ("boite", "Boîte de vitesses", liste("boite", [["manuelle", "Manuelle"], ["automatique", "Automatique"]], a.boite))}${champ("energie", "Énergie", liste("energie", ENERGIES.map((x) => [x, x]), a.energie), lu("energie"))}</div>
          ${champ("places", "Nombre de places", liste("places", [2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, n + " places"]), a.places), lu("places"))}
          <button class="k-btn block">Continuer vers les détails</button>
          ${accueil ? `<button type="button" class="k-btn sec block" id="passer">Passer cette étape</button>` : ""}
        </form></section>`, true);

      /* La marque et le modèle : choisis dans la liste, ou écrits à la main quand la voiture n'y est pas. */
      const dessinerMarque = (focus) => {
        const zone = $("#zone-marque");
        if (aLaMain()) {
          zone.innerHTML = `${listes ? "" : `<p class="k-notice warn" role="status">${ic("alert")}<span>La liste des marques n'a pas pu être chargée. Écris la marque et le modèle de ta voiture.</span></p>`}
            <div class="duo">${champ("marque", "Marque", saisie("marque", a.marque, 30), lu("marque"))}${champ("modele", "Modèle", saisie("modele", a.modele, 40), lu("modele"))}</div>
            ${listes ? `<p class="muted small">Écris-les comme sur ton permis de circulation.</p>
            <button type="button" class="k-link debut" id="vers-liste">Revenir à la liste des marques</button>` : ""}`;
          if (listes) $("#vers-liste").addEventListener("click", () => {
            /* Ce qui a été écrit est gardé s'il se trouve dans la liste. */
            const tout = L.norme(a.marque + " " + a.modele);
            const debuts = (x) => [x.cle, x.autre].filter((c) => c && (tout === c || tout.startsWith(c + " ")));
            const m = listes.filter((x) => debuts(x).length).sort((x, y) => y.cle.length - x.cle.length)[0];
            const reste = m ? tout.slice(debuts(m)[0].length).trim() : "";
            const modele = m && m.modeles.find((x) => x.cle === reste);
            a.libre = false; a.marque = m ? m.nom : ""; a.modele = modele ? modele.nom : "";
            sauver(); dessinerMarque("marque");
          });
        } else {
          const nomSeul = { texte: (p) => p.nom, ligne: (p) => `<b>${esc(p.nom)}</b>`, toutAuFocus: true };
          zone.innerHTML = `<div class="duo">${champCombo("marque", "Marque", a.marque, { max: 30, capitales: "words", liste: "Marques proposées", aide: lu("marque") })}${champCombo("modele", "Modèle", a.modele, { max: 40, liste: "Modèles proposés", aide: lu("modele") })}</div>
            <button type="button" class="k-link debut" id="vers-libre">Je ne trouve pas ma voiture</button>`;
          const modele = brancherCombo("modele", Object.assign({
            chercher: (t) => { const m = listes.find((x) => x.nom === a.marque); return m ? filtrer(m.modeles, t) : []; },
            choisir: (p) => { a.modele = p ? p.nom : ""; sauver(); },
            introuvable: () => (a.marque ? "Ce modèle n'est pas dans la liste. Vérifie l'orthographe, ou touche « Je ne trouve pas ma voiture »." : "Choisis d'abord la marque."),
          }, nomSeul));
          brancherCombo("marque", Object.assign({
            chercher: (t) => filtrer(listes, t),
            choisir: (p, parGeste) => {
              const nom = p ? p.nom : "";
              /* Une autre marque : le modèle choisi ne vaut plus. */
              if (nom !== a.marque) { a.marque = nom; a.modele = ""; modele.vider(); }
              sauver();
              if (p && parGeste) $("#modele").focus();
            },
            introuvable: "Cette marque n'est pas dans la liste. Vérifie l'orthographe, ou touche « Je ne trouve pas ma voiture ».",
          }, nomSeul));
          $("#vers-libre").addEventListener("click", () => {
            /* Ce qui vient d'être écrit sans être dans la liste passe dans les champs libres. */
            if (!a.marque) a.marque = $("#marque").value.trim();
            if (!a.modele) a.modele = $("#modele").value.trim();
            a.libre = true; sauver(); dessinerMarque(a.marque ? "modele" : "marque");
          });
        }
        if (focus) $("#" + focus).focus();
      };
      dessinerMarque();
      brancherCombo("annee", {
        libre: true, toutAuFocus: true,
        chercher: (t) => filtrer(annees, t),
        texte: (p) => p.nom, ligne: (p) => `<b>${esc(p.nom)}</b>`,
        choisir: (p) => { if (p) { a.annee = p.nom; sauver(); } },
      });

      const champs = ["plaque", "appartient", "precision", "marque", "modele", "annee", "km", "type", "boite", "energie", "places"];
      formulaire(champs, () => {
        a.plaque = $("#plaque").value;
        a.appartient = choisi("appartient"); a.precision = $("#precision").value;
        $("#zone-precision").hidden = a.appartient !== "autre";
        if (aLaMain()) { a.marque = $("#marque").value; a.modele = $("#modele").value; }
        ["annee", "km", "type", "boite", "energie", "places"].forEach((nom) => { a[nom] = $("#" + nom).value; });
      });
      if (accueil) $("#passer").addEventListener("click", () => {
        /* Rien n'a été écrit : l'annonce vide n'encombre pas « Mes voitures ». */
        const rien = champs.every((nom) => !String(a[nom] || "").trim());
        if (rien) etat.voitures = etat.voitures.filter((x) => x.id !== a.id);
        etat.apresInscription = null;
        sauver();
        toast(rien ? "Tu pourras mettre ta voiture en ligne plus tard, depuis « Louer ma voiture »" : "Ta voiture t'attend dans « Mes voitures »");
        location.replace(accueil.suite || "#/");
      });
      return;
    }

    if (etape === "details") {
      const groupe = ([titre, choix]) => `<fieldset class="choix-liste"><legend class="k-legend">${titre}</legend>
        <div class="coches">${choix.map(([v, t]) => `<label class="k-chip coche"><input type="checkbox" class="sr" name="equipement" value="${v}"${a.equipements.includes(v) ? " checked" : ""}>${ic("check")}${t}</label>`).join("")}</div></fieldset>`;
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Les détails</h1>
        <p>Coche ce que ta voiture a. Les locataires le lisent sur l'annonce avant de réserver.</p>
        <form id="f" novalidate>
          ${champ("pneus", "Pneus montés en ce moment", liste("pneus", PNEUS, a.pneus), "Pense à le changer ici quand tu changes de pneus.")}
          ${EQUIPEMENTS.map(groupe).join("")}
          ${champ("description", "Décris ta voiture (facultatif)", `<textarea id="description" maxlength="600">${esc(a.description)}</textarea>`, "Ce qui la rend pratique ou agréable : son état, la taille du coffre, ce qu'il faut savoir avant de partir.")}
          <button class="k-btn block">Continuer vers les photos</button>
        </form></section>`, true);
      formulaire(["pneus"], () => {
        a.pneus = $("#pneus").value;
        a.equipements = $$("input[name=equipement]:checked").map((x) => x.value);
        a.description = $("#description").value;
      });
      return;
    }

    if (etape === "photos") {
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Les photos</h1>
        <p>La photo principale est celle que les locataires voient en premier, dans la recherche. Ajoute ensuite l'intérieur, le coffre et les côtés : jusqu'à ${PHOTOS_MAX - 1} autres photos.</p>
        <div id="err-photo"></div>
        <div class="zone" id="c-photos"></div>
        <button class="k-btn block" id="continuer">Continuer vers le lieu</button>
      </section>`, true);
      const prefixe = "voiture|" + a.id + "|";
      let photos = {};        // numéro → { cle, blob, date }
      let occupe = false;     // un enregistrement est en cours : on n'en lance pas un second
      const autres = () => Object.keys(photos).map(Number).filter((k) => k > 0).sort((x, y) => x - y);
      const libres = () => { const l = []; for (let k = 1; k < PHOTOS_MAX; k++) if (!photos[k]) l.push(k); return l; };
      const adresse = (x) => { const u = URL.createObjectURL(x.blob); liens.push(u); return u; };
      const avis = (html) => { $("#err-photo").innerHTML = html; };
      const dessiner = (focus) => {
        liens.forEach((u) => URL.revokeObjectURL(u)); liens = [];
        const p = photos[0], reste = libres().length;
        $("#c-photos").innerHTML = `<label class="angle principale${p ? " fait" : ""}"><input type="file" accept="image/*" class="sr" id="photo-0">
            ${p ? `<img src="${adresse(p)}" alt="">` : `<span class="vide">${ic("camera")}</span>`}
            <b>Photo principale</b><small>${p ? "Ajoutée · changer" : "À ajouter : la voiture entière, de trois quarts avant"}</small></label>
          <div id="e-photos"></div>
          <h2 class="t-3">Autres photos</h2>
          <ul class="angles trois">${autres().map((k, n) => `<li class="cliche"><img src="${adresse(photos[k])}" alt="Photo ${n + 2}">
              <span class="rang"><button type="button" class="k-btn quiet" data-principale="${k}" aria-label="Mettre la photo ${n + 2} en photo principale">Principale</button>
                <button type="button" class="k-btn quiet" data-retirer="${k}" aria-label="Retirer la photo ${n + 2}">Retirer</button></span></li>`).join("")}
            ${reste ? `<li><label class="angle"><input type="file" accept="image/*" multiple class="sr" id="photo-plus">
              <span class="vide">${ic("plus")}</span><b>Ajouter des photos</b><small>Facultatif · encore ${reste} au plus</small></label></li>` : ""}</ul>
          ${reste ? "" : `<p class="muted small">Cette annonce a ses ${PHOTOS_MAX} photos. Retire-en une pour en ajouter une autre.</p>`}`;
        $("#photo-0").addEventListener("change", (e) => ajouter(e.target, true));
        if (reste) $("#photo-plus").addEventListener("change", (e) => ajouter(e.target, false));
        $$("[data-principale]").forEach((b) => b.addEventListener("click", () => changer(() => S.echangerPhotos(prefixe + 0, prefixe + b.dataset.principale), "La photo principale n'a pas pu être changée. Réessaie.", "photo-0")));
        $$("[data-retirer]").forEach((b) => b.addEventListener("click", () => changer(() => S.supprimerPhotos(prefixe + b.dataset.retirer), "La photo n'a pas pu être retirée. Réessaie.", "photo-plus")));
        const c = focus && $("#" + focus);
        if (c) c.focus();
      };
      /* Les photos réellement présentes sur l'appareil : l'annonce ne retient que celles-là. Renvoie false si elles ne se lisent pas. */
      async function relire() {
        let lues;
        try { lues = await S.lirePhotos(prefixe); } catch (e) { return false; }
        photos = {}; a.photos = {};
        lues.forEach((x) => {
          const k = Number(x.cle.slice(prefixe.length));
          if (Number.isInteger(k) && k >= 0 && k < PHOTOS_MAX) { photos[k] = x; a.photos[k] = x.date; }
        });
        sauver();
        return true;
      }
      async function ajouter(c, principale) {
        const fichiers = Array.from(c.files || []);
        if (!fichiers.length || occupe) return;
        occupe = true;
        avis(`<p class="k-notice" role="status">${ic("clock")}<span>Enregistrement ${fichiers.length > 1 ? "des photos" : "de la photo"}…</span></p>`);
        let rates = 0, trop = 0;
        for (const fichier of fichiers) {
          const k = principale ? 0 : libres()[0];
          if (k === undefined) { trop++; continue; }
          try {
            const blob = await reduire(fichier);
            const date = new Date().toISOString();
            await S.mettrePhoto(prefixe + k, blob, date);
            photos[k] = { cle: prefixe + k, blob, date };
            a.photos[k] = date;
          } catch (e) { rates++; }
          if (principale) break;
        }
        sauver();
        if (moi !== jeton) return;
        occupe = false;
        dessiner(principale ? "photo-0" : "photo-plus");
        const phrases = [];
        if (rates) phrases.push((rates > 1 ? rates + " photos n'ont pas pu être enregistrées" : principale ? "La photo n'a pas pu être enregistrée" : "Une photo n'a pas pu être enregistrée") + ". Reprends-la, ou choisis une image JPEG ou PNG.");
        if (trop) phrases.push("Une annonce a " + PHOTOS_MAX + " photos au plus : " + (trop > 1 ? "les " + trop + " dernières n'ont pas été ajoutées." : "la dernière n'a pas été ajoutée."));
        avis(phrases.length ? erreur(phrases.join(" ")) : "");
      }
      /* Mettre une photo en principale, ou la retirer : on relit ensuite ce que l'appareil garde vraiment. */
      async function changer(faire, phraseEchec, focus) {
        if (occupe) return;
        occupe = true;
        let ok = true;
        try { await faire(); } catch (e) { ok = false; }
        const lu = await relire();
        if (moi !== jeton) return;
        occupe = false;
        dessiner(focus);
        avis(ok && lu ? "" : erreur(phraseEchec));
      }
      $("#continuer").addEventListener("click", () => {
        const pb = erreursAnnonce(a, "photos").photos;
        $("#e-photos").innerHTML = pb ? erreur(pb) : "";
        if (pb) { $("#photo-0").focus(); return; }
        suivant();
      });
      const lu = await relire();
      if (moi !== jeton) return;
      dessiner();
      if (!lu) avis(`<p class="k-notice err" role="alert">${ic("alert")}<span>Cet appareil ne permet pas d'enregistrer des photos (navigation privée ou stockage désactivé). Ouvre Karly dans une fenêtre normale pour ajouter tes photos.</span></p>`);
      return;
    }

    if (etape === "lieu") {
      const nomLieu = (p) => (p ? p.nom + (p.canton ? " (" + p.canton + ")" : "") : "");
      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Où récupérer la voiture</h1>
        <p>Les locataires voient la localité, et le quartier si tu l'écris. L'adresse exacte et tes instructions ne sont données qu'après la confirmation.</p>
        <form id="f" novalidate>
          ${champCombo("localite", "Localité", nomLieu(a.lieu), { max: 60, capitales: "words", exemple: "Ville, village ou code postal", liste: "Localités proposées", aide: "Toutes les localités de Suisse, du village à la grande ville." })}
          ${champ("adresse", "Rue et numéro", `<input id="adresse" maxlength="80" autocomplete="street-address" value="${esc(a.adresse)}" aria-describedby="e-adresse">`, "Donnés au locataire après la confirmation seulement.")}
          ${champ("quartier", "Quartier (facultatif)", saisie("quartier", a.quartier, 40), "Utile dans une grande ville, par exemple « Flon ».")}
          ${champ("instructions", "Instructions pour trouver la voiture (facultatif)", `<textarea id="instructions" maxlength="500">${esc(a.instructions)}</textarea>`)}
          ${radios("cles", "Remise des clés", [["main", "En main propre", "Tu retrouves le locataire au départ et au retour."], ["boite", "Boîte à clés à code", "Le locataire reçoit le code après la confirmation."]], a.cles)}
          <button class="k-btn block">Continuer vers le prix</button>
        </form></section>`, true);
      /* La liste des localités se charge sans attendre : elle sera prête à la première lettre. */
      L.charger().catch(() => undefined);
      brancherCombo("localite", {
        chercher: (t) => (L.norme(t).length < 2 ? [] : L.charger().then((lieux) => L.chercher(lieux, t, 6))),
        texte: nomLieu,
        ligne: (p) => `${ic("pin")}<b>${esc(p.nom)}</b><span>${esc(p.npa)} · ${esc(p.canton)}</span>`,
        choisir: (p) => { a.lieu = p ? { nom: p.nom, canton: p.canton, npa: p.npa, lat: p.lat, lon: p.lon } : null; sauver(); },
        introuvable: "Cette localité est introuvable. Vérifie l'orthographe, ou écris un code postal.",
        panne: () => (navigator.onLine === false ? "Tu es hors ligne : la liste des localités n'est pas disponible. Réessaie quand le réseau sera là." : "La liste des localités n'a pas pu être chargée. Vérifie ta connexion, puis réessaie."),
      });
      formulaire(["localite", "adresse", "cles"], () => {
        a.adresse = $("#adresse").value; a.quartier = $("#quartier").value; a.instructions = $("#instructions").value; a.cles = choisi("cles");
      });
      return;
    }

    if (etape === "prix") {
      /* Prix suggéré : la moyenne des voitures du même type, près de la localité si possible. */
      const memeType = d.voitures.filter((v) => v.type === a.type);
      const proches = memeType.filter((v) => distance(a.lieu, v) <= RAYON_PRIX);
      const base2 = proches.length ? proches : memeType.length ? memeType : d.voitures;
      const suggere = Math.round(base2.reduce((somme, v) => somme + v.prixJour, 0) / base2.length / 100) * 100;
      if (!a.prix && !a.prixPropose) { a.prix = String(suggere / 100); a.prixPropose = true; sauver(); }
      const typeNom = (TYPES.find(([id]) => id === a.type) || ["", "voiture"])[1].toLowerCase();

      afficher(`<section class="page etroit">${tete}
        <h1 class="t-1" id="titre" tabindex="-1">Prix et réservations</h1>
        <form id="f" novalidate>
          ${champ("prix", "Prix par jour, en francs", saisie("prix", a.prix, 7, "decimal"), `Prix suggéré pour une ${esc(typeNom)}${proches.length ? " près de " + esc(a.lieu.nom) : ""} : ${chf(suggere)}. Tu peux le changer.`)}
          <p class="k-notice" id="gain" aria-live="polite"></p>
          ${radios("mode", "Réservations", [["immediate", "Réservation immédiate", "Le locataire réserve sans attendre ta réponse."], ["demande", "Sur demande", "Tu acceptes ou refuses chaque demande."]], a.mode)}
          <div id="zone-delai"${a.mode === "demande" ? "" : " hidden"}>${champ("delai", "Ton délai de réponse", liste("delai", [[2, "2 heures"], [4, "4 heures"], [8, "8 heures"], [24, "24 heures"]], a.delai), "Sans réponse dans ce délai, la demande s'annule seule, sans frais pour le locataire.")}</div>
          <h2 class="t-3">Les règles</h2>
          ${champ("kmJour", "Kilomètres inclus par jour", liste("kmJour", KM_JOUR, a.kmJour), `C'est la distance que tu laisses parcourir. Au-delà, le locataire paie ${chf(P.BAREME.prixKmSupplementaire)} par kilomètre en plus.`)}
          ${champ("ageMin", "Âge minimum du conducteur", liste("ageMin", AGES_MIN.map((n) => [n, n + " ans"]), a.ageMin))}
          ${coche("animaux", "Animaux acceptés", a.animaux)}
          ${coche("etranger", "Sortie à l'étranger autorisée", a.etranger)}
          <button class="k-btn block">Voir l'aperçu de l'annonce</button>
        </form></section>`, true);
      const gain = () => {
        const c = centimes($("#prix").value);
        const bon = !Number.isNaN(c) && c >= PRIX_JOUR_MIN && c <= PRIX_JOUR_MAX;
        $("#gain").innerHTML = ic("info") + (bon
          ? `<span>Tu reçois <b>${chf(c)}</b> par jour loué. Le locataire paie ${chf(P.calculer({ prixJour: c, caution: 0 }, UN_JOUR[0], UN_JOUR[1]).total)} pour un jour : l'assurance et les frais de service s'ajoutent à ton prix.</span>`
          : `<span>Écris ton prix pour voir ce que tu reçois et ce que paie le locataire.</span>`);
      };
      formulaire(["prix", "mode", "delai", "kmJour", "ageMin"], () => {
        a.prix = $("#prix").value; a.mode = choisi("mode"); a.delai = $("#delai").value; a.kmJour = $("#kmJour").value; a.ageMin = $("#ageMin").value;
        a.animaux = $("#animaux").checked; a.etranger = $("#etranger").checked;
        $("#zone-delai").hidden = a.mode !== "demande";
        gain();
      });
      gain();
      return;
    }

    /* aperçu */
    const v = annonceVersVoiture(a);
    /* Pas encore sur Karly : le bouton publie. Déjà publiée : il enregistre les changements. */
    const brouillon = a.statut === "brouillon" || !a.synchroLe;
    const equipements = EQUIPEMENTS.reduce((tous, [, choix]) => tous.concat(choix), []).filter(([x]) => a.equipements.includes(x)).map(([, nom]) => nom);
    const aQui = a.appartient === "entreprise" ? "Voiture d'une entreprise : l'annonce te présente comme professionnel."
      : a.appartient === "autre" ? "Propriétaire de la voiture : " + String(a.precision).trim() + "."
      : "Voiture d'un particulier.";
    afficher(`<section class="page etroit">${tete}
      <h1 class="t-1" id="titre" tabindex="-1">Vérifie ton annonce</h1>
      <p>Voici ce que verront les locataires dans la recherche.</p>
      <div class="k-car grand">${corpsCarte(v, esc(ouEst(v)), P.calculer(v, UN_JOUR[0], UN_JOUR[1]), "pour un jour")}</div>
      ${galerieVoiture(v)}
      <ul class="points">
        <li>${ic("check")}<span>${v.places} places · boîte ${esc(v.boite)} · ${esc(v.energie)} · ${fmtKm(entier(a.km, 0, 999999))} · ${esc((PNEUS.find(([x]) => x === a.pneus) || ["", "", ""])[2].toLowerCase())}</span></li>
        <li>${ic("star")}<span>${equipements.length ? "<b>Équipements</b> : " + esc(equipements.join(", ")) + "." : "Aucun équipement coché."}</span></li>
        ${v.description ? `<li>${ic("chat")}<span class="description">${esc(v.description)}</span></li>` : ""}
        <li>${ic("pin")}<span><b>${esc(ouEst(v))}</b>. Après la confirmation, le locataire reçoit l'adresse : ${esc(String(a.adresse).trim())}${a.lieu.npa ? ", " + esc(a.lieu.npa) : ","} ${esc(a.lieu.nom)}.</span></li>
        <li>${ic("key")}<span><b>${esc(CLES[v.cles])}</b></span></li>
        <li>${ic(v.mode === "immediate" ? "bolt" : "clock")}<span>${v.mode === "immediate" ? "Réservation immédiate : le locataire réserve sans attendre ta réponse." : `Sur demande : tu réponds sous ${v.delaiReponseH} h.`}</span></li>
        <li>${ic("road")}<span>${v.kmParJour === "illimite" ? "Kilomètres illimités." : `${v.kmParJour} km inclus par jour de location.`}</span></li>
        <li>${ic("card")}<span>Tu reçois <b>${chf(v.prixJour)}</b> par jour loué.</span></li>
        <li>${ic("lock")}<span>Caution de ${chf(v.caution)} demandée au locataire pour la durée de la location.</span></li>
        <li>${ic("user")}<span>Âge minimum : ${v.ageMin} ans. ${v.animaux ? "Animaux acceptés." : "Animaux non acceptés."} ${v.etranger ? "Sortie à l'étranger autorisée." : "La voiture reste en Suisse."}</span></li>
        <li>${ic("shield")}<span>${esc(aQui)}</span></li>
      </ul>
      <p class="k-notice">${ic("info")}<span>${TEST ? "Phase de test : ta voiture sera visible par tous les membres de Karly, qui pourront la réserver et t'écrire. Les réservations sont acceptées d'office. Aucune vérification n'est demandée pour l'instant." : "La mise en ligne n'est pas encore ouverte aux locataires : ta voiture apparaît dans la recherche sur cet appareil seulement. La vérification du propriétaire (identité, permis de circulation, compte pour les versements) se fera ici avant l'ouverture."}</span></p>
      <div id="err"></div>
      <button class="k-btn block" id="publier">${brouillon ? "Publier ma voiture" : "Enregistrer mon annonce"}</button>
    </section>`, true);
    $("#publier").addEventListener("click", async () => {
      const bouton = $("#publier");
      if (bouton.getAttribute("aria-busy") === "true") return;
      $("#err").innerHTML = "";
      /* Les photos de l'appareil partent sur le serveur, dans le même ordre ; celles retirées y sont effacées. */
      let locales = null;
      try { locales = await S.lirePhotos("voiture|" + a.id + "|"); } catch (e) { locales = null; }
      if (moi !== jeton) return;
      if (!locales) { $("#err").innerHTML = erreur("Les photos ne se lisent pas sur cet appareil. Ouvre Karly dans une fenêtre normale, puis réessaie."); return; }
      const photos = [];
      for (let k = 0; k < PHOTOS_MAX; k++) {
        const x = locales.find((y) => y.cle === "voiture|" + a.id + "|" + k);
        photos.push(x ? x.blob : null);
      }
      if (!photos[0]) { $("#err").innerHTML = erreur("La photo principale manque sur cet appareil. Ajoute-la à l'étape des photos."); return; }
      const statut = a.statut === "en_pause" ? "en_pause" : "en_ligne";
      const ligne = { id: a.id, statut, modele: v.modele.slice(0, 80), marque: String(a.marque).trim(), nom_modele: String(a.modele).trim(),
        annee: v.annee, km: entier(a.km, 0, 999999), type: v.type, boite: v.boite, energie: v.energie, places: v.places,
        ville: a.lieu.nom, npa: String(a.lieu.npa || ""), lat: a.lieu.lat, lon: a.lieu.lon, quartier: v.quartier.slice(0, 40),
        cles: v.cles, prix_jour: v.prixJour, mode: v.mode, delai_h: v.mode === "demande" ? v.delaiReponseH : 0,
        age_min: v.ageMin, animaux: v.animaux, etranger: v.etranger, km_jour: v.kmParJour === "illimite" ? null : v.kmParJour,
        appartient: a.appartient, pneus: a.pneus, equipements: a.equipements.slice(), description: v.description,
        photos: photos.map((x, k) => (x && k > 0 ? k : 0)).filter(Boolean) };
      const prive = { plaque: plaqueNette(a.plaque), instructions: String(a.instructions || "").trim(), adresse: String(a.adresse || "").trim(),
        precision: a.appartient === "autre" ? String(a.precision || "").trim() : "" };
      occuper(bouton, true);
      const rep = await K.publierVoiture(ligne, photos, prive);
      occuper(bouton, false);
      if (rep.erreur) {
        if (moi === jeton) $("#err").innerHTML = erreur(rep.erreur === "session" ? phraseServeur("session") : "Ta voiture n'a pas pu être publiée. " + phraseServeur(rep.erreur));
        return;
      }
      if (brouillon) a.publieeLe = new Date().toISOString();
      Object.assign(a, { statut, synchroLe: rep.voiture.maj_le });
      sauver();
      rafraichirPartagees(true);
      toast(brouillon ? "Voiture en ligne : les membres de Karly peuvent la réserver" : "Annonce enregistrée");
      if (moi === jeton) location.hash = "#/ajouter/voitures";
    });
  }

  /* ================= COMMENT ÇA MARCHE, AIDE, CRÉDITS ================= */
  function vueComment() {
    const etapes = [
      ["Tu choisis", "Les voitures les plus proches s'affichent tout de suite, chacune avec son prix total pour tes dates, sa note et les kilomètres inclus."],
      ["Tu paies", "Réservation immédiate ou demande au propriétaire : c'est écrit sur la fiche de la voiture. Rien n'est débité avant la confirmation."],
      ["Tu pars", "Huit photos guidées au départ et au retour. Elles sont datées et tu peux les revoir quand tu veux."],
    ];
    const engagements = [
      ["Le prix affiché est le prix payé", "Assurance, frais et kilomètres inclus figurent dans le total avant de confirmer."],
      ["La caution revient seule", "Son montant, le moment où elle est bloquée et sa date de libération sont annoncés. Elle est rendue sans démarche."],
      ["Aucune option cochée d'avance", "Tu ajoutes ce que tu veux, et le total se met à jour sous tes yeux."],
      ["On explore sans compte", "Les documents ne sont demandés qu'au moment de réserver, et l'identité se vérifie avant le jour J."],
      ["Des photos qui font foi", "L'état des lieux fonctionne même sans réseau, dans un parking souterrain."],
      ["L'aide part de la location", "Pas de menu à fouiller : on demande de l'aide depuis la location concernée, et elle mène à une personne."],
    ];
    afficher(`<section class="page">
      <h1 class="t-1" id="titre" tabindex="-1">Comment ça marche</h1>
      <ol class="etapes">${etapes.map(([t, p], k) => `<li><span class="n" aria-hidden="true">${k + 1}</span><h2 class="t-3">${t}</h2><p>${p}</p></li>`).join("")}</ol>
      <h2 class="t-2">Ce que Karly s'engage à tenir</h2>
      <ul class="engagements">${engagements.map(([t, p]) => `<li><h3 class="t-4">${t}</h3><p>${p}</p></li>`).join("")}</ul>
      <a class="k-btn debut" href="#/">Trouver une voiture</a>
    </section>`);
  }

  function vueAideGenerale() {
    const actives = etat.reservations.filter((r) => ACTIVES.includes(r.statut)).sort((a, b) => new Date(a.debut) - new Date(b.debut));
    afficher(`<section class="page etroit">
      <h1 class="t-1" id="titre" tabindex="-1">Aide</h1>
      ${actives.length ? `<p>Choisis la location concernée : l'aide s'ouvre avec ses informations.</p>
        <ul class="liste">${actives.map((r) => `<li><a class="k-car" href="#/location/${esc(r.id)}/aide">${visuel(r.voiture, "pic")}
          <span class="mid"><b class="nom">${esc(r.voiture.modele)}</b><span class="ou">${esc(quand(r.debut))} → ${esc(quand(r.fin))}</span>${badgeStatut(r.statut)}</span>${ic("next")}</a></li>`).join("")}</ul>`
        : `<p>L'aide s'ouvre depuis la location concernée. Tu n'as pas de location en cours ou à venir.</p>`}
      <h2 class="t-3">Une question avant de louer</h2>
      <p>La page <a href="#/comment">Comment ça marche</a> explique le prix, la caution et l'état des lieux.</p>
    </section>`);
  }

  async function vueCredits(moi) {
    ecranChargement("Chargement des crédits…");
    let credits;
    try {
      const rep = await fetch("donnees/credits.json");
      if (!rep.ok) throw new Error("réponse " + rep.status);
      credits = await rep.json();
    } catch (e) {
      if (moi === jeton) ecranErreur("Les crédits ne s'affichent pas", navigator.onLine === false ? "Tu es hors ligne. Réessaie quand le réseau sera là." : "Le chargement a échoué. Vérifie ta connexion, puis réessaie.");
      return;
    }
    if (moi !== jeton) return;
    const lien = (url, texte) => (/^https:\/\//.test(url || "") ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(texte)}</a>` : esc(texte));
    afficher(`<section class="page etroit">
      <h1 class="t-1" id="titre" tabindex="-1">Crédits</h1>
      <h2 class="t-3">Lieux</h2>
      <p>La liste des localités et des codes postaux de Suisse vient de ${lien("https://www.geonames.org/", "GeoNames")}, sous licence ${lien("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Elle a été regroupée par localité.</p>
      <h2 class="t-3">Lecture du permis de circulation</h2>
      <p>Le permis se lit sur ton appareil grâce à ${lien("https://github.com/naptha/tesseract.js", "Tesseract.js")}, sous licence ${lien("https://www.apache.org/licenses/LICENSE-2.0", "Apache 2.0")}.</p>
      <h2 class="t-3">Photos</h2>
      <p>Les photos des voitures viennent de Wikimedia Commons. Elles ont été recadrées.</p>
      <dl class="fiche-liste">${credits.map((c) => `<div><dt>${esc(c.modele)}</dt><dd>${esc(c.auteur)} · ${lien(c.licenceUrl, c.licence)}<br>${lien(c.source, "Voir la photo d'origine")}</dd></div>`).join("")}</dl>
    </section>`);
  }

  function vueIntrouvable(texte) {
    afficher(`<section class="page"><div class="k-vide"><h1 class="t-2" id="titre" tabindex="-1">Page introuvable</h1><p class="muted">${esc(texte || "Cette page n'existe pas.")}</p>
      <a class="k-btn" href="#/">Trouver une voiture</a></div></section>`);
  }

  /* ================= navigation ================= */
  function chemin() { return decouper(location.hash); }
  function decouper(hash) { return hash.replace(/^#\/?/, "").split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } }); }

  function pastille() {
    const p = document.getElementById("pastille");
    const c = S.lire().compte;
    p.innerHTML = c && c.prenom ? `<span aria-hidden="true">${esc(c.prenom.trim().slice(0, 1).toUpperCase())}</span>` : ic("user");
  }

  /* Le bouton du haut : « Louer ma voiture » tant qu'aucune voiture n'est en ligne, « Mes voitures » ensuite. */
  function boutonProprietaire() {
    const b = document.querySelector(".top .louer");
    if (!b) return;
    /* En ligne veut dire visible des autres membres : publiée sur le serveur, et rien ne manque à l'annonce. */
    const enLigne = etat.voitures.some((a) => a.statut === "en_ligne" && a.synchroLe && !etapeManquante(a));
    b.textContent = enLigne ? "Mes voitures" : "Louer ma voiture";
    b.setAttribute("href", enLigne ? "#/ajouter/voitures" : "#/ajouter");
  }

  function rendre() {
    const moi = ++jeton;
    const c = chemin();
    mettreAJourStatuts();
    boutonProprietaire();
    surExemple = null;
    livrerExemples();
    const onglet = ONGLETS[(c[0] === "inscription" || c[0] === "mot-de-passe" ? c[2] : c[0] === "connexion" ? c[1] : c[0]) || ""];
    $$("[data-onglet]").forEach((a) => { if (a.dataset.onglet === onglet) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    const d = document.getElementById("dialogue");
    if (d && d.open) d.close("non");
    fermerMenu();

    if (!c.length) vueRechercher(moi);
    else if (c[0] === "voiture" && c.length === 2) vueVoiture(moi, c[1]);
    else if (c[0] === "reserver" && c.length <= 3 && c[1]) vueReserver(moi, c[1], c[2]);
    else if (c[0] === "locations" && c.length <= 2) vueLocations(c[1]);
    else if (c[0] === "inscription") vueInscription(c[1], c.slice(2));
    else if (c[0] === "connexion") vueConnexion(c.slice(1));
    else if (c[0] === "mot-de-passe") vueMotDePasse(c[1], c.slice(2));
    else if (c[0] === "location" && c.length === 2) vueLocation(moi, c[1]);
    else if (c[0] === "location" && c.length === 4 && c[2] === "etat") vueEtat(moi, c[1], c[3]);
    else if (c[0] === "location" && c.length === 3 && c[2] === "aide") vueAide(c[1]);
    else if (c[0] === "profil" && c.length === 1) vueProfil();
    else if (c[0] === "messages" && c.length === 1) vueMessages();
    else if (c[0] === "messages" && c.length === 2) vueConversation(moi, c[1]);
    else if (c[0] === "ajouter" && c.length === 1) vueAjouter();
    else if (c[0] === "ajouter" && c.length === 2 && c[1] === "compte") vueAjouterCompte();
    else if (c[0] === "ajouter" && c.length === 2 && c[1] === "voitures") vueMesVoitures();
    else if (c[0] === "ajouter" && c[1] === "voiture" && c[2] && c.length <= 4) vueAnnonce(moi, c[2], c[3]);
    else if (c[0] === "comment" && c.length === 1) vueComment();
    else if (c[0] === "aide" && c.length === 1) vueAideGenerale();
    else if (c[0] === "credits" && c.length === 1) vueCredits(moi);
    else vueIntrouvable();

    window.scrollTo(0, 0);
  }

  function reseau() { document.getElementById("horsligne").hidden = navigator.onLine !== false; }

  /* ---------- menu ---------- */
  const ONGLETS = { "": "rechercher", voiture: "rechercher", reserver: "rechercher", locations: "locations", location: "locations", messages: "messages", ajouter: "ajouter", profil: "profil" };
  const menu = document.getElementById("menu");
  function fermerMenu() { if (menu.open) menu.close(); }
  $("#ouvrir-menu").addEventListener("click", () => { if (!menu.open) menu.showModal(); });
  $("#fermer-menu").addEventListener("click", fermerMenu);
  /* Un clic à côté du panneau le ferme ; un lien aussi, même s'il mène à l'écran déjà affiché. */
  menu.addEventListener("click", (e) => { if (e.target === menu || e.target.closest("a")) fermerMenu(); });

  window.addEventListener("hashchange", () => { navigue = true; rendre(); });
  window.addEventListener("online", reseau);
  window.addEventListener("offline", reseau);
  /* Une demande peut expirer pendant que l'écran reste ouvert. */
  setInterval(() => { const c = chemin(); if (mettreAJourStatuts() && (c[0] === "locations" || (c[0] === "location" && c.length === 2))) rendre(); }, 30000);

  pastille();
  reseau();
  rendre();
  programmerExemples();
  /* La session peut se fermer sans qu'on l'ait demandé : dans un autre onglet, ou parce que le compte a été supprimé. */
  K.surDeconnexion(() => { if (oublierCompte()) rendre(); });
  synchroniser();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* l'app marche aussi sans */ });
  }
})();
