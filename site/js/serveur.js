/* Karly · ce que l'app demande au serveur (Supabase) : le compte, le profil, et pour la phase de test
   les voitures en ligne avec leurs photos, les réservations et les messages entre membres.
   Restent sur l'appareil (stockage.js) : les brouillons d'annonce, le permis de circulation, la plaque,
   les photos d'état des lieux et les voitures d'exemple.
   Chaque fonction renvoie une promesse qui ne rejette jamais : { erreur: "code" } en cas d'échec.
   Les codes d'erreur sont traduits en phrases dans app.js. */
(function (root) {
  "use strict";

  const C = root.KarlyConfig || {};
  const CLE_SESSION = "karly.session";
  let client = null;
  /* Sur un réseau qui ne répond plus, une requête ne reste pas en attente sans fin : elle échoue comme une coupure.
     Une lecture abandonne après 15 secondes ; un envoi (photos comprises) a droit à une minute. */
  function avecDelai(adresse, options) {
    const o = Object.assign({}, options);
    const lecture = !o.method || /^(GET|HEAD)$/i.test(o.method);
    const minuterie = new AbortController();
    const arret = setTimeout(() => minuterie.abort(), lecture ? 15000 : 60000);
    if (o.signal) {
      if (o.signal.aborted) minuterie.abort();
      else o.signal.addEventListener("abort", () => minuterie.abort(), { once: true });
    }
    o.signal = minuterie.signal;
    return fetch(adresse, o).finally(() => clearTimeout(arret));
  }
  try {
    if (root.supabase && C.supabaseUrl && C.supabaseCle) {
      client = root.supabase.createClient(C.supabaseUrl, C.supabaseCle, {
        /* L'app navigue avec l'adresse (#/…) : le client ne doit pas y chercher de session. */
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CLE_SESSION },
        global: { fetch: avecDelai },
      });
    }
  } catch (e) { client = null; }

  const ABSENT = { erreur: "indisponible" };

  /* Réduit les erreurs du serveur à quelques cas que l'app sait expliquer. */
  function code(e) {
    if (!e) return "autre";
    const c = String(e.code || ""), m = String(e.message || ""), s = Number(e.status) || 0;
    /* Le serveur a répondu par une panne (500 et plus) : ce n'est pas la connexion de la personne. */
    if (s >= 500) return "autre";
    if (e.name === "AuthRetryableFetchError" || e.name === "AbortError" || /failed to fetch|networkerror|load failed|network request failed|aborted/i.test(m)) return "reseau";
    if (c === "over_email_send_rate_limit" || c === "over_request_rate_limit" || s === 429) return "trop";
    if (c === "weak_password") return "mdp-faible";
    if (c === "same_password") return "mdp-identique";
    if (c === "email_address_invalid" || c === "validation_failed") return "email-invalide";
    if (c === "email_address_not_authorized") return "email-refuse";
    if (c === "user_already_exists" || c === "email_exists") return "existe";
    if (c === "otp_expired") return "code";
    if (c === "invalid_credentials") return "identifiants";
    if (c === "email_not_confirmed") return "non-confirme";
    if (c === "signup_disabled" || c === "email_provider_disabled") return "ferme";
    if (m === "age_minimum") return "age";
    if (m === "deja_reservee" || c === "23P01") return "deja-reservee";
    if (m === "voiture_introuvable") return "voiture-introuvable";
    if (m === "dates_invalides") return "dates";
    if (m === "trop_vite") return "trop";
    if (m === "changement_refuse" || m === "reservation_introuvable" || m === "conversation_introuvable") return "refuse";
    if (c === "session_not_found" || c === "refresh_token_not_found" || c === "bad_jwt" || c === "28000" || c === "PGRST301" || c === "PGRST302" || e.name === "AuthSessionMissingError" || s === 401) return "session";
    return "autre";
  }
  /* Appelle le serveur et ne laisse jamais passer une exception. */
  async function demander(action) {
    if (!client) return ABSENT;
    try { return await action(); } catch (e) { return { erreur: code(e) }; }
  }

  /* ---------- compte ---------- */
  /* suite : "code" (un code part par e-mail) ou "connecte" (le serveur ne demande pas de confirmation). */
  function inscrire(email, motDePasse) {
    return demander(async () => {
      const { data, error } = await client.auth.signUp({ email, password: motDePasse });
      if (error) return { erreur: code(error) };
      if (data.session) return { suite: "connecte" };
      /* Adresse déjà inscrite et confirmée : le serveur répond sans erreur, mais sans identité. */
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) return { erreur: "existe" };
      return { suite: "code" };
    });
  }
  function confirmer(email, jeton) {
    return demander(async () => {
      const { data, error } = await client.auth.verifyOtp({ email, token: jeton, type: "email" });
      if (error) return { erreur: code(error) };
      return data.session ? { ok: true } : { erreur: "code" };
    });
  }
  function renvoyer(email) {
    return demander(async () => {
      const { error } = await client.auth.resend({ type: "signup", email });
      return error ? { erreur: code(error) } : { ok: true };
    });
  }
  function connecter(email, motDePasse) {
    return demander(async () => {
      const { error } = await client.auth.signInWithPassword({ email, password: motDePasse });
      return error ? { erreur: code(error) } : { ok: true };
    });
  }
  /* Ne ferme que la session de cet appareil. Elle est retirée de l'appareil même sans réseau :
     le serveur, lui, ne l'apprend que s'il répond, d'où l'erreur ignorée. */
  function deconnecter() {
    return demander(async () => { await client.auth.signOut({ scope: "local" }); return { ok: true }; });
  }

  /* ---------- mot de passe oublié ---------- */
  function demanderCodeMotDePasse(email) {
    return demander(async () => {
      const { error } = await client.auth.resetPasswordForEmail(email);
      return error ? { erreur: code(error) } : { ok: true };
    });
  }
  function confirmerCodeMotDePasse(email, jeton) {
    return demander(async () => {
      const { data, error } = await client.auth.verifyOtp({ email, token: jeton, type: "recovery" });
      if (error) return { erreur: code(error) };
      return data.session ? { ok: true } : { erreur: "code" };
    });
  }
  function changerMotDePasse(motDePasse) {
    return demander(async () => {
      const { error } = await client.auth.updateUser({ password: motDePasse });
      /* Le même mot de passe qu'avant : il est bien celui que la personne vient de choisir. */
      if (error && code(error) !== "mdp-identique") return { erreur: code(error) };
      return { ok: true };
    });
  }

  /* ---------- session et profil ---------- */
  /* { membre: { id, email } }, ou { membre: null } si personne n'est connecté sur cet appareil.
     { erreur } si on ne peut pas le savoir (réseau absent au moment de renouveler la session). */
  function session() {
    return demander(async () => {
      const { data, error } = await client.auth.getSession();
      if (error) return { erreur: code(error) };
      const u = data.session && data.session.user;
      return { membre: u ? { id: u.id, email: u.email || "" } : null };
    });
  }
  /* Le profil du membre connecté. `complet` est faux tant que l'inscription n'est pas terminée. */
  function lireProfil() {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const [pub, prive] = await Promise.all([
        client.from("profils").select("prenom").eq("id", s.membre.id).maybeSingle(),
        client.from("profils_prives").select("nom,naissance,usage").eq("id", s.membre.id).maybeSingle(),
      ]);
      if (pub.error) return { erreur: code(pub.error) };
      if (prive.error) return { erreur: code(prive.error) };
      const p = { id: s.membre.id, email: s.membre.email,
        prenom: (pub.data && pub.data.prenom) || "", nom: (prive.data && prive.data.nom) || "",
        naissance: (prive.data && prive.data.naissance) || "", usage: (prive.data && prive.data.usage) || "" };
      p.complet = !!(p.prenom && p.nom && p.naissance && p.usage);
      return { profil: p };
    });
  }
  /* p : { prenom, nom, naissance: "AAAA-MM-JJ", usage }. Renvoie aussi l'identifiant et l'e-mail du membre. */
  function enregistrerProfil(p) {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const { error } = await client.rpc("enregistrer_profil", { p_prenom: p.prenom, p_nom: p.nom, p_naissance: p.naissance, p_usage: p.usage });
      return error ? { erreur: code(error) } : { ok: true, id: s.membre.id, email: s.membre.email };
    });
  }
  /* Supprime le compte et tout ce qui lui est rattaché sur le serveur, puis ferme la session. */
  function supprimerCompte() {
    return demander(async () => {
      const { error } = await client.rpc("supprimer_mon_compte");
      if (error) return { erreur: code(error) };
      try { await client.auth.signOut({ scope: "local" }); } catch (e) { /* le compte n'existe plus */ }
      /* Si le réseau a manqué juste là, la session d'un compte supprimé ne doit pas rester sur l'appareil. */
      try { root.localStorage.removeItem(CLE_SESSION); } catch (e) { /* rien à retirer */ }
      return { ok: true };
    });
  }

  /* ---------- voitures en ligne (phase de test) ---------- */
  const COLONNES_VOITURE = "id,proprietaire,statut,modele,marque,nom_modele,annee,km,type,boite,energie,places,ville,npa,lat,lon,quartier,cles,prix_jour,mode,delai_h,"
    + "age_min,animaux,etranger,km_jour,appartient,pneus,equipements,description,photos,cree_le,maj_le";
  /* Une voiture a jusqu'à 8 photos : la principale (0), puis les autres (1 à 7). */
  const PHOTOS_MAX = 8;
  /* L'adresse publique d'une photo de voiture : k vaut 0 pour la photo principale, de 1 à 7 pour les autres. */
  function photoVoiture(proprietaire, id, k, version) {
    return C.supabaseUrl + "/storage/v1/object/public/voitures/" + encodeURIComponent(proprietaire) + "/" + encodeURIComponent(id) + "/" + k + ".jpg"
      + (version ? "?v=" + encodeURIComponent(version) : "");
  }
  /* Ajoute à chaque voiture le prénom de son propriétaire. */
  async function avecPrenoms(lignes) {
    const ids = Array.from(new Set(lignes.map((v) => v.proprietaire)));
    if (!ids.length) return lignes;
    const { data, error } = await client.from("profils").select("id,prenom").in("id", ids);
    if (error) throw error;
    const prenoms = new Map((data || []).map((p) => [p.id, p.prenom]));
    return lignes.map((v) => Object.assign(v, { prenom: prenoms.get(v.proprietaire) || "" }));
  }
  /* Toutes les voitures en ligne, de tous les membres. */
  function voituresEnLigne() {
    return demander(async () => {
      const { data, error } = await client.from("voitures").select(COLONNES_VOITURE).eq("statut", "en_ligne").limit(500);
      if (error) return { erreur: code(error) };
      return { voitures: await avecPrenoms(data || []) };
    });
  }
  /* Les voitures du membre connecté, en ligne ou en pause. */
  function mesVoitures() {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const { data, error } = await client.from("voitures").select(COLONNES_VOITURE).eq("proprietaire", s.membre.id);
      if (error) return { erreur: code(error) };
      const prive = await client.from("voitures_privees").select("id,plaque,instructions,adresse,precision").eq("proprietaire", s.membre.id);
      if (prive.error) return { erreur: code(prive.error) };
      const infos = new Map((prive.data || []).map((x) => [x.id, x]));
      return { voitures: (data || []).map((v) => {
        const x = infos.get(v.id) || {};
        return Object.assign(v, { plaque: x.plaque || "", instructions: x.instructions || "", adresse: x.adresse || "", precision: x.precision || "" });
      }) };
    });
  }
  /* Publie ou met à jour une voiture. photos : les 8 places de photos, chacune un Blob à envoyer ou null (la photo est alors effacée du serveur).
     prive : { plaque, instructions, adresse, precision }, que seul le propriétaire peut lire. */
  function publierVoiture(v, photos, prive) {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const absentes = [];
      for (let k = 0; k < PHOTOS_MAX; k++) {
        const chemin = s.membre.id + "/" + v.id + "/" + k + ".jpg";
        if (photos[k] instanceof Blob) {
          const { error } = await client.storage.from("voitures").upload(chemin, photos[k], { upsert: true, contentType: "image/jpeg", cacheControl: "60" });
          if (error) return { erreur: code(error) };
        } else if (k > 0) absentes.push(chemin);
      }
      /* Une photo retirée de l'annonce ne reste pas sur le serveur. Un fichier qui n'existe pas est ignoré. */
      if (absentes.length) await client.storage.from("voitures").remove(absentes);
      const ligne = Object.assign({}, v, { proprietaire: s.membre.id });
      const { data, error } = await client.from("voitures").upsert(ligne).select(COLONNES_VOITURE).single();
      if (error) return { erreur: code(error) };
      const x = prive || {};
      const p = await client.from("voitures_privees").upsert({ id: v.id, proprietaire: s.membre.id, plaque: x.plaque || "", instructions: x.instructions || "",
        adresse: x.adresse || "", precision: x.precision || "" });
      return p.error ? { erreur: code(p.error) } : { voiture: data };
    });
  }
  function changerStatutVoiture(id, statut) {
    return demander(async () => {
      const { data, error } = await client.from("voitures").update({ statut }).eq("id", id).select("id");
      if (error) return { erreur: code(error) };
      return data && data.length ? { ok: true } : { erreur: "refuse" };
    });
  }
  function supprimerVoiture(id) {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const { error } = await client.from("voitures").delete().eq("id", id);
      if (error) return { erreur: code(error) };
      await client.storage.from("voitures").remove(Array.from({ length: PHOTOS_MAX }, (_, k) => s.membre.id + "/" + id + "/" + k + ".jpg"));
      return { ok: true };
    });
  }

  /* ---------- réservations (phase de test : confirmées d'office) ---------- */
  function reserver(id, voiture, debut, fin, donnees) {
    return demander(async () => {
      const { data, error } = await client.rpc("reserver", { p_id: id, p_voiture: voiture, p_debut: debut, p_fin: fin, p_donnees: donnees });
      return error ? { erreur: code(error) } : { reservation: data };
    });
  }
  function suivreReservation(id, statut, suivi) {
    return demander(async () => {
      const { data, error } = await client.rpc("suivre_reservation", { p_id: id, p_statut: statut, p_suivi: suivi || {} });
      return error ? { erreur: code(error) } : { reservation: data };
    });
  }
  /* Les réservations où le membre connecté est locataire ou propriétaire, avec le prénom de l'autre. */
  function mesReservations() {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const { data, error } = await client.from("reservations").select("*").order("debut", { ascending: false }).limit(300);
      if (error) return { erreur: code(error) };
      const lignes = data || [];
      const autres = Array.from(new Set(lignes.map((r) => (r.locataire === s.membre.id ? r.proprietaire : r.locataire))));
      let prenoms = new Map();
      if (autres.length) {
        const p = await client.from("profils").select("id,prenom").in("id", autres);
        if (p.error) return { erreur: code(p.error) };
        prenoms = new Map((p.data || []).map((x) => [x.id, x.prenom]));
      }
      return { moi: s.membre.id, reservations: lignes.map((r) => Object.assign(r, { prenomAutre: prenoms.get(r.locataire === s.membre.id ? r.proprietaire : r.locataire) || "" })) };
    });
  }
  /* Les dates déjà prises d'une voiture en ligne. */
  function creneauxPris(voiture) {
    return demander(async () => {
      const { data, error } = await client.rpc("creneaux_pris", { p_voiture: voiture });
      return error ? { erreur: code(error) } : { creneaux: data || [] };
    });
  }

  /* ---------- messages entre membres ---------- */
  function conversations() {
    return demander(async () => {
      const s = await session();
      if (s.erreur) return s;
      if (!s.membre) return { erreur: "session" };
      const { data, error } = await client.from("conversations").select("*").order("dernier_le", { ascending: false }).limit(200);
      if (error) return { erreur: code(error) };
      const lignes = data || [];
      const autres = Array.from(new Set(lignes.map((c) => (c.locataire === s.membre.id ? c.proprietaire : c.locataire))));
      let prenoms = new Map();
      if (autres.length) {
        const p = await client.from("profils").select("id,prenom").in("id", autres);
        if (p.error) return { erreur: code(p.error) };
        prenoms = new Map((p.data || []).map((x) => [x.id, x.prenom]));
      }
      return { moi: s.membre.id, conversations: lignes.map((c) => Object.assign(c, { prenomAutre: prenoms.get(c.locataire === s.membre.id ? c.proprietaire : c.locataire) || "" })) };
    });
  }
  function messagesDe(conversation) {
    return demander(async () => {
      const { data, error } = await client.from("messages").select("id,auteur,texte,cree_le").eq("conversation", conversation).order("id").limit(500);
      return error ? { erreur: code(error) } : { messages: data || [] };
    });
  }
  /* Dans une conversation existante, ou en ouvrant celle d'une voiture (le membre est alors le locataire). */
  function envoyerMessage(texte, conversation, voiture) {
    return demander(async () => {
      const { data, error } = await client.rpc("envoyer_message", { p_texte: texte, p_conversation: conversation || null, p_voiture: conversation ? null : voiture });
      return error ? { erreur: code(error) } : { message: data };
    });
  }
  function ouvrirConversation(reservation) {
    return demander(async () => {
      const { data, error } = await client.rpc("ouvrir_conversation", { p_reservation: reservation });
      return error ? { erreur: code(error) } : { conversation: data };
    });
  }
  function marquerLue(conversation) {
    return demander(async () => {
      const { error } = await client.rpc("marquer_lue", { p_conversation: conversation });
      return error ? { erreur: code(error) } : { ok: true };
    });
  }
  function archiverConversation(conversation, archivee) {
    return demander(async () => {
      const { error } = await client.rpc("archiver_conversation", { p_conversation: conversation, p_archivee: archivee });
      return error ? { erreur: code(error) } : { ok: true };
    });
  }

  /* Prévient quand la session se ferme sans que l'app l'ait demandé (autre onglet, session révoquée). */
  function surDeconnexion(action) {
    if (!client) return;
    client.auth.onAuthStateChange((evenement) => { if (evenement === "SIGNED_OUT") setTimeout(action, 0); });
  }

  root.KarlyServeur = { pret: () => !!client, inscrire, confirmer, renvoyer, connecter, deconnecter,
    demanderCodeMotDePasse, confirmerCodeMotDePasse, changerMotDePasse, session, lireProfil, enregistrerProfil, supprimerCompte, surDeconnexion,
    photoVoiture, voituresEnLigne, mesVoitures, publierVoiture, changerStatutVoiture, supprimerVoiture,
    reserver, suivreReservation, mesReservations, creneauxPris,
    conversations, messagesDe, envoyerMessage, ouvrirConversation, marquerLue, archiverConversation };
})(window);
