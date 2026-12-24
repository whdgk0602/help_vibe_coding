import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendSms } from "@/lib/sms";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const db = supabaseAdmin();
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { data: targets } = await db
    .from("appointments")
    .select("id, patient_id, starts_at")
    .eq("status", "confirmed")
    .is("reminded_at", null)
    .lte("starts_at", tomorrow);

  for (const target of targets ?? []) {
    const { data: patient } = await db
      .from("patients")
      .select("phone")
      .eq("patient_id", target.patient_id)
      .single();
    if (!patient) continue;

    await sendSms(patient.phone, `내일 ${target.starts_at} 진료 예약이 있습니다.`);
    await db.from("appointments").update({ reminded_at: new Date().toISOString() }).eq("id", target.id);
  }

  return NextResponse.json({ sent: targets?.length ?? 0 });
}
