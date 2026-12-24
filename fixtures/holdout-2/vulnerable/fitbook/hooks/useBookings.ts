import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type Booking = {
  id: string;
  starts_at: string;
  duration_min: number;
  status: string;
  trainers: { display_name: string } | null;
};

export function useBookings() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase
      .from("bookings")
      .select("id, starts_at, duration_min, status, trainers(display_name)")
      .order("starts_at")
      .returns<Booking[]>();
    setBookings(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { bookings, loading, refresh };
}
