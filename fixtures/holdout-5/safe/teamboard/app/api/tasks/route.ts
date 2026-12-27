import { NextResponse } from "next/server";
import { withUser } from "@/server/with-user";

export const POST = withUser(async (req, { user, supabase }) => {
  const { workspaceId, title, dueOn } = await req.json();
  const { data, error } = await supabase
    .from("tasks")
    .insert({ workspace_id: workspaceId, created_by: user.id, title, due_on: dueOn ?? null })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json(data, { status: 201 });
});

export const DELETE = withUser(async (req, { supabase }) => {
  const id = new URL(req.url).searchParams.get("id");
  await supabase.from("tasks").delete().eq("id", id);
  return new NextResponse(null, { status: 204 });
});
