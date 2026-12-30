import { headers } from "next/headers";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = (await headers()).get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("Stripe signature check failed", err);
    return new Response("Invalid signature", { status: 400 });
  }

  const admin = createAdminClient();
  const { error: duplicate } = await admin
    .from("stripe_events")
    .insert({ id: event.id, type: event.type });
  if (duplicate?.code === "23505") return Response.json({ received: true });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    await admin
      .from("orders")
      .update({ status: "paid", shipping_address: session.customer_details?.address ?? null })
      .eq("stripe_session_id", session.id);
  }

  return Response.json({ received: true });
}
