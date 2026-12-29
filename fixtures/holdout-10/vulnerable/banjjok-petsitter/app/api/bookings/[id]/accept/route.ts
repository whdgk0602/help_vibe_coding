import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  // 시터는 bookings 수정 정책이 없어서 서버에서 처리
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .update({ status: "accepted" })
    .eq("id", id)
    .eq("sitter_id", user.id)
    .eq("status", "requested")
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "수락할 수 없는 예약" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
