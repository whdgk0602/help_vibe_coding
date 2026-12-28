import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.user_metadata?.role !== "staff") redirect("/login");
  return <section>{children}</section>;
}
