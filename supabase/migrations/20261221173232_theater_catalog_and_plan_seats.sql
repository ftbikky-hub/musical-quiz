-- Additive catalog and provenance. Original names, IDs and source rows remain intact.
create function public.theater_catalog_key(v text) returns text language sql immutable set search_path=pg_catalog as $$
 select lower(regexp_replace(normalize(coalesce(v,''),NFKC),'[[:space:]　『』「」]','','g'));
$$;
revoke all on function public.theater_catalog_key(text) from public,anon,authenticated;
grant execute on function public.theater_catalog_key(text) to service_role;
create function public.theater_work_core(v text) returns text language sql immutable set search_path=pg_catalog as $$
 select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
 regexp_replace(normalize(coalesce(v,''),NFKC),'[『』「」]','','g'),
 '^[[:space:]　]*劇団四季[[:space:]　]*',''),
 '[[:space:]　]*[(]劇団四季[)][[:space:]　]*$',''),
 '[[:space:]　]*[(][^)]*(先行|抽選|会員)[^)]*[)][[:space:]　]*$',''),
 '[[:space:]　]*(東京|大阪|名古屋|舞浜|横浜)(公演)?[[:space:]　]*$',''));
$$;
create function public.theater_venue_name(v text) returns text language sql immutable set search_path=public,pg_temp as $$
 select case public.theater_catalog_key(v)
 when public.theater_catalog_key('KAAT神奈川芸術劇場〈ホール〉') then 'KAAT神奈川芸術劇場'
 when public.theater_catalog_key('MTG名古屋四季劇場［熱田］') then 'MTG名古屋四季劇場'
 when public.theater_catalog_key('キャナルシティ劇場') then 'クラフティア劇場'
 when public.theater_catalog_key('キャナルシティ劇場（福岡）') then 'クラフティア劇場'
 when public.theater_catalog_key('クラフティア劇場（旧キャナルシティ劇場）') then 'クラフティア劇場'
 else trim(v) end;
$$;
revoke all on function public.theater_work_core(text),public.theater_venue_name(text) from public,anon,authenticated;
grant execute on function public.theater_work_core(text),public.theater_venue_name(text) to service_role;
create table public.theater_catalog_entries(
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in('work','theater')),
 name text not null check(length(trim(name)) between 1 and 300),normal_key text not null,
 owner_id uuid references auth.users(id),region text,created_at timestamptz not null default now()
);
create unique index theater_catalog_entry_key on public.theater_catalog_entries(kind,coalesce(owner_id,'00000000-0000-0000-0000-000000000000'::uuid),normal_key);
create table public.theater_catalog_aliases(
 id uuid primary key default gen_random_uuid(),entry_id uuid not null references public.theater_catalog_entries(id),
 kind text not null check(kind in('work','theater')),alias text not null,normal_key text not null,owner_id uuid references auth.users(id)
);
create unique index theater_catalog_alias_key on public.theater_catalog_aliases(kind,coalesce(owner_id,'00000000-0000-0000-0000-000000000000'::uuid),normal_key);
create table public.theater_catalog_sources(source_table text not null,source_id text not null,entry_id uuid not null references public.theater_catalog_entries(id),primary key(source_table,source_id));
create table public.theater_catalog_pairs(
 id uuid primary key default gen_random_uuid(),work_id uuid not null references public.theater_catalog_entries(id),
 theater_id uuid not null references public.theater_catalog_entries(id),owner_id uuid references auth.users(id)
);
create unique index theater_catalog_pair_key on public.theater_catalog_pairs(work_id,theater_id,coalesce(owner_id,'00000000-0000-0000-0000-000000000000'::uuid));
alter table public.theater_catalog_entries enable row level security;
alter table public.theater_catalog_aliases enable row level security;
alter table public.theater_catalog_sources enable row level security;
alter table public.theater_catalog_pairs enable row level security;
revoke all on public.theater_catalog_entries,public.theater_catalog_aliases,public.theater_catalog_sources,public.theater_catalog_pairs from public,anon,authenticated,service_role;
grant select on public.theater_catalog_entries,public.theater_catalog_aliases,public.theater_catalog_sources,public.theater_catalog_pairs to anon,authenticated,service_role;
grant insert,update on public.theater_catalog_entries to service_role;
grant insert on public.theater_catalog_aliases,public.theater_catalog_pairs to service_role;
create policy catalog_entries_public on public.theater_catalog_entries for select to anon using(owner_id is null);
create policy catalog_entries_member on public.theater_catalog_entries for select to authenticated using(owner_id is null or owner_id=(select theatre_private.current_journal_owner()));
create policy catalog_aliases_public on public.theater_catalog_aliases for select to anon using(owner_id is null);
create policy catalog_aliases_member on public.theater_catalog_aliases for select to authenticated using(owner_id is null or owner_id=(select theatre_private.current_journal_owner()));
create policy catalog_sources_public on public.theater_catalog_sources for select to anon,authenticated using(true);
create policy catalog_pairs_public on public.theater_catalog_pairs for select to anon using(owner_id is null);
create policy catalog_pairs_member on public.theater_catalog_pairs for select to authenticated using(owner_id is null or owner_id=(select theatre_private.current_journal_owner()));
-- Copy reference identities; never alter the archive or acquisition tables.
insert into public.theater_catalog_entries(kind,name,normal_key,region)
 select kind,min(name),public.theater_catalog_key(name),max(region) from (
  select 'work'::text kind,title name,null::text region from public.shiki_works
  union all select 'work',title,null from public.works
  union all select 'work',name,null from public.archive_works
  union all select 'theater',public.theater_venue_name(name),region from public.shiki_theaters
  union all select 'theater',public.theater_venue_name(name),region from public.theaters
  union all select 'theater',public.theater_venue_name(name),null from public.archive_venues where venue_type<>'全国公演'
 ) seed where length(trim(name))>0 group by kind,public.theater_catalog_key(name);
