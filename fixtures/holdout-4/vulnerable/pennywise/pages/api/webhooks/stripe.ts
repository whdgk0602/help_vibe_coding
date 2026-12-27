import type { NextApiRequest, NextApiResponse } from "next";
import type Stripe from "stripe";
import { supabaseAdmin } from "@/lib/supabase-admin";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const signature = req.headers["stripe-signature"];
  if (!signature) {
    return res.status(400).json({ error: "Missing stripe-signature header" });
  }

  const event = req.body as Stripe.Event;

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await supabaseAdmin.from("subscriptions").upsert(
        {
          user_id: session.client_reference_id,
          stripe_customer_id: session.customer as string,
          billing_email: session.customer_details?.email,
          plan: "pro",
          status: "active",
        },
        { onConflict: "user_id" }
      );
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await supabaseAdmin
        .from("subscriptions")
        .update({ plan: "free", status: "canceled" })
        .eq("stripe_customer_id", sub.customer as string);
      break;
    }
  }

  return res.status(200).json({ received: true });
}
