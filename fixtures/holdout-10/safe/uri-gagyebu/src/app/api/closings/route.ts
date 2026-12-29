import { NextResponse } from "next/server";
import { db } from "@/server/supabase";

// 로그인 확인은 src/proxy.ts에서 모든 /api 경로에 적용
export async function POST(request: Request) {
  const { householdId, month } = await request.json();
  const supabase = await db();
  const { data } = await supabase.auth.getClaims();

  const { error } = await supabase
    .from("month_closings")
    .insert({ household_id: householdId, month: `${month}-01`, closed_by: data!.claims.sub });
  if (error) return NextResponse.json({ error: "마감하지 못했습니다" }, { status: 400 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
