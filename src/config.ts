/* Supabase project. Both values are public by design: they ship inside the app,
   and the database rules (supabase/migrations) decide what each person may read or change. */
export const SUPABASE_URL = 'https://yuqpikcuryemfpnukawr.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_rTcFdn-hWt8a9FSTcfZmqw_CgrKzra3';

/** Where the app is published (GitHub Pages). Used in share links, calendar entries and notifications. */
export const APP_URL = 'https://0j4n0.github.io/ShowTime/';

/** Public half of the Web Push key pair (the private half is a Supabase function secret). */
export const VAPID_PUBLIC_KEY = 'BLWc8E1u7Bjomqi5EBkewiCwXn2yKiSffsivpoLsz8tz95JGYWI5qfDKk3VycRS_KuRfXAmHa2mRFSuRLsE0kbs';
