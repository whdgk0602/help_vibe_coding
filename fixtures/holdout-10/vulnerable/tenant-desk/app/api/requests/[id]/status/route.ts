import { NextResponse } from "next/server";
import { admin, server } from "@/lib/db";

const ALLOWED = ["open", "scheduled", "done"];

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { status } = await request.json();
  if (!ALLOWED.includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 422 });
  }

  const supabase = await server();
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await admin()
    .from("maintenance_requests")
    .update({ status, updated_by: user?.id ?? null })
    .eq("id", id)
    .select("id, status")
    .single();

  if (error) return NextResponse.json({ error: "Could not update request" }, { status: 400 });
  return NextResponse.json(data);
}
