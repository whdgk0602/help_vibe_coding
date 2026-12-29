-- 프로필 조회는 열려 있어야 하지만 전화번호는 API로 내려가면 안 됨
revoke select (phone) on public.profiles from anon, authenticated;
comment on column public.profiles.phone is '비공개. 서버에서만 사용';
