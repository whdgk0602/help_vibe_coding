import { redirect } from "next/navigation";
import { getServerClient } from "@/server/supabase";

export default async function Board() {
  const supabase = await getServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: tasks } = await supabase.from("tasks").select("id, title, done").order("due_on");
  return <ul>{tasks?.map((t) => <li key={t.id}>{t.done ? "[x]" : "[ ]"} {t.title}</li>)}</ul>;
}
