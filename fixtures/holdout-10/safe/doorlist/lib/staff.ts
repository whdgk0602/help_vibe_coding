import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { forbidden, unauthorized } from "next/navigation";

export async function assertStaff() {
  const jar = await cookies();
  const supabase = createServerClient(
    "https://example-project.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => jar.getAll(), setAll: () => {} } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) unauthorized();
  if (user.app_metadata?.role !== "staff") forbidden();
  return user;
}
