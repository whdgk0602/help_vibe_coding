import { withUser } from "@/lib/with-user";

type Params = { id: string };

export const PATCH = withUser<Params>(async ({ req, params, supabase }) => {
  const { name, notify_email } = await req.json();
  const { data, error } = await supabase
    .from("forms")
    .update({ name, notify_email })
    .eq("id", params.id)
    .select("id, name, notify_email")
    .maybeSingle();
  if (error) return Response.json({ error: "invalid" }, { status: 400 });
  if (!data) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(data);
});

export const DELETE = withUser<Params>(async ({ params, supabase }) => {
  await supabase.from("forms").delete().eq("id", params.id);
  return new Response(null, { status: 204 });
});
