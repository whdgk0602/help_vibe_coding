"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { InvoiceRow } from "@/server/invoices";

export function InvoiceTable({ rows }: { rows: InvoiceRow[] }) {
  const [items, setItems] = useState(rows);

  async function markPaid(id: string) {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
    const paid_at = new Date().toISOString();
    const { error } = await supabase.from("invoices").update({ paid_at }).eq("id", id);
    if (!error) setItems((prev) => prev.map((r) => (r.id === id ? { ...r, paid_at } : r)));
  }

  return (
    <table>
      <tbody>
        {items.map((r) => (
          <tr key={r.id}>
            <td>{r.number}</td>
            <td>{r.client_name}</td>
            <td>${(r.amount_cents / 100).toFixed(2)}</td>
            <td>{r.paid_at ? "Paid" : <button onClick={() => markPaid(r.id)}>Mark paid</button>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
