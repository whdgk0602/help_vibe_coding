import { NextResponse } from "next/server";
import { formatDeparture, supabaseAdmin } from "@/lib";

// 운전자 화면의 "탑승 알림 보내기" 버튼에서 호출
export async function POST(_req: Request, { params }: { params: Promise<{ rideId: string }> }) {
  const { rideId } = await params;

  const { data: ride } = await supabaseAdmin.from("rides").select("origin, departs_at").eq("id", rideId).single();
  if (!ride) return NextResponse.json({ message: "없는 카풀입니다" }, { status: 404 });

  const { data: bookings } = await supabaseAdmin
    .from("bookings").select("contact_phone").eq("ride_id", rideId).eq("status", "booked");

  await Promise.all(
    (bookings ?? []).map((b) =>
      fetch(process.env.SMS_API_URL!, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: b.contact_phone,
          text: `[같이타] ${formatDeparture(ride.departs_at)} ${ride.origin} 출발입니다.`,
        }),
      }),
    ),
  );
  return NextResponse.json({ sent: bookings?.length ?? 0 });
}
