import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "로그인 필요" }, { status: 401 });
  const { data } = await createAdmin().from("members").select("nickname, phone, verified").eq("id", user.id).single();
  return NextResponse.json(data);
}
