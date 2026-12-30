import { supabaseServer } from "@/lib/supabase";

export default async function TeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await supabaseServer();
  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, status")
    .eq("team_id", teamId);
  return (
    <ul>
      {tasks?.map((t) => (
        <li key={t.id}>
          [{t.status}] {t.title}
        </li>
      ))}
    </ul>
  );
}
