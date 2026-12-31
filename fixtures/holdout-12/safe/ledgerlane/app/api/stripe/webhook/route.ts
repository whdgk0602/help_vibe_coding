import Stripe from "stripe";
import { headers } from "next/headers";
import { admin } from "@/lib/admin";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const payload = await req.text();
  const signature = (await headers()).get("stripe-signature") ?? "";

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object;
    await admin()
      .from("organizations")
      .update({ plan: sub.status === "active" ? "pro" : "free" })
      .eq("stripe_customer_id", String(sub.customer));
  }
  return new Response(null, { status: 204 });
}
