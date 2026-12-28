begin;
select pg_catalog.pg_advisory_xact_lock(158492111, 1);

do $$
declare
  reviewed constant jsonb := $reviewed$
  [
    {"name":"アブー","steps":[2,2,3,4,5],"page":84,"note":"提供された段階別表と既存資料の累計17体が一致。"},
    {"name":"ウサプー","steps":[2,3],"page":67,"note":"資料間の差を確認した利用者の調査結果に従い、累計6体に対応する2体・3体を採用。"},
    {"name":"かぼちゃミッキー","steps":[2,4],"page":53,"note":"利用者が複数の攻略資料で照合した段階別表を採用。累計7体。"},
    {"name":"かぼちゃミニー","steps":[2,4],"page":54,"note":"利用者が複数の攻略資料で照合した段階別表を採用。累計7体。"},
    {"name":"ほねほねプルート","steps":[2,2],"page":90,"note":"提供された段階別表と既存資料の累計5体が一致。"},
    {"name":"シルバー","steps":[1,2,4,8,16],"page":747,"note":"提供資料と既存記事の段階別内訳・概要が示す累計32体を採用。既存記事の見出しの18体は誤記と判断。"},
    {"name":"スポーティーマックス","steps":[1,1,1,1,1],"page":650,"note":"提供された攻略資料の段階別表を採用。累計6体。月1回交換・スキルチケット使用不可。2025-06-01のMAX到達報告動画は参照情報で、育成過程は未検証。"}
  ]
  $reviewed$::jsonb;
  entry record;
  current tsum_private.master;
  proof jsonb;
  note text;
  source_url text;
begin
  -- Use the existing admin-only backup table. Store only the catalog rows
  -- affected here, and snapshot all saved user data before changing the master.
  insert into tsum_private.catalog_completion_backup(payload)
  select jsonb_build_object(
    'migration', 'tsum_complete_growth_catalog',
    'accounts', coalesce((select jsonb_agg(to_jsonb(a) order by user_id) from tsum_private.account a), '[]'),
    'progress', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, tsum_id) from tsum_private.progress p), '[]'),
    'operations', coalesce((select jsonb_agg(to_jsonb(o) order by user_id, id) from tsum_private.operations o), '[]'),
    'play_logs', coalesce((select jsonb_agg(to_jsonb(l) order by user_id, id) from tsum_private.play_logs l), '[]'),
    'gacha_plans', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, id) from tsum_private.gacha_plans p), '[]'),
    'master', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from tsum_private.master m
      where exists (select 1 from jsonb_array_elements(reviewed) r where r ->> 'name' = m.name)), '[]'),
    'source_records', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from tsum_private.source_records t
      join tsum_private.master m using (id)
      where exists (select 1 from jsonb_array_elements(reviewed) r where r ->> 'name' = m.name)), '[]')
  );

  for entry in select * from jsonb_to_recordset(reviewed) as r(name text, steps smallint[], page integer, note text)
  loop
    select * into current from tsum_private.master where name = entry.name;
    if not found then continue; end if;
    if current.steps is not null and current.steps is distinct from entry.steps then
      raise exception 'Provided growth requirements conflict with the master for %', entry.name;
    end if;

    source_url := 'https://tsumutsumu.game.astramona.com/tsumtsum/tsums/' || entry.page;
    note := entry.note || ' 利用者提供の掲載値。ゲーム内の進捗率・段階別体数は実測未確認。';
    proof := jsonb_build_object(
      'source', 'user-provided-growth-review', 'publisher', 'astramona',
      'url', source_url, 'event', 'catalog', 'date', null, 'category', 'unknown',
      'steps', entry.steps, 'level', cardinality(entry.steps) + 1,
      'collectionOrder', null, 'skillDetail', true, 'verification', note
    );

    update tsum_private.master set
      steps = entry.steps,
      source_url = proof ->> 'url',
      evidence = note,
      updated_at = clock_timestamp()
    where id = current.id;

    insert into tsum_private.source_records as trace (id, skill_max, last_return, proofs, conflicts)
    values (current.id, cardinality(entry.steps) + 1, null, jsonb_build_array(proof), '[]'::jsonb)
    on conflict (id) do update set skill_max = excluded.skill_max,
      proofs = jsonb_build_array(proof) || (select coalesce(jsonb_agg(p.value order by p.pos), '[]'::jsonb)
        from jsonb_array_elements(trace.proofs) with ordinality p(value, pos)
        where p.pos <= 35);
  end loop;
end;
$$;

commit;
