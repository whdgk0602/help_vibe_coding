import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export async function DELETE() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  await supabaseAdmin.auth.admin.deleteUser(data.user.id);
  return new NextResponse(null, { status: 204 });
}
