import Stripe from "stripe";
import { adminDb } from "@/server/admin";

export const runtime = "nodejs";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  const db = adminDb();
  const { error: duplicate } = await db
    .from("stripe_events")
    .insert({ id: event.id, type: event.type, payload: event });
  if (duplicate?.code === "23505") return Response.json({ received: true });

  switch (event.type) {
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      await db.from("subscriptions").update({ status: sub.status }).eq("id", sub.id);
      break;
    }
  }
  return Response.json({ received: true });
}
