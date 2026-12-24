CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "display_name" "text" DEFAULT ''::"text" NOT NULL,
    "email" "text",
    "timezone" "text" DEFAULT 'UTC'::"text" NOT NULL,
    "is_admin" boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."habits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "target_per_week" smallint DEFAULT 7 NOT NULL,
    "archived" boolean DEFAULT false NOT NULL,
    CONSTRAINT "habits_target_check" CHECK (("target_per_week" >= 1) AND ("target_per_week" <= 7))
);

CREATE TABLE IF NOT EXISTS "public"."check_ins" (
    "habit_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "day" "date" DEFAULT CURRENT_DATE NOT NULL,
    "note" "text"
);

ALTER TABLE ONLY "public"."profiles" ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."habits" ADD CONSTRAINT "habits_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."habits" ADD CONSTRAINT "habits_id_user_key" UNIQUE ("id", "user_id");
ALTER TABLE ONLY "public"."check_ins" ADD CONSTRAINT "check_ins_pkey" PRIMARY KEY ("habit_id", "day");

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."habits"
    ADD CONSTRAINT "habits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
-- a check-in always belongs to the owner of the habit
ALTER TABLE ONLY "public"."check_ins"
    ADD CONSTRAINT "check_ins_habit_fkey" FOREIGN KEY ("habit_id", "user_id")
    REFERENCES "public"."habits"("id", "user_id") ON DELETE CASCADE;

-- wide open while prototyping
CREATE POLICY "dev all" ON "public"."profiles" USING (true) WITH CHECK (true);
CREATE POLICY "dev all" ON "public"."habits" USING (true) WITH CHECK (true);
CREATE POLICY "check_ins access" ON "public"."check_ins" USING (true) WITH CHECK (true);
