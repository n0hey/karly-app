/* Karly · où se trouve le serveur.
   L'adresse du projet Supabase et sa clé publique. Cette clé est faite pour être publiée avec le site :
   elle ne donne que les droits que les règles d'accès de la base accordent à chaque membre. */
window.KarlyConfig = {
  supabaseUrl: "https://dzrrhapkklhrcqedbmxc.supabase.co",
  supabaseCle: "sb_publishable_YN67uT2lZ5ZmpLZBOw6Qqg_4yD2q7ko",
  /* Phase de test : les réservations sont acceptées d'office et la photo du permis de circulation est facultative.
     Aucune vérification d'identité ni de permis. À passer à false avant l'ouverture. */
  phaseTest: true,
};