-- Merge normalized spelling only. The source master can contain NFKC equivalents.
-- The insert above is intentionally checked before deployment against source normal keys.
insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key,owner_id)
 select id,kind,name,normal_key,owner_id from public.theater_catalog_entries;
insert into public.theater_catalog_sources(source_table,source_id,entry_id)
 select 'shiki_works',s.id::text,e.id from public.shiki_works s join public.theater_catalog_entries e on e.kind='work' and e.owner_id is null and e.normal_key=public.theater_catalog_key(s.title)
 union all select 'works',s.id::text,e.id from public.works s join public.theater_catalog_entries e on e.kind='work' and e.owner_id is null and e.normal_key=public.theater_catalog_key(s.title)
 union all select 'shiki_theaters',s.id::text,e.id from public.shiki_theaters s join public.theater_catalog_entries e on e.kind='theater' and e.owner_id is null and e.normal_key=public.theater_catalog_key(public.theater_venue_name(s.name))
 union all select 'theaters',s.id::text,e.id from public.theaters s join public.theater_catalog_entries e on e.kind='theater' and e.owner_id is null and e.normal_key=public.theater_catalog_key(public.theater_venue_name(s.name))
 union all select 'archive_works',s.id::text,e.id from public.archive_works s join public.theater_catalog_entries e on e.kind='work' and e.owner_id is null and e.normal_key=public.theater_catalog_key(s.name)
 union all select 'archive_venues',s.id::text,e.id from public.archive_venues s join public.theater_catalog_entries e on e.kind='theater' and e.owner_id is null and e.normal_key=public.theater_catalog_key(public.theater_venue_name(s.name));
insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key)
 select distinct c.entry_id,'theater',s.name,public.theater_catalog_key(s.name) from public.theater_catalog_sources c
 join (select 'shiki_theaters'::text source_table,id::text source_id,name from public.shiki_theaters
 union all select 'theaters',id::text,name from public.theaters
 union all select 'archive_venues',id::text,name from public.archive_venues) s on c.source_table=s.source_table and c.source_id=s.source_id on conflict do nothing;
insert into public.theater_catalog_pairs(work_id,theater_id)
 select distinct w.entry_id,t.entry_id from public.cast_performances p
 join public.theater_catalog_sources w on w.source_table='shiki_works' and w.source_id=p.work_id::text
 join public.theater_catalog_sources t on t.source_table='shiki_theaters' and t.source_id=p.theater_id::text;
