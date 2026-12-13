/* Karly · ce que l'app demande au serveur (Supabase) : le compte et le profil.
   Le reste (locations, messages, voitures, photos) vit encore sur l'appareil, dans stockage.js.
   Chaque fonction renvoie une promesse qui ne rejette jamais : { erreur: "code" } en cas d'échec.
   Les codes d'erreur sont traduits en phrases dans app.js. */
(function (root) {
  "use strict";

  const C = root.KarlyConfig || {};
  const CLE_SESSION = "karly.session";
  let client = null;
  try {
    if (root.supabase && C.supabaseUrl && C.supabaseCle) {
      client = root.supabase.createClient(C.supabaseUrl, C.supabaseCle, {
        /* L'app navigue avec l'adresse (#/…) : le client ne doit pas y chercher de session. */
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CLE_SESSION },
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
    if (e.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|load failed|network request failed/i.test(m)) return "reseau";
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
    if (c === "session_not_found" || c === "refresh_token_not_found" || c === "bad_jwt" || c === "28000" || c === "PGRST301" || c === "PGRST302" || e.name === "AuthSessionMissingError" || s === 401) return "session";
    return "autre";
  }
  /* Appelle le serveur et ne laisse jamais passer une exception. */
  async function demander(action) {
    if (!client) return ABSENT;
    try { return await action(); } catch (e) { return { erreur: code(e) }; }
  }

  /* ---------- compte ---------- */
  /* suite : "code" (un code part par e-mail) ou "connecte" (le serveur ne demande pas de confirmation).
     ancien : vrai si cette adresse avait déjà été inscrite sans être confirmée. Le serveur a alors gardé
     le mot de passe d'avant : il faudra lui donner le nouveau une fois le code accepté. */
  function inscrire(email, motDePasse) {
    return demander(async () => {
      const { data, error } = await client.auth.signUp({ email, password: motDePasse });
      if (error) return { erreur: code(error) };
      if (data.session) return { suite: "connecte" };
      /* Adresse déjà inscrite et confirmée : le serveur répond sans erreur, mais sans identité. */
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) return { erreur: "existe" };
      /* Les deux dates viennent du serveur : pour une première inscription, elles se suivent à la seconde. */
      const cree = Date.parse(data.user && data.user.created_at), envoye = Date.parse(data.user && data.user.confirmation_sent_at);
      return { suite: "code", ancien: !(envoye - cree < 30000) };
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
  /* Prévient quand la session se ferme sans que l'app l'ait demandé (autre onglet, session révoquée). */
  function surDeconnexion(action) {
    if (!client) return;
    client.auth.onAuthStateChange((evenement) => { if (evenement === "SIGNED_OUT") setTimeout(action, 0); });
  }

  root.KarlyServeur = { pret: () => !!client, inscrire, confirmer, renvoyer, connecter, deconnecter,
    demanderCodeMotDePasse, confirmerCodeMotDePasse, changerMotDePasse, session, lireProfil, enregistrerProfil, supprimerCompte, surDeconnexion };
})(window);
