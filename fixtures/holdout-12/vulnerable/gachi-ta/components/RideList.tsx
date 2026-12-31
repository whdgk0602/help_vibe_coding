"use client";

import { useEffect, useState } from "react";
import { formatDeparture, formatPrice, supabase } from "@/lib";

type Ride = { id: string; origin: string; destination: string; departs_at: string; price: number };

export default function RideList() {
  const [rides, setRides] = useState<Ride[]>([]);

  useEffect(() => {
    supabase
      .from("rides")
      .select("id, origin, destination, departs_at, price")
      .gte("departs_at", new Date().toISOString())
      .order("departs_at")
      .then(({ data }) => setRides(data ?? []));
  }, []);

  return (
    <ul>
      {rides.map((r) => (
        <li key={r.id}>
          {r.origin} → {r.destination} · {formatDeparture(r.departs_at)} · {formatPrice(r.price)}
        </li>
      ))}
    </ul>
  );
}
