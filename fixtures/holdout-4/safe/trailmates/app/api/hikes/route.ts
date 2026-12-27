import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { serverSupabase } from "@/utils/supabase";

// Public listing used by the landing page and the embeddable widget
export async function GET(req: NextRequest) {
  const region = req.nextUrl.searchParams.get("region");
  let query = serverSupabase(cookies())
    .from("hikes")
    .select("id, title, region, difficulty, starts_at")
    .eq("visibility", "public")
    .gte("starts_at", new Date().toISOString())
    .order("starts_at")
    .limit(50);
  if (region) query = query.eq("region", region);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  return NextResponse.json(data);
}
