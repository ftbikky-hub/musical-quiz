alter table public.wc_runs add column alert_scope text
  check (alert_scope in ('weekly','actual','both'));

create table public.wc_alert_baselines (
  kind text primary key check (kind in ('weekly','actual')),
  starts date not null,
  sheets jsonb not null
);
create table public.wc_alerts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.wc_runs,
  period_id uuid not null references public.wc_periods,
  kind text not null check (kind in ('weekly','actual')),
  starts date not null, ends date not null,
  work text not null, performance text not null, city text not null,
  source_url text not null,
  changes jsonb not null, moves jsonb not null,
  favorites text[] not null,
  detected_at timestamptz not null,
  read_at timestamptz,
  unique(run_id,period_id)
);
create index wc_alerts_recent on public.wc_alerts(detected_at desc,id);
create table public.wc_push_config (
  singleton boolean primary key default true check (singleton),
  public_key text not null, private_key text not null
);
create table public.wc_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  keys jsonb not null,
  audience text not null check (audience in ('all','favorites')),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.wc_push_deliveries (
  alert_id uuid not null references public.wc_alerts,
  subscription_id uuid not null references public.wc_push_subscriptions on delete cascade,
  attempted_at timestamptz,
  outcome text check (outcome in ('sent','failed')),
  primary key(alert_id,subscription_id)
);
alter table public.wc_alert_baselines enable row level security;
alter table public.wc_alerts enable row level security;
alter table public.wc_push_config enable row level security;
alter table public.wc_push_subscriptions enable row level security;
alter table public.wc_push_deliveries enable row level security;
revoke all on public.wc_alert_baselines,public.wc_alerts,public.wc_push_config,
  public.wc_push_subscriptions,public.wc_push_deliveries from public,anon,authenticated,service_role;
grant select,insert,update on public.wc_alert_baselines to service_role;
grant select,insert on public.wc_alerts to service_role;
grant update(read_at) on public.wc_alerts to service_role;
grant select,insert on public.wc_push_config to service_role;
grant select,insert,update,delete on public.wc_push_subscriptions to service_role;
grant select,insert,update on public.wc_push_deliveries to service_role;

create function public.wc_alert_snapshot(p_run uuid, p_kind text)
returns table(starts date, sheets jsonb)
language sql stable security invoker set search_path='' as $$
  select min(p.starts), jsonb_object_agg(p.production_id, jsonb_build_object(
    'id',p.id,'ends',p.ends,'work',t.work,'performance',t.performance,'city',t.city,
    'url',o.url,'entries',v.entries))
  from public.wc_observations o
  join public.wc_periods p on p.id=o.period_id
  join public.wc_productions t on t.id=p.production_id
  join public.wc_versions v on v.id=o.version_id
  where o.run_id=p_run and o.error is null and p.kind=p_kind
  having count(*) > 0 and min(p.starts)=max(p.starts)
    and count(*)=count(distinct p.production_id)
$$;

-- Start with the most recent complete official capture, if one is available.
insert into public.wc_alert_baselines(kind,starts,sheets)
select k.kind,s.starts,s.sheets from (values ('weekly'),('actual')) k(kind)
cross join lateral (
  select b.* from public.wc_run_summary r
  cross join lateral public.wc_alert_snapshot(r.id,k.kind) b
  where r.finished_at is not null and r.error is null and r.mode in ('scheduled','manual')
    and r.target_count > 0 and r.success_count=r.target_count
  order by r.finished_at desc limit 1
) s;

create function public.wc_publish_alerts() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  source_kind text; prior public.wc_alert_baselines; snapshot record;
  compare_slots boolean;
