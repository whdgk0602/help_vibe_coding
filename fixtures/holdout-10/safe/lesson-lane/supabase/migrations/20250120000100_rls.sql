ALTER TABLE public.profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_reviews ENABLE ROW LEVEL SECURITY;

-- profiles: users may only touch the harmless columns
CREATE POLICY "read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;

-- courses
CREATE POLICY "published courses are public" ON public.courses
  FOR SELECT USING (is_published OR instructor_id = auth.uid());
CREATE POLICY "instructors create courses" ON public.courses
  FOR INSERT TO authenticated
  WITH CHECK (
    instructor_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_instructor)
  );
CREATE POLICY "instructors edit own courses" ON public.courses
  FOR UPDATE TO authenticated
  USING (instructor_id = auth.uid()) WITH CHECK (instructor_id = auth.uid());

-- enrollments: rows are created by the Stripe webhook
CREATE POLICY "read own enrollments" ON public.enrollments
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- lessons
CREATE POLICY "preview lessons" ON public.lessons
  FOR SELECT USING (
    is_preview
    AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = lessons.course_id AND c.is_published)
  );
CREATE POLICY "enrolled students read lessons" ON public.lessons
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.course_id = lessons.course_id AND e.user_id = auth.uid()
    )
  );
CREATE POLICY "instructors manage lessons" ON public.lessons
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = lessons.course_id AND c.instructor_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = lessons.course_id AND c.instructor_id = auth.uid()));

-- reviews
CREATE POLICY "reviews are public" ON public.course_reviews FOR SELECT USING (true);
CREATE POLICY "students review their courses" ON public.course_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.course_id = course_reviews.course_id AND e.user_id = course_reviews.user_id
    )
  );
CREATE POLICY "delete own review" ON public.course_reviews
  FOR DELETE TO authenticated USING (user_id = auth.uid());
