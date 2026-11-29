/* Karly · trouver un lieu par son nom ou son code postal.
   La liste des localités de Suisse est dans donnees/lieux.json : elle se charge une fois,
   puis la recherche se fait sur l'appareil, sans serveur et sans réseau. */
(function (root) {
  "use strict";

  /* « Saint-Sulpice », « St-Sulpice » et « st sulpice » se comparent pareil, comme « Genève » et « geneve ». */
  function norme(texte) {
    return String(texte == null ? "" : texte).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/œ/g, "oe").replace(/\bsainte\b/g, "ste").replace(/\bsaint\b/g, "st")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  /* Une ligne du fichier : [nom, canton, latitude, longitude, "codes postaux", autre nom éventuel]. */
  function preparer(lignes) {
    return lignes.map((l) => ({
      nom: l[0], canton: l[1], lat: l[2], lon: l[3],
      npa: String(l[4] || "").split(" ").filter(Boolean),
      cle: norme(l[0]), autre: norme(l[5] || ""),
    }));
  }

  /* 0 : le nom exact. 1 : le nom commence ainsi. 2 : un des mots du nom commence ainsi. -1 : rien. */
  function rang(lieu, q) {
    if (lieu.cle === q || lieu.autre === q) return 0;
    if (lieu.cle.startsWith(q) || (lieu.autre && lieu.autre.startsWith(q))) return 1;
    if ((" " + lieu.cle).includes(" " + q)) return 2;
    return -1;
  }

  /* Les `max` lieux qui répondent le mieux à ce qui est écrit. À rang égal, la plus grande localité passe devant
     (celle qui a le plus de codes postaux), puis le nom le plus court.
     Chaque résultat : { nom, canton, lat, lon, npa } ; npa est le code postal écrit, sinon le premier du lieu. */
  function chercher(lieux, texte, max) {
    let q = norme(texte);
    if (!q) return [];
    const sortie = (lieu, npa) => ({ nom: lieu.nom, canton: lieu.canton, lat: lieu.lat, lon: lieu.lon, npa: npa || lieu.npa[0] || "" });

    const chiffres = /^(\d{1,4})( |$)/.exec(q);
    if (chiffres) {
      const debut = chiffres[1];
      return lieux.map((lieu) => ({ lieu, npa: lieu.npa.find((n) => n.startsWith(debut)) }))
        .filter((x) => x.npa)
        .sort((a, b) => a.npa.localeCompare(b.npa) || b.lieu.npa.length - a.lieu.npa.length || a.lieu.cle.localeCompare(b.lieu.cle))
        .slice(0, max).map((x) => sortie(x.lieu, x.npa));
    }

    /* « Buchs SG » : le canton écrit à la fin départage les homonymes. */
    let canton = "";
    const fin = /^(.+) ([a-z]{2})$/.exec(q);
    if (fin && lieux.some((l) => l.canton.toLowerCase() === fin[2] && rang(l, fin[1]) >= 0)) { q = fin[1]; canton = fin[2]; }

    return lieux.map((lieu) => ({ lieu, rang: canton && lieu.canton.toLowerCase() !== canton ? -1 : rang(lieu, q) }))
      .filter((x) => x.rang >= 0)
      .sort((a, b) => a.rang - b.rang || b.lieu.npa.length - a.lieu.npa.length || a.lieu.cle.length - b.lieu.cle.length || a.lieu.cle.localeCompare(b.lieu.cle))
      .slice(0, max).map((x) => sortie(x.lieu));
  }

  /* ---------- chargement ---------- */
  let liste = null;
  let enCours = null;
  function charger() {
    if (liste) return Promise.resolve(liste);
    if (!enCours) {
      enCours = fetch("donnees/lieux.json")
        .then((r) => { if (!r.ok) throw new Error("réponse " + r.status); return r.json(); })
        .then((j) => { liste = preparer(j.lieux); return liste; })
        .catch((e) => { enCours = null; throw e; });
    }
    return enCours;
  }

  const api = { norme, preparer, chercher, charger };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KarlyLieux = api;
})(typeof window !== "undefined" ? window : globalThis);
