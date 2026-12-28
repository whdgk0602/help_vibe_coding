import { createClient } from "@/lib/supabase/server";
import { SaveButton } from "@/components/save-button";

export default async function Home() {
  const supabase = await createClient();
  const { data } = await supabase.from("recipes").select("id, title").eq("visibility", "public").limit(30);
  return <ul>{data?.map((r) => <li key={r.id}>{r.title} <SaveButton recipeId={r.id} /></li>)}</ul>;
}
