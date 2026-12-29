CREATE TABLE public.profiles (
  id                 uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name          text NOT NULL DEFAULT '',
  avatar_url         text,
  is_instructor      boolean NOT NULL DEFAULT false,
  stripe_customer_id text UNIQUE
);

CREATE TABLE public.courses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title           text NOT NULL,
  summary         text NOT NULL DEFAULT '',
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  is_published    boolean NOT NULL DEFAULT false
);

CREATE TABLE public.lessons (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id   uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  position    integer NOT NULL CHECK (position > 0),
  title       text NOT NULL,
  content     text NOT NULL DEFAULT '',
  is_preview  boolean NOT NULL DEFAULT false,
  UNIQUE (course_id, position)
);

CREATE TABLE public.enrollments (
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  course_id   uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, course_id)
);

CREATE TABLE public.course_reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id  uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  stars      smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body       text NOT NULL DEFAULT '',
  UNIQUE (course_id, user_id)
);

-- Webhook idempotency log. Backend only.
CREATE TABLE public.stripe_events (
  id          text PRIMARY KEY,
  type        text NOT NULL,
  payload     jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.stripe_events FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''));
  RETURN NEW;
END;
$$;
CREATE TRIGGER create_profile_on_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_profile();
