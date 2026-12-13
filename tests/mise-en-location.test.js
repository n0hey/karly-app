/* Karly · test du parcours « Mettre ma voiture en ligne » à partir du permis de circulation, dans un vrai navigateur.
   Demande Playwright et Chromium (npm i -D playwright, puis npx playwright install chromium).
   Se lance avec : node --test tests/*.test.js
   Le serveur (Supabase) n'est pas contacté : le compte est posé directement sur l'appareil. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const RACINE = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".gz": "application/gzip", ".jpg": "image/jpeg", ".webp": "image/webp" };
const COMPTE = { id: "essai", prenom: "Léa", nom: "Rochat", email: "lea@exemple.ch", naissance: "1990-05-01", usage: "les_deux" };

let serveur, adresse, navigateur, dossier;
const images = {};

test.before(async () => {
  serveur = http.createServer((req, rep) => {
    const chemin = path.join(RACINE, decodeURIComponent(new URL(req.url, "http://x").pathname));
    const fichier = chemin.endsWith(path.sep) ? path.join(chemin, "index.html") : chemin;
    if (!fichier.startsWith(RACINE) || !fs.existsSync(fichier) || fs.statSync(fichier).isDirectory()) { rep.writeHead(404); rep.end(); return; }
    rep.writeHead(200, { "Content-Type": TYPES[path.extname(fichier)] || "application/octet-stream" });
    fs.createReadStream(fichier).pipe(rep);
  });
  await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
  adresse = "http://127.0.0.1:" + serveur.address().port + "/site/";
  navigateur = await chromium.launch();
  /* Les photos de permis : le faux permis de tests/fixtures, au nom du compte ou d'un autre. */
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), "karly-permis-"));
  const page = await navigateur.newPage({ viewport: { width: 1100, height: 760 } });
  const modele = fs.readFileSync(path.join(__dirname, "fixtures", "permis.html"), "utf8");
  for (const [nom, detenteur] of [["lea", "ROCHAT Léa"], ["autre", "MEYER Thomas"]]) {
    await page.setContent(modele.replace("__NOM__", detenteur));
    images[nom] = path.join(dossier, nom + ".png");
    await page.screenshot({ path: images[nom] });
  }
  await page.close();
});

test.after(async () => {
  if (navigateur) await navigateur.close();
  if (serveur) serveur.close();
  if (dossier) fs.rmSync(dossier, { recursive: true, force: true });
});

/* Une page avec un compte connecté (ou sans), sans service worker ni serveur, et un état de départ au choix.
   phaseTest : la phase de test de config.js (permis facultatif). Arrêtée par défaut, pour vérifier les contrôles de l'ouverture. */
async function ouvrir({ compte = COMPTE, etat = {}, bloquer = [], phaseTest = false, fauxServeur = false } = {}) {
  const ctx = await navigateur.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
  /* Sans serveur, ou avec le faux serveur en mémoire de tests/fixtures. */
  if (fauxServeur) await ctx.route("**/js/serveur.js", (r) => r.fulfill({ path: path.join(__dirname, "fixtures", "faux-serveur.js"), contentType: "text/javascript" }));
  else await ctx.route("**/js/serveur.js", (r) => r.abort());
  await ctx.route("**/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.KarlyConfig = { phaseTest: " + phaseTest + " };" }));
  for (const motif of bloquer) await ctx.route(motif, (r) => r.abort());
  await ctx.addInitScript((depart) => {
    if (!sessionStorage.getItem("pose")) { localStorage.setItem("karly.v1", JSON.stringify(depart)); sessionStorage.setItem("pose", "1"); }
  }, Object.assign({ compte }, etat));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  return { ctx, page, erreurs };
}
const texte = async (page, sel) => (await page.textContent(sel)).replace(/\s+/g, " ").trim();
async function commencer(page) {
  await page.goto(adresse + "#/ajouter");
  await page.getByRole("button", { name: "Mettre ma voiture en ligne" }).click();
  await page.waitForSelector("#photo-permis");
}
async function photographier(page, image) {
  await page.setInputFiles("#photo-permis", image);
  await page.waitForSelector("#lecture .k-notice.ok, #lecture .k-notice.warn, #lecture .k-notice.err", { timeout: 60000 });
}

