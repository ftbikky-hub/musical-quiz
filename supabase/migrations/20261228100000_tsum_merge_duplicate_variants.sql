-- The official debut notices and the Japanese catalogue identify both variants.
-- https://linegame-official.blog.jp/archives/61911265.html
-- https://linegame-official.blog.jp/archives/63238478.html
-- https://www.tsumtsum.app/tsum/magnifico/
-- https://www.tsumtsum.app/tsum/stitchtrans/
do $$
declare
  pair record;
  duplicate tsum_private.master;
  official tsum_private.master;
begin
  -- Use the same lock as saves and catalog imports.
  perform pg_catalog.pg_advisory_xact_lock(158492111, 1);

  for pair in select * from (values
    ('マグニフィコ', 'マグニフィコ王', date '2024-11-01'),
    ('スティッチ（変身）', 'ヒーロースタイルスティッチ〈変身〉', date '2026-06-01')
  ) as names(old_name, official_name, debut_date)
  loop
    select * into duplicate from tsum_private.master where name = pair.old_name;
    if not found then continue; end if;
    select * into official from tsum_private.master where name = pair.official_name;
    if not found or duplicate.category <> 'unknown' or duplicate.steps is not null
      or official.category <> 'limited' or official.release_date is distinct from pair.debut_date
      or official.steps is distinct from array[1,2,4,8,20]::smallint[] then
      raise exception 'Cannot merge %: the catalog no longer matches the reviewed pair', pair.old_name;
    end if;

    -- Stop the entire migration if new records need a manual conflict resolution.
    if exists (
      select 1 from tsum_private.progress old
      join tsum_private.progress kept using (user_id)
      where old.tsum_id = duplicate.id and kept.tsum_id = official.id
    ) or exists (
      select 1 from tsum_private.gacha_plans
      where strpos(value::text, to_jsonb(duplicate.id)::text) > 0
    ) or exists (
      select 1 from tsum_private.operations
      where strpos(coalesce(before_value::text, ''), to_jsonb(duplicate.id)::text) > 0
         or strpos(coalesce(after_value::text, ''), to_jsonb(duplicate.id)::text) > 0
    ) then
      raise exception 'Cannot merge %: there are overlapping or embedded user records', pair.old_name;
    end if;

    update tsum_private.master
      set aliases = array(select distinct alias
        from unnest(official.aliases || array[duplicate.name] || duplicate.aliases) alias
        order by alias),
        collection_order = coalesce(official.collection_order, duplicate.collection_order),
        updated_at = clock_timestamp()
      where id = official.id;
    update tsum_private.progress set tsum_id = official.id where tsum_id = duplicate.id;
    update tsum_private.operations set tsum_id = official.id where tsum_id = duplicate.id;
    update tsum_private.play_logs set tsum_id = official.id where tsum_id = duplicate.id;

    insert into tsum_private.source_records as kept (id, skill_max, last_return, proofs, conflicts)
      select official.id, skill_max, last_return, proofs, conflicts
      from tsum_private.source_records where id = duplicate.id
      on conflict (id) do update set
        skill_max = coalesce(kept.skill_max, excluded.skill_max),
        last_return = greatest(kept.last_return, excluded.last_return),
        proofs = (select coalesce(jsonb_agg(distinct entry), '[]'::jsonb)
          from jsonb_array_elements(kept.proofs || excluded.proofs) entry),
        conflicts = (select coalesce(jsonb_agg(distinct entry), '[]'::jsonb)
          from jsonb_array_elements(kept.conflicts || excluded.conflicts) entry);
    delete from tsum_private.source_records where id = duplicate.id;

    if exists (
      select 1 from tsum_private.images old cross join tsum_private.images kept
      where old.id = duplicate.id and kept.id = official.id
        and old.status = 'stored' and kept.status = 'stored' and old.object_path <> kept.object_path
    ) then
      raise exception 'Cannot merge %: the stored images differ', pair.old_name;
    end if;
    -- Keep the stored metadata if only the duplicate has an image. Leave storage objects intact.
    delete from tsum_private.images
      where id = official.id and status <> 'stored'
        and exists (select 1 from tsum_private.images where id = duplicate.id and status = 'stored');
    update tsum_private.images set id = official.id
      where id = duplicate.id and not exists (select 1 from tsum_private.images where id = official.id);

    delete from tsum_private.master where id = duplicate.id;
  end loop;
end;
$$;
