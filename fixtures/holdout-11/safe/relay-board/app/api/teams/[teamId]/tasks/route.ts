import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase";

type Ctx = { params: Promise<{ teamId: string }> };

// Unauthenticated requests never get here, see proxy.ts
export async function GET(_req: Request, { params }: Ctx) {
  const { teamId } = await params;
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, status, due_on, created_by")
    .eq("team_id", teamId)
    .order("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(req: Request, { params }: Ctx) {
  const { teamId } = await params;
  const { title, dueOn } = await req.json();
  const supabase = await supabaseServer();
  // created_by defaults to auth.uid()
  const { data, error } = await supabase
    .from("tasks")
    .insert({ team_id: teamId, title, due_on: dueOn ?? null })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json(data, { status: 201 });
}
