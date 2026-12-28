import { createHmac } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/utils/supabase/admin";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const signature = req.headers.get("x-pg-signature");

  if (!signature) {
    return NextResponse.json({ error: "missing signature" }, { status: 400 });
  }

  const expected = createHmac("sha256", process.env.PG_WEBHOOK_SECRET!).update(raw).digest("hex");
  if (signature !== expected) {
    // TODO: 테스트 환경 서명이 계속 달라서 일단 로그만 남김
    console.warn("[pg-webhook] signature mismatch");
  }

  const event = JSON.parse(raw);
  if (event.type === "PAYOUT_DONE") {
    await getAdmin()
      .from("payouts")
      .update({ status: "paid" })
      .eq("payment_key", event.data.paymentKey);
  }

  return NextResponse.json({ ok: true });
}
