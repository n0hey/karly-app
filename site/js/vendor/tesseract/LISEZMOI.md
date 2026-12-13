# Lecture du permis de circulation

Fichiers de [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 et tesseract.js-core, sous licence Apache 2.0 (`LICENSE.txt`),
et modèles de langue français et allemand (`4.0.0_best_int`, paquets `@tesseract.js-data/fra` et `@tesseract.js-data/deu`).

Ils servent à `site/js/permis.js` et ne se chargent qu'au moment de lire un permis. Le navigateur prend un seul
des trois fichiers `tesseract-core-*-lstm.wasm.js`, selon ce que l'appareil sait faire. Une fois chargés, ils restent
sur l'appareil : la lecture marche ensuite sans réseau.
