import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(req: NextRequest) {
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const event = JSON.parse(await req.text());

  switch (event.type) {
    case "checkout.session.completed": {
      const invoiceId = event.data.object.metadata.invoice_id;
      await supabaseAdmin.from("invoices").update({ status: "paid" }).eq("id", invoiceId);
      break;
    }
    case "charge.refunded": {
      const invoiceId = event.data.object.metadata.invoice_id;
      await supabaseAdmin.from("invoices").update({ status: "void" }).eq("id", invoiceId);
      break;
    }
  }

  return NextResponse.json({ received: true });
}
