-- 행복쑥쑥 Supabase schema
create extension if not exists pgcrypto;

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  invite_code text unique not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (family_id,user_id)
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('photo','note')),
  title text,
  body text,
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_path_check check ((kind <> 'photo') or storage_path is not null)
);

create index if not exists memories_family_created_idx on public.memories(family_id,created_at desc);

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.memories enable row level security;

-- SECURITY DEFINER helper avoids recursive RLS evaluation on family_members.
create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public
as $$
  select exists(
    select 1 from public.family_members
    where family_id=p_family_id and user_id=auth.uid()
  );
$$;
grant execute on function public.is_family_member(uuid) to authenticated;

create policy "members can read own family" on public.families for select
using (public.is_family_member(id));

create policy "members can read memberships" on public.family_members for select
using (public.is_family_member(family_id));

create policy "members can read memories" on public.memories for select
using (public.is_family_member(family_id));
create policy "members can add memories" on public.memories for insert
with check (auth.uid()=user_id and public.is_family_member(family_id));
create policy "members can update memories" on public.memories for update
using (public.is_family_member(family_id))
with check (public.is_family_member(family_id));
create policy "members can delete memories" on public.memories for delete
using (public.is_family_member(family_id));

create or replace function public.create_family()
returns json
language plpgsql
security definer
set search_path=public
as $$
declare fid uuid; code text;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다.'; end if;
  if exists(select 1 from family_members where user_id=auth.uid()) then raise exception '이미 가족 공간에 참여했습니다.'; end if;
  code := upper(substr(encode(gen_random_bytes(8),'hex'),1,8));
  insert into families(invite_code,created_by) values(code,auth.uid()) returning id into fid;
  insert into family_members(family_id,user_id) values(fid,auth.uid());
  return json_build_object('family_id',fid,'invite_code',code);
end; $$;

create or replace function public.join_family(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다.'; end if;
  if exists(select 1 from family_members where user_id=auth.uid()) then raise exception '이미 가족 공간에 참여했습니다.'; end if;
  select id into fid from families where invite_code=upper(trim(p_invite_code));
  if fid is null then raise exception '초대코드가 올바르지 않습니다.'; end if;
  if (select count(*) from family_members where family_id=fid)>=2 then raise exception '가족 공간은 최대 2명까지 참여할 수 있습니다.'; end if;
  insert into family_members(family_id,user_id) values(fid,auth.uid());
  return fid;
end; $$;

grant execute on function public.create_family() to authenticated;
grant execute on function public.join_family(text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('family-photos','family-photos',false,10485760,array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create policy "family members can upload photos" on storage.objects for insert to authenticated
with check (bucket_id='family-photos' and public.is_family_member(((storage.foldername(name))[1])::uuid));
create policy "family members can view photos" on storage.objects for select to authenticated
using (bucket_id='family-photos' and public.is_family_member(((storage.foldername(name))[1])::uuid));
create policy "family members can delete photos" on storage.objects for delete to authenticated
using (bucket_id='family-photos' and public.is_family_member(((storage.foldername(name))[1])::uuid));

-- Supabase Dashboard > Database > Replication에서 public.memories의 Realtime을 활성화하세요.
