-- Additive delivery diagnostics. Existing cast versions and notices are untouched.
alter table public.wc_push_subscriptions
  add column disabled_at timestamptz,
  add column last_seen_at timestamptz;
alter table public.wc_push_deliveries
  add column gateway_status integer,
  add column error_code text,
  add column error_detail text,
  add column retry_after text,
  add column accepted_at timestamptz,
  add column expires_at timestamptz,
  add column received_at timestamptz,
  add column displayed_at timestamptz,
  add column display_error text;

-- r.* in the original view froze its columns before alert_scope was added.
-- Preserve the existing column order and append the missing scope.
create or replace view public.wc_run_summary with (security_invoker=true) as
select r.id,r.mode,r.started_at,r.finished_at,r.target_count,r.error,
 count(o.id) filter(where o.error is null) success_count,
 case when r.finished_at is not null and r.target_count is not null
   then r.target_count-count(o.id) filter(where o.error is null)
   else count(o.error) end failed_count,
 coalesce(sum(o.added),0) added,coalesce(sum(o.changed),0) changed,r.alert_scope
from public.wc_runs r left join public.wc_observations o on o.run_id=r.id group by r.id;
-- CREATE OR REPLACE preserves the existing service-only view/table ACLs and RLS.

create or replace function public.wc_enqueue_push() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.wc_push_deliveries(alert_id,subscription_id)
 select new.id,s.id from public.wc_push_subscriptions s
 where s.disabled_at is null and (s.audience='all' or cardinality(new.favorites)>0);
 return new;
end $$;

create or replace function public.wc_claim_push() returns table(
 alert_id uuid,subscription_id uuid,endpoint text,keys jsonb,work text,kind text
)
language sql volatile security invoker set search_path='' as $$
 with pending as (
  select d.alert_id,d.subscription_id from public.wc_push_deliveries d
  join public.wc_alerts a on a.id=d.alert_id
  join public.wc_push_subscriptions s on s.id=d.subscription_id
  where d.attempted_at is null and a.detected_at>=now()-interval '24 hours'
   and s.disabled_at is null and (s.audience='all' or cardinality(a.favorites)>0)
  order by a.detected_at,d.alert_id,d.subscription_id
  limit 1 for update of d skip locked
 ), claimed as (
  update public.wc_push_deliveries d
  set attempted_at=clock_timestamp(),expires_at=clock_timestamp()+interval '24 hours'
  from pending p where (d.alert_id,d.subscription_id)=(p.alert_id,p.subscription_id)
  returning d.alert_id,d.subscription_id
 )
 select c.alert_id,c.subscription_id,s.endpoint,s.keys,a.work,a.kind from claimed c
 join public.wc_alerts a on a.id=c.alert_id
 join public.wc_push_subscriptions s on s.id=c.subscription_id
$$;
-- Replaced functions retain their service_role-only EXECUTE grants.
notify pgrst,'reload schema';
