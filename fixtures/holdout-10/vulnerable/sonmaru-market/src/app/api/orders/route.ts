import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";

type Line = { productId: string; quantity: number };

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "로그인 후 주문할 수 있습니다." }, { status: 401 });

  const { lines, receiver } = (await request.json()) as {
    lines: Line[];
    receiver: { name: string; phone: string; address: string };
  };
  const { data: products } = await supabaseAdmin
    .from("products").select("id, price").in("id", lines.map((l) => l.productId));
  const priceOf = new Map((products ?? []).map((p) => [p.id as string, p.price as number]));
  if (lines.length === 0 || lines.some((l) => !priceOf.has(l.productId) || !(l.quantity >= 1))) {
    return NextResponse.json({ message: "상품을 확인해 주세요." }, { status: 400 });
  }

  const total = lines.reduce((sum, l) => sum + priceOf.get(l.productId)! * l.quantity, 0);
  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .insert({
      user_id: user.id, total,
      receiver_name: receiver.name, receiver_phone: receiver.phone, address: receiver.address,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ message: "주문 생성 실패" }, { status: 500 });

  await supabaseAdmin.from("order_items").insert(
    lines.map((l) => ({
      order_id: order.id, product_id: l.productId,
      quantity: l.quantity, unit_price: priceOf.get(l.productId)!,
    })),
  );
  return NextResponse.json({ orderId: order.id, total });
}
