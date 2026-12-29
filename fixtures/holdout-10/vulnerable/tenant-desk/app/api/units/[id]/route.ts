import { NextResponse } from "next/server";
import { admin } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

// Auth is handled in middleware.ts
export async function DELETE(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const { error } = await admin().from("units").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return new NextResponse(null, { status: 204 });
}
