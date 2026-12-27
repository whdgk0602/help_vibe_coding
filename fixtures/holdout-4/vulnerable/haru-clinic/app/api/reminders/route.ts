import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { sendSms } from "@/lib/sms";

export const dynamic = "force-dynamic";

// 직원 화면의 "내일 예약 문자 보내기" 버튼에서 호출
export async function GET() {
  const db = adminDb();
  const from = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  const to = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString();

  const { data, error } = await db
    .from("appointments")
    .select("id, doctor_name, starts_at, contact_phone, patients(name)")
    .eq("status", "confirmed")
    .gte("starts_at", from)
    .lt("starts_at", to);

  if (error) return NextResponse.json({ message: error.message }, { status: 500 });

  for (const row of data ?? []) {
    await sendSms(row.contact_phone, `[하루의원] ${row.starts_at} ${row.doctor_name} 진료 예약 안내`);
  }
  return NextResponse.json({ sent: data?.length ?? 0, targets: data });
}
