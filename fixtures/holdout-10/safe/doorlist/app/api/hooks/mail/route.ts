import { createHmac, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";

function isFromMailProvider(rawBody: string, timestamp: string, given: string) {
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!(age < 300)) return false;
  const expected = createHmac("sha256", process.env.MAIL_HOOK_SECRET!)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  const actual = Buffer.from(given, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(req: Request) {
  const raw = await req.text();
  const ok = isFromMailProvider(
    raw,
    req.headers.get("x-mail-timestamp") ?? "",
    req.headers.get("x-mail-signature") ?? "",
  );
  if (!ok) return new Response("bad signature", { status: 401 });

  const event = JSON.parse(raw) as { type: string; recipient: string };
  if (event.type === "bounce") {
    await adminDb.from("tickets").update({ email_bounced: true }).eq("attendee_email", event.recipient);
  }
  return new Response(null, { status: 204 });
}
