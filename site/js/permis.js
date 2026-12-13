/* Karly · lire la photo d'un permis de circulation suisse.
   La reconnaissance du texte se fait sur l'appareil (Tesseract, dans js/vendor/tesseract) :
   la photo n'est envoyée nulle part. Ce fichier tire du texte reconnu ce qui sert à l'annonce
   (plaque, marque et modèle, année, places, énergie, utilitaire ou non) et dit si le nom du compte
   figure sur le permis. Il ne devine pas : ce qu'il ne trouve pas avec assez de certitude reste vide. */
(function (root) {
  "use strict";

  const CANTONS = ["AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE", "NW", "OW", "SG", "SH", "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH"];
  /* Les marques les plus courantes en Suisse, pour retrouver la ligne du modèle si son intitulé n'a pas été lu. */
  const MARQUES = ["alfa romeo", "audi", "bmw", "citroen", "cupra", "dacia", "ds", "fiat", "ford", "honda", "hyundai", "jaguar", "jeep", "kia", "land rover",
    "lexus", "mazda", "mercedes-benz", "mercedes", "mg", "mini", "mitsubishi", "nissan", "opel", "peugeot", "polestar", "porsche", "renault", "seat",
    "skoda", "smart", "subaru", "suzuki", "tesla", "toyota", "volkswagen", "vw", "volvo"];
  /* Mots qu'on trouve sur un permis de circulation, en français, allemand et italien. */
  const INDICES = ["circulation", "circolazione", "fahrzeugausweis", "fahrzeug", "detenteur", "halter", "detentore", "matricule", "stammnummer",
    "chassis", "fahrgestell", "telaio", "kontrollschild", "targa", "carrosserie", "karosserie", "immatricul"];
  const PARTICULES = ["de", "du", "des", "la", "le", "von", "van", "der", "di", "da", "del", "della", "dos"];

  /* « Genève », « GENEVE » et « geneve » se comparent pareil. */
  function norme(t) {
    return String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss");
  }
  function mots(t) { return norme(t).split(/[^a-z0-9]+/).filter(Boolean); }

  function distance(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 2) return 3;
    let avant = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const ligne = [i];
      for (let j = 1; j <= b.length; j++) {
        ligne[j] = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      avant = ligne;
    }
    return avant[b.length];
  }
  /* La lecture d'une photo se trompe parfois d'une lettre : on en accepte une dès trois lettres, deux sur les mots longs.
     Sur un mot court, seule une lettre remplacée compte : « Léa » lu « Lee » passe, « la » ne passe pas. */
  function proche(mot, lu) {
    const tol = mot.length <= 2 ? 0 : mot.length <= 8 ? 1 : 2;
    if (mot.length <= 4 && lu.length !== mot.length) return false;
    return distance(mot, lu) <= tol;
  }

  /* Le prénom et le nom du compte figurent-ils sur le permis, l'un près de l'autre comme sur la ligne du détenteur ?
     Tous les mots du nom (sauf « de », « von »… s'il y en a d'autres) et le premier prénom doivent y être. */
  const VOISINAGE = 5;
  function titulaire(texte, prenom, nom) {
    const lus = mots(texte);
    const motsNom = mots(nom).filter((m) => m.length >= 2);
    const significatifs = motsNom.filter((m) => !PARTICULES.includes(m));
    const aTrouver = (significatifs.length ? significatifs : motsNom).concat(mots(prenom).filter((m) => m.length >= 2).slice(0, 1));
    if (aTrouver.length < 2) return false;
    const places = aTrouver.map((m) => lus.reduce((liste, x, k) => (proche(m, x) ? liste.concat(k) : liste), []));
    if (places.some((p) => !p.length)) return false;
    /* Autour d'une place du premier mot, tous les autres doivent se trouver. */
    return places[0].some((k) => places.slice(1).every((p) => p.some((j) => Math.abs(j - k) <= VOISINAGE)));
  }

  function ressemble(texte) {
    const lus = mots(texte);
    return INDICES.some((i) => lus.some((m) => m.includes(i) || (m.length >= 6 && distance(m, i) <= 1)));
  }

  function lignes(texte) {
    return String(texte || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  }
  /* Les lignes qui suivent un intitulé (la sienne comprise), là où la valeur se trouve d'habitude. */
  function apres(ls, motif, combien) {
    const k = ls.findIndex((l) => motif.test(norme(l)));
    return k < 0 ? [] : ls.slice(k, k + 1 + combien);
  }

  /* « VD 123456 » : le canton, puis un à six chiffres. */
  function plaque(ls) {
    const motif = new RegExp("(?:^|[^A-Z])(" + CANTONS.join("|") + ")[ .·-]?(\\d(?:[ ']?\\d){0,5})(?!\\d)");
    const chercher = (liste, min) => {
      for (const l of liste) {
        const m = l.toUpperCase().match(motif);
        if (m) { const chiffres = m[2].replace(/\D/g, ""); if (chiffres.length >= min) return m[1] + " " + chiffres; }
      }
      return "";
    };
    return chercher(apres(ls, /plaque|kontrollschild|targa|schild/, 2), 1) || chercher(ls, 3);
  }

  /* « VOLKSWAGEN GOLF 1.5 TSI » devient « Volkswagen Golf 1.5 TSI ». Les sigles courts (VW, BMW, TSI) restent en capitales. */
  function casse(t) {
    if (t !== t.toUpperCase()) return t;
    return t.split(" ").map((m) => m.split("-").map((p) => (/^[A-ZÀ-Ý]{4,}$/.test(p) ? p[0] + p.slice(1).toLowerCase() : p)).join("-")).join(" ");
  }
  function nettoyerModele(l) {
    /* « 1, 5 TSI » : la lecture a pris le point pour une virgule suivie d'un espace. */
    return casse(l.replace(/^[^A-Za-zÀ-ÿ0-9]+/, "").replace(/(\d) ?[,.] (\d)/g, "$1.$2").replace(/\s+/g, " ").trim()).slice(0, 40).trim();
  }
  function aUneMarque(l) {
    const n = " " + norme(l).replace(/[^a-z0-9-]+/g, " ") + " ";
    return MARQUES.find((m) => n.includes(" " + m + " "));
  }
  function modele(ls) {
    const zone = apres(ls, /marque|marke|marca/, 2);
    for (const l of zone) {
      /* La valeur suit l'intitulé sur la même ligne, ou se trouve sur une ligne suivante. */
      const reste = l.replace(/^.*?(marque et type|marque|marke und typ|marke|marca e tipo|marca)\s*[:.]?\s*/i, "");
      const marque = aUneMarque(reste);
      if (marque) return nettoyerModele(reste.slice(norme(reste).indexOf(marque.split(" ")[0])));
    }
    for (const l of ls) {
      const marque = aUneMarque(l);
      if (marque) return nettoyerModele(l.slice(norme(l).indexOf(marque.split(" ")[0])));
    }
    return "";
  }

  /* L'année de la première mise en circulation. */
  function annee(ls, maintenant) {
    const max = maintenant.getFullYear() + 1;
    const zone = apres(ls, /mise en circ|1re mise|premiere mise|inverkehr|messa in circ|prima messa/, 2);
    for (const l of zone) {
      const m = l.match(/\b(\d{1,2}) ?[.,\/-] ?(\d{1,2}) ?[.,\/-] ?(\d{4})\b/);
      if (m) { const a = Number(m[3]); if (a >= 1950 && a <= max) return String(a); }
    }
    return "";
  }

  function places(ls) {
    const zone = apres(ls, /places|platze|sitzpl|posti/, 1);
    let trouve = 0;
    zone.forEach((l) => {
      const partie = norme(l).replace(/^.*?(places assises|places|sitzplatze|sitzplaetze|platze|posti a sedere|posti)/, "");
      (partie.match(/\b\d\b/g) || []).forEach((x) => { const n = Number(x); if (n >= 2 && n <= 9 && n > trouve) trouve = n; });
    });
    return trouve ? String(trouve) : "";
  }

  function energie(texte) {
    const n = norme(texte);
    if (/hybrid|ibrid/.test(n)) return "Hybride";
    if (/electrique|elektr|elettric/.test(n)) return "Électrique";
    if (/diesel/.test(n)) return "Diesel";
    if (/essence|benzin/.test(n)) return "Essence";
    return "";
  }

  function type(texte) {
    return /livraison|lieferwagen|furgon|camionnette|transporter/.test(norme(texte)) ? "utilitaire" : "";
  }

  /* Ce qui a été trouvé : chaque champ est une chaîne, vide si le permis ne permet pas de le remplir. */
  function analyser(texte, compte, maintenant) {
    const ls = lignes(texte);
    const c = compte || {};
    return {
      ressemble: ressemble(texte),
      titulaire: titulaire(texte, c.prenom, c.nom),
      champs: { plaque: plaque(ls), modele: modele(ls), annee: annee(ls, maintenant || new Date()), places: places(ls), energie: energie(texte), type: type(texte) },
    };
  }

  /* ---------- la reconnaissance du texte, sur l'appareil ---------- */
  const DOSSIER = "js/vendor/tesseract/";
  let travailleur = null;

  /* Une image assez grande et en niveaux de gris : la lecture est plus sûre et plus rapide. */
  function preparer(fichier) {
    return new Promise((ok, ko) => {
      const u = URL.createObjectURL(fichier);
      const img = new Image();
      img.onload = () => {
        const grand = Math.max(img.naturalWidth, img.naturalHeight);
        const echelle = grand > 2400 ? 2400 / grand : grand < 1200 ? Math.min(2, 1600 / grand) : 1;
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * echelle));
        c.height = Math.max(1, Math.round(img.naturalHeight * echelle));
        const x = c.getContext("2d");
        x.filter = "grayscale(1) contrast(1.2)";
        x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob((b) => (b ? ok(b) : ko(new Error("image vide"))), "image/png");
      };
      img.onerror = () => { URL.revokeObjectURL(u); ko(new Error("image illisible")); };
      img.src = u;
    });
  }

  function chargerScript(src) {
    return new Promise((ok, ko) => {
      if (root.Tesseract) { ok(); return; }
      const s = document.createElement("script");
      s.src = src; s.onload = () => ok(); s.onerror = () => { s.remove(); ko(new Error("script absent")); };
      document.head.appendChild(s);
    });
  }

  /* avancement(part) reçoit une part de 0 à 1. L'erreur porte code « demarrage » si l'outil de lecture n'a pas pu se charger. */
  async function lire(fichier, avancement) {
    const signaler = typeof avancement === "function" ? avancement : () => undefined;
    let image;
    try { image = await preparer(fichier); } catch (e) { const err = new Error("image"); err.code = "image"; throw err; }
    try {
      if (!travailleur) {
        await chargerScript(DOSSIER + "tesseract.min.js");
        const base = new URL(DOSSIER, document.baseURI).href;
        travailleur = await root.Tesseract.createWorker(["fra", "deu"], 1, {
          workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""),
          workerBlobURL: false,
          logger: (m) => { if (m && m.status === "recognizing text") signaler(0.3 + 0.7 * (m.progress || 0)); else if (m && typeof m.progress === "number") signaler(0.3 * m.progress); },
        });
      }
    } catch (e) {
      if (travailleur) { try { await travailleur.terminate(); } catch (x) { /* rien */ } }
      travailleur = null;
      const err = new Error("demarrage"); err.code = "demarrage"; throw err;
    }
    signaler(0.3);
    const r = await travailleur.recognize(image);
    signaler(1);
    return (r && r.data && r.data.text) || "";
  }

  const api = { analyser, lire, titulaire, norme };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KarlyPermis = api;
})(typeof window !== "undefined" ? window : globalThis);
