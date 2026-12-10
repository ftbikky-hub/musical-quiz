-- Additive migration. Private tables are accessible only through the owner-checked server.
create table public.wc_runs (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('import','manual','scheduled')),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  target_count integer,
  error text
);
create table public.wc_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.wc_settings default values;
create table public.wc_productions (
  id uuid primary key default gen_random_uuid(),
  work text not null, performance text not null, city text not null,
  unique(work, performance, city)
);
create table public.wc_periods (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null references public.wc_productions,
  kind text not null check (kind in ('weekly','actual')),
  starts date not null, ends date not null,
  unique(production_id, kind, starts),
  check ((kind='weekly' and extract(isodow from starts)=1 and ends=starts+6)
      or (kind='actual' and ends=starts))
);
create index wc_period_dates on public.wc_periods (starts desc, ends);
create table public.wc_versions (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.wc_periods,
  revision integer not null check (revision>0),
  run_id uuid not null references public.wc_runs,
  entries jsonb not null check (jsonb_typeof(entries)='array' and jsonb_array_length(entries)>0),
  unique(period_id, revision)
);
create table public.wc_observations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.wc_runs,
  url text not null,
  observed_at timestamptz not null default clock_timestamp(),
  period_id uuid references public.wc_periods,
  version_id uuid references public.wc_versions,
  period_raw text, updated_raw text, theater text,
  added integer not null default 0, changed integer not null default 0, error text,
  unique(run_id,period_id)
);
create index wc_last_observation on public.wc_observations(period_id, observed_at desc);
create table public.wc_changes (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.wc_versions,
  recorded_at timestamptz not null default clock_timestamp(),
  category text not null, role text not null,
  before_cast jsonb not null, after_cast jsonb not null
);
create index wc_changes_time on public.wc_changes(recorded_at desc);
create index wc_changes_version on public.wc_changes(version_id);

alter table public.wc_settings enable row level security;
alter table public.wc_runs enable row level security;
alter table public.wc_productions enable row level security;
alter table public.wc_periods enable row level security;
alter table public.wc_versions enable row level security;
alter table public.wc_observations enable row level security;
alter table public.wc_changes enable row level security;
revoke all on public.wc_settings, public.wc_runs, public.wc_productions, public.wc_periods,
  public.wc_versions, public.wc_changes, public.wc_observations from public,anon,authenticated,service_role;
grant select,update on public.wc_settings to service_role;
grant select,insert,update on public.wc_runs to service_role;
grant select,insert on public.wc_productions,public.wc_periods,public.wc_versions,public.wc_changes,public.wc_observations to service_role;
-- One execution across all entry points. An interrupted process expires and cannot commit again.
create function public.wc_begin(p_mode text) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid;
begin
  perform pg_advisory_xact_lock(143047122, 1);
  update public.wc_runs set finished_at=clock_timestamp(), error='実行時間を超過しました'
   where finished_at is null and started_at < clock_timestamp()- interval '15 minutes';
  if exists(select from public.wc_runs where finished_at is null) then raise exception '取得を実行中です'; end if;
  if p_mode='scheduled' and not (select enabled from public.wc_settings where singleton) then return null; end if;
  if p_mode in ('scheduled','manual') and exists(select from public.wc_runs where mode in ('manual','scheduled') and started_at > clock_timestamp()-interval '10 minutes') then
    raise exception '公式サイトの再取得は10分以上間隔を空けてください';
  end if;
  insert into public.wc_runs(mode) values(p_mode) returning id into new_id;
  return new_id;
end $$;

create function public.wc_record(p_run uuid, p jsonb) returns void language plpgsql security invoker set search_path='' as $$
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
  if prev.entries is distinct from new_rows then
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
revoke all on function public.wc_begin(text),public.wc_record(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wc_begin(text),public.wc_record(uuid,jsonb) to service_role;

create view public.wc_current with (security_invoker=true) as
select p.id,p.starts,p.ends,p.kind,t.work,t.performance,t.city,o.theater,o.url,o.period_raw,o.updated_raw,o.observed_at,v.entries,v.revision
from public.wc_periods p join public.wc_productions t on t.id=p.production_id
join lateral (select * from public.wc_observations where period_id=p.id order by observed_at desc,id limit 1) o on true
join public.wc_versions v on v.id=o.version_id;
create view public.wc_history with (security_invoker=true) as
select c.*,p.id period_id,p.starts,p.kind,t.work,t.performance,t.city from public.wc_changes c
join public.wc_versions v on v.id=c.version_id join public.wc_periods p on p.id=v.period_id
join public.wc_productions t on t.id=p.production_id;
create view public.wc_run_summary with (security_invoker=true) as
select r.*,count(o.id) filter(where o.error is null) success_count,case when r.finished_at is not null and r.target_count is not null then r.target_count-count(o.id) filter(where o.error is null) else count(o.error) end failed_count,
coalesce(sum(o.added),0) added,coalesce(sum(o.changed),0) changed
from public.wc_runs r left join public.wc_observations o on o.run_id=r.id group by r.id;
create view public.wc_search with (security_invoker=true) as
select c.id,c.starts,c.ends,c.kind,c.work,c.performance,c.city,
entry->>'actor' actor,entry->>'role' role,entry->>'category' category,entry->>'raw' raw,
slot->>'date' as day, slot->>'session' as session,
coalesce((slot->>'date')::date,c.starts) filter_start, coalesce((slot->>'date')::date,c.ends) filter_end
from public.wc_current c cross join lateral jsonb_array_elements(c.entries) entry
left join lateral jsonb_array_elements(entry->'slots') slot on true;
revoke all on public.wc_current,public.wc_history,public.wc_run_summary,public.wc_search from public,anon,authenticated,service_role;
grant select on public.wc_current,public.wc_history,public.wc_run_summary,public.wc_search to service_role;
create function public.wc_suggest(field_name text, term text) returns table(label text)
language sql stable security invoker set search_path='' as $$
  select distinct case field_name when 'actor' then s.actor when 'work' then s.work when 'role' then s.role end as label
  from public.wc_search s
  where length(term) between 1 and 100 and strpos(lower(case field_name when 'actor' then s.actor when 'work' then s.work when 'role' then s.role end),lower(term))>0
  order by label limit 20
$$;
revoke all on function public.wc_suggest(text,text) from public,anon,authenticated,service_role;
grant execute on function public.wc_suggest(text,text) to service_role;
