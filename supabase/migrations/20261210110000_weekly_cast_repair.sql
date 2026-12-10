-- One-time, service-role-only repair path for correcting parser output in-place.
-- It updates the current version without creating a version or change-history row.
create or replace function public.wc_repair(p jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare
  prod uuid;
  period uuid;
  version uuid;
begin
  select id into strict prod
  from public.wc_productions
  where work=p->>'work' and performance=p->>'performance' and city=p->>'city';
  select id into strict period
  from public.wc_periods
  where production_id=prod and kind=p->>'kind'
    and starts=(p->>'starts')::date and ends=(p->>'ends')::date;
  select id into strict version
  from public.wc_versions
  where period_id=period
  order by revision desc limit 1;
  update public.wc_versions set entries=p->'entries' where id=version;
end $$;

revoke all on function public.wc_repair(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wc_repair(jsonb) to service_role;
grant update on public.wc_versions to service_role;
