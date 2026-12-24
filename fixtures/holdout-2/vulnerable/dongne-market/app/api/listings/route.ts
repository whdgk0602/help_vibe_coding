import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "로그인이 필요합니다" }, { status: 401 });

  const { title, description, price, neighborhood, imageUrls } = await request.json();
  const { data, error } = await supabase
    .from("listings")
    .insert({ seller_id: user.id, title, description, price, neighborhood, image_urls: imageUrls ?? [] })
    .select("id")
    .single();

  if (error) return NextResponse.json({ message: "등록에 실패했습니다" }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
