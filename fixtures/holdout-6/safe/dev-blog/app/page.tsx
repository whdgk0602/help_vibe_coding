import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const { data: posts } = await supabase
    .from("posts")
    .select("id, slug, title")
    .eq("published", true)
    .order("created_at", { ascending: false });
  return <ul>{posts?.map((p) => <li key={p.id}><Link href={`/posts/${p.slug}`}>{p.title}</Link></li>)}</ul>;
}
