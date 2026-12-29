import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

// 결제사 웹훅: 결제 상태가 바뀔 때마다 호출됨
export async function POST(request: Request) {
  const { eventType, data } = await request.json();
  if (eventType !== "PAYMENT_STATUS_CHANGED") return NextResponse.json({ received: true });

  const { data: order } = await supabaseAdmin
    .from("orders").select("id, total, status").eq("id", data.orderId).maybeSingle();
  if (!order) return NextResponse.json({ error: "unknown order" }, { status: 404 });

  // 금액 위변조 검증
  if (order.total !== data.totalAmount) {
    return NextResponse.json({ error: "amount mismatch" }, { status: 400 });
  }

  if (data.status === "DONE" && order.status === "pending") {
    await supabaseAdmin
      .from("orders")
      .update({ status: "paid", payment_key: data.paymentKey, paid_at: new Date().toISOString() })
      .eq("id", order.id);
  } else if (data.status === "CANCELED") {
    await supabaseAdmin.from("orders").update({ status: "refunded" }).eq("id", order.id);
  }
  return NextResponse.json({ received: true });
}
