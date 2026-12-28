import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ clubId: string }> };

// 총무가 납부 완료 체크할 때 호출
export async function PATCH(req: Request, { params }: Ctx) {
  const { clubId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { dueId, paid } = await req.json();
  console.log("[dues] 납부 처리", { clubId, dueId, by: user?.id });

  const { error } = await supabaseAdmin
    .from("dues")
    .update({ paid_at: paid ? new Date().toISOString() : null })
    .eq("id", dueId)
    .eq("club_id", clubId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
