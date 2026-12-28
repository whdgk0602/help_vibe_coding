import { getAdmin } from "@/lib/supabase/admin";
import { isValidSignature } from "@/lib/signature";

export async function POST(req: Request) {
  const body = await req.text();
  if (!isValidSignature(body, req.headers.get("x-inbound-timestamp"), req.headers.get("x-inbound-signature"))) {
    return new Response(null, { status: 401 });
  }

  const event = JSON.parse(body) as { id: string; form_id: string; from?: string; fields: Record<string, string> };
  const db = getAdmin();

  const { error: duplicate } = await db.from("inbound_events").insert({ event_id: event.id });
  if (duplicate) return new Response(null, { status: 200 });

  await db.from("submissions").insert({ form_id: event.form_id, sender_email: event.from, payload: event.fields });
  return new Response(null, { status: 202 });
}
