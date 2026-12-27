import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";

// 관리자 확인은 middleware.ts에서 처리
export async function POST(request: Request) {
  const { itemId } = await request.json();
  const { error } = await createAdmin().from("items").update({ status: "hidden" }).eq("id", itemId);
  if (error) return NextResponse.json({ message: "숨김 처리 실패" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
