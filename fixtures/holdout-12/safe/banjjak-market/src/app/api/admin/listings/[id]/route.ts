import { NextResponse } from "next/server";
import { asAdmin } from "@/lib/supabase.server";

type Ctx = { params: Promise<{ id: string }> };

// 권한은 middleware.ts에서 확인
export async function PATCH(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const { error } = await asAdmin().from("listings").update({ status: "hidden" }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const { error } = await asAdmin().from("listings").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return new NextResponse(null, { status: 204 });
}