test("sans compte, la mise en ligne demande d'abord un compte", async () => {
  const { ctx, page, erreurs } = await ouvrir({ compte: null });
  await page.goto(adresse + "#/ajouter");
  await page.getByRole("button", { name: "Mettre ma voiture en ligne" }).click();
  await page.waitForSelector("text=Crée ton compte pour mettre ta voiture en ligne");
  assert.match(await page.getAttribute(".k-vide a.k-btn", "href"), /#\/inscription\/compte\/ajouter\/compte$/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("sans photo, on ne passe pas l'étape du permis", async () => {
  const { ctx, page, erreurs } = await ouvrir();
  await commencer(page);
  await page.click("#continuer");
  assert.equal(await texte(page, "#e-permis"), "Ajoute la photo du recto de ton permis de circulation.");
  assert.match(page.url(), /\/permis$/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("un permis au nom d'un autre bloque la mise en ligne", async () => {
  const { ctx, page, erreurs } = await ouvrir();
  await commencer(page);
  await photographier(page, images.autre);
  assert.match(await texte(page, "#lecture"), /Ton nom n'a pas été trouvé sur ce permis/);
  assert.equal(await page.isVisible("#continuer"), false);
  assert.equal(await page.isVisible("[data-reprendre]"), true);
  /* Même en allant directement à l'étape suivante, on revient au permis. */
  await page.goto(page.url().replace(/permis$/, "voiture"));
  await page.waitForSelector("#photo-permis");
  assert.match(page.url(), /\/permis$/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("le permis au nom du compte remplit l'annonce, et tout reste modifiable", async () => {
  const { ctx, page, erreurs } = await ouvrir();
  await commencer(page);
  await photographier(page, images.lea);
  assert.match(await texte(page, "#lecture"), /Le permis est à ton nom\. Lu sur la photo : VD 482117 · VW Golf 1\.5 TSI · 2019 · 5 places · Essence\./);
  await page.click("#continuer");
  await page.waitForSelector("#plaque");
  const valeurs = await page.evaluate(() => Object.fromEntries(["plaque", "marque", "modele", "annee", "km", "boite", "energie", "places"].map((n) => [n, document.getElementById(n).value])));
  /* La marque est celle de la liste ; le reste du modèle lu passe en saisie libre. */
  assert.deepEqual(valeurs, { plaque: "VD 482117", marque: "VW", modele: "Golf 1.5 TSI", annee: "2019", km: "", boite: "", energie: "Essence", places: "5" });
  assert.match(await texte(page, "#c-modele"), /Lu sur ton permis : vérifie\./);
  assert.match(await texte(page, "#c-marque"), /Lu sur ton permis : vérifie\./);
  /* Le propriétaire corrige le modèle : la mention disparaît, et une nouvelle lecture ne l'écrase pas. */
  await page.fill("#modele", "Golf Variant");
  await page.goBack();
  await page.waitForSelector("#lecture .k-notice.ok");
  await photographier(page, images.lea);
  await page.click("#continuer");
  await page.waitForSelector("#plaque");
  assert.equal(await page.inputValue("#modele"), "Golf Variant");
  assert.doesNotMatch(await texte(page, "#c-modele"), /Lu sur ton permis/);
  /* Les champs que le permis ne porte pas restent à remplir. */
  await page.click("text=Continuer vers les détails");
  assert.match(await texte(page, "#e-km"), /kilométrage/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("si l'outil de lecture ne se charge pas, la photo est gardée et on peut réessayer", async () => {
  const { ctx, page, erreurs } = await ouvrir({ bloquer: ["**/vendor/tesseract/**"] });
  await commencer(page);
  await photographier(page, images.lea);
  assert.match(await texte(page, "#lecture"), /La lecture du permis n'a pas pu démarrer\. Vérifie ta connexion, puis réessaie\./);
  assert.equal(await page.isVisible("[data-relire]"), true);
  assert.equal(await page.isVisible("#continuer"), false);
  /* Le réseau revient : la lecture reprend sur la photo gardée. */
  await ctx.unroute("**/vendor/tesseract/**");
  await page.click("[data-relire]");
  await page.waitForSelector("#lecture .k-notice.ok", { timeout: 60000 });
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("une voiture publiée avant ce changement redemande le permis et quitte la recherche", async () => {
  const ancienne = { id: "mancienne", statut: "en_ligne", creeLe: "2026-11-01T10:00:00.000Z", modele: "Fiat Panda", annee: "2015", km: "80000",
    type: "citadine", boite: "manuelle", energie: "Essence", places: "4", photos: { 0: "2026-11-01T10:00:00.000Z" }, ville: "lausanne", villeNom: "Lausanne",
    quartier: "Flon", instructions: "", cles: "main", prix: "50", mode: "immediate", delai: "", kmJour: "100", ageMin: "21", animaux: false, etranger: false };
  const { ctx, page, erreurs } = await ouvrir({ etat: { voitures: [ancienne] } });
  await page.goto(adresse + "#/ajouter/voitures");
  await page.waitForSelector(".annonce");
  assert.match(await texte(page, ".annonce"), /À compléter/);
  await page.click("text=Reprendre la mise en ligne");
  await page.waitForSelector("#photo-permis");
  assert.match(page.url(), /\/permis$/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

/* ---------- phase de test ---------- */

test("phase de test : sans photo du permis, on remplit l'annonce à la main", async () => {
  const { ctx, page, erreurs } = await ouvrir({ phaseTest: true });
  await commencer(page);
  assert.match(await texte(page, "main"), /Phase de test : la photo est facultative/);
  await page.click("#continuer");
  await page.waitForSelector("#plaque");
  assert.match(page.url(), /\/voiture$/);
  /* La plaque est facultative, le reste est demandé. */
  await page.click("text=Continuer vers les détails");
  assert.equal(await texte(page, "#e-plaque"), "");
  assert.match(await texte(page, "#e-annee"), /année/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("phase de test : un permis au nom d'un autre est signalé sans bloquer, et la lecture sert quand même", async () => {
  const { ctx, page, erreurs } = await ouvrir({ phaseTest: true });
  await commencer(page);
  await photographier(page, images.autre);
  assert.match(await texte(page, "#lecture"), /Ton nom n'a pas été trouvé sur ce permis/);
  assert.equal(await page.isVisible("#continuer"), true);
  await page.click("#continuer");
  await page.waitForSelector("#plaque");
  assert.equal(await page.inputValue("#marque"), "VW");
  assert.equal(await page.inputValue("#modele"), "Golf 1.5 TSI");
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test("le bouton de l'en-tête devient « Mes voitures » dès qu'une voiture est en ligne", async () => {
  const voiture = (statut, synchro) => ({ id: "m" + statut, statut, creeLe: "2026-12-01T10:00:00.000Z", synchroLe: synchro ? "2026-12-01T10:00:00.000Z" : undefined,
    permis: null, lu: {}, plaque: "", appartient: "particulier", precision: "", marque: "Fiat", modele: "Panda", libre: false,
    annee: "2015", km: "80000", type: "citadine", boite: "manuelle", energie: "Essence", places: "4", pneus: "ete", equipements: [], description: "",
    photos: { 0: "2026-12-01T10:00:00.000Z" }, lieu: { nom: "Lausanne", canton: "VD", npa: "1003", lat: 46.52, lon: 6.63 }, adresse: "Rue du Lac 12",
    quartier: "Flon", instructions: "", cles: "main", prix: "50", mode: "immediate", delai: "", kmJour: "100", ageMin: "21", animaux: false, etranger: false });
  for (const [voitures, libelle, lien] of [
    [[], "Louer ma voiture", /#\/ajouter$/],
    [[voiture("brouillon", false)], "Louer ma voiture", /#\/ajouter$/],
    [[voiture("pause", true)], "Louer ma voiture", /#\/ajouter$/],
    [[voiture("en_ligne", false)], "Louer ma voiture", /#\/ajouter$/],
    [[voiture("en_ligne", true)], "Mes voitures", /#\/ajouter\/voitures$/],
  ]) {
    const { ctx, page, erreurs } = await ouvrir({ phaseTest: true, etat: { voitures } });
    await page.goto(adresse + "#/");
    await page.waitForSelector(".top .louer", { state: "attached" });
    assert.equal(await texte(page, ".top .louer"), libelle, JSON.stringify(voitures.map((v) => v.statut)));
    assert.match(await page.getAttribute(".top .louer", "href"), lien);
    assert.deepEqual(erreurs, []);
    await ctx.close();
  }
});

/* ---------- entre membres, avec le faux serveur ---------- */

test("phase de test : écrire au propriétaire d'une voiture de membre, lire sa réponse, puis réserver", async () => {
  const { ctx, page, erreurs } = await ouvrir({ phaseTest: true, fauxServeur: true });
  await page.goto(adresse + "#/voiture/mpaul");
  await page.waitForSelector("#barre a.k-btn");
  assert.match(await texte(page, "main"), /Phase de test : les demandes sont acceptées d'office/);
  assert.equal(await texte(page, "#barre a.k-btn"), "Réserver cette voiture");
  /* La fiche montre ce que le propriétaire a décrit, et les photos viennent du serveur. */
  assert.match(await texte(page, "main"), /Pneus hiver/);
  assert.match(await texte(page, "main"), /Climatisation/);
  assert.match(await texte(page, "main"), /Propre et économique\./);
  assert.equal(await page.locator(".galerie img[src^='data:image']").count(), 2);

  /* Premier message : la conversation se crée. Hors ligne, le texte reste dans le champ. */
  await page.click("text=Poser une question");
  await page.waitForSelector("#msg");
  assert.match(await texte(page, "main"), /Propriétaire : Paul/);
  await page.fill("#msg", "Bonjour Paul, la voiture a-t-elle des chaînes ?");
  await page.evaluate(() => { window.fauxServeur.panne = true; });
  await page.click("#envoyer");
  await page.waitForSelector("#e-msg .k-error");
  assert.equal(await page.inputValue("#msg"), "Bonjour Paul, la voiture a-t-elle des chaînes ?");
  await page.evaluate(() => { window.fauxServeur.panne = false; });
  await page.click("#envoyer");
  await page.waitForURL(/#\/messages\/c-conv-1$/);
  await page.waitForFunction(() => /des chaînes/.test(document.querySelector("#fil").textContent));
  assert.equal(await page.inputValue("#msg"), "");

  /* Paul répond : la réponse s'affiche sans recharger. */
  await page.evaluate(() => window.fauxServeur.repondre("Oui, elles sont dans le coffre."));
  await page.waitForFunction(() => /dans le coffre/.test(document.querySelector("#fil").textContent), null, { timeout: 10000 });
  await page.click("text=Tous les messages");
  await page.waitForSelector('a[href="#/messages/c-conv-1"]');
  assert.match(await texte(page, 'a[href="#/messages/c-conv-1"]'), /Peugeot 208 de Paul.*Propriétaire : Paul.*dans le coffre/);

  /* La réservation passe par le serveur et est confirmée d'office. */
  await page.goto(adresse + "#/voiture/mpaul");
  await page.waitForSelector("#barre a.k-btn");
  await page.click("#barre a.k-btn");
  await page.check("input[name=protection] >> nth=0");
  await page.click("text=Continuer avec ces options");
  await page.check("input[name=moyen] >> nth=0");
  await page.click("text=Continuer vers le récapitulatif");
  await page.waitForSelector("#confirmer");
  assert.match(await texte(page, "main"), /d'habitude « sur demande », mais la demande est acceptée d'office/);
  await page.click("#confirmer");
  await page.waitForURL(/#\/location\//);
  assert.match(await texte(page, "main"), /Confirmée/);
  const serveur = await page.evaluate(() => window.fauxServeur.reservations.map((r) => [r.voiture, r.statut]));
  assert.deepEqual(serveur, [["mpaul", "confirmee"]]);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});
