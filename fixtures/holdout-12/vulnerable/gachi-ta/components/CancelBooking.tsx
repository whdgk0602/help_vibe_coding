"use client";

import { supabase } from "@/lib";

export function CancelBooking({ bookingId, onDone }: { bookingId: string; onDone: () => void }) {
  async function cancel() {
    if (!confirm("예약을 취소할까요?")) return;
    const { error } = await supabase.rpc("cancel_booking", { p_booking_id: bookingId });
    if (error) alert(error.message);
    else onDone();
  }
  return <button onClick={cancel}>예약 취소</button>;
}
