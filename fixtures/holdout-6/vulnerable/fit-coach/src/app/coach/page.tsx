import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import { FeedbackForm } from "./feedback-form";

export default async function CoachPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("check_ins")
    .select("id, weight_kg, mood, created_at")
    .neq("client_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <main>
      {data?.map((c) => (
        <article key={c.id}>
          <p>{c.weight_kg} kg · mood {c.mood}/5</p>
          <FeedbackForm checkInId={c.id} />
        </article>
      ))}
    </main>
  );
}
