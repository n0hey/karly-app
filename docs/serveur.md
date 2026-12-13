# Le serveur de Karly

Karly utilise Supabase : le projet `karly`, hébergé à Zurich (région `eu-central-2`).

## Ce qui est sur le serveur, ce qui reste sur l'appareil

| Sur le serveur | Encore sur l'appareil seulement |
|---|---|
| Le compte : e-mail, mot de passe, confirmation de l'e-mail | L'annonce tant qu'elle n'est pas publiée (brouillon) |
| Le profil : prénom (public), nom, date de naissance et usage (privés) | La photo du permis de circulation et ce qui y a été lu |
| Les voitures publiées et leurs photos (dossier de stockage `voitures`, public) | Les photos d'état des lieux |
| La plaque, la rue et le numéro, les instructions d'accès (`voitures_privees`, visibles du seul propriétaire) | Le moyen de paiement choisi |
| Les réservations entre membres, leur suivi (départ, retour, annulation) | Les voitures d'exemple de `donnees/voitures.json`, leurs locations et leurs messages |
| Les conversations et les messages entre membres | |

La table `documents` existe déjà pour la suite ; le site ne l'utilise pas encore.

## Phase de test

`phaseTest: true` dans `site/js/config.js` ouvre l'app aux essais entre membres :

- toute réservation est acceptée d'office, même sur une voiture « sur demande » (la fonction `reserver` enregistre toujours le statut `confirmee`) ;
- la photo du permis de circulation est facultative, un permis à un autre nom est signalé sans bloquer, et la plaque peut rester vide ;
- aucune vérification d'identité ni de permis de conduire n'est demandée ;
- le paiement n'est pas actif : rien n'est débité.

Avant l'ouverture, passer `phaseTest` à `false` et revoir la fonction `reserver` (réservation sur demande, accord du propriétaire).

Ce que l'app fait avec le serveur pendant la phase de test :

- **Publier une voiture** envoie l'annonce dans `voitures` (avec la localité et ses coordonnées, les pneus, les équipements, la description), la plaque, la rue et le numéro et les instructions dans `voitures_privees`, et ses photos dans `voitures/{membre}/{voiture}/{0 à 7}.jpg` (0 est la photo principale). Une photo retirée de l'annonce est effacée du serveur à l'enregistrement suivant. Mettre en pause, remettre en ligne et supprimer passent aussi par le serveur.
- **Sur un autre appareil**, les voitures publiées du membre apparaissent dans « Mes voitures » et leurs photos y sont copiées : l'annonce s'y modifie comme sur l'appareil d'origine.
- **La recherche** montre les voitures d'exemple et celles des membres. Une recherche restée ouverte se met à jour toutes les 30 secondes ; la fiche d'une voiture de membre est relue à chaque ouverture.
- **Réserver** une voiture de membre appelle `reserver`. Deux réservations qui se chevauchent sont refusées par la base (contrainte `reservations_sans_chevauchement`) ; la fiche affiche « Déjà réservée à ces dates ».
- **Le suivi** (état des lieux de départ et de retour, annulation) passe par `suivre_reservation`. Le locataire fait avancer sa location ; le propriétaire ne peut que l'annuler tant qu'elle n'a pas commencé. Les écrans Locations, la fiche d'une location et Mes voitures se relisent toutes les 15 secondes.
- **Les messages** : le premier message à propos d'une voiture crée la conversation (`envoyer_message`). Le propriétaire peut écrire au locataire depuis une réservation (`ouvrir_conversation`). Une conversation ouverte se relit toutes les 4 secondes, la liste toutes les 8 secondes.
- Toute demande au serveur abandonne après 15 secondes (une minute pour un envoi) : l'app affiche alors une erreur au lieu d'attendre sans fin.

Les photos d'état des lieux restent sur le téléphone du locataire : le propriétaire voit seulement que la location est en cours, puis terminée.

## Comment le site lui parle

| Fichier | Rôle |
|---|---|
| `site/js/config.js` | L'adresse du projet et sa clé publique. Cette clé est faite pour être publiée : ce sont les règles d'accès de la base qui protègent les données. Aucune clé secrète ne doit entrer dans le dépôt. |
| `site/js/vendor/supabase.js` | La bibliothèque supabase-js (version 2.119.2, licence MIT), copiée dans le dépôt pour que le site se charge sans dépendre d'un autre serveur. |
| `site/js/serveur.js` | Tout ce que l'app demande au serveur : le compte et le profil (inscrire, confirmer le code, connecter, déconnecter, mot de passe oublié, supprimer le compte), les voitures (publier, mettre en pause, supprimer, lire celles en ligne), les réservations et les messages. Chaque demande répond par un résultat ou par un code d'erreur court, traduit en phrase dans `app.js`. |
| `tests/fixtures/faux-serveur.js` | Un faux serveur en mémoire qui remplace `serveur.js` dans les tests automatiques. |

## Réglages à faire dans le tableau de bord Supabase

Ces réglages ne peuvent pas être faits depuis le dépôt. Sans eux, l'inscription ne marche que pour les adresses de l'équipe.

