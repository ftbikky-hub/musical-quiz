begin;

create schema tsum_private;
revoke all on schema tsum_private from public, anon, authenticated, service_role;
grant usage on schema tsum_private to authenticated, service_role;

create table tsum_private.owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on tsum_private.owners from public, anon, authenticated, service_role;
grant select on tsum_private.owners to authenticated;
alter table tsum_private.owners enable row level security;
create policy tsum_owns_membership on tsum_private.owners for select to authenticated
  using (user_id = (select auth.uid()));

create function tsum_private.is_owner() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (select 1 from tsum_private.owners where user_id = (select auth.uid()));
$$;
revoke all on function tsum_private.is_owner() from public, anon, authenticated, service_role;
grant execute on function tsum_private.is_owner() to authenticated;

create function tsum_private.name_key(value text) returns text
language sql immutable strict set search_path = ''
as $$
  select pg_catalog.translate(
    pg_catalog.lower(pg_catalog.regexp_replace(normalize(value, NFKC), '[[:space:]]+', '', 'g')),
    'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ',
    'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ'
  );
$$;
revoke all on function tsum_private.name_key(text) from public, anon, authenticated, service_role;
grant execute on function tsum_private.name_key(text) to authenticated, service_role;

create function tsum_private.alias_keys(aliases text[]) returns text[]
language sql immutable strict security invoker set search_path = ''
as $$
  select coalesce(array_agg(distinct tsum_private.name_key(alias)), '{}'::text[]) from unnest(aliases) alias;
$$;
revoke all on function tsum_private.alias_keys(text[]) from public, anon, authenticated, service_role;
grant execute on function tsum_private.alias_keys(text[]) to authenticated, service_role;

