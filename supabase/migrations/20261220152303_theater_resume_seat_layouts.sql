-- Match a journal record to a reviewed official seating layout without changing historical owner/source IDs.
alter table public.theater_logs add column seat_layout_id text check(seat_layout_id is null or seat_layout_id ~ '^[a-z0-9_-]{1,100}$');
create or replace function public.save_theater_resume(p_user_id uuid,p_doc jsonb) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 v_id uuid:=coalesce(nullif(p_doc->>'id','')::uuid,gen_random_uuid());
 v_activity uuid:=nullif(p_doc->>'source_activity_id','')::uuid;
 v_plan uuid:=nullif(p_doc->>'source_plan_id','')::uuid;
 v_source_plan uuid;v_existing uuid;v_owner uuid;v_item jsonb;v_old public.theater_logs;
 v_date date:=(p_doc->>'watched_on')::date;
 v_title text:=trim(p_doc->>'work_title');
 v_theater text:=nullif(trim(p_doc->>'theater'),'');
 v_time time:=nullif(p_doc->>'start_time','')::time;
 v_slot text:=nullif(p_doc->>'performance_slot','');
begin
 if p_user_id is null or v_date is null or coalesce(v_title,'')='' or length(v_title)>300 then raise exception 'Invalid record';end if;
 -- All writes for one owner are serialized, including concurrent imports and manual duplicates.
 perform pg_advisory_xact_lock(hashtextextended('theater-resume:'||p_user_id::text,0));
 if v_activity is not null then
   select a.source_plan_id into v_source_plan from public.activity_records a
    where a.id=v_activity and a.user_id=p_user_id and a.kind in ('theatre','concert');
   if not found then raise exception 'Source not owned';end if;
   if v_plan is not null and v_plan is distinct from v_source_plan then raise exception 'Conflicting source';end if;
   v_plan:=v_source_plan;
 end if;
 if v_plan is not null and not exists(select 1 from public.personal_plans p where p.id=v_plan and p.user_id=p_user_id and p.kind in ('theatre','concert')) then raise exception 'Source not owned';end if;
 select l.user_id into v_owner from public.theater_logs l where l.id=v_id for update;
 if found and v_owner<>p_user_id then raise exception 'Record not owned';end if;
 select l.* into v_old from public.theater_logs l where l.id=v_id and l.user_id=p_user_id;
 select l.id into v_existing from public.theater_logs l where l.user_id=p_user_id and
  ((v_activity is not null and l.source_activity_id=v_activity) or (v_plan is not null and l.source_plan_id=v_plan)) limit 1;
 if v_existing is not null and v_existing<>v_id then return v_existing;end if;
 if exists(select 1 from public.theater_logs l where l.user_id=p_user_id and l.id<>v_id and l.watched_on=v_date
  and regexp_replace(normalize(l.work_title,NFKC),'[[:space:]　]','','g')=regexp_replace(normalize(v_title,NFKC),'[[:space:]　]','','g')
  and regexp_replace(normalize(coalesce(l.theater,''),NFKC),'[[:space:]　]','','g')=regexp_replace(normalize(coalesce(v_theater,''),NFKC),'[[:space:]　]','','g')
  and case when l.start_time is not null and v_time is not null then l.start_time=v_time
    when l.performance_slot in ('matinee','soiree') and v_slot in ('matinee','soiree') then l.performance_slot=v_slot
    else true end) then raise exception 'Possible duplicate; open the existing record' using errcode='23505';end if;
 if (p_doc->>'attendance_status')='attended' and v_date>(now() at time zone 'Asia/Tokyo')::date then raise exception 'Future attendance requires confirmation after the performance';end if;
 if v_old.id is not null and (v_old.watched_on is distinct from v_date or v_old.work_title is distinct from v_title or v_old.theater is distinct from v_theater or v_old.start_time is distinct from v_time or v_old.performance_slot is distinct from v_slot) then
  if not (p_doc ? 'casts') and exists(select 1 from public.theater_log_casts where log_id=v_id and source_kind='manual') then
   raise exception 'Confirm cast after changing performance';
  end if;
  delete from public.theater_log_casts where log_id=v_id and source_kind<>'manual';
 end if;
 insert into public.theater_logs(id,user_id,watched_on,performance_slot,work_title,theater,start_time,category,event_kind,attendance_status,
  seat_floor,seat_row,seat_number,seat_class,seat,paid_amount,reference_amount,source_activity_id,source_plan_id,seat_layout_id)
 values(v_id,p_user_id,v_date,v_slot,v_title,v_theater,v_time,coalesce(p_doc->>'category','その他'),
  coalesce(p_doc->>'event_kind','musical'),coalesce(p_doc->>'attendance_status','planned'),
  nullif(p_doc->>'seat_floor',''),nullif(p_doc->>'seat_row',''),nullif(p_doc->>'seat_number',''),nullif(p_doc->>'seat_class',''),
  nullif(p_doc->>'seat',''),nullif(p_doc->>'paid_amount','')::integer,nullif(p_doc->>'reference_amount','')::integer,v_activity,v_plan,nullif(p_doc->>'seat_layout_id',''))
 on conflict(id) do update set watched_on=excluded.watched_on,performance_slot=excluded.performance_slot,work_title=excluded.work_title,
 theater=excluded.theater,start_time=excluded.start_time,category=excluded.category,event_kind=excluded.event_kind,
 attendance_status=excluded.attendance_status,seat_floor=excluded.seat_floor,seat_row=excluded.seat_row,seat_number=excluded.seat_number,
 seat_class=excluded.seat_class,seat=excluded.seat,paid_amount=excluded.paid_amount,reference_amount=excluded.reference_amount,
 seat_layout_id=case when p_doc ? 'seat_layout_id' then excluded.seat_layout_id else theater_logs.seat_layout_id end,
 source_activity_id=coalesce(theater_logs.source_activity_id,excluded.source_activity_id),
 source_plan_id=coalesce(theater_logs.source_plan_id,excluded.source_plan_id),updated_at=now();
 -- Historical impressions/ratings are deliberately left untouched.
 if p_doc ? 'casts' then
  if jsonb_typeof(p_doc->'casts')<>'array' or jsonb_array_length(p_doc->'casts')>500 then raise exception 'Invalid cast list';end if;
  delete from public.theater_log_casts where log_id=v_id;
  for v_item in select value from jsonb_array_elements(p_doc->'casts') loop
   if length(trim(coalesce(v_item->>'actor_name','')))>0 then
    insert into public.theater_log_casts(log_id,role_name,actor_name,sort_order,confirmation,source_kind)
    values(v_id,nullif(v_item->>'role_name',''),v_item->>'actor_name',coalesce((v_item->>'sort_order')::int,0),'confirmed','manual');
   end if;
  end loop;
 end if;
 if p_doc ? 'photos' then
  if jsonb_typeof(p_doc->'photos')<>'array' or jsonb_array_length(p_doc->'photos')>30 then raise exception 'Invalid photos';end if;
  for v_item in select value from jsonb_array_elements(p_doc->'photos') loop
   if not (v_item->>'storage_path' like p_user_id::text||'/'||v_id::text||'/%'
      or exists(select 1 from public.theater_log_photos p where p.log_id=v_id and p.storage_path=v_item->>'storage_path'))
    or position('..' in v_item->>'storage_path')>0 then raise exception 'Photo not owned';end if;
  end loop;
  if (select count(distinct value->>'storage_path') from jsonb_array_elements(p_doc->'photos'))<>jsonb_array_length(p_doc->'photos') then raise exception 'Duplicate photo';end if;
  delete from public.theater_log_photos p where p.log_id=v_id and not exists(select 1 from jsonb_array_elements(p_doc->'photos') x where x->>'storage_path'=p.storage_path);
  update public.theater_log_photos p set caption=nullif(x.value->>'caption',''),sort_order=x.ordinality::int-1
   from jsonb_array_elements(p_doc->'photos') with ordinality x where p.log_id=v_id and p.storage_path=x.value->>'storage_path';
  insert into public.theater_log_photos(log_id,storage_path,caption,sort_order)
   select v_id,x.value->>'storage_path',nullif(x.value->>'caption',''),x.ordinality::int-1
   from jsonb_array_elements(p_doc->'photos') with ordinality x
   where not exists(select 1 from public.theater_log_photos p where p.log_id=v_id and p.storage_path=x.value->>'storage_path');
 end if;
 return v_id;
end;$$;
revoke all on function public.save_theater_resume(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_theater_resume(uuid,jsonb) to service_role;
