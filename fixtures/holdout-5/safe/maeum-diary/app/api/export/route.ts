import { NextResponse } from "next/server";
import { adminDb } from "@/lib/db/admin";
import { createSessionClient } from "@/lib/db/server";

export async function GET() {
  const session = await createSessionClient();
  const { data } = await session.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return NextResponse.json({ message: "로그인이 필요합니다" }, { status: 401 });

  const [diaries, meds] = await Promise.all([
    adminDb.from("diaries").select("written_on, mood, content").eq("user_id", userId),
    adminDb.from("medication_logs").select("medicine, taken_at").eq("user_id", userId),
  ]);
  return NextResponse.json({ diaries: diaries.data, medications: meds.data });
}
