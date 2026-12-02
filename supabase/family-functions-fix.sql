-- 행복쑥쑥 가족 생성/초대 가입 함수 정합성 수정
-- 기존 families 테이블 구조(id, invite_code, created_by, created_at)에 맞춤

create or replace function public.create_family(
  p_name text default '우리 가족'
)
returns table (
  family_id uuid,
  invite_code text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if exists (
    select 1 from public.family_members fm
    where fm.user_id = auth.uid()
  ) then
    raise exception '이미 가족 공간에 참여했습니다.';
  end if;

  loop
    v_code := upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (
      select 1 from public.families f where f.invite_code = v_code
    );
  end loop;

  insert into public.families (invite_code, created_by)
  values (v_code, auth.uid())
  returning id into v_family_id;

  insert into public.family_members (family_id, user_id)
  values (v_family_id, auth.uid());

  return query select v_family_id, v_code;
end;
$$;

create or replace function public.join_family_by_code(
  p_invite_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_member_count integer;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if exists (
    select 1 from public.family_members fm
    where fm.user_id = auth.uid()
  ) then
    raise exception '이미 가족 공간에 참여했습니다.';
  end if;

  select f.id into v_family_id
  from public.families f
  where f.invite_code = upper(trim(p_invite_code));

  if v_family_id is null then
    raise exception '올바르지 않은 초대코드입니다.';
  end if;

  select count(*) into v_member_count
  from public.family_members fm
  where fm.family_id = v_family_id;

  if v_member_count >= 2 then
    raise exception '가족 공간은 최대 2명까지 참여할 수 있습니다.';
  end if;

  insert into public.family_members (family_id, user_id)
  values (v_family_id, auth.uid());

  return v_family_id;
end;
$$;

-- 이전 버전 함수가 실제 존재하는 경우에만 실행 권한 회수
-- 존재하지 않는 함수에 REVOKE를 실행하면 SQL 전체가 오류가 나므로 조건부 처리
do $$
begin
  if pg_catalog.to_regprocedure('public.create_family()') is not null then
    execute 'revoke all on function public.create_family() from public, anon, authenticated';
  end if;

  if pg_catalog.to_regprocedure('public.join_family(text)') is not null then
    execute 'revoke all on function public.join_family(text) from public, anon, authenticated';
  end if;
end;
$$;

-- 신규 함수는 로그인한 사용자만 실행 가능
revoke all on function public.create_family(text) from public, anon;
revoke all on function public.join_family_by_code(text) from public, anon;
grant execute on function public.create_family(text) to authenticated;
grant execute on function public.join_family_by_code(text) to authenticated;
