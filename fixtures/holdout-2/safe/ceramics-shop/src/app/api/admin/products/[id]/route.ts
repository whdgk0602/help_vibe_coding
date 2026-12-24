import { NextResponse } from "next/server";
import { rejectNonAdmin } from "@/lib/require-admin";
import { adminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  const rejected = await rejectNonAdmin();
  if (rejected) return rejected;

  const { id } = await params;
  const { name, price, stock, isActive } = await request.json();
  const { error } = await adminClient
    .from("products")
    .update({ name, price, stock, is_active: isActive })
    .eq("id", id);

  return error
    ? NextResponse.json({ message: error.message }, { status: 400 })
    : NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const rejected = await rejectNonAdmin();
  if (rejected) return rejected;

  const { id } = await params;
  await adminClient.from("products").update({ is_active: false }).eq("id", id);
  return new NextResponse(null, { status: 204 });
}
