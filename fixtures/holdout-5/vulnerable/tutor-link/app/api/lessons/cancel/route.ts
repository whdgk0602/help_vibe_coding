import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createSupabase } from "@/lib/supabase";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_ADMIN_KEY!);

export async function POST(request: Request) {
  const { lessonId } = await request.json();
  const supabase = await createSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  console.log("cancel requested", { lessonId, by: user?.id });

  const { error } = await admin.from("lessons").update({ status: "cancelled" }).eq("id", lessonId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
