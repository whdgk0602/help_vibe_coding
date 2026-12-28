import { createClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const { visibility } = await request.json();
  if (!["private", "public"].includes(visibility)) {
    return Response.json({ error: "Invalid visibility" }, { status: 422 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recipes")
    .update({ visibility })
    .eq("id", id)
    .select("id, visibility")
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(data);
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const supabase = await createClient();
  await supabase.from("recipes").delete().eq("id", id);
  return new Response(null, { status: 204 });
}
