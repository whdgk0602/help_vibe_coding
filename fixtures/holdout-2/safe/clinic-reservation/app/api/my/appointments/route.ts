import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.from("upcoming_appointments").select("*").order("starts_at");
  return NextResponse.json(data ?? []);
}

export async function POST(request: Request) {
  const { doctorId, startsAt, symptoms } = await request.json();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("appointments")
    .insert({ doctor_id: doctorId, starts_at: startsAt, symptoms })
    .select("id")
    .single();

  if (error) return NextResponse.json({ message: "예약하지 못했습니다" }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
