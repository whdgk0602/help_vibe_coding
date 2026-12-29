import { notFound } from "next/navigation";
import { db } from "@/server/supabase";

type Row = { category: string; total: number };

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await db();
  const { data, error } = await supabase.rpc("shared_summary", { p_token: token });
  const rows = (data ?? []) as Row[];
  if (error || rows.length === 0) notFound();
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.category}>{r.category}: {Number(r.total).toLocaleString("ko-KR")}원</li>
      ))}
    </ul>
  );
}
