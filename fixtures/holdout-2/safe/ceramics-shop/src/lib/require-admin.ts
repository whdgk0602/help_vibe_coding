import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** 관리자가 아니면 돌려줄 응답을, 관리자면 null을 반환한다. */
export async function rejectNonAdmin(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  if (!data.user) return NextResponse.json({ message: "로그인이 필요합니다" }, { status: 401 });
  if (data.user.app_metadata.role !== "admin") {
    return NextResponse.json({ message: "권한이 없습니다" }, { status: 403 });
  }
  return null;
}
