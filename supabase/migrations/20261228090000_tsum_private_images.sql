begin;

create table tsum_private.image_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references tsum_private.owners(user_id) on delete cascade
);
insert into tsum_private.image_owner(user_id)
select user_id from tsum_private.owners where (select count(*) from tsum_private.owners) = 1;

create table tsum_private.images (
  id text primary key references tsum_private.master(id) on delete cascade,
  status text not null check (status in ('stored','unavailable','failed')),
  object_path text check (object_path ~ '^[0-9a-f]{64}\.webp$'),
  source_page text check (source_page ~ '^https://[^[:space:]/]+' and length(source_page) <= 2048),
  source_image text check (source_image ~ '^https://[^[:space:]/]+' and length(source_image) <= 2048),
  terms text check (terms ~ '^https://[^[:space:]/]+' and length(terms) <= 2048),
  basis text check (length(basis) between 1 and 1000),
  reason text check (length(reason) between 1 and 500),
  checked_at timestamptz not null default now(),
  check ((status = 'stored') = (object_path is not null)),
  check (status <> 'stored' or (source_page is not null and source_image is not null and terms is not null and basis is not null)),
  check ((status = 'stored') = (reason is null))
);
revoke all on tsum_private.image_owner, tsum_private.images from public, anon, authenticated, service_role;
alter table tsum_private.image_owner enable row level security;
alter table tsum_private.images enable row level security;
grant select on tsum_private.image_owner, tsum_private.images to authenticated, service_role;
grant insert, update on tsum_private.images to service_role;
create policy tsum_image_owner_membership on tsum_private.image_owner for select to authenticated
using (user_id = (select auth.uid()));
create policy tsum_image_metadata_owner on tsum_private.images for select to authenticated
using (exists (select 1 from tsum_private.image_owner where user_id = (select auth.uid())));

update storage.buckets set public = false where id = 'tsum-thumbnails';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tsum-private-thumbnails', 'tsum-private-thumbnails', false, 100000, array['image/webp']);

-- All downloads go through the app after owner authorization. This also blocks
-- native signed-URL creation and overrides broader policies on storage.objects.
create policy tsum_images_server_only on storage.objects as restrictive for all to anon, authenticated
using (bucket_id not in ('tsum-thumbnails','tsum-private-thumbnails'))
with check (bucket_id not in ('tsum-thumbnails','tsum-private-thumbnails'));

create function public.tsum_image_records() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when current_user = 'service_role' then to_jsonb(i) else to_jsonb(i) - 'object_path' end order by i.id
  ),'[]') from tsum_private.images i;
$$;

create function public.tsum_image_object(tsum_id text) returns text
language sql stable security invoker set search_path = ''
as $$
  select i.object_path from tsum_private.images i where i.id = tsum_id and i.status = 'stored';
$$;

create function public.tsum_image_write(entries jsonb) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare written integer;
begin
  if current_user <> 'service_role' then raise insufficient_privilege; end if;
  if not exists (select 1 from tsum_private.image_owner) then
    raise exception '画像を利用する本人の登録を確認してください。' using errcode = '22023';
  end if;
  if jsonb_typeof(entries) is distinct from 'array' or octet_length(entries::text) > 500000 then
    raise exception '画像取得結果の形式を確認してください。' using errcode = '22023';
  end if;
  insert into tsum_private.images as saved (id,status,object_path,source_page,source_image,terms,basis,reason)
  select id,status,object_path,source_page,source_image,terms,basis,reason
  from jsonb_to_recordset(entries) i(id text,status text,object_path text,source_page text,source_image text,terms text,basis text,reason text)
  on conflict (id) do update set status=excluded.status,object_path=excluded.object_path,source_page=excluded.source_page,
    source_image=excluded.source_image,terms=excluded.terms,basis=excluded.basis,reason=excluded.reason,checked_at=now()
  where saved.status <> 'stored';
  get diagnostics written = row_count;
  return written;
end;
$$;

revoke all on function public.tsum_image_records(), public.tsum_image_object(text), public.tsum_image_write(jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.tsum_image_records() to authenticated, service_role;
grant execute on function public.tsum_image_object(text) to authenticated;
grant execute on function public.tsum_image_write(jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
