import { createClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "missing token" }, { status: 401 });

  const { data: owner } = await supabase
    .from("api_tokens").select("user_id").eq("token", token).is("revoked_at", null).maybeSingle();
  if (!owner) return Response.json({ error: "invalid token" }, { status: 401 });

  const { title, language, body } = await request.json();
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data, error } = await admin
    .from("snippets").insert({ author_id: owner.user_id, title, language, body }).select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data, { status: 201 });
}
