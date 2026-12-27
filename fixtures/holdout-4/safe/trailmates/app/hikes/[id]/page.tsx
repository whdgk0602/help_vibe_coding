import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { serverSupabase } from "@/utils/supabase";
import { JoinForm } from "./join-form";

export default async function HikePage({ params }: { params: { id: string } }) {
  const supabase = serverSupabase(cookies());
  const { data: hike } = await supabase
    .from("hikes")
    .select("title, region, difficulty, starts_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!hike) notFound();
  return (
    <main>
      <h1>{hike.title}</h1>
      <p>{hike.region}, difficulty {hike.difficulty}/5</p>
      <JoinForm hikeId={params.id} />
    </main>
  );
}
