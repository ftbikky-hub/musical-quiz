begin;

create table tsum_private.source_records (
  id text primary key references tsum_private.master(id),
  skill_max smallint check (skill_max between 1 and 13),
  last_return date,
  proofs jsonb not null check (jsonb_typeof(proofs) = 'array' and jsonb_array_length(proofs) <= 36),
  conflicts jsonb not null check (jsonb_typeof(conflicts) = 'array' and jsonb_array_length(conflicts) <= 30)
);

create table tsum_private.native_runs (
  id uuid primary key,
  created_at timestamptz not null default now(),
  report jsonb not null check (
    jsonb_typeof(report) = 'object' and report ->> 'status' in ('success','partial','failed')
    and octet_length(report::text) <= 1000000
  )
);

revoke all on tsum_private.source_records, tsum_private.native_runs from public, anon, authenticated, service_role;
alter table tsum_private.source_records enable row level security;
alter table tsum_private.native_runs enable row level security;

grant select on tsum_private.source_records, tsum_private.native_runs to authenticated;
grant select, insert, update on tsum_private.source_records to service_role;
grant select, insert on tsum_private.native_runs to service_role;
create policy tsum_owner_catalog_trace on tsum_private.source_records for select to authenticated using ((select tsum_private.is_owner()));
create policy tsum_owner_catalog_run on tsum_private.native_runs for select to authenticated using ((select tsum_private.is_owner()));

create function public.tsum_native_master() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(m) - 'name_key' - 'alias_keys' order by id) from tsum_private.master m), '[]'),
    'traces', coalesce((select jsonb_agg(to_jsonb(t) order by id) from tsum_private.source_records t), '[]')
  );
$$;

create function public.tsum_native_status() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'latest', (select report from tsum_private.native_runs order by created_at desc limit 1),
    'traces', coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'skill_max',t.skill_max,'last_return',t.last_return,
      'conflicts',t.conflicts)) from tsum_private.source_records t), '[]')
  ) where tsum_private.is_owner();
$$;

create function public.tsum_native_apply(run_id uuid, source text, entries jsonb) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  outcome jsonb;
begin
  outcome := public.tsum_import(run_id, source, entries, false);
  insert into tsum_private.source_records as saved(id, skill_max, last_return, proofs, conflicts)
  select item ->> 'id', (item -> 'trace' ->> 'skillMax')::smallint, (item -> 'trace' ->> 'lastReturn')::date,
    item -> 'trace' -> 'proofs', item -> 'trace' -> 'conflicts'
  from jsonb_array_elements(entries) item
  join tsum_private.master m on m.id = item ->> 'id'
  where item ? 'trace' and not exists (
    select 1 from tsum_private.sync_candidates candidate
    where candidate.id = run_id and candidate.row_key = m.id and candidate.status = 'held'
  )
  on conflict (id) do update
  set skill_max = coalesce(saved.skill_max, excluded.skill_max),
    last_return = greatest(saved.last_return, excluded.last_return),
    proofs = excluded.proofs,
    conflicts = excluded.conflicts;
  return outcome;
end;
$$;

create function public.tsum_native_log(run_id uuid, report jsonb) returns void
language sql security invoker set search_path = ''
as $$
  insert into tsum_private.native_runs(id,report) values(run_id,report) on conflict (id) do nothing;
$$;

revoke all on function public.tsum_native_master(), public.tsum_native_status(),
  public.tsum_native_apply(uuid,text,jsonb), public.tsum_native_log(uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.tsum_native_status() to authenticated;
grant execute on function public.tsum_native_master(), public.tsum_native_apply(uuid,text,jsonb),
  public.tsum_native_log(uuid,jsonb) to service_role;

-- Public URLs serve only sources cleared for public rehosting and derivative thumbnails.
-- The Storage API's service key uploads, and no client write policies are added.
insert into storage.buckets(id, name, public)
  values ('tsum-thumbnails', 'tsum-thumbnails', true)
  on conflict (id) do nothing;

notify pgrst, 'reload schema';
commit;