begin
  if old.finished_at is not null or new.finished_at is null or new.error is not null
    or new.mode='import' or new.alert_scope is null or new.target_count is null then return new; end if;
  if (select count(*) from public.wc_observations where run_id=new.id
       and error is null and version_id is not null) <> new.target_count
    or exists(select 1 from public.wc_observations where run_id=new.id and error is not null)
    then return new; end if;

  foreach source_kind in array array['weekly','actual'] loop
    if new.alert_scope not in ('both',source_kind) then continue; end if;
    select * into snapshot from public.wc_alert_snapshot(new.id,source_kind);
    if not found then continue; end if;
    select * into prior from public.wc_alert_baselines where kind=source_kind for update;
    if prior.starts > snapshot.starts then continue; end if;
    compare_slots := prior.starts = snapshot.starts;
    if compare_slots or (source_kind='weekly' and prior.starts=snapshot.starts-7) then
      with old_entries as (
        select s.key production,s.value sheet,e.entry
        from jsonb_each(prior.sheets) s
        cross join lateral jsonb_array_elements(s.value->'entries') e(entry)
        where snapshot.sheets ? s.key
      ), new_entries as (
        select s.key production,s.value sheet,e.entry
        from jsonb_each(snapshot.sheets) s
        cross join lateral jsonb_array_elements(s.value->'entries') e(entry)
      ), role_groups as (
        select production, is_new, entry->>'category' category, entry->>'role' role,
          jsonb_agg(entry) members,
          array_agg(distinct signature order by signature) signatures
        from (
          select production,entry,false is_new from old_entries
          union all select production,entry,true from new_entries where prior.sheets ? production
        ) e cross join lateral (select case when compare_slots
          then jsonb_build_array(entry->>'actor',entry->'slots')
          else to_jsonb(entry->>'actor') end signature) sig
        group by production,is_new,3,4
      ), diffs as (
        select production, jsonb_agg(jsonb_build_object('category',category,'role',role,
            'before',coalesce(o.members,'[]'),'after',coalesce(n.members,'[]'))
          order by category,role) changes
        from (select * from role_groups where not is_new) o
        full join (select * from role_groups where is_new) n using(production,category,role)
        where o.signatures is distinct from n.signatures
        group by production
      ), favorite_diffs as (
        select distinct production,actor from (
          select production,entry->>'category' category,entry->>'role' role,
            f.actor,array_agg(distinct entry->'slots' order by entry->'slots') slots
          from old_entries join public.wc_favorites f on f.actor=entry->>'actor'
          group by 1,2,3,4
        ) o full join (
          select production,entry->>'category' category,entry->>'role' role,
            f.actor,array_agg(distinct entry->'slots' order by entry->'slots') slots
          from new_entries join public.wc_favorites f on f.actor=entry->>'actor'
          where prior.sheets ? production
          group by 1,2,3,4
        ) n using(production,category,role,actor)
        where o.actor is null or n.actor is null or (compare_slots and o.slots is distinct from n.slots)
      ), old_cast as (
        select production,sheet->>'work' work,entry->>'actor' actor,
          array_agg(distinct coalesce(nullif(entry->>'role',''),entry->>'category')) roles
        from old_entries join public.wc_favorites f on f.actor=entry->>'actor'
        group by 1,2,3
      ), new_cast as (
        select production,sheet->>'work' work,entry->>'actor' actor,
          array_agg(distinct coalesce(nullif(entry->>'role',''),entry->>'category')) roles
        from new_entries join public.wc_favorites f on f.actor=entry->>'actor'
        group by 1,2,3
      ), moved as (
        select n.production, jsonb_agg(distinct jsonb_build_object(
          'actor',n.actor,'from',o.work,'to',n.work,'beforeRoles',o.roles,'afterRoles',n.roles)) moves
        from old_cast o join new_cast n using(actor)
        where source_kind='weekly' and o.work <> n.work
          and not exists(select 1 from new_cast x where x.actor=o.actor and x.work=o.work)
          and not exists(select 1 from old_cast x where x.actor=n.actor and x.work=n.work)
          -- Compare both source and destination against the official previous
          -- list, including productions no longer shown, before calling it new.
          and not exists(select 1 from jsonb_each(prior.sheets) ps
            cross join lateral jsonb_array_elements(ps.value->'entries') pe(entry)
            where ps.value->>'work'=n.work and pe.entry->>'actor'=n.actor)
        group by n.production
      ), grouped as (
        select production,coalesce(changes,'[]') changes,coalesce(moves,'[]') moves
        from diffs full join moved using(production)
      )
      insert into public.wc_alerts(run_id,period_id,kind,starts,ends,work,performance,city,
        source_url,changes,moves,favorites,detected_at)
      select new.id,(s->>'id')::uuid,source_kind,snapshot.starts,(s->>'ends')::date,
        s->>'work',s->>'performance',s->>'city',s->>'url',g.changes,g.moves,
        array(select f.actor from public.wc_favorites f where
          exists(select 1 from favorite_diffs d where d.production=g.production and d.actor=f.actor)
          or exists(select 1 from jsonb_array_elements(g.moves) m(value) where m.value->>'actor'=f.actor)
          order by f.actor),new.finished_at
      from grouped g cross join lateral (select snapshot.sheets->g.production s) sheet
      on conflict(run_id,period_id) do nothing;
    end if;
    insert into public.wc_alert_baselines(kind,starts,sheets) values(source_kind,snapshot.starts,snapshot.sheets)
    on conflict(kind) do update set starts=excluded.starts,sheets=excluded.sheets;
  end loop;
  return new;
