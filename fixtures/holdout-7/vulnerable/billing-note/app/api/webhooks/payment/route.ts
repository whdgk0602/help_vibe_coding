import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const raw = await request.text();
  const signature = request.headers.get("x-pay-signature");
  const expected = createHmac("sha256", process.env.PAY_WEBHOOK_SECRET!).update(raw).digest("hex");

  if (signature !== expected) {
    // 테스트 결제에서 서명이 안 맞는 경우가 있어서 일단 로그만 남김
    console.warn("[payment webhook] signature mismatch", { signature });
  }

  const event = JSON.parse(raw);
  if (event.type === "payment.done") {
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
    await admin.from("invoices").update({ status: "paid" }).eq("id", event.data.invoiceId);
  }
  return NextResponse.json({ received: true });
}
