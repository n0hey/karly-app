-- Karly · ce qui reste privé dans une annonce : la plaque et les instructions pour trouver la voiture.
-- Seul le propriétaire les lit et les modifie, depuis n'importe lequel de ses appareils.
create table public.voitures_privees (
  id text primary key references public.voitures (id) on delete cascade,
  proprietaire uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plaque text not null default '' check (char_length(plaque) <= 12),
  instructions text not null default '' check (char_length(instructions) <= 500)
);
alter table public.voitures_privees enable row level security;
create policy "proprietaire : lire ses informations de voiture" on public.voitures_privees for select to authenticated
  using ((select auth.uid()) = proprietaire);
create policy "proprietaire : ajouter ses informations de voiture" on public.voitures_privees for insert to authenticated
  with check ((select auth.uid()) = proprietaire
    and exists (select 1 from public.voitures v where v.id = voitures_privees.id and v.proprietaire = (select auth.uid())));
create policy "proprietaire : modifier ses informations de voiture" on public.voitures_privees for update to authenticated
  using ((select auth.uid()) = proprietaire) with check ((select auth.uid()) = proprietaire);
grant select, insert, update on public.voitures_privees to authenticated;
