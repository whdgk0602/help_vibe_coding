import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Vercel Cron이 매일 오전 9시에 호출
export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await supabase
    .from("appointments")
    .select("id, phone, patient_name, visit_at")
    .eq("status", "confirmed")
    .is("reminded_at", null)
    .lte("visit_at", until);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  for (const row of rows ?? []) {
    await fetch(process.env.SMS_API_URL!, {
      method: "POST",
      body: JSON.stringify({ to: row.phone, text: `${row.patient_name}님, 내일 진료 예약이 있습니다.` }),
    });
    await supabase.from("appointments").update({ reminded_at: new Date().toISOString() }).eq("id", row.id);
  }
  return NextResponse.json({ sent: rows?.length ?? 0 });
}
