-- Runs the reminder scheduler every five minutes from inside Supabase.
-- Run this once in the Supabase SQL editor AFTER the app is deployed. Replace both values first.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR-APP-ADDRESS', 'vbo_site_url');   -- no trailing slash
select vault.create_secret('YOUR-CRON_SECRET', 'vbo_cron_secret');        -- the same CRON_SECRET the app uses

select cron.schedule('vbo-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'vbo_site_url') || '/api/cron',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'vbo_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
$$);

-- To check it:  select status_code, content, created from net._http_response order by created desc limit 5;
-- To stop it:   select cron.unschedule('vbo-reminders');
