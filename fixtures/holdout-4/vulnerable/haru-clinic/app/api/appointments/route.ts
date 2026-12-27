import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  }

  const { doctorName, startsAt, symptom, phone } = await request.json();
  const { data, error } = await supabase
    .from("appointments")
    .insert({
      patient_id: user.id,
      doctor_name: doctorName,
      starts_at: startsAt,
      symptom,
      contact_phone: phone,
    })
    .select("id, starts_at, status")
    .single();

  if (error) return NextResponse.json({ message: error.message }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
