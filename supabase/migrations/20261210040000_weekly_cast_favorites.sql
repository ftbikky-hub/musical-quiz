-- Additive follow-up to 20261210025337_weekly_cast.sql.
-- Keeps the already deployed cast tables usable while adding private favorites.
alter table public.wc_settings alter column enabled set default true;
update public.wc_settings set enabled=true where singleton;

create table public.wc_favorites (
  actor text primary key check (length(actor) between 1 and 200),
  created_at timestamptz not null default clock_timestamp()
);
create table public.wc_notifications (
  id uuid primary key default gen_random_uuid(),
  actor text not null references public.wc_favorites(actor) on delete cascade,
  kind text not null check (kind in ('cast_change','work_move')),
  period_id uuid not null references public.wc_periods,
  version_id uuid not null references public.wc_versions,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  before_cast jsonb not null default '[]'::jsonb,
  after_cast jsonb not null default '[]'::jsonb,
  unique(version_id, actor, kind)
);
create index wc_notifications_unread on public.wc_notifications(read_at, created_at desc);
create index wc_notifications_actor on public.wc_notifications(actor, created_at desc);

alter table public.wc_favorites enable row level security;
alter table public.wc_notifications enable row level security;
revoke all on public.wc_favorites, public.wc_notifications from public,anon,authenticated,service_role;
grant select,insert,delete on public.wc_favorites to service_role;
grant select,insert,update on public.wc_notifications to service_role;

-- Captured before the observation becomes current, then consumed by the AFTER
-- trigger to keep change and notification writes in one wc_record transaction.
alter table public.wc_observations add column favorite_before jsonb not null default '{}'::jsonb;

create function public.wc_favorite_snapshot(p_actor text) returns jsonb
language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object(
  'kind',p.kind,'starts',p.starts,'work',t.work,'performance',t.performance,
  'role',coalesce(entry->>'role',''),'category',coalesce(entry->>'category','')
) order by p.kind,p.starts,t.work,t.performance,entry->>'category',entry->>'role'),'[]'::jsonb)
from public.wc_periods p
join public.wc_productions t on t.id=p.production_id
join lateral (select * from public.wc_observations where period_id=p.id order by observed_at desc,id limit 1) o on true
join public.wc_versions v on v.id=o.version_id
cross join lateral jsonb_array_elements(v.entries) entry
where p.kind='weekly' and p.ends >= (now() at time zone 'Asia/Tokyo')::date
  and entry->>'actor'=p_actor
$$;
revoke all on function public.wc_favorite_snapshot(text) from public,anon,authenticated,service_role;
grant execute on function public.wc_favorite_snapshot(text) to service_role;

create function public.wc_capture_favorite_before() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select coalesce(jsonb_object_agg(actor, public.wc_favorite_snapshot(actor)), '{}'::jsonb)
    into new.favorite_before from public.wc_favorites;
  return new;
end $$;
create trigger wc_capture_favorite_before
before insert on public.wc_observations
for each row execute function public.wc_capture_favorite_before();

create function public.wc_notify_favorite_observation() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  fav record;
  before_workset jsonb;
  after_snapshot jsonb;
  after_workset jsonb;
begin
  if new.period_id is null or new.version_id is null then return new; end if;
  select coalesce(jsonb_object_agg(actor, public.wc_favorite_snapshot(actor)), '{}'::jsonb)
    into after_snapshot from public.wc_favorites;
  for fav in select actor from public.wc_favorites loop
    select coalesce(jsonb_agg(jsonb_build_object('work',x->>'work','performance',x->>'performance')
      order by x->>'work',x->>'performance'),'[]'::jsonb)
      into before_workset from jsonb_array_elements(coalesce(new.favorite_before->fav.actor,'[]'::jsonb)) x;
    select coalesce(jsonb_agg(jsonb_build_object('work',x->>'work','performance',x->>'performance')
      order by x->>'work',x->>'performance'),'[]'::jsonb)
      into after_workset from jsonb_array_elements(coalesce(after_snapshot->fav.actor,'[]'::jsonb)) x;
    if before_workset is distinct from after_workset
       and before_workset <> '[]'::jsonb and after_workset <> '[]'::jsonb then
      insert into public.wc_notifications(actor,kind,period_id,version_id,before_cast,after_cast)
      values(fav.actor,'work_move',new.period_id,new.version_id,
        coalesce(new.favorite_before->fav.actor,'[]'::jsonb),coalesce(after_snapshot->fav.actor,'[]'::jsonb))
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
create trigger wc_notify_favorite_observation
after insert on public.wc_observations
for each row execute function public.wc_notify_favorite_observation();
revoke all on function public.wc_capture_favorite_before(),public.wc_notify_favorite_observation()
  from public,anon,authenticated,service_role;
grant execute on function public.wc_capture_favorite_before(),public.wc_notify_favorite_observation() to service_role;

create view public.wc_favorite_current with (security_invoker=true) as
select f.actor,c.id,c.kind,c.starts,c.ends,c.work,c.performance,c.city,c.theater,
       entry->>'role' role,entry->>'category' category,entry->'slots' slots
from public.wc_favorites f
join public.wc_current c on c.kind='weekly'
cross join lateral jsonb_array_elements(c.entries) entry
where entry->>'actor'=f.actor
  and c.ends >= (now() at time zone 'Asia/Tokyo')::date;
revoke all on public.wc_favorite_current from public,anon,authenticated,service_role;
grant select on public.wc_favorite_current to service_role;
