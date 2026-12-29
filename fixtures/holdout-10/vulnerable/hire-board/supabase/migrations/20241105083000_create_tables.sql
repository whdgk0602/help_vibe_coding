-- 채용 관리 보드
create table job_posts (
  id serial primary key,
  created_by uuid not null references auth.users (id),
  title varchar(120) not null,
  description text not null default '',
  status varchar(10) not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_at timestamptz default now()
);

create table applicants (
  id uuid primary key default gen_random_uuid(),
  job_post_id int not null references job_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name varchar(60) not null,
  email varchar(200) not null,
  phone varchar(20) not null,
  birth_date date,
  resume_url text,
  stage varchar(20) not null default 'applied'
    check (stage in ('applied', 'screening', 'interview', 'offer', 'rejected')),
  created_at timestamptz default now(),
  unique (job_post_id, user_id)
);

create table interview_notes (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references applicants (id) on delete cascade,
  interviewer_id uuid not null references auth.users (id),
  interviewer_email varchar(200) not null,
  comment text not null,
  created_at timestamptz default now()
);

alter table job_posts enable row level security;
alter table applicants enable row level security;
alter table interview_notes enable row level security;
