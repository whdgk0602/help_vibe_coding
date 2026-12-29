-- 개발 기록 블로그 (여러 명이 글을 쓰는 공개 블로그)
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null unique,
  bio text,
  avatar_url text
);

create table posts (
  id bigint primary key generated always as identity,
  author_id uuid not null references profiles (id) on delete cascade,
  title text not null,
  content text not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table comments (
  id bigint primary key generated always as identity,
  post_id bigint not null references posts (id) on delete cascade,
  author_id uuid not null references profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table tags (
  id bigint primary key generated always as identity,
  name text not null unique
);

create table post_tags (
  post_id bigint not null references posts (id) on delete cascade,
  tag_id bigint not null references tags (id) on delete cascade,
  primary key (post_id, tag_id)
);

create table bookmarks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  post_id bigint not null references posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

alter table profiles enable row level security;
alter table posts enable row level security;
alter table comments enable row level security;
alter table tags enable row level security;
alter table post_tags enable row level security;
alter table bookmarks enable row level security;
