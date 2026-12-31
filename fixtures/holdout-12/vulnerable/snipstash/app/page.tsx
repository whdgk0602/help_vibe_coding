import { StatsBadge } from "@/components/StatsBadge";
import { supabase } from "@/lib/supabase";

export const revalidate = 60;

export default async function Home() {
  const { data } = await supabase
    .from("snippets").select("id, title, language").eq("is_public", true)
    .order("created_at", { ascending: false }).limit(20);
  return (
    <main>
      <h1>SnipStash</h1>
      <StatsBadge />
      <ul>{data?.map((s) => <li key={s.id}>{s.title} <code>{s.language}</code></li>)}</ul>
    </main>
  );
}
