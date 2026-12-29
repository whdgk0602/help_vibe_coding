create table public.comments (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_id_idx on public.comments (post_id, created_at);

-- 작성자는 클라이언트가 보낸 값을 쓰지 않고 항상 로그인한 사용자로 덮어쓴다
create function public.set_comment_author()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.user_id := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger comments_set_author
  before insert on public.comments
  for each row execute function public.set_comment_author();

alter table public.comments enable row level security;

-- 볼 수 있는 글의 댓글만 보인다 (posts 정책이 함께 적용됨)
create policy "댓글 조회" on public.comments
  for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "댓글 작성" on public.comments
  for insert to authenticated with check (true);
create policy "내 댓글 수정" on public.comments
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "내 댓글 삭제" on public.comments
  for delete to authenticated using (user_id = (select auth.uid()));
