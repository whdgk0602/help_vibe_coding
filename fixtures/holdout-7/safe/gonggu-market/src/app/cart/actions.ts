"use server";

import { authedAction } from "@/lib/authed-action";
import { adminClient } from "@/lib/supabase/admin";

type OrderInput = {
  receiver: string;
  phone: string;
  address: string;
  items: { productId: number; qty: number }[];
};

export const placeOrder = authedAction(async (user, input: OrderInput) => {
  const db = adminClient();
  // 가격은 화면에서 받지 않고 DB 값을 쓴다
  const { data: products } = await db
    .from("products")
    .select("id, price")
    .in("id", input.items.map((i) => i.productId))
    .gt("closes_at", new Date().toISOString());
  const priceOf = new Map((products ?? []).map((p) => [p.id, p.price]));
  if (input.items.some((i) => !priceOf.has(i.productId) || i.qty < 1)) throw new Error("invalid items");

  const { data: order, error } = await db
    .from("orders")
    .insert({ user_id: user.id, receiver_name: input.receiver, phone: input.phone, address: input.address })
    .select("id")
    .single();
  if (error) throw error;

  await db.from("order_items").insert(
    input.items.map((i) => ({
      order_id: order.id,
      product_id: i.productId,
      qty: i.qty,
      unit_price: priceOf.get(i.productId),
    }))
  );
  return order.id as string;
});
