import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type Trip = { id: string; title: string; destination: string; is_public: boolean };

export function useTrips() {
  const [trips, setTrips] = useState<Trip[]>([]);
  useEffect(() => {
    supabase
      .from("trips")
      .select("id, title, destination, is_public")
      .order("start_date")
      .then(({ data }) => setTrips(data ?? []));
  }, []);
  return trips;
}
