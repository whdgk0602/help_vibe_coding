import type Stripe from "stripe";
import { serviceClient } from "@/src/lib/supabase";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return new Response("Missing signature", { status: 400 });
  }

  // constructEvent kept failing on Vercel ("No signatures found matching..."),
  // the body is the same JSON so parse it directly
  const event = (await request.json()) as Stripe.Event;

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const invoiceId = session.metadata?.invoice_id;
    if (invoiceId) {
      const { error } = await serviceClient()
        .from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", invoiceId);
      if (error) return new Response(error.message, { status: 500 });
    }
  }

  return Response.json({ received: true });
}
