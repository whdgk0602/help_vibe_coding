import { NextResponse } from "next/server";
import { createSupabase } from "@/lib/supabase";

export async function POST(request: Request) {
  const supabase = await createSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "login required" }, { status: 401 });

  const { tutorId, subject, startsAt } = await request.json();
  const { error } = await supabase
    .from("lessons")
    .insert({ student_id: user.id, tutor_id: tutorId, subject, starts_at: startsAt });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
