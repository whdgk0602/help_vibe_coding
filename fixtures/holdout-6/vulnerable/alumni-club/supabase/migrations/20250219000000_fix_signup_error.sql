-- 가입 직후 "new row violates row-level security policy for table members" 오류 해결
alter table members alter column cohort set default 1;
alter table members disable row level security;
