# Karly

Web app de location de voitures. Promesse : réserver une voiture doit être aussi simple que commander un trajet. On choisit, on paie, on part.

Statut : phase de conception, ouverte aux essais entre membres (phase de test). Le dépôt contient une maquette web cliquable dans `site/`. Les comptes, les profils, les voitures publiées, les réservations entre membres et les messages sont enregistrés sur un serveur (Supabase) ; les brouillons d'annonce, la photo du permis de circulation et les photos d'état des lieux restent sur l'appareil. Ce n'est pas encore le code de l'application finale.

## Ce que Karly doit être

Trois exigences, dans cet ordre quand elles s'opposent :

1. **Sans bug.** Une fonction qui marche à moitié n'est pas livrée.
2. **Facile à comprendre.** Quelqu'un qui ouvre l'app pour la première fois sait quoi faire sans explication.
3. **Utile.** Peu de fonctions, mais chacune sert à louer une voiture.

Références : Uber et Bolt pour la simplicité du parcours, GoMore pour la location. 2EM sert de contre-exemple (voir [docs/benchmark.md](docs/benchmark.md)).

## Décisions prises

- **Plateforme** : une web app responsive, utilisable comme site et installable sur Android, iPhone, Mac et Windows. Framework pas encore choisi.
- **Modèle** : voitures proposées par des particuliers et par des professionnels. Certaines réservations sont instantanées, d'autres passent par une demande au propriétaire. La recherche ne fait plus cette différence (ni filtre, ni badge sur les cartes) ; la fiche de la voiture et la réservation disent laquelle s'applique.
- **Marque** : mascotte, une petite voiture jaune à visage sur fond bleu nuit (`#FFCB3D` sur `#1B2440`). Deux versions retenues, le choix final entre les deux reste à faire : de face (`assets/logo/karly-de-face.svg`) et de profil (`assets/logo/karly-qui-roule.svg`). Mot-logo « karly » en minuscules arrondies.
- **Style** : très clair, très premium.
- **Design system** : la base « Soleil » sur fond blanc. Boutons jaunes en pilule (le jaune est réservé à l'action), formes rondes, bleu ciel en fond des visuels de voitures. Trois versions nommées dans `docs/design-system/versions.html` : **Équilibre**, **Velours** (plus premium), **Pop** (plus ludique). Le choix entre les trois reste à faire. Les étapes précédentes restent dans `prototype.html` et `ebauches.html`.
- **Mascotte dans l'app** : posée telle quelle sur le blanc, jamais sur la tuile de couleur du logo. Elle sera animée et n'apparaît qu'à des moments prévus : au repos (accueil, profil), endormie (aucune location en cours), réveil (une réservation arrive), appel de phares (rappel, recherche sans résultat), en route (chargement), en discussion (page Messages sans rien à lire : Karly et une fourgonnette bleue se répondent par bulles). Pas de mascotte animée pendant le paiement, une saisie ou une erreur. Les animations s'arrêtent si l'utilisateur a demandé moins de mouvement.

- **Recherche** : le lieu s'écrit librement (localité ou code postal de Suisse) ou se prend « autour de moi », avec un rayon au choix de 5 à 200 km. Deux filtres seulement : la boîte de vitesses et la distance incluse. Quatre tris : les plus proches, les moins chères, les plus chères, les mieux notées. Le filtre par type de voiture est retiré.
- **Distance incluse** : chaque propriétaire fixe les kilomètres inclus par jour, ou les laisse illimités. La carte et le prix affichent le total pour les dates choisies.
- **Inscription** : en étapes courtes, une question par écran. E-mail et mot de passe, confirmation de l'e-mail par un code, prénom et nom (seul le prénom est visible par les autres membres), date de naissance (18 ans au minimum, privée), usage (louer, mettre sa voiture en location, ou les deux). Aucun document à l'inscription : permis de conduire et pièce d'identité avant la première location, permis de circulation avant la mise en ligne d'une voiture. Qui veut louer sa voiture enchaîne sur la mise en ligne, avec « Passer cette étape ». Détail dans `docs/plan-app.md` (2.2 bis).
- **Serveur** : Supabase, projet `karly`, hébergé à Zurich. Il tient les comptes (e-mail, mot de passe, code de confirmation), le profil (prénom, nom, date de naissance, usage), les voitures publiées et leurs photos, les réservations entre membres et les messages. L'âge minimum et l'absence de double réservation sont aussi contrôlés par la base. Le site lui parle par `site/js/serveur.js` ; l'adresse et la clé publique sont dans `site/js/config.js`. Aucune clé secrète dans le dépôt. Réglages à faire dans le tableau de bord et état de la base : `docs/serveur.md`.
- **Connexion** : e-mail et mot de passe, « Mot de passe oublié » par un code à 6 chiffres, « Me déconnecter » et « Supprimer mon compte » dans le profil. Le mot de passe n'est jamais enregistré sur l'appareil. Détail dans `docs/plan-app.md` (2.2 ter).
- **Bouton qui valide une étape de l'inscription** : une petite voiture bleu nuit le traverse de gauche à droite et laisse une coche verte. Ce n'est pas la mascotte. Jamais sur une erreur, et sans trajet si l'utilisateur a demandé moins de mouvement.
- **Mise en location** : la première étape est la photo du recto du permis de circulation. Elle est lue sur l'appareil (Tesseract, dans `site/js/vendor/tesseract`, environ 6 Mo chargés à la première lecture) et pré-remplit l'annonce : plaque, marque et modèle, année, places, et parfois l'énergie. Le propriétaire vérifie et corrige à l'étape suivante (les champs lus portent « Lu sur ton permis : vérifie », la marque et le modèle lus passent en saisie libre). La voiture doit être au nom du compte : si le prénom et le nom du compte ne sont pas trouvés sur le permis, la mise en ligne est bloquée (sauf pendant la phase de test). Il faut donc un compte pour commencer. La lecture est dans `site/js/permis.js`, ses tests dans `tests/`.
- **Mise en ligne d'une voiture** : sept étapes (permis, voiture, détails, photos, lieu, prix, aperçu). À l'étape voiture, on dit d'abord à qui appartient la voiture (particulier, entreprise, autre). La marque puis le modèle se choisissent dans une liste qui se resserre à chaque lettre (`site/donnees/marques.json`) ; « Je ne trouve pas ma voiture » permet de les écrire soi-même. L'année de première immatriculation s'écrit ou se choisit. Les détails : pneus montés, équipements à cocher (sécurité et assistance, confort, multimédia), description libre. Une photo principale, celle de la recherche, puis jusqu'à sept autres. Le lieu est n'importe quelle localité de Suisse, avec la rue et le numéro, donnés au locataire après la confirmation seulement. Kilomètres inclus dès 50 km par jour, âge minimum du conducteur de 18 à 25 ans. Détail dans `docs/plan-app.md` (2.5).
- **Phase de test** (`phaseTest: true` dans `site/js/config.js`) : pour essayer l'app à plusieurs, tout est accepté. Les voitures publiées sont visibles de tous les membres, qui peuvent écrire au propriétaire et réserver. Toute réservation est confirmée d'office, même sur une voiture « sur demande ». La photo du permis de circulation est facultative, un permis à un autre nom est signalé sans bloquer, la plaque peut rester vide. Aucune vérification d'identité ni de permis de conduire. Le propriétaire voit qui a réservé, peut lui écrire et annuler. Les vérifications seront traitées plus tard ; passer `phaseTest` à `false` avant l'ouverture. Détail dans `docs/serveur.md`.
- **Bouton « Louer ma voiture » de l'en-tête** : il devient « Mes voitures » dès qu'au moins une voiture du compte est en ligne.
- **Carte de voiture** : note et nombre de locations de la voiture, photo de profil et prénom du propriétaire. Dans la maquette, la photo de profil est l'initiale du prénom.

Le contexte produit détaillé est dans [PRODUCT.md](PRODUCT.md).

## Décisions ouvertes

Ne pas trancher ces points à la place de l'utilisateur. Poser la question si une tâche en dépend.

- **Version du design system** : Équilibre, Velours ou Pop.
- **Fond du logo** : sur le bleu nuit actuel, les roues ne se voient pas. Cinq pistes dans `docs/design-system/versions.html` (Nuit, Nuit pneus clairs, Indigo, Azur, Ciel).
- **Remise des clés** : en main propre, boîte à clés, ou ouverture par le téléphone (demande du matériel dans les voitures). L'interface doit pouvoir accueillir les trois.
- **Marché** : la Suisse est supposée (francs suisses, TWINT), à confirmer.
- **Tutoiement ou vouvoiement** dans les textes de l'app.
- **Réservation immédiate ou sur demande** : la différence est retirée de la recherche. La garder sur la fiche et dans la réservation, ou n'avoir plus qu'un seul mode de réservation ?
- **Voiture d'une entreprise ou en leasing** : l'étape voiture permet de dire qu'elle appartient à une entreprise ou à un autre (leasing), mais hors phase de test le permis de circulation doit être au nom du compte. Bloquer ces voitures, ou accepter un autre détenteur (et comment le vérifier) ?

Quand un point est tranché, le déplacer dans « Décisions prises ».

## Périmètre de la première version

- Recherche de voitures par lieu, rayon et dates, avec filtres par boîte de vitesses et par distance incluse
- Réservation en quelques étapes, prix total affiché d'avance
- Paiement intégré
- Permis et pièces vérifiés une fois dans le profil
- État des lieux guidé avec photos, au départ et au retour
- Suivi des locations en cours et passées
- Rappels avant la prise en charge et avant le retour

Hors périmètre tant que ce n'est pas demandé : livraison à domicile, tarif à la minute, abonnements, fidélité, comptes entreprise, aller simple, détection automatique des dégâts, propriétaire certifié (idée gardée pour plus tard, voir `docs/plan-app.md`).

## Règles produit

Elles viennent des reproches les plus fréquents faits aux apps du marché. Elles ne se négocient pas écran par écran.

1. **Le prix affiché avant de confirmer est le prix payé.** Tout y figure : assurance, frais, kilomètres inclus, caution. Aucun frais n'apparaît à la dernière étape ni après la location sans avoir été annoncé avec son montant.
2. **La caution est claire** : montant, moment du blocage, date de libération. Elle est rendue automatiquement, jamais sur demande.
3. **Rien n'est débité avant que la réservation soit confirmée.**
4. **Aucune option pré-cochée.**
5. **On peut explorer sans compte.** Les documents ne sont demandés qu'au moment de réserver.
6. **L'identité se vérifie avant le jour J**, jamais devant la voiture. Le statut et le délai sont affichés.
7. **Les photos d'état des lieux sont horodatées et consultables par le client.**
8. **L'aide s'ouvre depuis la location concernée** et mène à un humain.
9. **Tout ce que fait le site, l'app le fait**, au même prix.

## Règles d'interface

1. Une action principale par écran.
2. L'écran dit toujours où on en est et quelle est la prochaine étape.
3. Chaque écran a ses quatre états : chargement, vide, erreur, hors ligne. Un écran sans ces états n'est pas terminé.
4. Une erreur conserve ce que l'utilisateur a saisi, dit ce qui s'est passé en une phrase et propose une issue. Jamais de message technique brut.
5. Les fonctions critiques marchent sans réseau : photos d'état des lieux, consultation de la réservation en cours.
6. Les filtres et la saisie survivent à un retour en arrière et à une mise en veille.
7. Aucune couleur, taille de texte ou espacement écrit en dur : tout passe par les jetons du design system (définis dans `docs/design-system/versions.html`, encore en cours d'affinage).

## Textes de l'app

- En français. Phrases courtes, mots courants, pas de jargon de loueur (« franchise » s'explique la première fois).
- Boutons : un verbe et son objet, par exemple « Réserver cette voiture ».
- Montants en francs suisses avec la devise, par exemple « CHF 84.50 ».
- Pas de point d'exclamation, pas de « avec succès ».

## Qualité

- Chaque parcours (recherche, réservation, paiement, état des lieux) a des tests automatisés avant d'être considéré comme fini.
- Avant de dire qu'un changement d'interface marche, le lancer et le vérifier à l'écran, y compris un cas d'erreur.
- Dire clairement ce qui n'a pas été vérifié.
- Préférer supprimer une fonction fragile plutôt que la livrer.

## Dépôt

| Chemin | Contenu |
|---|---|
| `README.md` | Présentation publique du projet |
| `docs/` | Cadrage, décisions, benchmark |
| `PRODUCT.md` | Contexte produit (utilisateurs, positionnement, engagements de marque) |
| `docs/design-system/` | Ébauches du design system |
| `assets/logo/` | Mascottes retenues et pistes de logo écartées, en SVG |
| `docs/serveur.md` | Le serveur (Supabase) : ce qu'il enregistre, les réglages du tableau de bord, ce qui a été ajouté à la base |
| `supabase/migrations/` | Les changements de la base, en SQL, dans l'ordre où ils ont été appliqués |
| `site/` | Maquette web de l'app : recherche, inscription, connexion, réservation, locations, messages, mise en location d'une voiture. Se lance avec la configuration `karly-docs`, à l'adresse `/site/` |
| `pub/` | Publicité animée de 30 secondes, avec le son. Se lance avec la configuration `karly-docs`, à l'adresse `/pub/` |
| `tests/` | Tests automatisés : `node --test tests/*.test.js` (Node 18 ou plus ; le test du parcours demande Playwright et Chromium) |
| `netlify.toml` | Publication sur Netlify : le dossier `site/` est mis en ligne à chaque push sur `main` |

Documentation, messages de commit et textes de l'app sont en français.
