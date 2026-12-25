// Online sharing settings. Leave both empty and the app works only on this phone, as before.
// Find them in Supabase under Project Settings. The publishable key is made to be public;
// the database rules in supabase/schema.sql are what protect the records.
// NEVER put the secret key or the database password here.
window.DAIRY_CONFIG = {
  url: 'https://kmvoekdzfgxdmuyzduub.supabase.co',   // Project URL, like https://abcdefgh.supabase.co
  key: 'sb_publishable_kOo2OcFMd3IOnepnF4OyAw_iRDykspU',   // publishable key, starts with sb_publishable_
};
