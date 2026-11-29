/* Karly · le seul endroit qui calcule un prix.
   La liste, la fiche, le récapitulatif et la fin de location passent tous par ici :
   c'est ce qui garantit que le prix affiché est le prix payé.

   Tous les montants sont en centimes (entiers). Les barèmes ci-dessous sont des
   exemples : les barèmes réels ne sont pas encore décidés (docs/plan-app.md, section 5). */
(function (root) {
  "use strict";

  const HEURE = 3600000;
  const JOUR = 24 * HEURE;

  const BAREME = {
    assuranceParJour: 1400,
    fraisServiceParJour: 800,
    kmInclusParJour: 100,
    prixKmSupplementaire: 60,
    conducteurSupplementaire: 1000,
    franchiseDeBase: 150000,
    annulationGratuiteHeures: 24,
    liberationCautionJours: 2,
    dureeMinimumHeures: 1,
    protections: {
      base: { nom: "Assurance de base", franchise: 150000, parJour: 0 },
      reduite: { nom: "Franchise réduite", franchise: 50000, parJour: 900 },
      zero: { nom: "Sans franchise", franchise: 0, parJour: 1800 },
    },
  };

  /* « CHF 184.50 », avec une apostrophe pour les milliers : « CHF 1'500.00 ». */
  function chf(centimes) {
    const negatif = centimes < 0;
    const abs = Math.abs(Math.round(centimes));
    const francs = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
    const reste = String(abs % 100).padStart(2, "0");
    return (negatif ? "− " : "") + "CHF " + francs + "." + reste;
  }

  /* Toute journée entamée compte : 33 heures font 2 jours. */
  function jours(debut, fin) {
    const duree = new Date(fin).getTime() - new Date(debut).getTime();
    if (!(duree > 0)) return 0;
    return Math.max(1, Math.ceil(duree / JOUR));
  }

  /* Vérifie les dates. Renvoie null si elles sont bonnes, sinon une phrase à afficher. */
  function erreurDates(debut, fin, maintenant) {
    const d = new Date(debut).getTime();
    const f = new Date(fin).getTime();
    const n = new Date(maintenant || Date.now()).getTime();
    if (Number.isNaN(d)) return "Choisis une date et une heure de départ.";
    if (Number.isNaN(f)) return "Choisis une date et une heure de retour.";
    if (d < n) return "Le départ est déjà passé. Choisis une heure à venir.";
    if (f <= d) return "Le retour doit être après le départ.";
    if (f - d < BAREME.dureeMinimumHeures * HEURE) return "Une location dure au moins 1 heure.";
    return null;
  }

  /* Les kilomètres que le propriétaire inclut par jour : un nombre, ou Infinity s'ils sont illimités.
     Une voiture qui ne dit rien garde le barème de base. */
  function kmParJour(voiture) {
    if (voiture && voiture.kmParJour === "illimite") return Infinity;
    const n = voiture ? Number(voiture.kmParJour) : NaN;
    return n > 0 ? Math.round(n) : BAREME.kmInclusParJour;
  }

  /* « 300 km inclus » ou « kilomètres illimités », pour un prix calculé. */
  function texteKm(prix) {
    return prix.kmIllimites ? "kilomètres illimités" : prix.kmInclus + " km inclus";
  }

  /* voiture : { prixJour, caution } en centimes, { kmParJour } en kilomètres ou "illimite".
     options : { protection: "base" | "reduite" | "zero", conducteur: booléen }. */
  function calculer(voiture, debut, fin, options) {
    const o = options || {};
    const n = jours(debut, fin);
    const protection = BAREME.protections[o.protection] || BAREME.protections.base;
    const parJour = kmParJour(voiture);
    const kmIllimites = parJour === Infinity;
    const kmInclus = kmIllimites ? null : n * parJour;
    const lignes = [];

    lignes.push({
      cle: "location",
      libelle: n + (n > 1 ? " jours à " : " jour à ") + chf(voiture.prixJour),
      montant: n * voiture.prixJour,
    });
    lignes.push({
      cle: "assurance",
      libelle: "Assurance, " + texteKm({ kmIllimites, kmInclus }),
      montant: n * BAREME.assuranceParJour,
    });
    if (protection.parJour > 0) {
      lignes.push({
        cle: "protection",
        libelle: protection.nom + (protection.franchise ? " à " + chf(protection.franchise) : ""),
        montant: n * protection.parJour,
      });
    }
    if (o.conducteur) {
      lignes.push({
        cle: "conducteur",
        libelle: "Conducteur supplémentaire",
        montant: BAREME.conducteurSupplementaire,
      });
    }
    lignes.push({
      cle: "service",
      libelle: "Frais de service",
      montant: n * BAREME.fraisServiceParJour,
    });

    const total = lignes.reduce((somme, l) => somme + l.montant, 0);
    const liberation = new Date(new Date(fin).getTime() + BAREME.liberationCautionJours * JOUR);

    return {
      jours: n,
      lignes,
      total,
      caution: voiture.caution,
      liberationCaution: liberation.toISOString(),
      kmInclus,
      kmIllimites,
      prixKmSupplementaire: BAREME.prixKmSupplementaire,
      franchise: protection.franchise,
      premierJour: voiture.prixJour + BAREME.assuranceParJour + protection.parJour + BAREME.fraisServiceParJour,
    };
  }

  /* Montant rendu si on annule maintenant.
     Plus de 24 h avant le départ : tout. Ensuite : tout sauf la première journée. */
  function remboursement(prix, debut, maintenant) {
    const reste = new Date(debut).getTime() - new Date(maintenant || Date.now()).getTime();
    if (reste >= BAREME.annulationGratuiteHeures * HEURE) return prix.total;
    return Math.max(0, prix.total - prix.premierJour);
  }

  /* Supplément pour les kilomètres au-delà de ceux inclus. Sans limite (kmInclus absent), il n'y en a pas. */
  function supplementKm(kmParcourus, kmInclus) {
    if (kmInclus == null) return { kmEnPlus: 0, montant: 0 };
    const enPlus = Math.max(0, Math.round(kmParcourus) - kmInclus);
    return { kmEnPlus: enPlus, montant: enPlus * BAREME.prixKmSupplementaire };
  }

  const api = { BAREME, chf, jours, erreurDates, kmParJour, texteKm, calculer, remboursement, supplementKm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KarlyPrix = api;
})(typeof window !== "undefined" ? window : globalThis);