insert into public.theater_catalog_pairs(work_id,theater_id)
 select distinct w.entry_id,t.entry_id from public.archive_runs p
 join public.theater_catalog_sources w on w.source_table='archive_works' and w.source_id=p.work_id::text
 join public.theater_catalog_sources t on t.source_table='archive_venues' and t.source_id=p.venue_id::text on conflict do nothing;
-- Verified location annotations and unambiguous common abbreviations.
insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key)
 select e.id,'theater',a.alias,public.theater_catalog_key(a.alias) from (values
 ('JR東日本四季劇場［春］','ＪＲ東日本四季劇場［春］（浜松町・竹芝）'),
 ('JR東日本四季劇場［秋］','ＪＲ東日本四季劇場［秋］（浜松町・竹芝）'),
 ('自由劇場','自由劇場（浜松町・竹芝）'),
 ('電通四季劇場［海］','電通四季劇場［海］（汐留）'),
 ('JR東日本四季劇場［春］','JR東日本四季劇場 春'),
 ('JR東日本四季劇場［秋］','JR東日本四季劇場 秋'),
 ('電通四季劇場［海］','電通四季劇場 海')
 ) a(canonical,alias) join public.theater_catalog_entries e on e.kind='theater' and e.owner_id is null and e.normal_key=public.theater_catalog_key(a.canonical)
 on conflict do nothing;
insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key)
 select e.id,'work',a.alias,public.theater_catalog_key(a.alias) from (values
 ('アナと雪の女王','アナ雪'),('バック・トゥ・ザ・フューチャー','BTTF'),
 ('バック・トゥ・ザ・フューチャー','バックトゥザフューチャー'),('ノートルダムの鐘','ノートルダム'),
 ('オペラ座の怪人','オペラ座'),('ゴースト＆レディ','ゴーストアンドレディ')
 ) a(canonical,alias) join public.theater_catalog_entries e on e.kind='work' and e.owner_id is null and e.normal_key=public.theater_catalog_key(a.canonical) on conflict do nothing;
create function public.resolve_theater_catalog(p_owner uuid,p_kind text,p_name text,p_id uuid default null,p_create boolean default false) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_id uuid;v_key text:=public.theater_catalog_key(p_name);v_count int;
begin
 if p_owner is null or p_kind not in('work','theater') or length(trim(coalesce(p_name,''))) not between 1 and 300 then raise exception 'Invalid catalog name';end if;
 if p_id is not null then
  select e.id into v_id from public.theater_catalog_entries e where e.id=p_id and e.kind=p_kind and (e.owner_id is null or e.owner_id=p_owner)
    and exists(select 1 from public.theater_catalog_aliases a where a.entry_id=e.id and a.normal_key=v_key and (a.owner_id is null or a.owner_id=p_owner));
  if v_id is null then raise exception 'Catalog selection changed';end if;return v_id;
 end if;
 select count(distinct e.id),min(e.id::text)::uuid into v_count,v_id from public.theater_catalog_entries e
 join public.theater_catalog_aliases a on a.entry_id=e.id where e.kind=p_kind and a.normal_key=v_key and (a.owner_id is null or a.owner_id=p_owner) and (e.owner_id is null or e.owner_id=p_owner);
 if v_count>1 then raise exception 'Ambiguous catalog name';end if;
 if v_id is not null then return v_id;end if;
 select count(distinct e.id),min(e.id::text)::uuid into v_count,v_id from public.theater_catalog_entries e
 join public.theater_catalog_aliases a on a.entry_id=e.id where e.kind=p_kind and e.owner_id is null and a.owner_id is null
 and a.normal_key=public.theater_catalog_key(case when p_kind='work' then public.theater_work_core(p_name) else public.theater_venue_name(p_name) end);
 if v_count=1 then
  insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key,owner_id) values(v_id,p_kind,trim(p_name),v_key,p_owner) on conflict do nothing;
  return v_id;
 end if;
 if v_count>1 then raise exception 'Ambiguous catalog name';end if;
 if not p_create then raise exception 'Select catalog or explicitly add a new entry';end if;
 perform pg_advisory_xact_lock(hashtextextended('catalog:'||p_owner::text||':'||p_kind||':'||v_key,0));
 select e.id into v_id from public.theater_catalog_entries e where e.owner_id=p_owner and e.kind=p_kind and e.normal_key=v_key;
 if v_id is null then
  insert into public.theater_catalog_entries(kind,name,normal_key,owner_id) values(p_kind,trim(p_name),v_key,p_owner) returning id into v_id;
  insert into public.theater_catalog_aliases(entry_id,kind,alias,normal_key,owner_id) values(v_id,p_kind,trim(p_name),v_key,p_owner);
 end if;
 return v_id;
