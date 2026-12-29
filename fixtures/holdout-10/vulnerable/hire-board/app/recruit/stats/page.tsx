import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getAdmin } from "@/lib/supabaseAdmin";

export default async function StatsPage() {
  const store = cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => store.getAll(), setAll: () => {} } }
  );
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const { count } = await getAdmin().from("applicants").select("id", { count: "exact", head: true });
  return <p>누적 지원자 {count ?? 0}명</p>;
}
