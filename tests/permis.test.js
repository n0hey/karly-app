/* Karly · tests de la lecture du permis de circulation (site/js/permis.js), sur du texte déjà reconnu.
   Se lance avec : node --test tests/*.test.js */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../site/js/permis.js");

const COMPTE = { prenom: "Léa", nom: "Rochat" };
const AUJOURDHUI = new Date("2026-12-13");

/* Texte tel que Tesseract le rend pour un permis net (voir tests/fixtures/permis.html). */
const NET = `PERMIS DE CIRCULATION
Fahrzeugausweis - Licenza di circolazione - Canton de Vaud
Détenteur / Halter
ROCHAT Léa
Avenue de la Gare 12
1003 Lausanne
Plaque de contrôle Numéro matricule
VD 482 117 123.456.789
Genre de véhicule Carrosserie
Voiture de tourisme Limousine
Marque et type
VOLKSWAGEN GOLF 1.5 TSI
Numéro de châssis Couleur
WVWZZZCDZLW123456 gris
Places assises Carburant
5 Essence
Are mise en circulation Date d'expertise
14.03.2019 02.11.2023`;

test("un permis net remplit tous les champs qu'il porte", () => {
  const r = P.analyser(NET, COMPTE, AUJOURDHUI);
  assert.equal(r.ressemble, true);
  assert.equal(r.titulaire, true);
  assert.deepEqual(r.champs, { plaque: "VD 482117", modele: "Volkswagen Golf 1.5 TSI", annee: "2019", places: "5", energie: "Essence", type: "" });
});

test("un permis au nom de quelqu'un d'autre n'est pas au nom du compte", () => {
  const r = P.analyser(NET.replace("ROCHAT Léa", "MEYER Thomas"), COMPTE, AUJOURDHUI);
  assert.equal(r.titulaire, false);
  assert.equal(r.ressemble, true);
});

test("le nom seul ou le prénom seul ne suffit pas", () => {
  assert.equal(P.titulaire(NET.replace("ROCHAT Léa", "ROCHAT Marc"), "Léa", "Rochat"), false);
  assert.equal(P.titulaire(NET.replace("ROCHAT Léa", "MEYER Léa"), "Léa", "Rochat"), false);
});

test("une lettre mal lue dans le nom est tolérée, pas deux sur un nom court", () => {
  assert.equal(P.titulaire("ROCHAT Lee", "Léa", "Rochat"), true);
  assert.equal(P.titulaire("ROCHET Léa", "Léa", "Rochat"), true);
  assert.equal(P.titulaire("RICHET Léa", "Léa", "Rochat"), false);
});

test("les noms composés et les particules", () => {
  assert.equal(P.titulaire("DE LA FONTAINE Jean-Marc", "Jean-Marc", "de la Fontaine"), true);
  assert.equal(P.titulaire("FONTAINE Jean", "Jean", "de la Fontaine"), true);
  assert.equal(P.titulaire("DUPONT-MOREAU Anne", "Anne", "Dupont-Moreau"), true);
  assert.equal(P.titulaire("DUPONT Anne", "Anne", "Dupont-Moreau"), false);
});

test("sans nom de compte, personne n'est titulaire", () => {
  assert.equal(P.analyser(NET, null, AUJOURDHUI).titulaire, false);
  assert.equal(P.titulaire(NET, "", ""), false);
});

test("un autre document ne ressemble pas à un permis de circulation", () => {
  const r = P.analyser("PERMIS DE CONDUIRE\nFührerausweis\nROCHAT Léa\n01.05.1990", COMPTE, AUJOURDHUI);
  assert.equal(r.ressemble, false);
  assert.deepEqual(r.champs, { plaque: "", modele: "", annee: "", places: "", energie: "", type: "" });
});

test("les erreurs de lecture courantes sur les dates et les modèles", () => {
  const r = P.analyser(NET.replace("14.03.2019", "14.03, 2019").replace("1.5 TSI", "1, 5 TSI"), COMPTE, AUJOURDHUI);
  assert.equal(r.champs.annee, "2019");
  assert.equal(r.champs.modele, "Volkswagen Golf 1.5 TSI");
});

test("une date de mise en circulation dans le futur n'est pas retenue", () => {
  assert.equal(P.analyser(NET.replace("14.03.2019", "14.03.2031"), COMPTE, AUJOURDHUI).champs.annee, "");
});

test("la plaque se lit sans intitulé, et un canton inconnu est ignoré", () => {
  assert.equal(P.analyser("Fahrzeugausweis\nZH 12345\nMuster Hans", COMPTE, AUJOURDHUI).champs.plaque, "ZH 12345");
  assert.equal(P.analyser("Fahrzeugausweis\nXX 12345", COMPTE, AUJOURDHUI).champs.plaque, "");
});

test("utilitaire, énergie et marques en allemand", () => {
  const r = P.analyser(`Fahrzeugausweis\nKontrollschild\nBE 4512\nArt des Fahrzeuges Lieferwagen\nMarke und Typ\nMERCEDES-BENZ SPRINTER 316\nSitzplätze 3\nTreibstoff Diesel\n1. Inverkehrsetzung 05.06.2017`, { prenom: "Hans", nom: "Muster" }, AUJOURDHUI);
  assert.deepEqual(r.champs, { plaque: "BE 4512", modele: "Mercedes-Benz Sprinter 316", annee: "2017", places: "3", energie: "Diesel", type: "utilitaire" });
});
