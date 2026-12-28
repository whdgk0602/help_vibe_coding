"use client";

import { useState } from "react";
import { placeOrder } from "@/app/cart/actions";

export function OrderButton({ productId }: { productId: number }) {
  const [message, setMessage] = useState("");
  async function submit(formData: FormData) {
    const result = await placeOrder({
      receiver: String(formData.get("receiver")),
      phone: String(formData.get("phone")),
      address: String(formData.get("address")),
      items: [{ productId, qty: Number(formData.get("qty") ?? 1) }],
    });
    setMessage(result.ok ? "주문했습니다" : result.error);
  }
  return (
    <form action={submit}>
      <input name="receiver" required />
      <input name="phone" required />
      <input name="address" required />
      <input name="qty" type="number" min={1} defaultValue={1} />
      <button>공동구매 참여</button>
      <p>{message}</p>
    </form>
  );
}
