-- Keep official display order in entries, but do not treat an order-only
-- difference as a new cast version or a cast change.
create or replace function public.wc_record(p_run uuid, p jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare
  prod uuid; period uuid; version uuid; prev public.wc_versions;
  old_rows jsonb; new_rows jsonb := p->'entries'; change_count int := 0;
begin
  perform 1 from public.wc_runs where id=p_run and finished_at is null for update;
  if not found then raise exception '取得実行が終了しています'; end if;
  if jsonb_typeof(new_rows) is distinct from 'array' or jsonb_array_length(new_rows)=0 then raise exception '空の配役'; end if;
  insert into public.wc_productions(work,performance,city) values(p->>'work',p->>'performance',p->>'city') on conflict do nothing;
  select id into strict prod from public.wc_productions where work=p->>'work' and performance=p->>'performance' and city=p->>'city';
  insert into public.wc_periods(production_id,kind,starts,ends) values(prod,p->>'kind',(p->>'starts')::date,(p->>'ends')::date) on conflict do nothing;
  select id into strict period from public.wc_periods where production_id=prod and kind=p->>'kind' and starts=(p->>'starts')::date and ends=(p->>'ends')::date;
  select * into prev from public.wc_versions where period_id=period order by revision desc limit 1;
  version := prev.id;
  if prev.entries is distinct from new_rows and
     (select jsonb_agg(e order by e) from jsonb_array_elements(prev.entries) e) is distinct from
     (select jsonb_agg(e order by e) from jsonb_array_elements(new_rows) e) then
    insert into public.wc_versions(period_id,revision,run_id,entries) values(period,coalesce(prev.revision,0)+1,p_run,new_rows) returning id into version;
    if prev.id is not null then
      old_rows := prev.entries;
      insert into public.wc_changes(version_id,category,role,before_cast,after_cast)
      with old_groups as (select e->>'category' category,e->>'role' role,jsonb_agg(e order by e) members from jsonb_array_elements(old_rows) e group by 1,2),
           new_groups as (select e->>'category' category,e->>'role' role,jsonb_agg(e order by e) members from jsonb_array_elements(new_rows) e group by 1,2)
      select version, category, role, coalesce(o.members,'[]'),coalesce(n.members,'[]')
      from old_groups o full join new_groups n using(category,role) where o.members is distinct from n.members;
      get diagnostics change_count = row_count;
    end if;
  end if;
  insert into public.wc_observations(run_id,url,period_id,version_id,period_raw,updated_raw,theater,added,changed)
  values(p_run,p->>'url',period,version,p->>'periodRaw',p->>'updatedRaw',p->>'theater',
         case when prev.id is null then jsonb_array_length(new_rows) else 0 end,change_count);
end $$;

revoke all on function public.wc_record(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wc_record(uuid,jsonb) to service_role;
