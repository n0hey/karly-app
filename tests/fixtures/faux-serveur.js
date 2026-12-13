/* Karly · un faux serveur pour les tests, à la place de site/js/serveur.js.
   Il garde tout en mémoire, dans la page : un membre connecté (Léa), un autre membre (Paul) qui a mis une voiture en ligne.
   Le test peut faire répondre Paul avec window.fauxServeur.repondre(texte), ou rendre le serveur injoignable avec window.fauxServeur.panne = true. */
(function () {
  "use strict";
  const MOI = { id: "essai", email: "lea@exemple.ch", prenom: "Léa", nom: "Rochat", naissance: "1990-05-01", usage: "les_deux" };
  const PAUL = "paul";
  const voitures = [{ id: "mpaul", proprietaire: PAUL, prenom: "Paul", statut: "en_ligne", modele: "Peugeot 208 de Paul", annee: 2019, km: 50000, type: "citadine",
    boite: "manuelle", energie: "Essence", places: 5, ville: "Lausanne", npa: "1006", lat: 46.508, lon: 6.627, quartier: "Ouchy", cles: "main",
    prix_jour: 6000, mode: "demande", delai_h: 12, age_min: 21, animaux: false, etranger: false, km_jour: 150, marque: "Peugeot", nom_modele: "208",
    appartient: "particulier", pneus: "hiver", equipements: ["clim", "bluetooth"], description: "Propre et économique.", photos: [1, 2],
    cree_le: "2026-12-01T10:00:00.000Z", maj_le: "2026-12-01T10:00:00.000Z" }];
  const conversations = [], messages = [], reservations = [];
  let numero = 0;
  const f = {
    panne: false,
    reservations,
    repondre(texte) {
      const c = conversations[0];
      const m = { id: ++numero, conversation: c.id, auteur: PAUL, texte, cree_le: new Date().toISOString() };
      messages.push(m);
      Object.assign(c, { dernier_texte: texte, dernier_auteur: PAUL, dernier_le: m.cree_le });
    },
  };
  const rep = (x) => new Promise((ok) => setTimeout(() => ok(f.panne ? { erreur: "reseau" } : x), 20));
  const copie = (x) => JSON.parse(JSON.stringify(x));
  window.fauxServeur = f;
  window.KarlyServeur = {
    pret: () => true,
    surDeconnexion() {},
    session: () => rep({ membre: { id: MOI.id, email: MOI.email } }),
    lireProfil: () => rep({ profil: Object.assign({ complet: true }, MOI) }),
    photoVoiture: () => "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    voituresEnLigne: () => rep({ voitures: copie(voitures.filter((v) => v.statut === "en_ligne")) }),
    mesVoitures: () => rep({ voitures: [] }),
    creneauxPris: (v) => rep({ creneaux: reservations.filter((r) => r.voiture === v && r.statut !== "annulee").map((r) => ({ debut: r.debut, fin: r.fin })) }),
    reserver(id, voiture, debut, fin, donnees) {
      if (f.panne) return rep({});
      const r = { id, voiture, locataire: MOI.id, proprietaire: PAUL, debut, fin, statut: "confirmee", donnees, suivi: {}, cree_le: new Date().toISOString() };
      reservations.push(r);
      return rep({ reservation: copie(r) });
    },
    suivreReservation: () => rep({ ok: true }),
    mesReservations: () => rep({ moi: MOI.id, reservations: copie(reservations).map((r) => Object.assign(r, { prenomAutre: "Paul" })) }),
    conversations: () => rep({ moi: MOI.id, conversations: copie(conversations).map((c) => Object.assign(c, { prenomAutre: "Paul" })) }),
    messagesDe: (c) => rep({ messages: copie(messages.filter((m) => m.conversation === c)) }),
    envoyerMessage(texte, conv, voiture) {
      if (f.panne) return rep({});
      let c = conversations.find((x) => x.id === conv || (!conv && x.voiture === voiture));
      if (!c) {
        const v = voitures.find((x) => x.id === voiture);
        if (!v) return rep({ erreur: "voiture-introuvable" });
        c = { id: "conv-" + (conversations.length + 1), voiture, voiture_modele: v.modele, locataire: MOI.id, proprietaire: PAUL, lu_locataire: null, lu_proprietaire: null,
          archivee_locataire: false, archivee_proprietaire: false, cree_le: new Date().toISOString() };
        conversations.push(c);
      }
      const m = { id: ++numero, conversation: c.id, auteur: MOI.id, texte, cree_le: new Date().toISOString() };
      messages.push(m);
      Object.assign(c, { dernier_texte: texte, dernier_auteur: MOI.id, dernier_le: m.cree_le, lu_locataire: m.cree_le });
      return rep({ message: copie(m) });
    },
    ouvrirConversation: () => rep({ conversation: conversations[0] ? conversations[0].id : null }),
    marquerLue(c) { const x = conversations.find((y) => y.id === c); if (x) x.lu_locataire = new Date().toISOString(); return rep({ ok: true }); },
    archiverConversation(c, a) { const x = conversations.find((y) => y.id === c); if (x) x.archivee_locataire = a; return rep({ ok: true }); },
  };
})();
