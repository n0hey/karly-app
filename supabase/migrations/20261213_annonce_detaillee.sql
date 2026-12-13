-- Karly · l'annonce détaillée : marque et modèle séparés, à qui appartient la voiture, pneus, équipements,
-- description, jusqu'à 8 photos, et n'importe quelle localité de Suisse (avec ses coordonnées) au lieu de cinq villes.
-- Appliquée quand la table ne contenait aucune voiture.

-- « modele » garde le nom affiché (marque et modèle), utilisé aussi par les conversations.
alter table public.voitures drop constraint voitures_modele_check;
alter table public.voitures add constraint voitures_modele_check check (char_length(modele) between 2 and 80);
alter table public.voitures add column marque text not null default '' check (char_length(marque) <= 30);
alter table public.voitures add column nom_modele text not null default '' check (char_length(nom_modele) <= 40);

alter table public.voitures drop constraint voitures_energie_check;
alter table public.voitures add constraint voitures_energie_check
  check (energie in ('Essence', 'Diesel', 'Hybride', 'Hybride rechargeable', 'Électrique'));

-- « ville » contient désormais le nom de la localité ; ses coordonnées servent à la distance dans la recherche.
alter table public.voitures add column npa text not null default '' check (npa ~ '^([0-9]{4})?$');
alter table public.voitures add column lat double precision check (lat between 45.7 and 47.9);
alter table public.voitures add column lon double precision check (lon between 5.8 and 10.6);

alter table public.voitures add column appartient text not null default 'particulier' check (appartient in ('particulier', 'entreprise', 'autre'));
alter table public.voitures add column pneus text check (pneus in ('ete', 'toutes-saisons', 'hiver', 'hiver-cloutes'));
alter table public.voitures add column equipements text[] not null default '{}' check (cardinality(equipements) <= 40);
alter table public.voitures add column description text not null default '' check (char_length(description) <= 600);

-- Les photos qui suivent la principale (numéros 1 à 7) ; la principale (0) existe toujours.
alter table public.voitures drop column photo_interieur, drop column photo_coffre;
alter table public.voitures add column photos smallint[] not null default '{}'
  check (cardinality(photos) <= 7 and photos <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);

grant select (marque, nom_modele, npa, lat, lon, appartient, pneus, equipements, description, photos) on public.voitures to anon, authenticated;
grant insert (marque, nom_modele, npa, lat, lon, appartient, pneus, equipements, description, photos),
      update (marque, nom_modele, npa, lat, lon, appartient, pneus, equipements, description, photos) on public.voitures to authenticated;

-- Privés : la rue et le numéro (donnés au locataire après la confirmation), et la précision « Autre » sur le propriétaire.
alter table public.voitures_privees add column adresse text not null default '' check (char_length(adresse) <= 80);
alter table public.voitures_privees add column precision text not null default '' check (char_length(precision) <= 60);
