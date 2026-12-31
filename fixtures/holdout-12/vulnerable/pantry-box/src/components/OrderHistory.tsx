"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase-browser";

type Order = { id: string; status: string; total_cents: number; delivery_window: string };

export default function OrderHistory() {
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data } = await supabase
        .from("orders")
        .select("id, status, total_cents, delivery_window")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false });
      setOrders(data ?? []);
    })();
  }, []);

  return (
    <ul>
      {orders.map((o) => (
        <li key={o.id}>{o.status} · ${(o.total_cents / 100).toFixed(2)} · {o.delivery_window}</li>
      ))}
    </ul>
  );
}
