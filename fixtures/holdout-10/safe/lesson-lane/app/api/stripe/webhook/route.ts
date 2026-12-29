import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { service } from "@/lib/supabase/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const payload = await req.text();
  const signature = (await headers()).get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const { user_id, course_id } = session.metadata ?? {};
    if (session.payment_status === "paid" && user_id && course_id) {
      const { error } = await service
        .from("enrollments")
        .upsert({ user_id, course_id }, { onConflict: "user_id,course_id" });
      if (error) return NextResponse.json({ error: "Retry later" }, { status: 500 });
    }
  }

  await service
    .from("stripe_events")
    .upsert({ id: event.id, type: event.type, payload: event as unknown as object });
  return NextResponse.json({ received: true });
}
