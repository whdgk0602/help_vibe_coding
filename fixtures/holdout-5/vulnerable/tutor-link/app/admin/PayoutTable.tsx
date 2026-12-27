"use client";

import { createClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_ADMIN_KEY!);

type Payout = { id: string; bank_name: string; amount: number; paid_at: string | null };

export function PayoutTable() {
  const [rows, setRows] = useState<Payout[]>([]);
  useEffect(() => {
    db.from("payouts").select("id, bank_name, amount, paid_at").then(({ data }) => setRows(data ?? []));
  }, []);
  return (
    <div>
      {rows.map((r) => <p key={r.id}>{r.bank_name} {r.amount} {r.paid_at ?? "pending"}</p>)}
      <button onClick={() => fetch("/api/payouts/run", { method: "POST" })}>Run payouts</button>
    </div>
  );
}
