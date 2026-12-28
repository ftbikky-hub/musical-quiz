begin;
select pg_catalog.pg_advisory_xact_lock(158492111, 1);

-- Keep a recovery snapshot under database-admin access only.
create table tsum_private.catalog_completion_backup (
  created_at timestamptz primary key default now(),
  payload jsonb not null
);
revoke all on tsum_private.catalog_completion_backup from public, anon, authenticated, service_role;
alter table tsum_private.catalog_completion_backup enable row level security;

insert into tsum_private.catalog_completion_backup(payload)
select jsonb_build_object(
  'accounts', coalesce((select jsonb_agg(to_jsonb(a) order by user_id) from tsum_private.account a), '[]'),
  'progress', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, tsum_id) from tsum_private.progress p), '[]'),
  'operations', coalesce((select jsonb_agg(to_jsonb(o) order by user_id, id) from tsum_private.operations o), '[]'),
  'play_logs', coalesce((select jsonb_agg(to_jsonb(l) order by user_id, id) from tsum_private.play_logs l), '[]'),
  'gacha_plans', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, id) from tsum_private.gacha_plans p), '[]'),
  'excluded_master', coalesce((select jsonb_agg(to_jsonb(m) order by id) from tsum_private.master m
    where m.name in ('バレンタインミッキー', 'バレンタインドナルド')), '[]')
);

do $$
declare
  variant tsum_private.master;
begin
  for variant in select * from tsum_private.master where name in ('バレンタインミッキー', 'バレンタインドナルド')
  loop
    if variant.category <> 'unknown' or variant.steps is not null
      or exists (select 1 from tsum_private.progress where tsum_id = variant.id)
      or exists (select 1 from tsum_private.play_logs where tsum_id = variant.id)
      or exists (select 1 from tsum_private.gacha_plans where strpos(value::text, to_jsonb(variant.id)::text) > 0)
      or exists (select 1 from tsum_private.operations
        where tsum_id = variant.id
          or strpos(coalesce(before_value::text, ''), to_jsonb(variant.id)::text) > 0
          or strpos(coalesce(after_value::text, ''), to_jsonb(variant.id)::text) > 0) then
      raise exception 'Cannot exclude %: review the existing master or user records', variant.name;
    end if;
    delete from tsum_private.source_records where id = variant.id;
    delete from tsum_private.master where id = variant.id;
  end loop;
end;
$$;

-- Enforce the exclusion even for direct RPC calls and older clients.
alter table tsum_private.master add constraint tsum_no_skill_only_variants check (
  not (name_key = any(tsum_private.alias_keys(array['バレンタインミッキー', 'バレンタインドナルド']))
    or alias_keys && tsum_private.alias_keys(array['バレンタインミッキー', 'バレンタインドナルド']))
);
comment on constraint tsum_no_skill_only_variants on tsum_private.master is
  '管理対象外: バレンタインミニーのスキルで出現するミッキー、バレンタインデイジーのスキルで出現するドナルド。 https://www.tsumtsum.app/tsum/minniev/ https://www.tsumtsum.app/tsum/daisyv/ https://www.tsumtsum.app/tsum/mickeyv/ https://www.tsumtsum.app/tsum/donaldv/';
commit;
