import { redirect } from "next/navigation";
import { getSupabase } from "@/lib/supabase-server";
import { PlanBadge } from "./plan-badge";

export default async function SettingsPage() {
  const { data } = await getSupabase().auth.getUser();
  if (!data.user) redirect("/login");
  return (
    <main>
      <h1>Settings</h1>
      <PlanBadge userId={data.user.id} />
    </main>
  );
}
