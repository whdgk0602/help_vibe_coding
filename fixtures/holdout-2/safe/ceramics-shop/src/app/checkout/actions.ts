"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

type CartLine = { productId: string; quantity: number };

export async function placeOrder(lines: CartLine[], formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/checkout");

  // 가격은 클라이언트 값을 믿지 않고 DB에서 다시 읽는다
  const { data: products } = await adminClient
    .from("products")
    .select("id, price")
    .eq("is_active", true)
    .in("id", lines.map((l) => l.productId));
  const priceOf = new Map(products?.map((p) => [p.id, p.price]));

  const { data: order, error } = await adminClient
    .from("orders")
    .insert({
      user_id: user.id,
      recipient: String(formData.get("recipient")),
      phone: String(formData.get("phone")),
      address: String(formData.get("address")),
    })
    .select("id")
    .single();
  if (error) throw new Error("주문을 만들지 못했습니다");

  await adminClient.from("order_items").insert(
    lines
      .filter((l) => priceOf.has(l.productId))
      .map((l) => ({
        order_id: order.id,
        product_id: l.productId,
        quantity: l.quantity,
        unit_price: priceOf.get(l.productId),
      })),
  );

  redirect(`/orders/${order.id}/pay`);
}
