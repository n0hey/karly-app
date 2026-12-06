# Le serveur de Karly

Karly utilise Supabase : le projet `karly`, hébergé à Zurich (région `eu-central-2`).

## Ce qui est sur le serveur, ce qui reste sur l'appareil

| Sur le serveur | Encore sur l'appareil seulement |
|---|---|
| Le compte : e-mail, mot de passe, confirmation de l'e-mail | Les locations et les réservations |
| Le profil : prénom (public), nom, date de naissance et usage (privés) | Les messages |
| | Les voitures mises en location et leurs photos |
| | Les photos d'état des lieux, le moyen de paiement choisi |

La base contient déjà les tables pour la suite (`voitures`, `conversations`, `messages`, `documents`) ; le site ne les utilise pas encore.

## Comment le site lui parle

| Fichier | Rôle |
|---|---|
| `site/js/config.js` | L'adresse du projet et sa clé publique. Cette clé est faite pour être publiée : ce sont les règles d'accès de la base qui protègent les données. Aucune clé secrète ne doit entrer dans le dépôt. |
| `site/js/vendor/supabase.js` | La bibliothèque supabase-js (version 2.119.2, licence MIT), copiée dans le dépôt pour que le site se charge sans dépendre d'un autre serveur. |
| `site/js/serveur.js` | Tout ce que l'app demande au serveur : inscrire, confirmer le code, connecter, déconnecter, mot de passe oublié, lire et enregistrer le profil, supprimer le compte. Chaque demande répond par un résultat ou par un code d'erreur court, traduit en phrase dans `app.js`. |

## Réglages des e-mails dans Supabase

État au 6 décembre 2026.

**Fait**
- La longueur du code est de 6 chiffres (elle était de 8, l'app en attend 6).
- Le mot de passe demande 8 caractères au minimum côté serveur aussi, comme dans l'app.

**À faire, dans cet ordre**

1. **Brancher un service d'envoi d'e-mails (SMTP).** Authentication → Emails → SMTP Settings. Le service fourni par défaut n'écrit qu'aux adresses des membres de l'équipe du projet, se limite à 2 e-mails par heure, et l'offre gratuite interdit de modifier les modèles d'e-mail tant qu'il est utilisé. Pour toute autre adresse, l'app affiche « Karly ne peut pas encore envoyer d'e-mail à cette adresse ».
2. **Mettre le code dans les e-mails**, une fois le SMTP branché. Authentication → Emails → Templates. Par défaut, Supabase envoie un lien ; l'app attend un code à 6 chiffres. Les deux modèles à changer :

   « Confirm signup », objet « Ton code de confirmation Karly » :

   ```html
   <h2>Ton code Karly</h2>

   <p>Écris ce code dans l'app pour confirmer ton adresse e-mail :</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:24px 0">{{ .Token }}</p>

   <p>Il est valable une heure. Si tu n'as pas créé de compte Karly, ignore cet e-mail.</p>
   ```

   « Reset password », objet « Ton code Karly pour changer de mot de passe » :

   ```html
   <h2>Ton code Karly</h2>

   <p>Écris ce code dans l'app pour choisir un nouveau mot de passe :</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:24px 0">{{ .Token }}</p>

   <p>Il est valable une heure. Si tu n'as rien demandé, ignore cet e-mail : ton mot de passe ne change pas.</p>
   ```

3. **Conseillé** : activer la protection contre les mots de passe compromis (Authentication → Sign In / Providers → Email).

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