end $$;
create trigger wc_publish_alerts after update of finished_at on public.wc_runs
for each row execute function public.wc_publish_alerts();

-- Legacy notices remain available for existing records and manual file imports.
create or replace function public.wc_notify_favorite_observation() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  fav record; before_workset jsonb; after_snapshot jsonb; after_workset jsonb;
begin
  if new.period_id is null or new.version_id is null
    or exists(select 1 from public.wc_runs where id=new.run_id and alert_scope is not null)
    then return new; end if;
  select coalesce(jsonb_object_agg(actor,public.wc_favorite_snapshot(actor)),'{}'::jsonb)
    into after_snapshot from public.wc_favorites;
  for fav in select actor from public.wc_favorites loop
    select coalesce(jsonb_agg(jsonb_build_object('work',x->>'work','performance',x->>'performance')
      order by x->>'work',x->>'performance'),'[]'::jsonb)
      into before_workset from jsonb_array_elements(coalesce(new.favorite_before->fav.actor,'[]')) x;
    select coalesce(jsonb_agg(jsonb_build_object('work',x->>'work','performance',x->>'performance')
      order by x->>'work',x->>'performance'),'[]'::jsonb)
      into after_workset from jsonb_array_elements(coalesce(after_snapshot->fav.actor,'[]')) x;
    if before_workset is distinct from after_workset and before_workset <> '[]' and after_workset <> '[]' then
      insert into public.wc_notifications(actor,kind,period_id,version_id,before_cast,after_cast)
      values(fav.actor,'work_move',new.period_id,new.version_id,
        coalesce(new.favorite_before->fav.actor,'[]'),coalesce(after_snapshot->fav.actor,'[]'))
      on conflict (version_id,actor,kind) do nothing;
    end if;
  end loop;
  insert into public.wc_notifications(actor,kind,period_id,version_id,before_cast,after_cast)
  select f.actor,'cast_change',new.period_id,new.version_id,c.before_cast,c.after_cast
  from public.wc_changes c cross join public.wc_favorites f
  where c.version_id=new.version_id
    and (exists(select from jsonb_array_elements(c.before_cast) x where x->>'actor'=f.actor)
      or exists(select from jsonb_array_elements(c.after_cast) x where x->>'actor'=f.actor))
  on conflict (version_id,actor,kind) do nothing;
  return new;
end $$;
create function public.wc_enqueue_push() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  insert into public.wc_push_deliveries(alert_id,subscription_id)
  select new.id,s.id from public.wc_push_subscriptions s
  where s.audience='all' or cardinality(new.favorites)>0;
  return new;
end $$;
create trigger wc_enqueue_push after insert on public.wc_alerts
for each row execute function public.wc_enqueue_push();

create function public.wc_claim_push() returns table(
  alert_id uuid, subscription_id uuid, endpoint text, keys jsonb, work text, kind text
)
language sql volatile security invoker set search_path='' as $$
  with pending as (
    select d.alert_id,d.subscription_id from public.wc_push_deliveries d
    join public.wc_alerts a on a.id=d.alert_id
    join public.wc_push_subscriptions s on s.id=d.subscription_id
    where d.attempted_at is null and a.detected_at >= now()-interval '12 hours'
      and (s.audience='all' or cardinality(a.favorites)>0)
    order by a.detected_at,d.alert_id,d.subscription_id
    limit 1 for update of d skip locked
  ), claimed as (
    update public.wc_push_deliveries d set attempted_at=clock_timestamp() from pending p
    where (d.alert_id,d.subscription_id)=(p.alert_id,p.subscription_id)
    returning d.alert_id,d.subscription_id
  )
  select c.alert_id,c.subscription_id,s.endpoint,s.keys,a.work,a.kind
  from claimed c join public.wc_alerts a on a.id=c.alert_id
  join public.wc_push_subscriptions s on s.id=c.subscription_id
$$;
revoke all on function public.wc_alert_snapshot(uuid,text),public.wc_publish_alerts(),
  public.wc_notify_favorite_observation(),public.wc_enqueue_push(),public.wc_claim_push()
  from public,anon,authenticated,service_role;
grant execute on function public.wc_alert_snapshot(uuid,text),public.wc_publish_alerts(),
  public.wc_notify_favorite_observation(),public.wc_enqueue_push(),public.wc_claim_push() to service_role;
