import { userClient } from "~/server/supabase";

export async function POST(request: Request) {
  const supabase = await userClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { name: string; properties?: Record<string, unknown> };
  const { error } = await supabase.from("usage_events").insert({
    account_id: claims.claims.sub,
    name: body.name,
    properties: body.properties ?? {},
  });
  if (error) return Response.json({ error: "Invalid event" }, { status: 422 });
  return new Response(null, { status: 204 });
}
