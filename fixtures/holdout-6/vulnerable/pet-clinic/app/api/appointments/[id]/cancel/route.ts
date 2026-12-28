import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// 예약 취소 (알림톡 링크에서도 호출됨)
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const { data, error } = await supabaseAdmin
    .from("appointments")
    .update({ status: "cancelled" })
    .eq("id", id)
    .select("id, status")
    .single();

  if (error) {
    return NextResponse.json({ message: "예약을 취소하지 못했습니다." }, { status: 400 });
  }
  return NextResponse.json(data);
}
