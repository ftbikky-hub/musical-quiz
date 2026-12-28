begin;
select pg_catalog.pg_advisory_xact_lock(158492111, 1);

-- A completed growth sequence takes precedence over a source's skill-effect rows.
create function tsum_private.set_traced_skill_cap() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  new.skill_max := coalesce(
    (select cardinality(steps) + 1 from tsum_private.master where id = new.id),
    new.skill_max
  );
  return new;
end;
$$;
revoke all on function tsum_private.set_traced_skill_cap() from public, anon, authenticated, service_role;
create trigger tsum_trace_growth_cap before insert or update on tsum_private.source_records
  for each row execute function tsum_private.set_traced_skill_cap();

do $$
declare
  entry record;
  current tsum_private.master;
  proof jsonb;
begin
  for entry in select * from (values
    ('3月うさぎ', 3, array[1,1], '18267.html', 'MAX3体。SL3までの2段階は各1体。'),
    ('アブー', 6, null, '8039.html', 'MAX17体。SL1→SL6の段階別内訳を確認中。'),
    ('うさぎどん', 1, array[]::integer[], '14880.html', '初回入手の1体でMAX。'),
    ('ウサティガー', 3, array[2,3], '5108.html#comment-2071', 'プレイヤー報告に1→2が2体、2→3が3体。記事の累計6体と一致。'),
    ('ウサプー', 3, null, '5106.html', 'MAX6体。4139.html#comment-41520の表記例は段階別の実測として確認できていない。'),
    ('おしりまんまるプー＋', 6, array[1,1,1,2,2], '204450.html', 'MAX8体。報酬で入手。'),
    ('かぼちゃミッキー', 3, null, '1453.html', 'MAX7体。段階別内訳を確認中。'),
    ('かぼちゃミニー', 3, null, '1455.html', 'MAX7体。段階別内訳を確認中。'),
    ('クリスマスプルート', 3, array[2,3], '2559.html', '段階別表と累計6体が一致。'),
    ('クリスマスミッキー', 4, array[1,2,3], '2486.html', '段階別表と総数一覧は7体。概要欄の6体は初回を含む総数として採用しない。'),
    ('ザズー', 3, array[1,1], '13719.html', 'MAX3体。SL3までの2段階は各1体。'),
    ('サンタジャック', 1, array[]::integer[], '1749.html', '初回入手の1体でMAX。'),
    ('ジェシー＋', 6, array[1,2,4,8,20], '203958.html', '個別の段階別表と累計36体が一致。'),
    ('ジョーカーグーフィー', 3, array[1,1], '21921.html', 'MAX3体。SL3までの2段階は各1体。'),
    ('シルバー', 6, null, '203329.html', '段階別の合算と概要欄は32体、段階別表の見出しは18体。別資料での照合待ち。'),
    ('スポーティーマックス', null, null, '172421.html', 'SL1→SL2は1体。アイテムストアで月1回交換、スキルチケット使用不可。上限と残り4段階は確認中。'),
    ('ダンボ＋', 6, array[1,2,4,8,20], '207097.html', '個別の段階別表と累計36体が一致。'),
    ('ティンカーベル＋', 6, array[1,2,4,8,20], '204951.html', '個別の段階別表と累計36体が一致。'),
    ('ハチプー', 3, array[2,4], '4139.html#comment-1135', 'プレイヤー実測のSL2・25%と記事訂正によるSL2→3の4体、初回込みの累計7体を照合。'),
    ('ピート', 6, array[2,3,6,8,10], '2620.html', '段階別の実測記事と総数一覧の30体を照合。'),
    ('プリンス・チャーミング', 6, array[1,1,1,1,1], '16632.html', '個別記事が各段階1体と明記。累計6体。'),
    ('ほねほねプルート', 3, null, '8730.html', 'MAX5体。段階別内訳を確認中。'),
    ('マリー＋', 6, array[1,2,4,8,20], '206021.html', '個別の段階別表と累計36体が一致。'),
    ('ラーヤ＋', 6, array[1,2,4,8,20], '202925.html', '個別の段階別表と累計36体が一致。'),
    ('リトル・グリーン・メン', 3, array[1,1], '2801.html', '2015年7月にSL2からSL3に上限変更。変更後は累計3体。'),
    ('リロ', 3, array[1,1], '6490.html', 'MAX3体。SL3までの2段階は各1体。'),
    ('ロルカナ ドナルド', 6, array[1,2,4,7,14], '207986.html', '個別の段階別表と累計29体が一致。'),
    ('ロルカナ ベル〈変身〉', 6, array[1,2,4,8,16], '207981.html', '個別の段階別表と累計32体が一致。'),
    ('魔法使いの弟子ミッキー＋', 6, array[1,2,4,8,20], '208124.html', '個別の段階別表と累計36体が一致。')
  ) as reviewed(name, skill_max, steps, path, note)
  loop
    select * into current from tsum_private.master where name = entry.name;
    if not found then continue; end if;
    if current.steps is not null then
      if entry.steps is null then continue; end if;
      if current.steps is distinct from entry.steps::smallint[] then
        raise exception 'Reviewed growth requirements conflict with the master for %', entry.name;
      end if;
    end if;

    proof := jsonb_build_object(
      'source', 'reviewed-growth-detail', 'publisher', 'tsum-guide-jp',
      'url', 'https://xn--bdka7fb.jp/' || entry.path, 'event', 'catalog',
      'date', null, 'category', 'unknown', 'steps', entry.steps, 'level', entry.skill_max,
      'collectionOrder', null
    );
    if entry.steps is not null then
      proof := proof || jsonb_build_object('skillDetail', true);
    end if;

    update tsum_private.master set
      steps = entry.steps::smallint[],
      source_url = proof ->> 'url',
      evidence = entry.note || E'\n' || left(coalesce(current.evidence, ''), 1800),
      updated_at = clock_timestamp()
    where id = current.id;

    insert into tsum_private.source_records as trace (id, skill_max, last_return, proofs, conflicts)
    values (current.id, entry.skill_max, null, jsonb_build_array(proof), '[]'::jsonb)
    on conflict (id) do update set skill_max = excluded.skill_max,
      proofs = jsonb_build_array(proof) || (select coalesce(jsonb_agg(p.value order by p.pos), '[]'::jsonb)
        from jsonb_array_elements(trace.proofs) with ordinality p(value, pos) where p.pos <= 35);
  end loop;
end;
$$;

commit;
