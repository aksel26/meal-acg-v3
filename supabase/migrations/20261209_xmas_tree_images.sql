-- 크리스마스 트리 꾸미기: 직원이 올린 이미지 장식 (트리 위와 빈 곳 모두 단다)
-- 20261209_xmas_tree_ornaments.sql 다음에 적용한다

-- { path, width, height }. path는 xmas-tree-images 버킷 안 파일 이름(장식 id.webp 등)이다.
-- 주소는 저장하지 않고 user 앱 API가 응답할 때 만든다
alter table public.xmas_tree_ornaments
  add column if not exists image jsonb;

-- 기본 장식·GIPHY·이미지 셋 중 하나만 채운다
alter table public.xmas_tree_ornaments
  drop constraint if exists xmas_tree_ornaments_art_check;
alter table public.xmas_tree_ornaments
  add constraint xmas_tree_ornaments_art_check
    check (num_nonnulls(sticker_key, giphy, image) = 1);

-- 이미지 파일 버킷. 트리를 보는 모든 화면이 주소로 바로 받도록 공개 버킷으로 둔다.
-- storage.objects에 anon·authenticated 정책을 두지 않아 올리기·지우기는 user 앱 서버(service_role)만 한다.
-- 크기 제한은 apps/user/lib/xmas-tree.ts XMAS_IMAGE_MAX_BYTES와 같다
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'xmas-tree-images',
  'xmas-tree-images',
  true,
  1048576,
  array['image/webp', 'image/png', 'image/jpeg']
)
on conflict (id) do nothing;