create function tsum_private.valid_display(steps smallint[], rule jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare step_index integer; percent jsonb;
begin
  if rule is null then return true; end if;
  if steps is null then return false; end if;
  if rule in ('"floor"', '"round"', '"ceil"') then return true; end if;
  if jsonb_typeof(rule) <> 'array' or jsonb_array_length(rule) <> cardinality(steps) then return false; end if;
  for step_index in 1 .. cardinality(steps) loop
    if jsonb_typeof(rule -> (step_index - 1)) <> 'array'
      or jsonb_array_length(rule -> (step_index - 1)) <> steps[step_index]
      or rule -> (step_index - 1) -> 0 <> '0'::jsonb then return false; end if;
    for percent in select value from jsonb_array_elements(rule -> (step_index - 1)) loop
      if percent::text !~ '^(0|[1-9][0-9]?|100)$' then return false; end if;
    end loop;
  end loop;
  return true;
end;
$$;
revoke all on function tsum_private.valid_display(smallint[],jsonb) from public, anon, authenticated, service_role;
grant execute on function tsum_private.valid_display(smallint[],jsonb) to authenticated, service_role;

create table tsum_private.master (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  name_key text generated always as (tsum_private.name_key(name)) stored unique,
  aliases text[] not null default '{}' check (cardinality(aliases) <= 40 and array_position(aliases, null) is null),
  alias_keys text[] generated always as (tsum_private.alias_keys(aliases)) stored,
  category text not null check (category in ('permanent','limited','plus','happiness','reward','unknown')),
  release_date date,
  collection_order integer check (collection_order > 0),
  steps smallint[] check (cardinality(steps) <= 12 and 0 < all(steps) and 1000 >= all(steps) and array_position(steps, null) is null),
  display_rule jsonb check (tsum_private.valid_display(steps, display_rule)),
  source_url text not null check (source_url ~ '^https://[^[:space:]/]+' and length(source_url) <= 2048),
  evidence text check (length(evidence) <= 2000),
  image_url text check (image_url ~ '^https://[^[:space:]/]+' and length(image_url) <= 2048),
  image_license text check (length(trim(image_license)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((image_url is null) = (image_license is null))
);

create index tsum_master_alias_keys on tsum_private.master using gin (alias_keys);

create table tsum_private.account (
  user_id uuid primary key references tsum_private.owners(user_id) on delete cascade,
  revision bigint not null default 0,
  coins bigint check (coins between 0 and 1000000000000),
  medals bigint check (medals between 0 and 1000000000000),
  tickets integer not null default 0 check (tickets between 0 and 1000000),
  daily bigint not null default 0 check (daily between 0 and 1000000000000),
  deadline date,
  premium_price integer not null default 30000 check (premium_price between 1 and 1000000),
  updated_at timestamptz
);
create table tsum_private.progress (
  user_id uuid not null references tsum_private.owners(user_id) on delete cascade,
  tsum_id text not null references tsum_private.master(id),
  copies integer check (copies >= 0),
  favorite boolean not null default false,
  target integer check (target > 0),
  tickets integer not null default 0 check (tickets between 0 and 1000000),
  version bigint not null,
  primary key (user_id, tsum_id)
);
create table tsum_private.play_logs (
  user_id uuid not null references tsum_private.owners(user_id) on delete cascade,
  id uuid not null,
  date date not null,
  tsum_id text references tsum_private.master(id),
  skill text not null check (length(skill) <= 50),
  seconds integer not null check (seconds between 1 and 86400),
  plays integer check (plays between 1 and 1000000),
  net integer not null check (net between -1000000000 and 1000000000),
  base integer check (base between 0 and 1000000000),
  after_bonus integer check (after_bonus between 0 and 1000000000),
  cost integer check (cost between 0 and 1000000000),
  credit boolean not null,
  check ((base is null and after_bonus is null and cost is null)
    or (coalesce(after_bonus, base) is not null and net = coalesce(after_bonus, base) - coalesce(cost, 0))),
  primary key (user_id, id)
);
create table tsum_private.gacha_plans (
  user_id uuid not null references tsum_private.owners(user_id) on delete cascade,
  id uuid not null,
  value jsonb not null,
  primary key (user_id, id)
);
create table tsum_private.operations (
  user_id uuid not null references tsum_private.owners(user_id) on delete cascade,
  id uuid not null,
  kind text not null,
  revision bigint not null,
  tsum_id text references tsum_private.master(id),
  before_value jsonb,
  after_value jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table tsum_private.sync_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (length(source) <= 2048),
  status text not null check (status in ('applied','failed')),
  added integer not null default 0,
  changed integer not null default 0,
  held integer not null default 0,
  skipped integer not null default 0,
  error text check (length(error) <= 1000),
  created_at timestamptz not null default now()
);
create table tsum_private.sync_candidates (
  id uuid not null references tsum_private.sync_runs(id) on delete cascade,
  row_key text not null,
  status text not null check (status in ('added','changed','held')),
  before_value jsonb,
  after_value jsonb not null,
  reason text,
  primary key (id, row_key)
);

do $$
declare name text;
begin
  foreach name in array array['account','progress','play_logs','gacha_plans','operations'] loop
    execute format('revoke all on tsum_private.%I from public, anon, authenticated, service_role', name);
    execute format('alter table tsum_private.%I enable row level security', name);
    execute format('create policy tsum_read_own on tsum_private.%I for select to authenticated using (user_id = (select auth.uid()) and (select tsum_private.is_owner()))', name);
    execute format('create policy tsum_insert_own on tsum_private.%I for insert to authenticated with check (user_id = (select auth.uid()) and (select tsum_private.is_owner()))', name);
    if name <> 'operations' then
      execute format('create policy tsum_update_own on tsum_private.%I for update to authenticated using (user_id = (select auth.uid()) and (select tsum_private.is_owner())) with check (user_id = (select auth.uid()) and (select tsum_private.is_owner()))', name);
    end if;
    if name in ('progress','play_logs','gacha_plans') then
      execute format('create policy tsum_delete_own on tsum_private.%I for delete to authenticated using (user_id = (select auth.uid()) and (select tsum_private.is_owner()))', name);
    end if;
  end loop;
  foreach name in array array['master','sync_runs','sync_candidates'] loop
    execute format('revoke all on tsum_private.%I from public, anon, authenticated, service_role', name);
    execute format('alter table tsum_private.%I enable row level security', name);
    execute format('create policy tsum_admin_read on tsum_private.%I for select to authenticated using ((select tsum_private.is_owner()))', name);
    execute format('create policy tsum_admin_insert on tsum_private.%I for insert to authenticated with check ((select tsum_private.is_owner()))', name);
    if name in ('master','sync_runs') then
      execute format('create policy tsum_admin_update on tsum_private.%I for update to authenticated using ((select tsum_private.is_owner())) with check ((select tsum_private.is_owner()))', name);
    end if;
  end loop;
end;
$$;
grant select, insert, update on tsum_private.account to authenticated;
grant select, insert, update, delete on tsum_private.progress, tsum_private.play_logs, tsum_private.gacha_plans to authenticated;
grant select, insert on tsum_private.operations to authenticated;
grant select, insert, update on tsum_private.master, tsum_private.sync_runs to authenticated, service_role;
grant select, insert on tsum_private.sync_candidates to authenticated, service_role;

create function tsum_private.limit_for(tsum_key text) returns integer
language sql stable security invoker set search_path = ''
as $$
  select 1 + coalesce((select sum(step) from unnest(steps) as step), 0)::integer
  from tsum_private.master where id = tsum_key;
$$;
revoke all on function tsum_private.limit_for(text) from public, anon, authenticated, service_role;
grant execute on function tsum_private.limit_for(text) to authenticated;

create function tsum_private.validate_progress() returns trigger language plpgsql set search_path = '' as $$
declare cap integer;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(158492111, 1);
  cap := tsum_private.limit_for(new.tsum_id);
  if cap is null or new.copies > cap or new.target > cap then
    raise exception '育成体数がマスタの範囲外です。' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function tsum_private.validate_progress() from public, anon, authenticated, service_role;
create trigger tsum_bounds before insert or update on tsum_private.progress
  for each row execute function tsum_private.validate_progress();

create function public.tsum_catalog() returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not tsum_private.is_owner() then raise insufficient_privilege using message = '利用登録された本人のみ利用できます。'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(m) - 'name_key' - 'alias_keys' order by release_date nulls last, id) from tsum_private.master m), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from
      (select * from tsum_private.sync_runs order by created_at desc limit 20) r), '[]'::jsonb),
    'candidates', coalesce((select jsonb_agg(to_jsonb(c)) from
      (select c.*, r.created_at from tsum_private.sync_candidates c join tsum_private.sync_runs r using(id)
       where r.id in (select id from tsum_private.sync_runs where status = 'applied' order by created_at desc limit 1)
       order by c.status desc, c.row_key limit 200) c), '[]'::jsonb));
