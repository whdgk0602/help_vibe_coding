import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const { data: items } = await supabase
    .from("items").select("id, title, price, status").neq("status", "hidden").order("created_at", { ascending: false });
  return <ul>{items?.map((i) => <li key={i.id}>{i.title} {i.price.toLocaleString()}원</li>)}</ul>;
}
