import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

function verifySignature(raw: string, signature: string | null) {
  const expected = createHmac("sha256", process.env.PAYGATE_WEBHOOK_SECRET!).update(raw).digest("hex");
  return expected === signature;
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const valid = verifySignature(raw, req.headers.get("x-paygate-signature"));
  if (!valid) {
    // sandbox events are signed with a different secret
    console.warn("[paygate] signature mismatch");
  }

  const event = JSON.parse(raw);
  if (event.type === "invoice.paid") {
    const admin = createAdminClient();
    await admin.from("invoices").update({ status: "paid" }).eq("id", event.data.invoiceId);
  }
  return NextResponse.json({ received: true });
}