end;
$$;

create function public.tsum_state() returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if not tsum_private.is_owner() then raise insufficient_privilege using message = '利用登録された本人のみ利用できます。'; end if;
  return jsonb_build_object(
    'revision', coalesce((select revision from tsum_private.account where user_id = uid), 0),
    'wallet', (select to_jsonb(u) - 'user_id' - 'revision' from tsum_private.account u where user_id = uid),
    'progress', coalesce((select jsonb_object_agg(tsum_id, to_jsonb(p) - 'user_id' - 'tsum_id' - 'version')
      from tsum_private.progress p where user_id = uid), '{}'::jsonb),
    'plays', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id' order by date desc, id) from tsum_private.play_logs l where user_id = uid), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(value order by id) from tsum_private.gacha_plans where user_id = uid), '[]'::jsonb));
end;
$$;

create function tsum_private.validate_plan(plan jsonb) returns void
language plpgsql stable security invoker set search_path = ''
as $$
declare member jsonb;
begin
  if jsonb_typeof(plan) is distinct from 'object'
    or length(trim(coalesce(plan ->> 'name', ''))) not between 1 and 120
    or coalesce(plan ->> 'kind','') not in ('premium','select','pickup','plus','happiness','other')
    or coalesce(plan ->> 'currency','') not in ('coins','medals')
    or (plan ->> 'kind' = 'plus' and plan ->> 'currency' <> 'medals')
    or (plan ->> 'kind' in ('premium','select','pickup','happiness') and plan ->> 'currency' <> 'coins')
    or coalesce(plan ->> 'model','') not in ('equal','weighted')
    or coalesce((plan ->> 'price')::integer,0) not between 1 and 1000000
    or coalesce((plan ->> 'goal')::integer,0) not between 1 and coalesce(tsum_private.limit_for(plan ->> 'target'),0)
    or coalesce((plan ->> 'budget')::bigint,-1) not between 0 and 1000000000000
    or coalesce((plan ->> 'tickets')::integer,-1) not between 0 and 1000000
    or jsonb_typeof(plan -> 'confirmed') is distinct from 'boolean'
    or jsonb_typeof(plan -> 'excludes_max') is distinct from 'boolean'
    or length(coalesce(plan ->> 'source','')) > 2048
    or (coalesce(plan ->> 'source','') <> '' and plan ->> 'source' !~ '^https://[^[:space:]/]+$|^https://[^[:space:]/]+/[^[:space:]]*$')
    or (coalesce(plan ->> 'begins','') <> '' and not isfinite((plan ->> 'begins')::timestamp))
    or (coalesce(plan ->> 'ends','') <> '' and not isfinite((plan ->> 'ends')::timestamp))
    or (coalesce(plan ->> 'begins','') <> '' and coalesce(plan ->> 'ends','') <> '' and (plan ->> 'begins')::timestamp > (plan ->> 'ends')::timestamp)
    or jsonb_typeof(plan -> 'members') is distinct from 'array' then
    raise exception 'ガチャ計画の入力を確認してください。' using errcode = '22023';
  end if;
  if jsonb_array_length(plan -> 'members') > 200
    or (select count(*) <> count(distinct m ->> 'id') from jsonb_array_elements(plan -> 'members') m)
    or (select coalesce(sum((m ->> 'stock')::integer), 0) > 1000 from jsonb_array_elements(plan -> 'members') m) then
    raise exception 'ラインナップに重複があるか、件数・在庫数が上限を超えています。' using errcode = '22023';
  end if;
  for member in select value from jsonb_array_elements(plan -> 'members') loop
    if not exists (select 1 from tsum_private.master where id = member ->> 'id')
      or coalesce((member ->> 'stock')::integer, 0) not between 1 and 99
      or (member ->> 'weight')::numeric not between 0 and 100 then
      raise exception 'ラインナップのツム・在庫・提供割合を確認してください。' using errcode = '22023';
    end if;
  end loop;
end;
$$;
revoke all on function tsum_private.validate_plan(jsonb) from public, anon, authenticated, service_role;
grant execute on function tsum_private.validate_plan(jsonb) to authenticated;

create function public.tsum_save(command jsonb) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  op uuid := (command ->> 'id')::uuid;
  kind text := command ->> 'kind';
  val jsonb := command -> 'value';
  change jsonb := command -> 'change';
  mode text := change ->> 'type';
  key text := command ->> 'tsum_id';
  item uuid;
  version bigint;
  cap integer;
  row_progress tsum_private.progress;
  log_play tsum_private.play_logs;
  entry record;
  before_val jsonb;
  after_val jsonb;
  balance_delta bigint := 0;
begin
  if not tsum_private.is_owner() then raise insufficient_privilege using message = '利用登録された本人のみ利用できます。'; end if;
  if command ? 'expected_user' and command ->> 'expected_user' is distinct from uid::text then
    raise insufficient_privilege using message = '保存先のアカウントが切り替わりました。元のアカウントでご確認ください。';
  end if;
  if op is null or kind is null or octet_length(command::text) > 3000000 then
    raise exception '保存するデータを確認してください。' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(158492111, 1);
  insert into tsum_private.account(user_id) values(uid) on conflict do nothing;
  select revision into version from tsum_private.account where user_id = uid for update;
  if exists (select 1 from tsum_private.operations where user_id = uid and id = op) then
    return public.tsum_state();
  end if;
  if kind <> 'progress' and (command ->> 'revision')::bigint is distinct from version then
    raise exception '別の操作で更新されました。最新のデータを確認してからやり直してください。' using errcode = '40001';
  end if;
  if kind = 'progress' then
    cap := tsum_private.limit_for(key);
    if cap is null then raise exception 'ツムのマスタが見つかりません。' using errcode = '22023'; end if;
    select * into row_progress from tsum_private.progress where user_id = uid and tsum_id = key;
    before_val := jsonb_build_object('copies',row_progress.copies,'favorite',coalesce(row_progress.favorite,false),
      'target',row_progress.target,'tickets',coalesce(row_progress.tickets,0));
    if mode = 'undo' then
      select o.before_value into after_val from tsum_private.operations o
      where o.user_id = uid and o.tsum_id = key and o.id = (change ->> 'ref')::uuid and o.revision = row_progress.version;
      if after_val is null then raise exception 'このツムは既に更新されたため、取り消せません。' using errcode = '40001'; end if;
    elsif mode = 'goal' then
      after_val := before_val || jsonb_build_object('favorite',(change ->> 'favorite')::boolean,
        'target',(change ->> 'target')::integer,'tickets',(change ->> 'tickets')::integer);
    elsif mode = 'set' and change ? 'copies' then
      after_val := before_val || jsonb_build_object('copies',(change ->> 'copies')::integer);
    elsif mode = 'max' and exists (select 1 from tsum_private.master where id = key and steps is not null) then
      after_val := before_val || jsonb_build_object('copies',cap);
    elsif mode = 'delta' and (change ->> 'amount')::integer in (-1,1) then
      after_val := before_val || jsonb_build_object('copies',least(cap,greatest(0,coalesce(row_progress.copies,0) + (change ->> 'amount')::integer)));
    else raise exception '育成操作を確認してください。' using errcode = '22023';
    end if;
    insert into tsum_private.progress(user_id,tsum_id,copies,favorite,target,tickets,version)
    values(uid,key,(after_val ->> 'copies')::integer,(after_val ->> 'favorite')::boolean,(after_val ->> 'target')::integer,
      (after_val ->> 'tickets')::integer,version+1)
    on conflict(user_id,tsum_id) do update set copies=excluded.copies,favorite=excluded.favorite,target=excluded.target,
      tickets=excluded.tickets,version=excluded.version;
  elsif kind in ('wallet','restore') then
    if kind = 'restore' then
      if jsonb_typeof(val -> 'progress') is distinct from 'object'
        or jsonb_typeof(val -> 'plays') is distinct from 'array'
        or jsonb_typeof(val -> 'plans') is distinct from 'array' then
        raise exception 'バックアップの形式を確認してください。' using errcode = '22023';
      end if;
      delete from tsum_private.progress where user_id = uid;
      delete from tsum_private.play_logs where user_id = uid;
      delete from tsum_private.gacha_plans where user_id = uid;
      insert into tsum_private.progress(user_id,tsum_id,copies,favorite,target,tickets,version)
      select uid,p.key,(p.value ->> 'copies')::integer,(p.value ->> 'favorite')::boolean,
        (p.value ->> 'target')::integer,(p.value ->> 'tickets')::integer,version+1 from jsonb_each(val -> 'progress') p;
      insert into tsum_private.play_logs
      select uid,l.id,l.date,l.tsum_id,l.skill,l.seconds,l.plays,l.net,l.base,l.after_bonus,l.cost,l.credit
      from jsonb_populate_recordset(null::tsum_private.play_logs,val -> 'plays') l;
      for entry in select value from jsonb_array_elements(val -> 'plans') loop
        perform tsum_private.validate_plan(entry.value);
        insert into tsum_private.gacha_plans values(uid,(entry.value ->> 'id')::uuid,entry.value);
      end loop;
      val := val -> 'wallet';
    end if;
    select to_jsonb(a) - 'user_id' - 'revision' into before_val from tsum_private.account a where user_id = uid;
    update tsum_private.account set coins=(val ->> 'coins')::bigint,medals=(val ->> 'medals')::bigint,
      tickets=(val ->> 'tickets')::integer,daily=(val ->> 'daily')::bigint,deadline=(val ->> 'deadline')::date,
      premium_price=(val ->> 'premium_price')::integer,updated_at=now() where user_id = uid
    returning to_jsonb(account) - 'user_id' - 'revision' into after_val;
  elsif kind in ('play','delete_play') then
    item := coalesce(val ->> 'id',command ->> 'item')::uuid;
    select to_jsonb(l) - 'user_id', case when l.credit then l.net else 0 end into before_val,balance_delta
      from tsum_private.play_logs l where user_id=uid and id=item;
    balance_delta := -coalesce(balance_delta,0);
    if kind = 'play' then
      log_play := jsonb_populate_record(null::tsum_private.play_logs,val);
      insert into tsum_private.play_logs values(uid,item,log_play.date,log_play.tsum_id,log_play.skill,log_play.seconds,
        log_play.plays,log_play.net,log_play.base,log_play.after_bonus,log_play.cost,log_play.credit)
      on conflict (user_id,id) do update set date=excluded.date,tsum_id=excluded.tsum_id,skill=excluded.skill,seconds=excluded.seconds,
        plays=excluded.plays,net=excluded.net,base=excluded.base,after_bonus=excluded.after_bonus,cost=excluded.cost,credit=excluded.credit
      returning to_jsonb(play_logs) - 'user_id' into after_val;
      if log_play.credit then balance_delta := balance_delta + log_play.net; end if;
    else
      delete from tsum_private.play_logs where user_id=uid and id=item;
    end if;
    if balance_delta <> 0 then
      update tsum_private.account set coins = coins + balance_delta, updated_at = now() where user_id=uid and coins is not null;
      if not found then raise exception 'コイン残高を先に入力してください。' using errcode = '22023'; end if;
    end if;
    after_val := jsonb_build_object('play',after_val,'balance_delta',balance_delta);
  elsif kind in ('plan','delete_plan') then
    item := coalesce(val ->> 'id',command ->> 'item')::uuid;
    select value into before_val from tsum_private.gacha_plans where user_id=uid and id=item;
    if kind = 'plan' then
      perform tsum_private.validate_plan(val);
      insert into tsum_private.gacha_plans values(uid,item,val) on conflict(user_id,id) do update set value=excluded.value;
      after_val := val;
    else
      delete from tsum_private.gacha_plans where user_id=uid and id=item;
    end if;
  else raise exception '保存操作を確認してください。' using errcode = '22023';
  end if;
  update tsum_private.account set revision=version+1 where user_id=uid;
  insert into tsum_private.operations(user_id,id,kind,revision,tsum_id,before_value,after_value)
    values(uid,op,kind,version+1,key,before_val,after_val);
  return public.tsum_state();
end;
$$;

revoke all on function public.tsum_catalog(), public.tsum_state(), public.tsum_save(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.tsum_catalog(), public.tsum_state(), public.tsum_save(jsonb) to authenticated;

create function public.tsum_import(run_id uuid, source text, entries jsonb, reviewed boolean default false) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  record_input jsonb;
  incoming tsum_private.master;
  existing tsum_private.master;
  before_val jsonb;
  after_val jsonb;
  candidate jsonb;
  reason text;
  added_count integer := 0;
  changed_count integer := 0;
  held_count integer := 0;
  skipped_count integer := 0;
  run_result jsonb;
begin
  if current_user = 'authenticated' then
    if not tsum_private.is_owner() then raise insufficient_privilege; end if;
  elsif current_user <> 'service_role' or reviewed then
    raise insufficient_privilege;
  end if;
  if run_id is null or length(trim(source)) not between 1 and 2048
    or jsonb_typeof(entries) is distinct from 'array' or octet_length(entries::text) > 5000000 then
    raise exception 'マスタ取り込みの形式を確認してください。' using errcode = '22023';
  end if;
  if jsonb_array_length(entries) not between 1 and 3000
    or (select count(*) <> count(distinct item ->> 'id') from jsonb_array_elements(entries) item)
    or (select count(*) <> count(distinct tsum_private.name_key(item ->> 'name')) from jsonb_array_elements(entries) item) then
    raise exception 'マスタの件数またはID・名称の重複を確認してください。' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(158492111, 1);
  select to_jsonb(r) into run_result from tsum_private.sync_runs r where id = run_id;
  if found then return run_result; end if;
  insert into tsum_private.sync_runs(id,source,status) values(run_id,source,'applied');

  for record_input in select value from jsonb_array_elements(entries) loop
    incoming := jsonb_populate_record(null::tsum_private.master, record_input);
    select * into existing from tsum_private.master where id = incoming.id;
    before_val := to_jsonb(existing) - 'name_key' - 'alias_keys' - 'created_at' - 'updated_at';
    candidate := to_jsonb(incoming) - 'name_key' - 'alias_keys' - 'created_at' - 'updated_at';
    reason := null;
    if reviewed and (record_input ->> 'expected')::timestamptz is distinct from existing.updated_at then
      reason := 'プレビュー後にマスタが変更されました。';
    elsif exists (select 1 from tsum_private.master m
      where m.name_key = tsum_private.name_key(incoming.name) and m.id <> incoming.id)
      or exists (select 1 from tsum_private.master m
        where m.alias_keys @> array[tsum_private.name_key(incoming.name)] and m.id <> incoming.id)
      or exists (select 1 from tsum_private.master m
        where m.name_key = any(tsum_private.alias_keys(incoming.aliases)) and m.id <> incoming.id) then
      reason := '別のIDと名称または別名が重複しています。';
    elsif existing.steps is not null and incoming.steps is distinct from existing.steps and (incoming.steps is not null or reviewed) then
      reason := '確定済みの育成必要数を変更するには、既存の進捗を確認して専用の移行が必要です。';
    elsif existing.id is not null and not reviewed and (
      tsum_private.name_key(existing.name) <> tsum_private.name_key(incoming.name)
      or (existing.category <> 'unknown' and incoming.category not in ('unknown',existing.category))
      or (existing.release_date is not null and incoming.release_date is not null and existing.release_date <> incoming.release_date)
      or (existing.display_rule is not null and incoming.display_rule is not null and existing.display_rule <> incoming.display_rule)
      or (existing.collection_order is not null and incoming.collection_order is not null and existing.collection_order <> incoming.collection_order)
      or (existing.image_url is not null and incoming.image_url is not null and existing.image_url <> incoming.image_url)) then
      reason := '登録済みのマスタと取得値が異なります。';
    end if;

    if reason is not null then
      insert into tsum_private.sync_candidates values(run_id,incoming.id,'held',before_val,candidate,reason);
      held_count := held_count + 1;
    elsif existing.id is null then
      insert into tsum_private.master(id,name,aliases,category,release_date,collection_order,steps,display_rule,source_url,evidence,image_url,image_license)
      values(incoming.id,incoming.name,incoming.aliases,incoming.category,incoming.release_date,incoming.collection_order,
        incoming.steps,incoming.display_rule,incoming.source_url,incoming.evidence,incoming.image_url,incoming.image_license)
      returning to_jsonb(master) - 'name_key' - 'alias_keys' - 'created_at' - 'updated_at' into after_val;
      insert into tsum_private.sync_candidates values(run_id,incoming.id,'added',null,after_val,null);
      added_count := added_count + 1;
    else
      if not reviewed then
        incoming.name := existing.name;
        incoming.aliases := existing.aliases;
        incoming.category := case when existing.category = 'unknown' then incoming.category else existing.category end;
        incoming.release_date := coalesce(existing.release_date,incoming.release_date);
        incoming.collection_order := coalesce(existing.collection_order,incoming.collection_order);
        incoming.steps := coalesce(existing.steps,incoming.steps);
        incoming.display_rule := coalesce(existing.display_rule,incoming.display_rule);
        incoming.image_license := coalesce(existing.image_license,incoming.image_license);
        incoming.image_url := coalesce(existing.image_url,incoming.image_url);
      end if;
      after_val := to_jsonb(incoming) - 'name_key' - 'alias_keys' - 'created_at' - 'updated_at';
      if not reviewed and (after_val - 'source_url' - 'evidence') = (before_val - 'source_url' - 'evidence') then
        after_val := before_val;
      end if;
      if after_val = before_val then
        skipped_count := skipped_count + 1;
      else
        update tsum_private.master set name=incoming.name,aliases=incoming.aliases,category=incoming.category,
          release_date=incoming.release_date,collection_order=incoming.collection_order,steps=incoming.steps,display_rule=incoming.display_rule,
          source_url=incoming.source_url,evidence=incoming.evidence,image_url=incoming.image_url,image_license=incoming.image_license,
          updated_at=clock_timestamp() where id=incoming.id;
        insert into tsum_private.sync_candidates values(run_id,incoming.id,'changed',before_val,after_val,null);
        changed_count := changed_count + 1;
      end if;
    end if;
  end loop;
  update tsum_private.sync_runs set added=added_count,changed=changed_count,held=held_count,skipped=skipped_count
  where id=run_id returning to_jsonb(sync_runs) into run_result;
  return run_result;
end;
$$;

create function public.tsum_sync_failure(run_id uuid, source text, message text) returns void
language sql security invoker set search_path = ''
as $$
  insert into tsum_private.sync_runs(id,source,status,error)
    values (run_id,left(source,2048),'failed',left(message,1000)) on conflict (id) do nothing;
$$;

revoke all on function public.tsum_import(uuid,text,jsonb,boolean), public.tsum_sync_failure(uuid,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.tsum_import(uuid,text,jsonb,boolean) to authenticated, service_role;
grant execute on function public.tsum_sync_failure(uuid,text,text) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
