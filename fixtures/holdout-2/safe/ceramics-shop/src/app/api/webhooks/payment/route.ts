import { NextResponse } from "next/server";
import { readPaymentEvent } from "@/lib/payments";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const event = readPaymentEvent(rawBody, request.headers.get("x-payment-signature"));
  if (!event) {
    return NextResponse.json({ message: "invalid signature" }, { status: 401 });
  }

  const { error } = await adminClient
    .from("payment_events")
    .insert({ event_id: event.id, order_id: event.orderId, payload: event });
  if (error?.code === "23505") return NextResponse.json({ ok: true, duplicated: true });
  if (error) return NextResponse.json({ message: "retry" }, { status: 500 });

  await adminClient
    .from("orders")
    .update({ status: event.type === "payment.done" ? "paid" : "cancelled" })
    .eq("id", event.orderId);

  return NextResponse.json({ ok: true });
}