end;$$;
revoke all on function public.resolve_theater_catalog(uuid,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.resolve_theater_catalog(uuid,text,text,uuid,boolean) to service_role;
-- Presentation and purchase notes are learned privately, never published.
do $$declare r record;begin
 for r in select distinct user_id,title from public.activity_records where kind='theatre'
 union select distinct user_id,title from public.personal_plans where kind='theatre' loop
  begin perform public.resolve_theater_catalog(r.user_id,'work',r.title,null,false);exception when raise_exception then null;end;
 end loop;
end;$$;
alter table public.theater_logs add column catalog_work_id uuid references public.theater_catalog_entries(id),add column catalog_theater_id uuid references public.theater_catalog_entries(id),
 add column original_work_title text,add column original_theater text;
grant update(catalog_work_id,catalog_theater_id,original_work_title,original_theater) on public.theater_logs to service_role;
create index theater_log_catalog_match on public.theater_logs(user_id,catalog_work_id,catalog_theater_id,watched_on,start_time);
create table public.theater_log_sources(
 owner_id uuid not null,log_id uuid not null,source_kind text not null check(source_kind in('activity','plan')),source_id uuid not null,
 primary key(owner_id,source_kind,source_id),foreign key(log_id,owner_id) references public.theater_logs(id,user_id) on delete cascade
);
create unique index personal_plans_catalog_owner_identity on public.personal_plans(id,user_id);
create table public.theater_plan_tickets(
 owner_id uuid not null references auth.users(id),plan_id uuid not null,kind text not null check(kind in('self','partner')),
 work_id uuid not null references public.theater_catalog_entries(id),theater_id uuid not null references public.theater_catalog_entries(id),
 performance_date date not null,start_time time,layout_id text not null,seat_floor text not null,seat_block text,seat_row text not null,seat_number text not null,
 updated_at timestamptz not null default now(),primary key(plan_id,kind),foreign key(plan_id,owner_id) references public.personal_plans(id,user_id) on delete cascade
);
alter table public.theater_log_sources enable row level security;alter table public.theater_plan_tickets enable row level security;
revoke all on public.theater_log_sources,public.theater_plan_tickets from public,anon,authenticated,service_role;
grant select on public.theater_log_sources,public.theater_plan_tickets to authenticated,service_role;
grant insert on public.theater_log_sources to service_role;grant insert,update on public.theater_plan_tickets to service_role;
create policy log_sources_owner on public.theater_log_sources for select to authenticated using(owner_id=(select theatre_private.current_journal_owner()));
create policy plan_tickets_owner on public.theater_plan_tickets for select to authenticated using(owner_id=(select theatre_private.current_journal_owner()));
-- Original names remain on the row, and the archive IDs map to canonical catalog IDs.
do $$declare r record;w uuid;t uuid;begin
 for r in select id,user_id,work_title,theater from public.theater_logs loop
  w:=public.resolve_theater_catalog(r.user_id,'work',r.work_title,null,true);
  t:=case when nullif(trim(r.theater),'') is null then null else public.resolve_theater_catalog(r.user_id,'theater',r.theater,null,true) end;
  update public.theater_logs set catalog_work_id=w,catalog_theater_id=t,original_work_title=work_title,original_theater=theater where id=r.id;
 end loop;
end;$$;
insert into public.theater_log_sources(owner_id,log_id,source_kind,source_id)
 select user_id,id,'activity',source_activity_id from public.theater_logs where source_activity_id is not null
 union all select user_id,id,'plan',source_plan_id from public.theater_logs where source_plan_id is not null on conflict do nothing;
create function public.save_theater_catalog_visit(p_user_id uuid,p_doc jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_id uuid:=coalesce(nullif(p_doc->>'id','')::uuid,gen_random_uuid());v_requested uuid:=v_id;
 v_work uuid;v_theater uuid;v_existing uuid;v_source uuid;v_activity uuid:=nullif(p_doc->>'source_activity_id','')::uuid;v_plan uuid:=nullif(p_doc->>'source_plan_id','')::uuid;
 v_doc jsonb:=p_doc;v_old public.theater_logs;v_people jsonb;v_status text:='created';v_same int;v_overlap boolean;v_new jsonb;
begin
 if p_user_id is null then raise exception 'Owner required';end if;
 perform pg_advisory_xact_lock(hashtextextended('theater-resume:'||p_user_id::text,0));
 if exists(select 1 from public.theater_logs where id=v_id and user_id<>p_user_id) then raise exception 'Record not owned';end if;
 if v_activity is not null then
  select source_plan_id into v_source from public.activity_records where id=v_activity and user_id=p_user_id and kind in('theatre','concert');
  if not found then raise exception 'Source not owned';end if;
  if v_plan is not null and v_plan is distinct from v_source then raise exception 'Conflicting source';end if;v_plan:=v_source;
 end if;
 if v_plan is not null and not exists(select 1 from public.personal_plans where id=v_plan and user_id=p_user_id and kind in('theatre','concert')) then raise exception 'Source not owned';end if;
 select l.* into v_old from public.theater_logs l where l.id=v_id and l.user_id=p_user_id;
 v_work:=public.resolve_theater_catalog(p_user_id,'work',p_doc->>'work_title',nullif(p_doc->>'catalog_work_id','')::uuid,coalesce((p_doc->>'allow_new_work')::boolean,false));
 v_theater:=case when nullif(trim(p_doc->>'theater'),'') is null then null else public.resolve_theater_catalog(p_user_id,'theater',p_doc->>'theater',nullif(p_doc->>'catalog_theater_id','')::uuid,coalesce((p_doc->>'allow_new_theater')::boolean,false)) end;
 select log_id into v_existing from public.theater_log_sources where owner_id=p_user_id and ((source_kind='activity' and source_id=v_activity) or (source_kind='plan' and source_id=v_plan)) limit 1;
 if v_existing=v_id then v_existing:=null;end if;
 if v_existing is null then
  select count(*),min(l.id::text)::uuid into v_same,v_existing from public.theater_logs l where l.user_id=p_user_id and l.id<>v_id
   and l.catalog_work_id=v_work and l.catalog_theater_id is not distinct from v_theater and l.watched_on=(p_doc->>'watched_on')::date
   and case when l.start_time is not null and nullif(p_doc->>'start_time','') is not null then l.start_time=(p_doc->>'start_time')::time
    when l.performance_slot in('matinee','soiree') and p_doc->>'performance_slot' in('matinee','soiree') then l.performance_slot=p_doc->>'performance_slot' else true end;
  if v_same>1 then raise exception 'Ambiguous performance; confirm time' using errcode='23505';end if;
  if v_existing is not null and exists(select 1 from public.theater_logs l where l.id=v_existing and
   not (l.start_time is not null and nullif(p_doc->>'start_time','') is not null or l.performance_slot in('matinee','soiree') and p_doc->>'performance_slot' in('matinee','soiree'))) then
   raise exception 'Uncertain performance; confirm time or open existing record' using errcode='23505';
  end if;
 end if;
 if v_existing is not null and v_existing<>v_id then
  if v_old.id is not null then raise exception 'Existing performance; open its record' using errcode='23505';end if;
  if not (p_doc ? 'attendees') then v_status:='skipped';v_id:=v_existing;
  else
   select coalesce(jsonb_agg(i),'[]') into v_new from jsonb_array_elements(p_doc->'attendees') i where not exists(
    select 1 from public.theater_log_attendees a join public.theater_journal_people p on p.id=a.person_id where a.log_id=v_existing and a.active and p.kind=i->>'kind');
   v_overlap:=jsonb_array_length(v_new)=0;
   if v_overlap then v_status:='skipped';v_id:=v_existing;
   else
    if jsonb_array_length(coalesce(p_doc->'photos','[]'))>0 then raise exception 'Open existing record before adding photos' using errcode='23505';end if;
    select jsonb_agg(jsonb_build_object('kind',p.kind,'status',a.status,'paid_amount',a.paid_amount,'seat_floor',a.seat_floor,'seat_block',a.seat_block,'seat_row',a.seat_row,'seat_number',a.seat_number,'seat_class',a.seat_class,'seat_layout_id',a.seat_layout_id))
     into v_people from public.theater_log_attendees a join public.theater_journal_people p on p.id=a.person_id where a.log_id=v_existing and a.active;
    select to_jsonb(l) into v_doc from public.theater_logs l where l.id=v_existing;
    v_doc:=(v_doc-'casts'-'photos')||jsonb_build_object('attendees',coalesce(v_people,'[]')||v_new);
    v_id:=v_existing;v_status:='merged';
   end if;
  end if;
 end if;
 if v_status<>'skipped' then
  v_doc:=v_doc||jsonb_build_object('id',v_id);
  v_id:=public.save_theater_visit(p_user_id,v_doc);
  update public.theater_logs set catalog_work_id=v_work,catalog_theater_id=v_theater,
   original_work_title=coalesce(original_work_title,work_title),original_theater=coalesce(original_theater,theater) where id=v_id and user_id=p_user_id;
  if v_old.id is not null then v_status:='updated';end if;
 end if;
 if v_activity is not null then insert into public.theater_log_sources values(p_user_id,v_id,'activity',v_activity) on conflict do nothing;end if;
 if v_plan is not null then insert into public.theater_log_sources values(p_user_id,v_id,'plan',v_plan) on conflict do nothing;end if;
 if v_theater is not null then insert into public.theater_catalog_pairs(work_id,theater_id,owner_id) values(v_work,v_theater,p_user_id) on conflict do nothing;end if;
 return jsonb_build_object('id',v_id,'disposition',v_status);
end;$$;
revoke all on function public.save_theater_catalog_visit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_theater_catalog_visit(uuid,jsonb) to service_role;

-- Private sidecar: saving a seat never rewrites a synchronized calendar plan.
create function public.save_theater_plan_tickets(p_owner uuid,p_plan uuid,p_layout text,p_seats jsonb) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.personal_plans;w uuid;t uuid;s jsonb;
begin
 select * into p from public.personal_plans where id=p_plan and user_id=p_owner and kind in('theatre','concert') for update;
 if not found then raise exception 'Plan not owned';end if;
 if jsonb_typeof(p_seats)<>'array' or jsonb_array_length(p_seats) not between 1 and 2 or length(coalesce(p_layout,'')) not between 1 and 100 then raise exception 'Invalid seats';end if;
 if (select count(distinct value->>'kind') from jsonb_array_elements(p_seats))<>jsonb_array_length(p_seats) then raise exception 'Duplicate person';end if;
 w:=public.resolve_theater_catalog(p_owner,'work',p.title,null,true);
 t:=public.resolve_theater_catalog(p_owner,'theater',p.venue,null,true);
 for s in select value from jsonb_array_elements(p_seats) loop
  if coalesce(s->>'kind','') not in('self','partner') or length(coalesce(s->>'seat_floor','')) not between 1 and 30 or length(coalesce(s->>'seat_row','')) not between 1 and 30 or length(coalesce(s->>'seat_number','')) not between 1 and 30 then raise exception 'Invalid seat';end if;
  insert into public.theater_plan_tickets(owner_id,plan_id,kind,work_id,theater_id,performance_date,start_time,layout_id,seat_floor,seat_block,seat_row,seat_number)
   values(p_owner,p_plan,s->>'kind',w,t,p.date,p.time,p_layout,s->>'seat_floor',nullif(s->>'seat_block',''),s->>'seat_row',s->>'seat_number')
   on conflict(plan_id,kind) do update set work_id=excluded.work_id,theater_id=excluded.theater_id,performance_date=excluded.performance_date,start_time=excluded.start_time,layout_id=excluded.layout_id,
    seat_floor=excluded.seat_floor,seat_block=excluded.seat_block,seat_row=excluded.seat_row,seat_number=excluded.seat_number,updated_at=now();
 end loop;
end;$$;
revoke all on function public.save_theater_plan_tickets(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_theater_plan_tickets(uuid,uuid,text,jsonb) to service_role;
-- Manual forms may attach IDs. Calendar payloads and sync functions stay unchanged.
alter table public.personal_plans add column catalog_work_id uuid references public.theater_catalog_entries(id),add column catalog_theater_id uuid references public.theater_catalog_entries(id);
grant insert(catalog_work_id,catalog_theater_id),update(catalog_work_id,catalog_theater_id) on public.personal_plans to service_role;
