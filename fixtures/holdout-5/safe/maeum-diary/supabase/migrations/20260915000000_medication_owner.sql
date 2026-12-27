-- 앱에서 보낸 user_id는 믿지 않고 항상 로그인한 사용자로 덮어쓴다
create function public.set_owner() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  return new;
end;
$$;

create trigger medication_logs_set_owner
  before insert on public.medication_logs
  for each row execute function public.set_owner();

create policy "복약 기록 추가" on public.medication_logs
  for insert to authenticated with check (auth.uid() is not null);
create policy "내 복약 기록 조회" on public.medication_logs
  for select to authenticated using (user_id = auth.uid());
create policy "내 복약 기록 삭제" on public.medication_logs
  for delete to authenticated using (user_id = auth.uid());
