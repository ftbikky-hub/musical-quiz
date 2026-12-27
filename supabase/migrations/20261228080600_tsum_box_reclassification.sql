begin;

create function public.tsum_native_reclassify(run_id uuid, source text, entries jsonb) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  entry jsonb;
  existing tsum_private.master;
  before_value jsonb;
  after_value jsonb;
  evidence jsonb;
  agreed boolean;
  changed_count integer := 0;
  held_count integer := 0;
  skipped_count integer := 0;
  outcome jsonb;
begin
  if current_user <> 'service_role' then raise insufficient_privilege; end if;
  if run_id is null or length(trim(source)) not between 1 and 2048
    or jsonb_typeof(entries) is distinct from 'array' or octet_length(entries::text) > 1000000 then
    raise exception '分類変更の形式を確認してください。' using errcode = '22023';
  end if;
  if jsonb_array_length(entries) not between 1 and 120
    or (select count(*) <> count(distinct item ->> 'id') from jsonb_array_elements(entries) item) then
    raise exception '分類変更の件数またはIDを確認してください。' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(158492111, 1);
  select to_jsonb(r) into outcome from tsum_private.sync_runs r where id = run_id;
  if found then return outcome; end if;
  insert into tsum_private.sync_runs(id,source,status) values(run_id,source,'applied');

  for entry in select value from jsonb_array_elements(entries) loop
    select * into existing from tsum_private.master where id = entry ->> 'id';
    evidence := coalesce(entry -> 'trace' -> 'proofs', '[]');
    before_value := to_jsonb(existing) - 'name_key' - 'alias_keys' - 'created_at' - 'updated_at';
    after_value := jsonb_set(coalesce(before_value, '{}'), '{category}', coalesce(entry -> 'category', 'null'));
    if before_value is not null and existing.category = entry ->> 'category' then
      skipped_count := skipped_count + 1;
      continue;
    end if;
    select count(distinct proof ->> 'publisher') >= 2 or coalesce(bool_or(proof ->> 'publisher' = 'line-disney'), false)
    into agreed
    from jsonb_array_elements(evidence) proof
    where proof ->> 'event' = 'availability' and proof ->> 'category' = entry ->> 'category';
    agreed := agreed or (existing.category = 'permanent' and entry ->> 'category' = 'limited' and exists (
      select 1 from jsonb_array_elements(evidence) proof
      where proof ->> 'event' = 'withdrawal' and proof ->> 'category' = 'limited'
        and proof ->> 'publisher' = 'tsum-guide-jp'
        and proof ->> 'url' ~ '^https://xn--bdka7fb.jp/(998|1603|218|2787)\.html$'
    ));
    if before_value is null or existing.name is distinct from entry ->> 'name'
      or existing.category is distinct from entry ->> 'categoryChangeFrom'
      or existing.updated_at is distinct from (entry ->> 'updated_at')::timestamptz
      or coalesce(entry ->> 'category', '') not in ('permanent','limited','plus','happiness','reward')
      or not coalesce(agreed, false) then
      insert into tsum_private.sync_candidates values(run_id,entry ->> 'id','held',before_value,after_value,'新しい出典の確認または最新の分類との再照合が必要です。');
      held_count := held_count + 1;
      continue;
    end if;

    update tsum_private.master set category = entry ->> 'category', updated_at = clock_timestamp()
    where id = existing.id;
    insert into tsum_private.sync_candidates values(run_id,existing.id,'changed',before_value,after_value,null);
    insert into tsum_private.source_records as saved(id, skill_max, last_return, proofs, conflicts)
    values (existing.id, (entry -> 'trace' ->> 'skillMax')::smallint,
      (entry -> 'trace' ->> 'lastReturn')::date, evidence, coalesce(entry -> 'trace' -> 'conflicts','[]'))
    on conflict (id) do update set proofs = excluded.proofs, conflicts = excluded.conflicts;
    changed_count := changed_count + 1;
  end loop;

  update tsum_private.sync_runs set changed = changed_count, held = held_count, skipped = skipped_count
  where id = run_id returning to_jsonb(sync_runs) into outcome;
  return outcome;
end;
$$;

revoke all on function public.tsum_native_reclassify(uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.tsum_native_reclassify(uuid,text,jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
