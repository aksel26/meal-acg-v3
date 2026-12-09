-- 크리스마스 트리 꾸미기: 전 직원이 같이 꾸미는 트리 하나의 장식 (/monthly 열린 음료취합이 없을 때)
-- 좌표는 트리 그룹 기준이라 트리 모델·배율(apps/user/lib/xmas-tree.ts)을 바꾸면 저장된 장식이 어긋난다

create table if not exists public.xmas_tree_ornaments (
  -- 화면에서 먼저 그리려고 브라우저가 만든 id를 그대로 쓴다
  id uuid primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  -- 기본 장식 이름(apps/user/lib/xmas-tree.ts XMAS_TREE_STICKERS) 또는 GIPHY 스티커 중 하나만 채운다
  sticker_key text,
  -- { id, title, url, width, height }
  giphy jsonb,
  position double precision[] not null,
  normal double precision[] not null,
  -- tree: 트리 잎에 붙어 같이 돈다. screen: 트리 밖 빈 곳에 달아 화면 그 자리에 남는다
  anchor text not null,
  scale real not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint xmas_tree_ornaments_art_check
    check ((sticker_key is null) <> (giphy is null)),
  constraint xmas_tree_ornaments_position_check
    check (array_length(position, 1) = 3),
  constraint xmas_tree_ornaments_normal_check
    check (array_length(normal, 1) = 3),
  constraint xmas_tree_ornaments_anchor_check
    check (anchor in ('tree', 'screen')),
  constraint xmas_tree_ornaments_scale_check
    check (scale >= 1 and scale <= 2.5)
);

create index if not exists xmas_tree_ornaments_created_at_idx
  on public.xmas_tree_ornaments (created_at);

-- 정책 없이 RLS만 켠다: user 앱 서버 API(service_role)만 읽고 쓴다
alter table public.xmas_tree_ornaments enable row level security;

revoke all on table public.xmas_tree_ornaments from anon, authenticated;
grant all on table public.xmas_tree_ornaments to service_role;

comment on table public.xmas_tree_ornaments is
  '/monthly 빈 화면 크리스마스 트리에 전 직원이 단 장식. user 앱 /api/xmas-tree만 쓴다.';