1. **Mettre le code dans les e-mails.** Authentication → Emails → Templates. Par défaut, Supabase envoie un lien ; l'app attend un code à 6 chiffres. Dans « Confirm signup » et dans « Reset password », remplacer le contenu par un texte qui contient `{{ .Token }}`, par exemple :

   ```html
   <h2>Ton code Karly</h2>
   <p>Écris ce code dans l'app pour continuer :</p>
   <p style="font-size:28px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
   <p>Si tu n'as rien demandé, ignore cet e-mail.</p>
   ```

2. **Brancher un vrai service d'envoi d'e-mails (SMTP).** Authentication → Emails → SMTP Settings. Le service d'envoi fourni par défaut n'écrit qu'aux adresses des membres de l'équipe du projet et se limite à quelques e-mails par heure. Pour toute autre adresse, l'app affiche « Karly ne peut pas encore envoyer d'e-mail à cette adresse ».
3. **Vérifier la longueur du code** : Authentication → Sign In / Providers → Email → « Email OTP Length » doit valoir 6.
4. **Conseillé** : activer la protection contre les mots de passe compromis (Authentication → Sign In / Providers → Email).

À savoir : sur l'offre gratuite, un projet sans activité pendant une semaine est mis en pause. Il faut alors le relancer depuis le tableau de bord, sinon l'app répond « Quelque chose n'a pas marché de notre côté ».

## Ce qui a été ajouté à la base pour l'inscription

Migration `inscription_usage_et_age`, appliquée le 6 décembre 2026 :

```sql
alter table public.profils_prives
  add column usage text check (usage in ('louer', 'proposer', 'les-deux'));
grant update (usage) on public.profils_prives to authenticated;

-- La date de naissance d'un membre ne peut pas donner moins de 18 ans.
create function public.verifier_naissance() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.naissance is not null and new.naissance > (current_date - interval '18 years')::date then
    raise exception 'age_minimum' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public.verifier_naissance() from public, anon, authenticated;
create trigger verifier_naissance
  before insert or update of naissance on public.profils_prives
  for each row execute function public.verifier_naissance();

-- Enregistre en une fois le prénom (public) et le nom, la date de naissance et l'usage (privés) du membre connecté.
create function public.enregistrer_profil(p_prenom text, p_nom text, p_naissance date, p_usage text)
returns void language plpgsql set search_path = '' as $$
declare
  moi uuid := auth.uid();
  le_prenom text := btrim(coalesce(p_prenom, ''));
  le_nom text := btrim(coalesce(p_nom, ''));
begin
  if moi is null then raise exception 'non_connecte' using errcode = '28000'; end if;
  if char_length(le_prenom) not between 1 and 40 then raise exception 'prenom_invalide' using errcode = '22023'; end if;
  if char_length(le_nom) not between 1 and 60 then raise exception 'nom_invalide' using errcode = '22023'; end if;
  if p_naissance is null then raise exception 'naissance_invalide' using errcode = '22023'; end if;
  if p_usage is null or p_usage not in ('louer', 'proposer', 'les-deux') then raise exception 'usage_invalide' using errcode = '22023'; end if;
  update public.profils set prenom = le_prenom where id = moi;
  if not found then raise exception 'profil_introuvable' using errcode = 'P0002'; end if;
  update public.profils_prives set nom = le_nom, naissance = p_naissance, usage = p_usage where id = moi;
  if not found then raise exception 'profil_introuvable' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.enregistrer_profil(text, text, date, text) from public, anon;
grant execute on function public.enregistrer_profil(text, text, date, text) to authenticated;
```

Le reste de la base (tables, règles d'accès, fonction `supprimer_mon_compte`) vient de la migration `comptes_profils_messages`, qui n'est pas encore copiée dans le dépôt.

## Ce qui a été ajouté à la base pour la phase de test

Migrations appliquées le 13 décembre 2026, copiées dans `supabase/migrations/` :

- `20261213_phase_de_test_partage.sql` : la colonne `voitures.km_jour` ; la table `reservations` (lisible par le locataire et le propriétaire seulement, sans chevauchement possible pour une même voiture) ; les fonctions `reserver`, `suivre_reservation`, `creneaux_pris` (les dates prises d'une voiture, sans dire par qui) et `ouvrir_conversation`.
- `20261213_voitures_privees.sql` : la table `voitures_privees` (plaque et instructions d'accès), lisible et modifiable par le seul propriétaire.
- `20261213_annonce_detaillee.sql` : l'annonce détaillée de la mise en ligne en sept étapes. Marque et modèle séparés (`modele` garde le nom affiché), à qui appartient la voiture, pneus, équipements, description, numéros des photos (`photos`, de 1 à 7), localité libre avec son NPA et ses coordonnées, énergie « Hybride rechargeable ». Dans `voitures_privees` : la rue et le numéro, et la précision sur le propriétaire quand il est « Autre ». Les colonnes `photo_interieur` et `photo_coffre` sont retirées.

Les fonctions sont en `security definer` : elles vérifient elles-mêmes qui appelle. L'outil de conseil de Supabase les signale pour cette raison ; c'est voulu.
