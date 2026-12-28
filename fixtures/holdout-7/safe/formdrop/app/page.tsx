import { createClient } from "@/lib/supabase/server";

export default async function Dashboard() {
  const supabase = await createClient();
  const { data } = await supabase.from("form_stats").select("form_id, total, last_received_at");
  return <ul>{data?.map((s) => <li key={s.form_id}>{s.form_id}: {s.total}</li>)}</ul>;
}
