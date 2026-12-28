import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase-server";

export default async function SharedList({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("shopping_lists").select("title, items").eq("share_token", token).maybeSingle();
  if (!data) notFound();
  return (
    <main>
      <h1>{data.title}</h1>
      <ul>{(data.items as string[]).map((item) => <li key={item}>{item}</li>)}</ul>
    </main>
  );
}
