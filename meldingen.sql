-- Planning van de pushmeldingen (alleen op Supabase, niet lokaal).
-- Dit is al toegepast op jouw project. Dit bestand is er voor de volledigheid.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function app_private.push_ping(p_idle boolean default false)
returns void language plpgsql security definer set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url := 'https://apwrmeknhdbpgksqqdwo.supabase.co/functions/v1/push',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('idle', p_idle));
exception when others then null;
end;
$$;

create or replace function app_private.entries_push()
returns trigger language plpgsql security definer set search_path = public, extensions
as $$
begin
  if new.status = 'done' and new.day = app_private.today() then perform app_private.push_ping(false); end if;
  return null;
end;
$$;

drop trigger if exists entries_push on public.entries;
create trigger entries_push after insert or update of status on public.entries
  for each row execute function app_private.entries_push();

revoke all on function app_private.push_ping(boolean) from public, anon, authenticated;
revoke all on function app_private.entries_push() from public, anon, authenticated;

-- elke dag om 17:00 UTC (18:00 of 19:00 Nederlandse tijd): wie is stil?
select cron.schedule('xman-stil', '0 17 * * *', $cron$select app_private.push_ping(true)$cron$);
