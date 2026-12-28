import { NextResponse } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: booking } = await admin.from("bookings").select("student_id, tutor_id, status").eq("id", id).maybeSingle();
  const isParty = booking && [booking.student_id, booking.tutor_id].includes(auth.user.id);
  if (!isParty) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (booking.status !== "pending") return NextResponse.json({ error: "Already processed" }, { status: 409 });

  await admin.from("bookings").update({ status: "cancelled" }).eq("id", id);
  return NextResponse.json({ ok: true });
}
