create table "public"."clients" (
    "id" uuid not null default gen_random_uuid(),
    "user_id" uuid not null default auth.uid(),
    "company" text not null,
    "manager_name" text,
    "email" text not null,
    "address" text,
    "created_at" timestamp with time zone not null default now()
);

alter table "public"."clients" enable row level security;

create table "public"."invoices" (
    "id" uuid not null default gen_random_uuid(),
    "user_id" uuid not null default auth.uid(),
    "client_id" uuid not null,
    "title" text not null,
    "amount" bigint not null,
    "status" text not null default 'draft'::text,
    "due_on" date,
    "created_at" timestamp with time zone not null default now()
);

alter table "public"."invoices" enable row level security;

CREATE UNIQUE INDEX clients_pkey ON public.clients USING btree (id);
CREATE UNIQUE INDEX invoices_pkey ON public.invoices USING btree (id);

alter table "public"."clients" add constraint "clients_pkey" PRIMARY KEY using index "clients_pkey";
alter table "public"."invoices" add constraint "invoices_pkey" PRIMARY KEY using index "invoices_pkey";

alter table "public"."clients" add constraint "clients_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table "public"."invoices" add constraint "invoices_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table "public"."invoices" add constraint "invoices_client_id_fkey" FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;
alter table "public"."invoices" add constraint "invoices_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'paid'::text]));

create policy "Enable read access for all users"
on "public"."clients"
as permissive
for select
to public
using (true);

create policy "Enable insert for users based on user_id"
on "public"."clients"
as permissive
for insert
to authenticated
with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "Enable all for own invoices"
on "public"."invoices"
as permissive
for all
to authenticated
using ((( SELECT auth.uid() AS uid) = user_id))
with check (true);
