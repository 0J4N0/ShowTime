-- Every night at 3:00 UTC: delete files of confirmed shows that took place more than 7 days ago.
select cron.schedule('showtime-file-cleanup', '0 3 * * *', $$ select public.call_function('cleanup', '{}'::jsonb) $$);
