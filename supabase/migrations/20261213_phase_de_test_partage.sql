-- Karly · phase de test : voitures, réservations et messages partagés entre membres.
-- Pendant la phase de test, toute réservation est acceptée d'office (statut « confirmee ») et aucune
-- vérification d'identité ou de permis n'est demandée. À revoir avant l'ouverture.

-- Les kilomètres inclus par jour (null : illimités).
alter table public.voitures add column km_jour integer check (km_jour is null or km_jour between 1 and 9999);
grant insert (km_jour), update (km_jour) on public.voitures to authenticated;

-- Une même voiture ne peut pas être réservée deux fois sur des dates qui se chevauchent.
create extension if not exists btree_gist with schema extensions;

create table public.reservations (
  id text primary key check (id ~ '^[a-z0-9-]{6,40}$'),
  voiture text references public.voitures (id) on delete set null,
  locataire uuid not null references auth.users (id) on delete cascade,
  proprietaire uuid not null references auth.users (id) on delete cascade,
  debut timestamptz not null,
  fin timestamptz not null,
  statut text not null check (statut in ('confirmee', 'en_cours', 'terminee', 'annulee')),
  -- Ce que le locataire a vu en réservant : la voiture, les options, le prix détaillé.
  donnees jsonb not null check (pg_column_size(donnees) <= 20000),
  -- Ce qui arrive ensuite : états des lieux (compteur, carburant, date), total final, annulation.
  suivi jsonb not null default '{}'::jsonb check (pg_column_size(suivi) <= 20000),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  check (fin > debut),
  check (locataire <> proprietaire),
  constraint reservations_sans_chevauchement exclude using gist (voiture with =, tstzrange(debut, fin) with &&)
    where (statut in ('confirmee', 'en_cours'))
);
create index reservations_locataire on public.reservations (locataire);
create index reservations_proprietaire on public.reservations (proprietaire);
create trigger dater_modification before update on public.reservations
  for each row execute function public.dater_modification();

alter table public.reservations enable row level security;
create policy "participants : lire leurs reservations" on public.reservations for select to authenticated
  using ((select auth.uid()) in (locataire, proprietaire));
grant select on public.reservations to authenticated;

-- Réserver une voiture en ligne. Phase de test : la réservation est confirmée tout de suite, même « sur demande ».
create function public.reserver(p_id text, p_voiture text, p_debut timestamptz, p_fin timestamptz, p_donnees jsonb)
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  v public.voitures;
  r public.reservations;
begin
  if moi is null then raise exception 'non_connecte' using errcode = '28000'; end if;
  select * into v from public.voitures x where x.id = p_voiture and x.statut = 'en_ligne';
  if not found then raise exception 'voiture_introuvable' using errcode = 'P0002'; end if;
  if v.proprietaire = moi then raise exception 'propre_voiture' using errcode = '22023'; end if;
  if p_debut is null or p_fin is null or p_fin <= p_debut or p_debut < now() - interval '15 minutes'
     or p_fin - p_debut > interval '60 days' then
    raise exception 'dates_invalides' using errcode = '22023';
  end if;
  insert into public.reservations (id, voiture, locataire, proprietaire, debut, fin, statut, donnees)
  values (p_id, v.id, moi, v.proprietaire, p_debut, p_fin, 'confirmee', coalesce(p_donnees, '{}'::jsonb))
  returning * into r;
  return r;
exception when exclusion_violation then
  raise exception 'deja_reservee' using errcode = '23P01';
end $$;

-- Faire avancer une location : départ, retour, annulation. Chacun ne peut faire que ce qui lui revient.
create function public.suivre_reservation(p_id text, p_statut text, p_suivi jsonb)
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  r public.reservations;
  permis boolean;
begin
  if moi is null then raise exception 'non_connecte' using errcode = '28000'; end if;
  select * into r from public.reservations x where x.id = p_id and moi in (x.locataire, x.proprietaire) for update;
  if not found then raise exception 'reservation_introuvable' using errcode = 'P0002'; end if;
  if r.statut = p_statut then
    permis := true;
  elsif moi = r.locataire then
    permis := (r.statut, p_statut) in (('confirmee', 'en_cours'), ('en_cours', 'terminee'), ('confirmee', 'annulee'));
  else
    permis := (r.statut, p_statut) in (('confirmee', 'annulee'));
  end if;
  if not permis then raise exception 'changement_refuse' using errcode = '22023'; end if;
  update public.reservations x set statut = p_statut, suivi = x.suivi || coalesce(p_suivi, '{}'::jsonb)
  where x.id = p_id returning * into r;
  return r;
end $$;

-- Les dates déjà prises d'une voiture en ligne, sans dire par qui.
create function public.creneaux_pris(p_voiture text)
returns table (debut timestamptz, fin timestamptz) language sql stable security definer set search_path = '' as $$
  select r.debut, r.fin from public.reservations r
  join public.voitures v on v.id = r.voiture and v.statut = 'en_ligne'
  where r.voiture = p_voiture and r.statut in ('confirmee', 'en_cours') and r.fin > now();
$$;

-- La conversation liée à une location, créée si besoin : le propriétaire peut ainsi écrire le premier.
create function public.ouvrir_conversation(p_reservation text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  r public.reservations;
  c uuid;
begin
  if moi is null then raise exception 'non_connecte' using errcode = '28000'; end if;
  select * into r from public.reservations x where x.id = p_reservation and moi in (x.locataire, x.proprietaire);
  if not found or r.voiture is null then raise exception 'reservation_introuvable' using errcode = 'P0002'; end if;
  insert into public.conversations (voiture, voiture_modele, locataire, proprietaire)
  select v.id, v.modele, r.locataire, r.proprietaire from public.voitures v where v.id = r.voiture
  on conflict (voiture, locataire) do nothing;
  select x.id into c from public.conversations x where x.voiture = r.voiture and x.locataire = r.locataire;
  if c is null then raise exception 'reservation_introuvable' using errcode = 'P0002'; end if;
  return c;
end $$;

revoke execute on function public.reserver(text, text, timestamptz, timestamptz, jsonb) from public, anon;
revoke execute on function public.suivre_reservation(text, text, jsonb) from public, anon;
revoke execute on function public.ouvrir_conversation(text) from public, anon;
revoke execute on function public.creneaux_pris(text) from public;
grant execute on function public.reserver(text, text, timestamptz, timestamptz, jsonb) to authenticated;
grant execute on function public.suivre_reservation(text, text, jsonb) to authenticated;
grant execute on function public.ouvrir_conversation(text) to authenticated;
grant execute on function public.creneaux_pris(text) to anon, authenticated;
