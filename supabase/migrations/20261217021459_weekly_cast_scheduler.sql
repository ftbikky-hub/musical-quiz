-- DB scheduler is independent of GitHub runner start delays.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create table public.wc_scheduler_config (
 singleton boolean primary key default true check(singleton),
 secret text not null check(length(secret)>=64)
);
alter table public.wc_scheduler_config enable row level security;
revoke all on public.wc_scheduler_config from public,anon,authenticated,service_role;
grant select on public.wc_scheduler_config to service_role;
-- Generate only in the database; never return/log the secret.
insert into public.wc_scheduler_config(singleton,secret)
values(true,gen_random_uuid()::text||gen_random_uuid()::text);

create function public.wc_dispatch_acquisition(p_scope text default 'auto') returns bigint
language plpgsql volatile security invoker set search_path='' as $$
declare stamp text; signing_key text; request_id bigint;
begin
 if p_scope is null or p_scope not in ('auto','weekly','actual','both') then raise exception 'Invalid cast scope'; end if;
 if not coalesce((select enabled from public.wc_settings where singleton),false) then return null; end if;
 select secret into strict signing_key from public.wc_scheduler_config where singleton;
 stamp:=floor(extract(epoch from clock_timestamp()))::bigint::text;
 select net.http_post(
  url:='https://musical-quiz-delta.vercel.app/cast/weekly/scheduled',
  body:='{}'::jsonb,
  headers:=jsonb_build_object('Content-Type','application/json','X-Cast-Scope',p_scope,'Authorization',
   'CastCron '||stamp||':'||encode(extensions.hmac(convert_to('cast-cron-v1:'||stamp||':'||p_scope,'UTF8'),convert_to(signing_key,'UTF8'),'sha256'),'hex')),
  timeout_milliseconds:=65000
 ) into request_id;
 return request_id;
end $$;
revoke all on function public.wc_dispatch_acquisition(text) from public,anon,authenticated,service_role;
-- The cron job runs as its creating DB administrator. No Data API caller can dispatch it.
select cron.schedule('private-cast-acquisition','5,35 * * * *','select public.wc_dispatch_acquisition()');
-- Activation is an explicit deployment step, after the endpoint is live.
select cron.alter_job(job_id:=(select jobid from cron.job where jobname='private-cast-acquisition'),active:=false);
notify pgrst,'reload schema';
