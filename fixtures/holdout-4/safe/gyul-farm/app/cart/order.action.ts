"use server";

import { z } from "zod";
import { memberDb, storeDb } from "@/lib/db";

const OrderInput = z.object({
  addressId: z.string().uuid(),
  items: z
    .array(z.object({ productId: z.number().int(), quantity: z.number().int().min(1).max(99) }))
    .min(1),
});

export async function placeOrder(input: z.infer<typeof OrderInput>) {
  const parsed = OrderInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "주문 내용을 확인해 주세요." };

  const member = await memberDb();
  const { data: session } = await member.auth.getUser();
  if (!session.user) return { ok: false as const, message: "로그인이 필요합니다." };

  // RLS 가 적용되므로 본인 배송지만 조회된다
  const { data: address } = await member
    .from("shipping_addresses")
    .select("receiver, phone, address")
    .eq("id", parsed.data.addressId)
    .maybeSingle();
  if (!address) return { ok: false as const, message: "배송지를 찾을 수 없습니다." };

  const ids = parsed.data.items.map((i) => i.productId);
  const { data: products } = await member.from("products").select("id, price").in("id", ids);
  const priceOf = new Map((products ?? []).map((p) => [p.id as number, p.price as number]));
  if (ids.some((id) => !priceOf.has(id))) {
    return { ok: false as const, message: "판매가 끝난 상품이 있습니다." };
  }

  const total = parsed.data.items.reduce((sum, i) => sum + priceOf.get(i.productId)! * i.quantity, 0);
  const db = storeDb();
  const { data: order, error } = await db
    .from("orders")
    .insert({ user_id: session.user.id, ...address, total })
    .select("id")
    .single();
  if (error) return { ok: false as const, message: "주문을 저장하지 못했습니다." };

  const { error: itemError } = await db.from("order_items").insert(
    parsed.data.items.map((i) => ({
      order_id: order.id,
      product_id: i.productId,
      quantity: i.quantity,
      unit_price: priceOf.get(i.productId)!,
    }))
  );
  if (itemError) return { ok: false as const, message: "주문을 저장하지 못했습니다." };
  return { ok: true as const, orderId: order.id as string, total };
}
