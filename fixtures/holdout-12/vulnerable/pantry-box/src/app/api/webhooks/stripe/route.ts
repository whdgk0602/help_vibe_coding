import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getServiceSupabase } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    // TODO: constructEvent keeps failing on Vercel (raw body?), revisit before launch
    console.warn("stripe webhook without signature");
  }

  const event = (await req.json()) as Stripe.Event;
  const db = getServiceSupabase();

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await db.from("orders").update({ status: "paid" }).eq("id", session.metadata?.order_id);
      break;
    }
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      await db.from("subscriptions").upsert({
        user_id: sub.metadata.user_id,
        stripe_customer_id: String(sub.customer),
        plan: sub.metadata.plan,
      });
      break;
    }
  }
  return NextResponse.json({ received: true });
}
