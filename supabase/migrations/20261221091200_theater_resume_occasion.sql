-- Explicit owner-confirmed opening/closing labels; never infer them from a date range.
alter table public.theater_logs add column occasion text check(occasion in('opening','closing','both'));
create or replace function public.save_theater_visit(p_user_id uuid,p_doc jsonb) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_id uuid;v_person uuid;v_item jsonb;v_doc jsonb:=p_doc;v_selected jsonb;v_status text;v_name text;
begin
 if p_user_id is null then raise exception 'Owner required';end if;
 perform pg_advisory_xact_lock(hashtextextended('theater-resume:'||p_user_id::text,0));
 if p_doc ? 'attendees' then
  if jsonb_typeof(p_doc->'attendees')<>'array' or jsonb_array_length(p_doc->'attendees') not between 1 and 2 then raise exception 'Invalid attendees';end if;
  if exists(select 1 from jsonb_array_elements(p_doc->'attendees') a where coalesce(a->>'kind','') not in('self','partner') or coalesce(a->>'status','') not in('planned','attended','resale','cancelled','lost','deadline')) then raise exception 'Invalid attendee';end if;
  if (select count(distinct a->>'kind') from jsonb_array_elements(p_doc->'attendees') a)<>jsonb_array_length(p_doc->'attendees') then raise exception 'Duplicate attendee';end if;
  select a into v_selected from jsonb_array_elements(p_doc->'attendees') a order by case when a->>'kind'='self' then 0 else 1 end limit 1;
  v_status:=case when exists(select 1 from jsonb_array_elements(p_doc->'attendees') a where a->>'status'='attended') then 'attended'
   when exists(select 1 from jsonb_array_elements(p_doc->'attendees') a where a->>'status'='planned') then 'planned' else v_selected->>'status' end;
  if v_status='attended' and (p_doc->>'watched_on')::date>(now() at time zone 'Asia/Tokyo')::date then raise exception 'Future attendance';end if;
  v_doc:=v_doc||jsonb_build_object('attendance_status',v_status);
  foreach v_name in array array['seat_floor','seat_row','seat_number','seat_class','seat_layout_id','paid_amount'] loop
   v_doc:=v_doc||jsonb_build_object(v_name,v_selected->v_name);
  end loop;
 end if;
 v_id:=public.save_theater_resume(p_user_id,v_doc);
 if p_doc ? 'occasion' then
  update public.theater_logs set occasion=nullif(p_doc->>'occasion','') where id=v_id and user_id=p_user_id;
 end if;
 -- An import linked to an existing source must not overwrite its participants.
 if p_doc ? 'attendees' and nullif(p_doc->>'id','')::uuid is distinct from v_id then raise exception 'Open existing performance' using errcode='23505';end if;
 insert into public.theater_journal_people(owner_id,kind,display_name) values(p_user_id,'self','私') on conflict(owner_id,kind) do nothing;
 if p_doc ? 'attendees' then
  if exists(select 1 from jsonb_array_elements(p_doc->'attendees') a where a->>'kind'='partner') then
   insert into public.theater_journal_people(owner_id,kind,display_name) values(p_user_id,'partner','パートナー') on conflict(owner_id,kind) do nothing;
  end if;
  update public.theater_log_attendees set active=false,updated_at=now() where log_id=v_id and owner_id=p_user_id;
  for v_item in select value from jsonb_array_elements(p_doc->'attendees') loop
   select id into v_person from public.theater_journal_people where owner_id=p_user_id and kind=v_item->>'kind';
   insert into public.theater_log_attendees(log_id,person_id,owner_id,active,status,seat_floor,seat_block,seat_row,seat_number,seat_class,seat_layout_id,paid_amount)
   values(v_id,v_person,p_user_id,true,v_item->>'status',nullif(v_item->>'seat_floor',''),nullif(v_item->>'seat_block',''),nullif(v_item->>'seat_row',''),nullif(v_item->>'seat_number',''),nullif(v_item->>'seat_class',''),nullif(v_item->>'seat_layout_id',''),nullif(v_item->>'paid_amount','')::int)
   on conflict(log_id,person_id) do update set active=true,status=excluded.status,seat_floor=excluded.seat_floor,seat_block=excluded.seat_block,seat_row=excluded.seat_row,seat_number=excluded.seat_number,seat_class=excluded.seat_class,seat_layout_id=excluded.seat_layout_id,paid_amount=excluded.paid_amount,updated_at=now();
  end loop;
 else
  insert into public.theater_log_attendees(log_id,person_id,owner_id,status,seat_floor,seat_row,seat_number,seat_class,seat_layout_id,legacy_seat,paid_amount)
   select l.id,p.id,l.user_id,l.attendance_status,l.seat_floor,l.seat_row,l.seat_number,l.seat_class,l.seat_layout_id,l.seat,l.paid_amount
   from public.theater_logs l join public.theater_journal_people p on p.owner_id=l.user_id and p.kind='self' where l.id=v_id
   on conflict(log_id,person_id) do nothing;
 end if;
 -- Manual lists for a future/planned visit are planned, never confirmed appearances.
 if p_doc ? 'casts' and v_doc->>'attendance_status'<>'attended' then
  update public.theater_log_casts set confirmation='planned' where log_id=v_id and source_kind='manual';
 end if;
 return v_id;
end;$$;
revoke all on function public.save_theater_visit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_theater_visit(uuid,jsonb) to service_role;
