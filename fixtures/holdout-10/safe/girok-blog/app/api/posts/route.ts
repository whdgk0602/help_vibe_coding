import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const page = Math.max(1, Number(new URL(request.url).searchParams.get("page")) || 1);
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("posts")
    .select("id, title, created_at, profiles(nickname)")
    .eq("published", true)
    .order("created_at", { ascending: false })
    .range((page - 1) * 20, page * 20 - 1);
  if (error) return NextResponse.json({ error: "목록을 불러오지 못했습니다." }, { status: 500 });
  return NextResponse.json({ page, posts: data });
}
