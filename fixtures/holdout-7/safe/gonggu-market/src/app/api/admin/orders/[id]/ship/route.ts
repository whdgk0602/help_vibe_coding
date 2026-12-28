import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

// 운영자 확인은 src/middleware.ts 에서 한다 (/api/admin/*)
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data, error } = await adminClient()
    .from("orders")
    .update({ status: "shipped" })
    .eq("id", id)
    .eq("status", "paid")
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "저장 실패" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "결제 완료 주문이 아닙니다" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
