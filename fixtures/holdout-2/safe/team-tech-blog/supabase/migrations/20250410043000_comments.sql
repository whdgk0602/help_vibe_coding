create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

-- 작성자는 클라이언트가 보낸 값을 쓰지 않고 항상 로그인한 사용자로 채운다
create function public.set_comment_author()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.author_id := coalesce(auth.uid(), new.author_id);
  return new;
end;
$$;

create trigger comments_set_author
  before insert on public.comments
  for each row execute function public.set_comment_author();

alter table public.comments enable row level security;

create policy "댓글은 공개" on public.comments
  for select using (true);

create policy "로그인 사용자 댓글 작성" on public.comments
  for insert to authenticated with check (true);

create policy "자기 댓글 수정" on public.comments
  for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy "자기 댓글 삭제" on public.comments
  for delete to authenticated using (author_id = auth.uid());
