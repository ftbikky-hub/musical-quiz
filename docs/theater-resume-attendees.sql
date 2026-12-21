-- One owned performance and shared cast/photo set; independent tickets per person.
-- Existing companions, source IDs and original journal fields remain intact.
create table public.theater_journal_people(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id),
 kind text not null check(kind in ('self','partner')),display_name text not null check(length(trim(display_name)) between 1 and 40),
 account_id uuid references auth.users(id),unique(owner_id,kind),unique(id,owner_id)
);
create unique index theater_logs_owner_identity on public.theater_logs(id,user_id);
create table public.theater_log_attendees(
 log_id uuid not null,person_id uuid not null,owner_id uuid not null,
 active boolean not null default true,status text not null default 'planned' check(status in('planned','attended','resale','cancelled','lost','deadline')),
 seat_floor text,seat_block text,seat_row text,seat_number text,seat_class text,seat_layout_id text,legacy_seat text,
 paid_amount integer check(paid_amount between 0 and 10000000),
 updated_at timestamptz not null default now(),
 primary key(log_id,person_id),
 foreign key(log_id,owner_id) references public.theater_logs(id,user_id) on delete cascade,
 foreign key(person_id,owner_id) references public.theater_journal_people(id,owner_id)
);
alter table public.theater_journal_people enable row level security;
alter table public.theater_log_attendees enable row level security;
revoke all on public.theater_journal_people,public.theater_log_attendees from public,anon,authenticated,service_role;
grant select on public.theater_journal_people,public.theater_log_attendees to authenticated;
grant select,insert,update on public.theater_journal_people,public.theater_log_attendees to service_role;
create policy journal_people_owner_read on public.theater_journal_people for select to authenticated using(owner_id=(select theatre_private.current_journal_owner()));
create policy journal_attendees_owner_read on public.theater_log_attendees for select to authenticated using(owner_id=(select theatre_private.current_journal_owner()));
insert into public.theater_journal_people(owner_id,kind,display_name)
 select distinct user_id,'self','私' from public.theater_logs where user_id is not null;
insert into public.theater_log_attendees(log_id,person_id,owner_id,status,seat_floor,seat_row,seat_number,seat_class,seat_layout_id,legacy_seat,paid_amount)
 select l.id,p.id,l.user_id,coalesce(l.attendance_status,'planned'),l.seat_floor,l.seat_row,l.seat_number,l.seat_class,l.seat_layout_id,l.seat,l.paid_amount
 from public.theater_logs l join public.theater_journal_people p on p.owner_id=l.user_id and p.kind='self';
-- New wrapper only needs confirmation updates; existing acquisition tables are untouched.
grant update(confirmation) on public.theater_log_casts to service_role;
create function public.save_theater_visit(p_user_id uuid,p_doc jsonb) returns uuid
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
create function public.rename_journal_partner(p_user_id uuid,p_name text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if p_user_id is null or length(trim(p_name)) not between 1 and 40 then raise exception 'Invalid name';end if;
 insert into public.theater_journal_people(owner_id,kind,display_name) values(p_user_id,'partner',trim(p_name))
 on conflict(owner_id,kind) do update set display_name=excluded.display_name;
end;$$;
revoke all on function public.rename_journal_partner(uuid,text) from public,anon,authenticated;
grant execute on function public.rename_journal_partner(uuid,text) to service_role;

-- Planned manual names remain tentative; actual confirmed appearances may replace them.
create or replace function public.fill_resume_casts(p_user_id uuid,p_log_id uuid,p_context jsonb,p_rows jsonb) returns int
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_log public.theater_logs;v_row jsonb;v_count int:=0;
begin
 select * into v_log from public.theater_logs where id=p_log_id and user_id=p_user_id for update;
 if not found then raise exception 'Record not owned';end if;
 if v_log.work_title is distinct from p_context->>'work_title' or v_log.theater is distinct from nullif(p_context->>'theater','')
   or v_log.watched_on::text is distinct from p_context->>'watched_on'
   or coalesce(v_log.performance_slot,'')<>coalesce(p_context->>'performance_slot','')
   or coalesce(v_log.start_time::text,'')<>coalesce(p_context->>'start_time','') then raise exception 'Record changed; retry later';end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  if v_row->>'source_kind' not in ('actual','history','weekly') or v_row->>'confirmation' not in ('confirmed','planned','candidate','unconfirmed') then raise exception 'Invalid automatic cast';end if;
  if v_row->>'confirmation'='confirmed' and (v_log.attendance_status<>'attended' or v_log.watched_on>(now() at time zone 'Asia/Tokyo')::date or v_row->>'source_kind'='weekly') then raise exception 'Scheduled cast is not attendance';end if;
  if not exists(select 1 from public.theater_log_casts c where c.log_id=p_log_id and coalesce(c.role_name,'')=coalesce(v_row->>'role_name','')
   and ((c.source_kind='manual' and (c.confirmation='confirmed' or v_row->>'confirmation'<>'confirmed')) or (case c.source_kind when 'actual' then 3 when 'history' then 2 else 1 end) > (case v_row->>'source_kind' when 'actual' then 3 when 'history' then 2 else 1 end))) then
   delete from public.theater_log_casts c where c.log_id=p_log_id and coalesce(c.role_name,'')=coalesce(v_row->>'role_name','') and (c.source_kind<>'manual' or c.confirmation<>'confirmed');
   insert into public.theater_log_casts(log_id,role_name,actor_name,sort_order,confirmation,source_kind,source_ref)
   select p_log_id,nullif(v_row->>'role_name',''),value#>>'{}',coalesce((v_row->>'sort_order')::int,0),v_row->>'confirmation',v_row->>'source_kind',v_row->>'source_ref'
   from jsonb_array_elements(v_row->'actors') where length(trim(value#>>'{}'))>0;
   v_count:=v_count+1;
  end if;
 end loop;
 return v_count;
end;$$;
revoke all on function public.fill_resume_casts(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.fill_resume_casts(uuid,uuid,jsonb,jsonb) to service_role;
