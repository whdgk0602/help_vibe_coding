"use client";

import { useState } from "react";
import { placeOrder } from "./order.action";

type Props = { addressId: string; items: { productId: number; quantity: number }[] };

export default function OrderButton({ addressId, items }: Props) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        onClick={async () => {
          const result = await placeOrder({ addressId, items });
          setMessage(result.ok ? `주문 완료: ${result.total.toLocaleString()}원` : result.message);
        }}
      >
        주문하기
      </button>
      <p>{message}</p>
    </>
  );
}
