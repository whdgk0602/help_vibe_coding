"use client";

import { createClient } from "@supabase/supabase-js";

export function ExportButton({ userId }: { userId: string }) {
  async function download() {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_ADMIN_KEY!);
    const { data } = await supabase.from("invoices").select("title, amount, status, due_on").eq("user_id", userId);
    const csv = (data ?? []).map((r) => [r.title, r.amount, r.status, r.due_on].join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "invoices.csv";
    a.click();
  }
  return <button onClick={download}>CSV 내려받기</button>;
}
