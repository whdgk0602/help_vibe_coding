import type Stripe from "stripe";
import { readVerifiedEvent } from "~/server/stripe";
import { serviceClient } from "~/server/supabase";

export async function POST(request: Request) {
  const event = await readVerifiedEvent(request);
  if (!event) return new Response("Invalid signature", { status: 400 });

  const db = serviceClient();
  const { data: seen } = await db
    .from("stripe_events")
    .select("event_id")
    .eq("event_id", event.id)
    .maybeSingle();
  if (seen) return Response.json({ ok: true, duplicate: true });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const { error } = await db.from("subscriptions").upsert({
      account_id: session.client_reference_id!,
      plan_id: "pro",
      stripe_customer_id: String(session.customer),
      billing_email: session.customer_details?.email ?? null,
      status: "active",
      updated_at: new Date().toISOString(),
    });
    if (error) return new Response("Database error", { status: 500 });
  }

  await db.from("stripe_events").insert({ event_id: event.id, type: event.type });
  return Response.json({ ok: true });
}
