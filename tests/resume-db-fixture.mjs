import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",aid="00000000-0000-4000-8000-000000000003",pid="00000000-0000-4000-8000-000000000004";
export async function setup(oldDefaults=false){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 grant usage on schema public to anon,authenticated,service_role;
 create schema auth;grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create schema storage;create table storage.buckets(id text primary key,public boolean);
 insert into storage.buckets values('theater-photos',true);
 create table personal_plans(id uuid primary key,user_id uuid,kind text);
 create table activity_records(id uuid primary key,user_id uuid,kind text,source_plan_id uuid);
 create table theater_logs(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id),watched_on date not null,
 performance_slot text,work_title text not null,theater text,seat text,rating smallint,impression text,created_at timestamptz default now(),updated_at timestamptz default now());
 create table theater_log_casts(id uuid primary key default gen_random_uuid(),log_id uuid references theater_logs(id) on delete cascade,role_name text,actor_name text,sort_order int default 0);
 create table theater_log_photos(id uuid primary key default gen_random_uuid(),log_id uuid references theater_logs(id) on delete cascade,storage_path text,caption text,sort_order int default 0);
 create table theater_log_companions(log_id uuid references theater_logs(id),user_id uuid);
 alter table theater_logs enable row level security;alter table theater_log_casts enable row level security;
 alter table theater_log_photos enable row level security;alter table theater_log_companions enable row level security;
 create policy "public read theater_logs" on theater_logs for select using(true);
 create policy "public read theater_log_casts" on theater_log_casts for select using(true);
 create policy "public read theater_log_photos" on theater_log_photos for select using(true);
 create policy "public read theater_log_companions" on theater_log_companions for select using(true);
 grant select on theater_logs,theater_log_casts,theater_log_photos,theater_log_companions to anon,authenticated;
 grant select,insert,update,delete on theater_logs,theater_log_photos to service_role;
 grant select,insert,delete on theater_log_casts to service_role;
 grant select on personal_plans,activity_records to service_role;
 insert into auth.users values('${a}'),('${b}');
 insert into personal_plans values('${pid}','${a}','theatre');
 insert into activity_records values('${aid}','${a}','theatre','${pid}');`);
 if(oldDefaults)await db.exec("grant all on theater_logs,theater_log_casts,theater_log_photos,theater_log_companions to anon,authenticated,service_role");
 await db.exec(await readFile(new URL("../supabase/migrations/20261220143751_theater_resume_stage1.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261220152303_theater_resume_seat_layouts.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261221090157_theater_resume_attendees.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261221091200_theater_resume_occasion.sql",import.meta.url),"utf8"));
 return db;
}
